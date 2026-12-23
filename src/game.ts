import { GardenSounds } from './audio/gardenSounds';
import { Sounds } from './audio/sounds';
import { Controls } from './input/controls';
import type { GameMap, InteractableId } from './maps/types';
import { isBlind, isControlling, kindOf } from './net/room';
import { parseCode } from './net/code';
import { GuestRoom, JoinError, type JoinProblem } from './net/guestRoom';
import { Caller } from './net/caller';
import { Door, refuse } from './net/door';
import { FriendWatch, Friends } from './net/friends';
import { askStatus } from './net/gardenStatus';
import { HostRoom } from './net/hostRoom';
import { readInvite } from './net/invite';
import { Network, makePeer } from './net/network';
import { OwnCode, browserHold, canHold, claimTabKey } from './net/ownCode';
import { PROTOCOL_VERSION } from './net/protocol';
import type { Pose, Room } from './net/room';
import { Travel, type Trip } from './net/travel';
import { animalPortraits } from './render/portraits';
import { CHANGE_TIME, SceneView } from './render/scene';
import { loadSettings, saveSettings, type Settings } from './settings';
import { ANIMALS } from './sim/animals';
import { SAFE_TIME as HURT_TIME, type FighterInfo, type FreeForAllInfo } from './sim/freeForAll';
import { nearestInteractable } from './sim/interact';
import type { HideInfo } from './sim/hide';
import { MAX_PLAYERS, cleanName, type LobbyState } from './sim/lobby';
import { MODES, isGameMode, modeName, type GameMode, type RoundInfo } from './sim/modes';
import { CHILD_POINTS, type PetrykInfo } from './sim/petryk';
import { STEP, wrapAngle } from './sim/pigeon';
import { gardenVictim } from './sim/visitors';
import { browserStore } from './storage';
import { startTicker } from './ticker';
import { fighterName, heartsText } from './ui/freeForAllHud';
import { FrameRate } from './ui/frameRate';
import { FullScreen } from './ui/fullScreen';
import { BAD_INVITE, problems, tripProblem } from './ui/messages';
import { Ui, hostName, startBowlText, type Label, type UiState } from './ui/ui';

const STEP_MS = STEP * 1000;
/** Zoveel stappen onthoudt het spel een sprong die je net vóór het landen indrukt. */
const JUMP_MEMORY = 4;
/** Verder weg dan dit hoor je andere dieren niet. In een ronde is dat dichterbij. */
const HEARING = { garden: 9, round: 4.5, hide: 3 };

/** Een vriend die niet snel opneemt, tonen we als offline. */
const ASK_TIMEOUT_MS = 6000;

