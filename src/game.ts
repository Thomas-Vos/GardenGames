import { GardenSounds } from './audio/gardenSounds';
import { Sounds } from './audio/sounds';
import { Controls } from './input/controls';
import type { GameMap, InteractableId } from './maps/types';
import { isBlind, isControlling, isSpectator, isWaiting, kindOf } from './net/room';
import { parseCode } from './net/code';
import { GuestRoom, JoinError, type JoinProblem } from './net/guestRoom';
import { Caller } from './net/caller';
import { Door, refuse } from './net/door';
import { FriendWatch, Friends } from './net/friends';
import { Announcer } from './net/announcer';
import { askStatus } from './net/gardenStatus';
import { GardenWatch } from './net/gardenWatch';
import { claimSeat } from './net/listSeat';
import { LIST_ADDRESS, askGardens } from './net/openGardens';
import { findCompany, findGarden, type Found, type Search } from './net/quickPlay';
import { HostRoom } from './net/hostRoom';
import { readInvite } from './net/invite';
import { askPermission, findQuestion } from './net/localNetwork';
import { Network, makePeer } from './net/network';
import { OpenCode, OwnCode, browserHold, canHold, claimTabKey } from './net/ownCode';
import { PROTOCOL_VERSION } from './net/protocol';
import type { Pose, Room } from './net/room';
import { Travel, type Trip } from './net/travel';
import { animalPortraits } from './render/portraits';
import { CHANGE_TIME, SceneView } from './render/scene';
import { QualityTrial, TRIAL_MS } from './qualityTrial';
import { isDaring } from './render/quality';
import { loadSettings, saveSettings, type Settings } from './settings';
import { ANIMALS } from './sim/animals';
import type { Emote } from './sim/emotes';
import { SAFE_TIME as HURT_TIME, type FighterInfo, type FreeForAllInfo } from './sim/freeForAll';
import { nearestInteractable } from './sim/interact';
import type { HideInfo } from './sim/hide';
import { MAX_PLAYERS, cleanName, needsPlayers, participants, type LobbyState } from './sim/lobby';
import { MODES, isGameMode, modeName, type GameMode, type RoundInfo } from './sim/modes';
import { CHILD_POINTS, type PetrykInfo } from './sim/petryk';
import { STEP, wrapAngle } from './sim/pigeon';
import { TAG_WAIT, type TagInfo } from './sim/tag';
import { gardenVictim } from './sim/visitors';
import { browserStore } from './storage';
import { startTicker } from './ticker';
import { fighterName, heartsText } from './ui/freeForAllHud';
import { FrameRate } from './ui/frameRate';
import { FullScreen } from './ui/fullScreen';
import type { LoadingScreen } from './ui/loading';
import { BAD_INVITE, problems, tripProblem } from './ui/messages';
import { tagLabel, tagNews } from './ui/tagHud';
import { Ui, hostName, startBowlText, type Label, type UiState } from './ui/ui';

const STEP_MS = STEP * 1000;
/** Is er zoveel milliseconden niets getekend, dan staat de pagina op de achtergrond en loopt het spel op een eigen timer door. */
const HIDDEN_MS = 100;
/** Zoveel stappen onthoudt het spel een sprong die je net vóór het landen indrukt. */
const JUMP_MEMORY = 4;
/** Zoveel stappen wacht een gekozen emote tot je stilstaat op de grond. */
const EMOTE_MEMORY = 30;
/** Verder weg dan dit hoor je andere dieren niet. In een ronde is dat dichterbij. */
const HEARING = { garden: 9, round: 4.5, hide: 3 };

/** Een vriend die niet snel opneemt, tonen we als offline. */
const ASK_TIMEOUT_MS = 6000;
/** Zo vaak kijkt wie na Snel spelen alleen staat, of er ergens anders iemand is. */
const LOOK_EVERY_MS = 15_000;