/** Verbindt de tuin, de besturing, het netwerk en de menu's met elkaar. */
export class Game {
  private readonly controls: Controls;
  private readonly view: SceneView;
  private readonly sounds = new Sounds();
  private readonly gardenSounds = new GardenSounds(this.sounds);
  /** Wat dit tabblad onthoudt, ook na verversen. */
  private readonly tab = browserStore('sessionStorage');
  private readonly network: Network;
  private readonly caller = new Caller(makePeer);
  private readonly travel: Travel;
  private readonly friends: Friends;
  private readonly friendWatch: FriendWatch;
  /** Voor wie aanklopt terwijl je zelf ergens anders bent. */
  private readonly awayDoor = new Door(() => ({
    v: PROTOCOL_VERSION, name: this.settings.name, players: 0, max: MAX_PLAYERS, mode: null, playing: false, away: true,
  }));
  /** Klaar zodra bekend is welke code en welk kenmerk dit tabblad heeft. */
  private ready: Promise<unknown> = Promise.resolve();
  private tabKey = '';
  /** Waar je heen gaat zodra je je naam hebt ingevuld. */
  private planned: Trip | null = null;
  private readonly ui: Ui;
  private readonly screen = new FullScreen();
  private readonly settings: Settings;
  private room: Room;
  private lastLobby: LobbyState;
  private lastRound: RoundInfo | null = null;
  /** Het dier dat je volgt als je eruit ligt. */
  private watching: number | null = null;
  /** Hoe vaak je in deze tuin al opnieuw begonnen bent. */
  private life = 0;
  /** De code waarmee je op bezoek bent. Zo kun jij ook vrienden uitnodigen. */
  private visitCode: string | null = null;
  private joining = false;
  private suggestedTurning = false;
  private peck = false;
  private jumpMemory = 0;
  private simulated = performance.now();
  private lastFrame = performance.now();
  private readonly frameRate = new FrameRate();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly garden: GameMap) {
    const { settings, isNew } = loadSettings();
    this.settings = settings;
    this.view = new SceneView(canvas, garden);
    this.controls = new Controls(canvas);
    this.controls.look.face(garden.spawn.yaw);
    this.room = new HostRoom(garden, settings.name, settings.animal);
    this.lastLobby = this.room.lobby;

    const browser = browserStore('localStorage');
    this.network = new Network(new OwnCode(browser, this.tab, browserHold, canHold()), makePeer);
    this.friends = new Friends(browser);
    this.friendWatch = new FriendWatch(this.friends, async (code) => askStatus(await this.caller.call(code, ASK_TIMEOUT_MS)), () => this.refresh());
    this.travel = new Travel(this.tab, {
      visit: (code, timeout) => this.visit(code, timeout),
      arrive: (room, { code }) => this.arrive(room, code),
      failed: (problem, trip) => this.ui.toast(tripProblem(problem, trip), true),
      changed: () => this.refresh(),
    });
    const invite = this.takeInvite();
    const { remembered } = this.travel;
    if (invite) this.planned = { code: invite, host: null, kind: 'invite' };
    else if (remembered) this.planned = { ...remembered, kind: 'return' };

    this.ui = new Ui(uiRoot, this.uiState(), {
      join: (code) => this.join(code),
      leaveGarden: () => this.goHome(),
      isInvited: () => this.planned !== null,
      renewCode: () => void this.renewCode(),
      watchFriends: (open) => (open ? this.friendWatch.open() : this.friendWatch.close()),
      forgetFriend: (code) => {
        this.friends.remove(code);
        this.refresh();
      },
      backToGarden: () => this.room.backToGarden(),
      changeSettings: (change) => this.changeSettings(change),
      animalPortraits: () => {
        // Alle stemmen alvast klaarzetten, dan hoor je een dier meteen als je het aanklikt.
        for (const { kind } of ANIMALS) this.sounds.animals.prepare(kind);
        return animalPortraits();
      },
      hearAnimal: (kind) => this.sounds.animals.sample(kind),
      panelChanged: (open) => {
        this.controls.setActive(!open);
        if (open) return;
        this.departPlanned();
        this.screen.fill();
        this.controls.lock();
        this.giveTips();
      },
    }, this.screen);
    // Wie hier al vaker was, begint zonder menu. Dan telt de eerste aanraking van de tuin.
    window.addEventListener('pointerup', (event) => {
      if (event.pointerType !== 'mouse' && event.target === canvas && !this.ui.openPanel) this.screen.fill();
    });

    for (const [button, element] of this.ui.touch.buttons) this.controls.addButton(element, button);
    this.controls.addButton(this.ui.prompt, 'peck');
    this.controls.onTouchChange = () => this.ui.setTouch(this.controls.usesTouch);
    this.ui.setTouch(this.controls.usesTouch);
    this.controls.onPeck = () => this.usePeck();
    this.controls.onJump = () => (this.jumpMemory = JUMP_MEMORY);
    this.controls.onSwitchShoulder = () => this.changeSettings({ shoulder: this.settings.shoulder === 'left' ? 'right' : 'left' });
    this.controls.onMenu = () => this.ui.open('menu');
    this.controls.onUnlock = () => {
      if (!this.ui.openPanel && document.hasFocus()) this.ui.open('menu');
    };
    this.network.onVisitor = (channel) => {
      // Een tijdelijke code is morgen van niemand meer, dus die hoeft een gast niet te bewaren.
      if (this.room instanceof HostRoom && !this.travel.trip) this.room.accept(channel, !this.network.own.temporary);
      else this.awayDoor.knock(channel, () => refuse(channel, 'host-away'));
    };
    this.network.onChange = () => this.refresh();

    this.applySettings();
    this.refresh();
    if (isNew) this.ui.open('welcome');
    else this.giveTips();
    if (invite === null) this.ui.toast(BAD_INVITE, true);
  }

  start(): void {
    // Vóór het netwerk aanmelden: eerst afscheid nemen, dan pas de lijn sluiten.
    window.addEventListener('pagehide', () => {
      this.room.leave(true);
      this.network.stop();
      this.caller.close();
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload();
    });
    window.addEventListener('online', () => this.network.wake());
    document.addEventListener('visibilitychange', () => {
      this.frameRate.reset();
      if (!document.hidden) this.network.wake();
    });
    // Een uitnodiging openen in een tabblad waar het spel al draait, laadt de pagina niet opnieuw.
    window.addEventListener('hashchange', () => {
      const invite = this.takeInvite();
      if (invite === null) this.ui.toast(BAD_INVITE, true);
      if (invite) this.follow(invite);
    });
    this.ready = Promise.all([this.network.start(), claimTabKey(this.tab, browserHold).then((key) => (this.tabKey = key))]);
    if (!this.ui.openPanel) this.departPlanned();
    startTicker(STEP_MS, () => this.tick());
    const loop = (now: number) => {
      this.frame(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Tips voor op een telefoon, allebei maar één keer. */
  private giveTips(): void {
    if (this.screen.shouldExplain && !this.room.round) {
      this.screen.explained();
      this.ui.open('home');
      return;
    }
    // Liggend zie je veel meer van de tuin.
    if (this.suggestedTurning || !this.controls.usesTouch || innerWidth > innerHeight) return;
    this.suggestedTurning = true;
    this.ui.toast('Tip: draai je telefoon. Dan zie je meer van de tuin.');
  }

  // --- Vaste stappen ---

  private tick(): void {
    const now = performance.now();
    // Na een lange pauze, zoals een dichtgeklapte laptop, niet alles inhalen.
    if (now - this.simulated > 500) this.simulated = now - 500;
    while (now - this.simulated >= STEP_MS) {
      this.simulated += STEP_MS;
      const input = { ...this.controls.movement(), yaw: this.controls.look.steer(this.room.heading), peck: this.peck, jump: this.jumpMemory > 0 };
      this.peck = false;
      this.jumpMemory = Math.max(0, this.jumpMemory - 1);
      this.room.step(input, this.simulated / 1000);
    }
    this.awayDoor.tick(now / 1000);
    if (this.room.round !== this.lastRound) this.roundChanged();
    if (this.room.lobby !== this.lastLobby) this.lobbyChanged();
  }

  private lobbyChanged(): void {
    const before = this.lastLobby;
    const after = (this.lastLobby = this.room.lobby);
    for (const player of after.players) {
      const old = before.players.find((p) => p.id === player.id);
      if (!old) {
        this.ui.toast(`${player.name} landt in de tuin`);
        this.gardenSounds.arrived(player.id);
      } else if (old.animal !== player.animal) {
        this.gardenSounds.changed(player.id, CHANGE_TIME);
      } else if (old.ready !== player.ready && after.phase !== 'started' && before.phase !== 'started') {
        this.sounds.ready(player.ready);
      }
    }
    for (const player of before.players) {
      if (after.players.some((p) => p.id === player.id)) continue;
      this.ui.toast(`${player.name} is weggevlogen`);
      this.gardenSounds.gone(player.id);
    }
    if (after.mode !== before.mode) this.ui.toast(`Gamemode: ${modeName(after.mode)}. Iedereen moet opnieuw klaar zijn.`);
    if (after.phase === 'countdown' && after.countdown !== before.countdown) this.sounds.tick();
    this.refresh();
  }

  private roundChanged(): void {
    const before = this.lastRound;
    const after = (this.lastRound = this.room.round);
    const { selfId } = this.room;
    if (!before !== !after) this.enterMap();
    this.view.setShedDoor(after?.phase === 'leaving');
    if (after && after.phase !== before?.phase) {
      if (after.phase === 'shed' || after.phase === 'hiding') this.ui.close();
      if (after.phase === 'leaving') this.sounds.door();
      if (after.phase === 'playing' && after.mode !== 'hide') {
        const self = this.selfPose();
        if (self) this.controls.look.face(self.yaw);
        this.sounds.start();
        const alone = this.room.lobby.players.length === 1;
        const goal = after.mode === 'petryk' ? 'Pak het slablaadje!' : after.mode === 'ffa' ? 'Ieder voor zich!' : alone ? `Stoppen doe je met ${this.controls.usesTouch ? 'de menuknop' : 'Esc'}.` : 'Doe de andere dieren na!';
        this.ui.toast(`${alone ? 'Oefenronde: jij' : 'Jij'} bestuurt nu je dier. ${goal}`);
      }
    }
    this.petrykChanged(before?.mode === 'petryk' ? before : null, after?.mode === 'petryk' ? after : null);
    this.hideChanged(before?.mode === 'hide' ? before : null, after?.mode === 'hide' ? after : null);
    this.freeForAllChanged(before?.mode === 'ffa' ? before : null, after?.mode === 'ffa' ? after : null);
    const outBefore = before?.mode === 'impostor' ? before.out : [];
    for (const player of after?.mode === 'impostor' ? after.out : []) {
      if (outBefore.includes(player)) continue;
      const name = this.lastLobby.players.find((p) => p.id === player)?.name;
      if (player === selfId) this.ui.toast(after?.phase === 'over' ? 'Je ligt eruit.' : `Je ligt eruit. Je kijkt nu mee; ${this.controls.usesTouch ? 'tik' : 'klik'} om een ander dier te volgen.`);
      else if (name) this.ui.toast(`${name} ligt eruit`);
      this.sounds.fall();
    }
    this.refresh();
    if (after?.phase === 'over' && before?.phase !== 'over') this.ui.open('over');
    if (!after && this.ui.openPanel === 'over') this.ui.close();
  }

  /** Laat zien en horen wat er bij Petryk veranderd is. */
  private petrykChanged(before: PetrykInfo | null, after: PetrykInfo | null): void {
    this.view.showPetryk(after?.leaf ?? null, (after?.callLeft ?? 0) > 0);
    if (!after || after.callLeft === 0) this.sounds.stopChildCall();
    if (!after) return;
    const { selfId } = this.room;
    if (after.callLeft > 0 && !before?.callLeft) this.sounds.childCall(after.callLeft, this.childDistance());
    const { holder } = after;
    if (holder !== (before?.holder ?? null) && holder !== null) {
      this.sounds.leaf();
      if (before?.holder === selfId) this.ui.toast(`${this.nameOf(holder)} pikte het slablaadje van je af!`);
      if (holder === selfId) this.ui.toast('Jij hebt het slablaadje! Houd het zo lang mogelijk vast.');
    }
    for (const { player, visits } of after.scores) {
      if (visits <= (before?.scores.find((score) => score.player === player)?.visits ?? 0)) continue;
      this.sounds.reward();
      this.ui.toast(player === selfId ? `Het kindje is blij: ${CHILD_POINTS} extra punten!` : `${this.nameOf(player)} krijgt ${CHILD_POINTS} punten bij het kindje`);
    }
    if (after.phase === 'over' && before?.phase === 'playing') this.sounds.start();
  }

  /** Laat zien en horen wat er bij Hide & seek veranderd is. Voor de zoeker nooit waar iemand zit. */
  private hideChanged(before: HideInfo | null, after: HideInfo | null): void {
    if (!after) return;
    const { selfId } = this.room;
    const { phase, seeker, timeLeft, found, caught, hidden } = after;
    const seeks = seeker === selfId;
    if (phase === 'hiding') {
      if (!before && !seeks) this.ui.toast(`${this.nameOf(seeker)} is de zoeker. Ren het huis in en verstop je!`);
      if (timeLeft <= 5 && timeLeft !== before?.timeLeft) this.sounds.tick();
    }
    if (phase === 'playing' && before?.phase !== 'playing') {
      this.sounds.start();
      this.ui.toast(seeks ? 'Zoeken maar! Ze zitten in het huis.' : after.placed
        ? 'Je was nog buiten. Je zit nu op een willekeurige verstopplek.' : `${this.nameOf(seeker)} komt eraan. Blijf stil zitten!`);
    }
    if (caught > (before?.caught ?? 0)) {
      this.sounds.fall();
      const fresh = found.filter((player) => !before?.found.includes(player));
      if (fresh.includes(selfId) && before?.outside) this.ui.toast('Je bleef te lang buiten en ligt eruit.');
      else if (fresh.includes(selfId)) this.ui.toast(phase === 'over' ? 'Je bent gevonden.' : `Je bent gevonden. Je kijkt nu mee; ${this.controls.usesTouch ? 'tik' : 'klik'} om een ander dier te volgen.`);
      else this.ui.toast(`${fresh.length ? `${fresh.map((player) => this.nameOf(player)).join(' en ')} is gevonden.` : 'Gevonden!'}${hidden ? ` Nog ${hidden} te gaan.` : ''}`);
    }
    if (phase === 'over' && before && before.phase !== 'over') this.sounds.start();
  }

  /** Laat zien en horen wat er bij Free for All veranderd is. */
  private freeForAllChanged(before: FreeForAllInfo | null, after: FreeForAllInfo | null): void {
    if (!after || !before) return;
    for (const fighter of after.fighters) {
      const { body, hearts } = fighter;
      if (hearts >= (before.fighters.find((other) => other.body === body)?.hearts ?? 0)) continue;
      const isSelf = body === after.bodyId;
      if (hearts > 0) {
        this.view.blink(body, HURT_TIME);
        if (isSelf) this.ui.toast(`Au! Je hebt nog ${hearts === 1 ? '1 hart' : `${hearts} harten`}.`);
        continue;
      }
      this.sounds.fall();
      if (!isSelf) this.ui.toast(`${this.fighterName(fighter, after)} ligt eruit`);
      else this.ui.toast(after.phase === 'over' ? 'Je ligt eruit.' : `Je ligt eruit. Je kijkt nu mee; ${this.controls.usesTouch ? 'tik' : 'klik'} om een ander dier te volgen.`);
    }
    if (after.arrows && !before.arrows) this.ui.toast('Verstoppen helpt niet meer: volg de pijl.');
    if (after.phase === 'over' && before.phase !== 'over') this.sounds.start();
  }

  private fighterName(fighter: FighterInfo, round: FreeForAllInfo): string {
    return fighterName(fighter, round, (player) => this.nameOf(player));
  }

  private childDistance(self = this.selfPose()): number {
    const child = this.room.map.petryk?.child;
    return child && self ? Math.hypot(child.x - self.x, child.z - self.z) : 0;
  }

  private nameOf(player: number): string {
    return this.room.lobby.players.find((p) => p.id === player)?.name ?? 'Iemand';
  }

  /** Een andere tuin: alles wat bij de vorige hoorde telt niet meer. */
  private enterMap(): void {
    const { map } = this.room;
    this.watching = null;
    this.gardenSounds.clear();
    this.view.setMap(map);
    this.view.clearAnimals();
    this.controls.look.face(map.spawn.yaw);
  }

  private selfPose(): Pose | undefined {
    return this.room.poses(performance.now() / 1000, 1).find((pose) => pose.id === this.room.bodyId);
  }

  // --- Beeld ---

  private frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const clock = performance.now();
    const alpha = Math.min(1, Math.max(0, (clock - this.simulated) / STEP_MS));
    const poses = this.room.poses(clock / 1000, alpha);
    // Is het dier dat je volgt weg, dan kijk je weer bij jezelf.
    const self = poses.find((pose) => pose.id === this.watching) ?? poses.find((pose) => pose.id === this.room.bodyId);
    if (!self) return;

    const { round, selfId, map } = this.room;
    const animals = poses.map((pose) => ({ ...pose, kind: kindOf(this.room, pose.id) }));
    this.view.updateAnimals(animals, dt);
    const { look } = this.controls;
    // Zolang je dier vanzelf loopt, kijkt de camera met hem mee.
    if (round?.phase === 'shed' || round?.phase === 'leaving') look.face(look.heading + wrapAngle(self.yaw - look.heading) * Math.min(1, dt * 4));
    look.update(dt);
    if (self.life !== this.life) this.view.jumpCamera(self.y);
    this.life = self.life;
    this.view.updateCamera(self.x, self.y, self.z, look.cameraYaw, look.cameraPitch, this.settings.shoulder === 'left' ? -1 : 1, dt);
    this.view.updateFieldOfView(self.speed, dt);
    this.view.render(dt);
    const fps = this.frameRate.frame(now);
    if (fps !== null) this.ui.setFrameRate(fps);

    this.ui.updateLabels(this.labels(self));
    if (round?.mode === 'petryk') this.guidePetryk(round, self, poses);
    if (round?.mode === 'ffa') this.guideFreeForAll(round, self, poses);

    this.ui.setPrompt(this.nearby(self));
    this.ui.setStamina(round && isControlling(round, selfId) ? this.room.stamina : null);
    this.ui.touch.showStick(this.controls.pad.stick);
    this.ui.setHint(!this.controls.usesTouch && !this.controls.locked && !this.ui.openPanel && round?.phase !== 'shed' && !isBlind(round, selfId));
    this.ui.setSlow(isControlling(round, selfId) && self.slow);
    const ear = { body: self, camera: this.view.viewpoint, reach: !round ? HEARING.garden : round.mode === 'hide' ? HEARING.hide : HEARING.round };
    this.gardenSounds.update(animals, self.id, ear, map, dt);
  }

  private labels(self: Pose): Map<string, Label> {
    const { round, lobby, map } = this.room;
    const labels = new Map<string, Label>();
    if (round?.mode === 'petryk') {
      for (const { player, body } of round.scores) {
        const point = body === self.id ? null : this.view.labelPoint(body);
        if (point) labels.set(`speler ${player}`, { ...point, text: this.nameOf(player), ...(player === round.holder ? { look: 'holder' } : {}) });
      }
      const { leaf, callLeft } = round;
      const leafPoint = leaf && this.view.screenPoint(leaf.x, leaf.y + 0.5, leaf.z);
      if (leafPoint) labels.set('blaadje', { ...leafPoint, text: 'Slablaadje', look: 'leaf' });
      const child = map.petryk?.child;
      const childPoint = child && callLeft > 0 ? this.view.screenPoint(child.x, map.terrain(child.x, child.z) + 1.15, child.z) : null;
      if (childPoint) labels.set('kindje', { ...childPoint, text: 'Petryk, kapustochka!', look: 'bubble' });
      return labels;
    }
    if (round?.mode === 'ffa') {
      for (const fighter of round.fighters) {
        const { body, player, hearts } = fighter;
        const point = body === self.id || hearts === 0 ? null : this.view.labelPoint(body);
        if (point) labels.set(`vechter ${body}`, { ...point, text: this.fighterName(fighter, round), hearts: heartsText(hearts), ...(player === null ? { look: 'ai' } : {}) });
      }
      return labels;
    }
    if (round?.mode === 'hide') {
      // Wie zelf nog verstopt zit of zoekt, ziet geen namen. Die zouden dwars door de muren heen wijzen.
      if (round.phase === 'playing' && !round.found.includes(this.room.selfId)) return labels;
      for (const { player, body } of round.names) {
        const point = body === self.id ? null : this.view.labelPoint(body);
        if (point) labels.set(`speler ${player}`, { ...point, text: this.nameOf(player), ...(player === round.seeker ? { look: 'seeker' } : {}) });
      }
      return labels;
    }
    // Bij Impostor Finder hangt er nergens een naam, anders is het geheim weg.
    if (round) return labels;
    for (const { id, name, ready } of lobby.players) {
      const point = id === self.id ? null : this.view.labelPoint(id);
      if (point) labels.set(`speler ${id}`, { ...point, text: name, ...(ready ? { look: 'ready' } : {}) });
    }
    return labels;
  }

  /** Wijst naar het slablaadje en het roepende kindje, ook als je die niet ziet. */
  private guidePetryk({ leaf, callLeft, holder }: PetrykInfo, self: Pose, poses: Pose[]): void {
    const toward = (spot: { x: number; z: number } | null | undefined) => (spot ? this.angleTo(self, spot) : null);
    const carrier = holder === this.room.selfId ? null : poses.find((pose) => pose.carries);
    this.ui.pointPetryk({ leaf: toward(leaf ?? carrier), child: toward(callLeft > 0 ? this.room.map.petryk?.child : null) });
    if (callLeft > 0) this.sounds.setChildDistance(this.childDistance(self));
  }

  /** Wijst na een tijdje naar de dichtstbijzijnde tegenstander, zodat niemand zich blijft verstoppen. */
  private guideFreeForAll(round: FreeForAllInfo, self: Pose, poses: Pose[]): void {
    const distance = (pose: Pose) => Math.hypot(pose.x - self.x, pose.z - self.z);
    const enemy = round.arrows ? poses.filter(({ id, dead }) => id !== self.id && !dead).sort((a, b) => distance(a) - distance(b))[0] : undefined;
    const fighter = round.fighters.find(({ body }) => body === enemy?.id);
    this.ui.pointEnemy(enemy && fighter ? { name: this.fighterName(fighter, round), angle: this.angleTo(self, enemy) } : null);
  }

  /** Waar een plek is vanaf jou gezien: 0 is recht vooruit en positief is rechts. */
  private angleTo(self: Pose, spot: { x: number; z: number }): number {
    return wrapAngle(this.controls.look.cameraYaw - Math.atan2(self.x - spot.x, self.z - spot.z));
  }

  // --- Acties van de speler ---

  private nearby(self: Pose): InteractableId | null {
    return nearestInteractable(this.room.map, self.x, self.z)?.id ?? null;
  }

  private usePeck(): void {
    const { round, selfId } = this.room;
    if (isBlind(round, selfId)) return;
    if (round && round.phase !== 'shed' && round.phase !== 'leaving' && !isControlling(round, selfId)) return this.watchNext();
    this.peck = true;
    const self = this.selfPose();
    const near = self ? this.nearby(self) : null;
    // Wie bij een voerbak iemand anders aanvalt, gebruikt de bak niet.
    if (self && near && this.attacks(self)) return;
    if (this.travel.trip && (near === 'start' || isGameMode(near))) this.ui.toast('Je bent onderweg naar een andere tuin.');
    else if (near === 'start') this.toggleReady();
    else if (isGameMode(near)) this.useModeBowl(near);
    else if (near) this.ui.open(near);
  }

  /** Of je nu iemand raakt, voor zover je dat hier kunt zien. De host beslist. */
  private attacks(self: Pose): boolean {
    const others = this.room.poses(performance.now() / 1000, 1).filter(({ id }) => id !== self.id);
    return gardenVictim(this.room.map, self, others, (pose) => pose) !== null;
  }

  /** Wie eruit ligt, kijkt steeds met een ander levend dier mee. */
  private watchNext(): void {
    const alive = this.room.poses(performance.now() / 1000, 1).filter((pose) => !pose.dead).map(({ id }) => id).sort((a, b) => a - b);
    this.watching = alive.find((id) => id > (this.watching ?? -1)) ?? alive[0] ?? null;
  }

  /** De voerbak van een gamemode: de host kiest die meteen. Een gast, of wie hem al koos, ziet de regels. */
  private useModeBowl(mode: GameMode): void {
    if (this.room instanceof HostRoom && this.room.lobby.mode !== mode) this.room.setMode(mode);
    else this.ui.showRules(mode);
  }

  private toggleReady(): void {
    const self = this.room.lobby.players.find((p) => p.id === this.room.selfId);
    if (self) this.room.setReady(!self.ready);
  }

  private async join(text: string): Promise<string | null> {
    if (this.joining) return null;
    const code = parseCode(text);
    if (!code) return problems['bad-code'];
    this.joining = true;
    try {
      this.travel.stop();
      this.arrive(await this.visit(code), code);
      this.ui.close();
      return null;
    } catch (error) {
      if (error instanceof JoinError) return problems[error.reason];
      console.error(error);
      return problems.failed;
    } finally {
      this.joining = false;
    }
  }

  private async visit(code: string, timeout?: number): Promise<GuestRoom> {
    await this.ready;
    if (code === this.network.code) throw new JoinError('own-code');
    const channel = await this.caller.call(code, timeout);
    return GuestRoom.join(channel, this.garden, this.settings.name, this.settings.animal, this.tabKey);
  }

  private arrive(room: GuestRoom, code: string): void {
    const host = room.lobby.players.find((p) => p.id === room.lobby.hostId)?.name ?? 'je vriend';
    room.onEnd = (reason) => {
      if (this.room !== room) return;
      this.goHome(reason);
      // De host ververst misschien alleen de pagina, of een van jullie had even geen internet.
      if (reason === 'host-gone' || reason === 'lost') this.travel.depart({ code, host, kind: 'lost' });
    };
    if (room.keep && !this.network.own.isMine(code)) this.friends.add(code, host);
    this.moveTo(room, code);
    this.travel.remember(code, host);
    this.ui.toast(`Je landt in de tuin van ${host}`);
  }

  private goHome(problem?: JoinProblem): void {
    this.travel.stop();
    if (!this.room.isHost) this.moveTo(new HostRoom(this.garden, this.settings.name, this.settings.animal));
    if (problem && problem !== 'host-gone' && problem !== 'lost') this.ui.toast(problems[problem], true);
    this.ui.close();
  }

  /** De code uit een uitnodigingslink, null als die niet klopt, of undefined als er geen is. Het adres is daarna weer schoon. */
  private takeInvite(): string | null | undefined {
    const invite = readInvite(location.hash);
    if (invite === null) return undefined;
    history.replaceState(null, '', location.pathname + location.search);
    if (invite === 'bad') return null;
    // Zo raakt hij niet kwijt als je ververst voordat je er bent.
    this.travel.remember(invite, null);
    return invite;
  }

  private follow(code: string): void {
    if (code === this.visitCode) return;
    if (!this.room.isHost) this.goHome();
    this.travel.depart({ code, host: null, kind: 'invite' });
  }

  private departPlanned(): void {
    const trip = this.planned;
    this.planned = null;
    if (trip) this.travel.depart(trip);
  }

  /** Wie in je tuin is, moet eruit. Anders houdt die de oude code in beeld. */
  private async renewCode(): Promise<void> {
    if (!this.room.isHost) return;
    if (this.room.lobby.players.length > 1) this.moveTo(new HostRoom(this.garden, this.settings.name, this.settings.animal));
    await this.network.renew();
    this.ui.toast('Je hebt een nieuwe kamercode. De oude werkt niet meer.');
  }

  private moveTo(room: Room, visitCode: string | null = null): void {
    this.room.leave();
    this.sounds.stopChildCall();
    this.room = room;
    this.visitCode = visitCode;
    this.lastLobby = room.lobby;
    this.lastRound = room.round;
    this.enterMap();
    this.refresh();
    this.gardenSounds.arrived(room.bodyId);
  }

  private changeSettings(change: Partial<Settings>): void {
    if (change.name !== undefined) {
      change = { ...change, name: cleanName(change.name) };
      if (change.name !== this.settings.name) this.room.setName(change.name!);
    }
    if (change.animal !== undefined && change.animal !== this.settings.animal) this.room.setAnimal(change.animal);
    Object.assign(this.settings, change);
    saveSettings(this.settings);
    this.applySettings();
    this.refresh();
  }

  private applySettings(): void {
    this.sounds.setVolume(this.settings.volume);
    this.controls.sensitivity = this.settings.sensitivity;
  }

  // --- Teksten bijwerken ---

  private uiState(): UiState {
    const { lobby, selfId, isHost, round } = this.room;
    const { status, own } = this.network;
    const { trip } = this.travel;
    const ownCode = status === 'online' ? own.code : null;
    return {
      lobby, selfId, isHost: isHost && !trip, round, code: trip ? trip.code : isHost ? ownCode : this.visitCode, status,
      temporary: own.temporary, trip, friends: this.friendWatch.rows, settings: this.settings,
    };
  }

  private refresh(): void {
    const state = this.uiState();
    this.ui.update(state);
    const { sign, modeBowls, startBowl } = this.view.garden;
    sign.write(
      [
        { text: 'KAMERCODE', size: 0.13 },
        { text: state.code ?? '…', size: 0.36 },
        ...(state.isHost ? [] : [{ text: `Tuin van ${hostName(state)}`, size: 0.11 }]),
      ],
    );
    for (const { mode, name } of MODES) {
      const hint = state.lobby.mode === mode ? 'gekozen!' : state.isHost ? 'pik om te kiezen' : 'de host kiest';
      modeBowls[mode].write([{ text: name, size: 0.3 }, { text: hint, size: 0.16 }]);
    }
    startBowl.write([{ text: 'Start', size: 0.3 }, { text: startBowlText(state.lobby), size: 0.15 }]);
  }
}