/** Verbindt de tuin, de besturing, het netwerk en de menu's met elkaar. */
export class Game {
  private readonly controls: Controls;
  private readonly view: SceneView;
  private readonly sounds = new Sounds();
  private readonly gardenSounds = new GardenSounds(this.sounds);
  /** Wat dit tabblad onthoudt, ook na verversen. */
  private readonly tab = browserStore('sessionStorage');
  private readonly trial = new QualityTrial(this.tab);
  private readonly network: Network<OwnCode>;
  private readonly caller = new Caller(makePeer);
  private readonly travel: Travel;
  private readonly friends: Friends;
  private readonly friendWatch: FriendWatch;
  /** De extra ingang met een eigen code, zolang je tuin voor iedereen open staat. */
  private entrance: Network<OpenCode> | null = null;
  /** Ingangen die dicht zijn, maar waar nog iemand binnen is die er zo binnenkwam. */
  private closedEntrances: Network[] = [];
  private readonly announcer = new Announcer({
    call: () => this.caller.call(LIST_ADDRESS, ASK_TIMEOUT_MS), claim: () => claimSeat(makePeer), random: Math.random,
  });
  private readonly gardenWatch = new GardenWatch(() => this.askGardens(), () => this.refresh());
  /** Snel spelen is bezig. Een nieuw object bij elke keer, zodat een oude zoektocht niets meer doet. */
  private search: object | null = null;
  /** Je kwam via Snel spelen alleen in je eigen tuin. Dan blijven we kijken of er ergens iemand is. */
  private wantsCompany = false;
  private nextLook = 0;
  /** Tuinen waar je uit gezet bent. Snel spelen slaat ze over. */
  private readonly unwelcome = new Set<string>();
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
  /** De tuin die niet te bereiken was, en het adres waarmee we om toestemming voor je wifi vragen. */
  private blocked: { code: string; open: boolean; address: string } | null = null;
  private suggestedTurning = false;
  private peck = false;
  private jumpMemory = 0;
  /** De emote die je koos maar die nog niet begonnen is, met het aantal emotes tot dan toe. */
  private emote: { emote: Emote; before: number; left: number } | null = null;
  private simulated = performance.now();
  private lastFrame = performance.now();
  private readonly frameRate = new FrameRate();

  /** De tuin waar je heen gaat, zolang die nog niet in beeld is. */
  private arriving: GameMap | null = null;
  private isWaitShown = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly garden: GameMap, private readonly loading: LoadingScreen) {
    const { settings, isNew } = loadSettings();
    this.settings = settings;
    const wasTooHeavy = this.trial.takeFailure() && isDaring(settings.quality);
    if (wasTooHeavy) {
      settings.quality = 'auto';
      saveSettings(settings);
    }
    if (isDaring(settings.quality)) this.trial.start();
    canvas.addEventListener('webglcontextlost', () => this.trial.fail());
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
      visit: ({ code, open }, timeout) => this.visit(code, open, timeout),
      arrive: (room, { code, open }) => this.arrive(room, code, open),
      failed: (problem, trip) => {
        this.ui.toast(tripProblem(problem, trip), true);
        if (problem === 'failed') void this.offerNearby(trip.code, trip.open);
      },
      changed: () => this.refresh(),
    });
    const invite = this.takeInvite();
    const { remembered } = this.travel;
    if (invite) this.planned = { code: invite, host: null, kind: 'invite', open: false };
    else if (remembered) this.planned = { ...remembered, kind: 'return' };

    this.ui = new Ui(uiRoot, this.uiState(), {
      join: (code) => this.join(code),
      leaveGarden: () => this.goHome(),
      isInvited: () => this.planned !== null,
      renewCode: () => void this.renewCode(),
      watchFriends: (open) => (open ? this.friendWatch.open() : this.friendWatch.close()),
      watchGardens: (open) => (open ? this.gardenWatch.open() : this.gardenWatch.close()),
      visitOpenGarden: (code) => this.join(code, true),
      askNearby: async () => {
        if (this.blocked) await askPermission(this.blocked.address);
        return this.retryJoin();
      },
      retryJoin: () => this.retryJoin(),
      quickPlay: () => void this.quickPlay(),
      openGarden: () => this.openGarden(),
      closeGarden: () => this.closeGarden(),
      removePlayer: (id) => {
        // Vlieg daarna niet vanzelf naar de tuin van wie je net wegstuurde.
        this.wantsCompany = false;
        if (this.room instanceof HostRoom) this.room.remove(id);
      },
      forgetFriend: (code) => {
        this.friends.remove(code);
        this.refresh();
      },
      backToGarden: () => this.room.backToGarden(),
      changeSettings: (change) => this.changeSettings(change),
      reload: () => this.reload(),
      animalPortraits: () => {
        // Alle stemmen alvast klaarzetten, dan hoor je een dier meteen als je het aanklikt.
        for (const { kind } of ANIMALS) this.sounds.animals.prepare(kind);
        return animalPortraits();
      },
      hearAnimal: (kind) => this.sounds.animals.sample(kind),
      playEmote: (emote) => (this.emote = { emote, before: this.selfPose()?.emotes ?? 0, left: EMOTE_MEMORY }),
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
    this.controls.wheel = this.ui.emotes;
    this.controls.onEmote = () => {
      if (this.mayEmote) this.ui.openEmotes(kindOf(this.room, this.room.bodyId));
    };
    this.controls.onSwitchShoulder = () => this.changeSettings({ shoulder: this.settings.shoulder === 'left' ? 'right' : 'left' });
    this.controls.onMenu = () => this.ui.open('menu');
    this.controls.onUnlock = () => {
      if (!this.ui.openPanel && document.hasFocus()) this.ui.open('menu');
    };
    this.network.onVisitor = (channel) => {
      // Een tijdelijke code is morgen van niemand meer, dus die hoeft een gast niet te bewaren.
      if (this.room instanceof HostRoom && !this.travel.trip) this.room.accept(channel, { keep: !this.network.own.temporary, open: false });
      else this.awayDoor.knock(channel, () => refuse(channel, 'host-away'));
    };
    this.network.onChange = () => this.refresh();

    this.applySettings();
    this.refresh();
    if (isNew) this.ui.open('welcome');
    else this.giveTips();
    if (invite === null) this.ui.toast(BAD_INVITE, true);
    if (wasTooHeavy) this.ui.toast('Het beeld dat je koos was te zwaar voor dit apparaat. Het spel kiest het nu weer zelf.', true);
  }

  start(): void {
    // Vóór het netwerk aanmelden: eerst afscheid nemen, dan pas de lijn sluiten.
    window.addEventListener('pagehide', () => {
      this.trial.pass();
      this.room.leave(true);
      this.announcer.close();
      for (const network of [this.network, this.entrance, ...this.closedEntrances]) network?.stop();
      this.caller.close();
    });
    setTimeout(() => this.trial.pass(), TRIAL_MS);
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload();
    });
    const wake = () => {
      this.network.wake();
      this.entrance?.wake();
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', () => {
      this.frameRate.reset();
      // Op de achtergrond ruimt een telefoon het spel soms gewoon op. Dat ligt niet aan het beeld.
      if (document.hidden) this.trial.pass();
      if (!document.hidden) wake();
      // Een telefoon valt op de achtergrond stil. Laat de lijst met open tuinen dan aan een ander.
      else if (this.controls.usesTouch) this.announcer.rest();
    });
    // Een uitnodiging openen in een tabblad waar het spel al draait, laadt de pagina niet opnieuw.
    window.addEventListener('hashchange', () => {
      const invite = this.takeInvite();
      if (invite === null) this.ui.toast(BAD_INVITE, true);
      if (invite) this.follow(invite);
    });
    this.ready = Promise.all([this.network.start(), claimTabKey(this.tab, browserHold).then((key) => (this.tabKey = key))]);
    if (!this.ui.openPanel) this.departPlanned();
    startTicker(STEP_MS, () => {
      const now = performance.now();
      if (now - this.lastFrame > HIDDEN_MS) this.tick(now);
    });
    const loop = (now: number) => {
      // Eerst het volgende beeld aanvragen: gaat er in dit beeld iets mis, dan staat het spel niet voorgoed stil.
      requestAnimationFrame(loop);
      this.frame(now);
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

  private tick(now: number): void {
    // Na een lange pauze, zoals een dichtgeklapte laptop, niet alles inhalen.
    if (now - this.simulated > 500) this.simulated = now - 500;
    while (now - this.simulated >= STEP_MS) {
      this.simulated += STEP_MS;
      const input = { ...this.controls.movement(), yaw: this.controls.look.steer(this.room.heading), peck: this.peck, jump: this.jumpMemory > 0, ...(this.emote && { emote: this.emote.emote }) };
      this.peck = false;
      this.jumpMemory = Math.max(0, this.jumpMemory - 1);
      this.room.step(input, this.simulated / 1000);
      this.emoteStepped(input.peck || input.jump);
    }
    this.awayDoor.tick(now / 1000);
    this.announcer.tick(now / 1000);
    this.lookForCompany(now);
    if (this.room.round !== this.lastRound) this.roundChanged();
    if (this.room.lobby !== this.lastLobby) this.lobbyChanged();
  }

  /** Alleen wie zelf zijn dier bestuurt, kan een emote kiezen. */
  private get mayEmote(): boolean {
    return !this.ui.openPanel && isControlling(this.room.round, this.room.selfId);
  }

  /** Vergeet de gekozen emote zodra die begonnen is, of als je iets anders gaat doen. */
  private emoteStepped(acted: boolean): void {
    const { emote } = this;
    if (!emote) return;
    if (acted || !isControlling(this.room.round, this.room.selfId) || this.selfPose()?.emotes !== emote.before) this.emote = null;
    else if (--emote.left <= 0) {
      this.emote = null;
      this.ui.toast('Sta even stil voor een emote.');
    }
  }

  private lobbyChanged(): void {
    const before = this.lastLobby;
    const after = (this.lastLobby = this.room.lobby);
    for (const player of after.players) {
      const old = before.players.find((p) => p.id === player.id);
      if (!old && player.watching) {
        const practises = this.room.isHost && participants(after).length === 1 && after.mode !== 'tag';
        this.ui.toast(`${player.name} kijkt mee${practises ? '. Stop je oefenronde in het menu, dan kunnen jullie samen spelen.' : ' en speelt de volgende ronde mee'}`);
      } else if (!old) {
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
    const last = this.lastRound;
    const after = (this.lastRound = this.room.round);
    const { selfId } = this.room;
    const spectates = isSpectator(after);
    // Wie midden in een ronde binnenkomt, hoort niet alsnog alles wat er al gebeurd is.
    const before = last ?? (spectates ? after : null);
    if (!last !== !after) this.enterMap();
    this.view.setShedDoor(after?.phase === 'leaving');
    if (after && after.phase !== before?.phase) {
      if (after.phase === 'shed' || after.phase === 'hiding') this.ui.close();
      if (after.phase === 'leaving') this.sounds.door();
      if (after.phase === 'playing' && after.mode !== 'hide') {
        const self = this.selfPose();
        if (self) this.controls.look.face(self.yaw);
        this.sounds.start();
        const alone = participants(this.room.lobby).length === 1;
        const goal = after.mode === 'petryk' ? 'Pak het slablaadje!' : after.mode === 'ffa' ? 'Ieder voor zich!' : alone ? `Stoppen doe je met ${this.controls.usesTouch ? 'de menuknop' : 'Esc'}.` : 'Doe de andere dieren na!';
        // Bij Tikkertje hoor je meteen wie de tikker is.
        if (!spectates && after.mode !== 'tag') this.ui.toast(`${alone ? 'Oefenronde: jij' : 'Jij'} bestuurt nu je dier. ${goal}`);
      }
    }
    this.petrykChanged(before?.mode === 'petryk' ? before : null, after?.mode === 'petryk' ? after : null);
    this.hideChanged(before?.mode === 'hide' ? before : null, after?.mode === 'hide' ? after : null);
    this.freeForAllChanged(before?.mode === 'ffa' ? before : null, after?.mode === 'ffa' ? after : null);
    this.tagChanged(before?.mode === 'tag' ? before : null, after?.mode === 'tag' ? after : null);
    const outBefore = before?.mode === 'impostor' ? before.out : [];
    for (const player of after?.mode === 'impostor' ? after.out : []) {
      if (outBefore.includes(player)) continue;
      const name = this.lastLobby.players.find((p) => p.id === player)?.name;
      if (player === selfId) this.ui.toast(after?.phase === 'over' ? 'Je ligt eruit.' : `Je ligt eruit. Je kijkt nu mee; ${this.controls.usesTouch ? 'tik' : 'klik'} om een ander dier te volgen.`);
      else if (name) this.ui.toast(`${name} ligt eruit`);
      this.sounds.fall();
    }
    this.refresh();
    if (after?.phase === 'over' && last?.phase !== 'over') this.ui.open('over');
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
      this.ui.toast(isSpectator(after) ? `${this.nameOf(seeker)} gaat nu zoeken.` : seeks ? 'Zoeken maar! Ze zitten in het huis.' : after.placed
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

  /** Laat zien en horen wat er bij Tikkertje veranderd is. */
  private tagChanged(before: TagInfo | null, after: TagInfo | null): void {
    if (!after || !before) return;
    const news = tagNews(before, after, this.room.selfId, (player) => this.nameOf(player));
    if (news) this.ui.toast(news);
    if (after.phase === 'playing' && before.tagger !== null && after.tagger !== before.tagger) {
      const tagged = after.scores.find(({ player }) => player === after.tagger);
      if (tagged) this.view.blink(tagged.body, TAG_WAIT);
    }
    if (after.headStart !== before.headStart && after.headStart > 0) this.sounds.tick();
    if ((before.headStart > 0 && after.headStart === 0) || (after.phase === 'over' && before.phase !== 'over')) this.sounds.start();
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
  /**
   * Laat de tuin zien waar je heen gaat. Hem bouwen houdt de browser even bezig, dus dat wacht tot het laadscherm er echt
   * staat: dat is pas zo als er één beeld voorbij is.
   */
  private buildNext(map: GameMap): void {
    if (!this.isWaitShown) {
      this.isWaitShown = true;
      return;
    }
    this.arriving = null;
    this.view.setMap(map);
    this.view.setShedDoor(this.room.round?.phase === 'leaving');
  }

  private enterMap(): void {
    const { map } = this.room;
    this.watching = null;
    this.gardenSounds.clear();
    this.view.clearAnimals();
    this.arriving = this.view.isIn(map) ? null : map;
    this.isWaitShown = false;
    if (this.arriving) this.loading.travel(map);
    this.controls.look.face(map.spawn.yaw);
  }

  private selfPose(): Pose | undefined {
    return this.viewed(this.room.poses(performance.now() / 1000, 1));
  }

  /** Het dier waar de camera bij hoort: het dier dat je volgt, en anders dat van jezelf. */
  private viewed(poses: Pose[]): Pose | undefined {
    const watched = poses.find((pose) => pose.id === this.watching);
    if (watched || !isSpectator(this.room.round)) return watched ?? poses.find((pose) => pose.id === this.room.bodyId);
    // Wie binnenkwam tijdens een ronde heeft geen eigen dier, en volgt er dus altijd een.
    const first = poses.find((pose) => !pose.dead) ?? poses[0];
    this.watching = first?.id ?? null;
    return first;
  }

  // --- Beeld ---

  private frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, now - this.lastFrame) / 1000);
    this.lastFrame = now;
    // De stappen lopen in de maat van het scherm. Een losse timer loopt er steeds net naast: dan staat je dier even stil
    // en springt het daarna vooruit, en de camera springt mee.
    if (now - this.simulated >= STEP_MS) this.tick(now);
    if (this.arriving) return this.buildNext(this.arriving);
    const alpha = Math.min(1, Math.max(0, (now - this.simulated) / STEP_MS));
    const poses = this.room.poses(now / 1000, alpha);
    const self = this.viewed(poses);
    if (!self) return;

    const { round, selfId, map } = this.room;
    const animals = poses.map((pose) => ({ ...pose, kind: kindOf(this.room, pose.id) }));
    this.view.updateAnimals(animals, dt);
    const { look } = this.controls;
    // Zolang je dier vanzelf loopt, kijkt de camera met hem mee.
    if (round?.phase === 'shed' || round?.phase === 'leaving') look.face(look.heading + wrapAngle(self.yaw - look.heading) * Math.min(1, dt * 4));
    if (self.life !== this.life) this.view.jumpCamera(self.y);
    this.life = self.life;
    this.view.updateCamera(self.x, self.y, self.z, look.heading, look.pitch, this.settings.shoulder === 'left' ? -1 : 1, dt);
    this.view.updateFieldOfView(self.speed, dt);
    this.view.showNearBowl(round ? null : this.nearby(self), dt);
    this.view.render(dt);
    if (this.loading.isOpen && this.loading.update(this.view.ready) && this.ui.openPanel) this.ui.focusPanel();
    const fps = this.frameRate.frame(now);
    if (fps !== null) this.ui.setFrameRate(fps);

    this.ui.updateLabels(this.labels(self));
    if (round?.mode === 'petryk') this.guidePetryk(round, self, poses);
    if (round?.mode === 'ffa') this.guideFreeForAll(round, self, poses);

    if (this.ui.emotes.isOpen && !this.mayEmote) this.ui.emotes.close();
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
      if (round.phase === 'playing' && !round.found.includes(this.room.selfId) && !isSpectator(round)) return labels;
      for (const { player, body } of round.names) {
        const point = body === self.id ? null : this.view.labelPoint(body);
        if (point) labels.set(`speler ${player}`, { ...point, text: this.nameOf(player), ...(player === round.seeker ? { look: 'seeker' } : {}) });
      }
      return labels;
    }
    if (round?.mode === 'tag') {
      for (const { player, body } of round.scores) {
        const point = body === self.id ? null : this.view.labelPoint(body);
        if (point) labels.set(`speler ${player}`, { ...point, ...tagLabel(round, player, this.nameOf(player)) });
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
    const carrier = holder === this.room.selfId ? null : poses.find((pose) => pose.carries && pose.id !== self.id);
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
    return wrapAngle(this.controls.look.heading - Math.atan2(self.x - spot.x, self.z - spot.z));
  }

  // --- Acties van de speler ---

  private nearby(self: Pose): InteractableId | null {
    return nearestInteractable(this.room.map, self.x, self.z)?.id ?? null;
  }

  private usePeck(): void {
    const { round, selfId } = this.room;
    if (isBlind(round, selfId) || isWaiting(round, selfId)) return;
    if (isSpectator(round)) return this.watchNext();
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
    if (needsPlayers(this.room.lobby)) return this.ui.toast('Tikkertje speel je met minstens 2 spelers. Nodig iemand uit bij het bord, of kies een andere gamemode.');
    const self = this.room.lobby.players.find((p) => p.id === this.room.selfId);
    if (self) this.room.setReady(!self.ready);
  }

  private async join(text: string, open = false): Promise<string | null> {
    if (this.joining) return null;
    const code = parseCode(text);
    if (!code) return problems['bad-code'];
    this.joining = true;
    try {
      this.travel.stop();
      this.search = null;
      const room = await this.visit(code, open);
      this.ui.close();
      this.arrive(room, code, open);
      return null;
    } catch (error) {
      if (error instanceof JoinError) {
        if (error.reason === 'failed') void this.offerNearby(code, open);
        return problems[error.reason];
      }
      console.error(error);
      return problems.failed;
    } finally {
      this.joining = false;
    }
  }

  /** Verbinden lukte niet. Kan dat aan de toestemming voor je wifi liggen, leg dat dan uit. */
  private async offerNearby(code: string, open: boolean): Promise<void> {
    // Dan staat de uitleg er al.
    if (this.ui.openPanel === 'nearby') return;
    const { room } = this;
    const address = await findQuestion();
    // Ondertussen toch ergens anders heen, of midden in iets.
    if (!address || this.room !== room || this.travel.trip || this.room.round) return;
    this.blocked = { code, open, address };
    this.ui.open('nearby');
  }

  private retryJoin(): Promise<string | null> {
    const { blocked } = this;
    return blocked ? this.join(blocked.code, blocked.open) : Promise.resolve(problems.failed);
  }

  private async visit(code: string, open: boolean, timeout?: number): Promise<GuestRoom> {
    await this.ready;
    if (code === this.network.code || code === this.entrance?.code) throw new JoinError('own-code');
    const channel = await this.caller.call(code, timeout);
    return GuestRoom.join(channel, this.garden, this.settings.name, this.settings.animal, this.tabKey, open).catch((error: unknown) => {
      if (error instanceof JoinError && error.reason === 'removed') this.unwelcome.add(code);
      throw error;
    });
  }

  private arrive(room: GuestRoom, code: string, open: boolean): void {
    const host = room.lobby.players.find((p) => p.id === room.lobby.hostId)?.name ?? 'je vriend';
    room.onEnd = (reason) => {
      if (this.room !== room) return;
      if (reason === 'removed') this.unwelcome.add(code);
      this.goHome(reason);
      // De host ververst misschien alleen de pagina, of een van jullie had even geen internet.
      if (reason === 'host-gone' || reason === 'lost') this.travel.depart({ code, host, kind: 'lost', open });
    };
    if (room.keep && !this.network.own.isMine(code)) this.friends.add(code, host);
    this.moveTo(room, code);
    this.travel.remember({ code, host, open });
    this.ui.toast(`Je landt in de tuin van ${host}`);
  }

  private goHome(problem?: JoinProblem): void {
    this.travel.stop();
    this.search = null;
    this.wantsCompany = false;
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
    this.travel.remember({ code: invite, host: null, open: false });
    return invite;
  }

  private follow(code: string): void {
    if (code === this.visitCode) return;
    if (!this.room.isHost) this.goHome();
    this.travel.depart({ code, host: null, kind: 'invite', open: false });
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

  // --- Open tuinen en Snel spelen ---

  private async askGardens() {
    return askGardens(await this.caller.call(LIST_ADDRESS, ASK_TIMEOUT_MS));
  }

  /** Iedereen kan nu binnenkomen, met een code die alleen werkt zolang de tuin open staat. */
  private openGarden(): void {
    if (!(this.room instanceof HostRoom) || this.entrance) return;
    const { room } = this;
    const entrance = new Network(new OpenCode(), makePeer);
    this.entrance = entrance;
    let listed = false;
    entrance.onVisitor = (channel) => {
      if (this.entrance === entrance && !this.travel.trip) room.accept(channel, { keep: false, open: true });
      else refuse(channel, 'not-open');
    };
    entrance.onChange = () => {
      if (this.entrance !== entrance) return;
      if (entrance.status === 'online' && !listed) {
        listed = true;
        this.announcer.open(() => ({ ...room.status, code: entrance.code }));
      }
      this.refresh();
    };
    void entrance.start();
    this.refresh();
  }

  /** Er komt niemand meer bij. Wie er al is, mag blijven. */
  private closeGarden(): void {
    this.wantsCompany = false;
    if (!this.entrance) return;
    this.announcer.close();
    this.entrance.retire();
    this.closedEntrances.push(this.entrance);
    this.entrance = null;
    this.ui.toast('Je tuin is weer dicht. Alleen met je code of link kun je nog binnenkomen.');
    this.refresh();
  }

  private searchFor(search: object): Search {
    return {
      ask: async () => (await this.askGardens()).filter(({ code }) => !this.unwelcome.has(code)),
      visit: ({ code }) => this.visit(code, true, ASK_TIMEOUT_MS),
      ownCode: this.entrance?.code ?? null,
      // Komt er ondertussen iemand bij jou binnen, dan blijf je natuurlijk hier.
      wanted: () => this.search === search && this.isAlone,
    };
  }

  private get isAlone(): boolean {
    return this.room.isHost && !this.room.round && this.room.lobby.players.length === 1 && this.room.lobby.phase === 'garden';
  }

  private async quickPlay(): Promise<void> {
    if (this.search || !this.room.isHost) return;
    this.travel.stop();
    if (!this.isAlone) {
      // Wie al gezelschap heeft, laat zijn gasten niet in de steek.
      this.openGarden();
      this.ui.toast('Je tuin staat nu open, dus er kunnen spelers bij komen.');
      return;
    }
    const search = (this.search = {});
    this.refresh();
    const found = await findGarden(this.searchFor(search));
    if (this.search !== search) return found?.room.leave();
    this.search = null;
    if (found) return this.settle(found);
    this.wantsCompany = true;
    this.nextLook = performance.now() + LOOK_EVERY_MS;
    this.openGarden();
    this.ui.toast('Er is nu geen open tuin met plek. Daarom staat jouw tuin nu open: iedereen kan binnenkomen en ziet je naam.');
    this.refresh();
  }

  /** Twee mensen die tegelijk op Snel spelen tikten, staan allebei alleen. Zo komen ze toch bij elkaar. */
  private lookForCompany(now: number): void {
    if (!this.wantsCompany || now < this.nextLook || this.search || !this.entrance || !this.isAlone || this.ui.openPanel) return;
    this.nextLook = now + LOOK_EVERY_MS * (1 + Math.random() / 2);
    const search = {};
    this.search = search;
    void findCompany({ ...this.searchFor(search), ownCode: this.entrance.code }).then((found) => {
      if (this.search !== search) return found?.room.leave();
      this.search = null;
      if (found) this.settle(found);
    });
  }

  private settle({ room, garden }: Found): void {
    this.arrive(room, garden.code, true);
  }

  private moveTo(room: Room, visitCode: string | null = null): void {
    this.closeEntrances();
    this.room.leave();
    this.sounds.stopChildCall();
    this.room = room;
    this.emote = null;
    this.visitCode = visitCode;
    this.lastLobby = room.lobby;
    this.lastRound = null;
    if (room.round) return this.roundChanged();
    this.enterMap();
    this.refresh();
    this.gardenSounds.arrived(room.bodyId);
  }

  /** Je tuin houdt op te bestaan. Wie er nog is, krijgt daarna even de tijd voor een laatste bericht. */
  private closeEntrances(): void {
    this.wantsCompany = false;
    this.search = null;
    this.announcer.close();
    this.entrance?.retire();
    const old = [this.entrance, ...this.closedEntrances];
    this.entrance = null;
    this.closedEntrances = [];
    setTimeout(() => old.forEach((network) => network?.stop()), 1000);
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

  /** Wat er in het adres over het beeld staat, gaat voor de instelling. Wie zelf kiest, wil dat niet meer. */
  private reload(): void {
    const address = new URL(location.href);
    if (address.searchParams.has('beeld')) {
      address.searchParams.delete('beeld');
      history.replaceState(null, '', address);
    }
    location.reload();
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
      temporary: own.temporary, trip, friends: this.friendWatch.rows, gardens: this.gardenWatch.found,
      open: !this.entrance ? 'closed' : this.entrance.status === 'online' ? 'open' : 'opening', openCode: this.entrance?.code ?? null,
      searching: this.search !== null && !this.wantsCompany, settings: this.settings,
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
      modeBowls[mode].write([{ text: name, size: 0.3 }, { text: hint, size: 0.225 }]);
    }
    startBowl.write([{ text: 'Start', size: 0.38 }, { text: startBowlText(state.lobby), size: 0.225 }]);
  }
}
