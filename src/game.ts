import { Sounds } from './audio/sounds';
import { Controls } from './input/controls';
import type { GameMap, InteractableId } from './maps/types';
import { isControlling } from './net/room';
import { parseCode } from './net/code';
import { GuestRoom, JoinError, type JoinProblem } from './net/guestRoom';
import { HostRoom, refuse } from './net/hostRoom';
import { Network } from './net/network';
import type { Pose, Room } from './net/room';
import { strideScale } from './render/animals/animal';
import { animalPortraits } from './render/portraits';
import { SceneView } from './render/scene';
import { loadSettings, saveSettings, type Settings } from './settings';
import { DEFAULT_ANIMAL, isBird, type AnimalKind } from './sim/animals';
import { nearestInteractable } from './sim/interact';
import { cleanName, type LobbyState } from './sim/lobby';
import { modeName, type GameMode, type RoundInfo } from './sim/modes';
import { CHILD_POINTS, type PetrykInfo } from './sim/petryk';
import { STEP, groundHeight, wrapAngle } from './sim/pigeon';
import { startTicker } from './ticker';
import { problems } from './ui/messages';
import { Ui, startBowlText, type Label, type UiState } from './ui/ui';

const STEP_MS = STEP * 1000;
/** Zoveel meter per pootstap, voor het geluid. */
const STRIDE = 0.28;
/** Zoveel stappen onthoudt het spel een sprong die je net vóór het landen indrukt. */
const JUMP_MEMORY = 4;
/** Verder weg dan dit hoor je andere dieren in een ronde niet. */
const HEARING = 4.5;

/** Verbindt de tuin, de besturing, het netwerk en de menu's met elkaar. */
export class Game {
  private readonly controls: Controls;
  private readonly view: SceneView;
  private readonly sounds = new Sounds();
  private readonly network = new Network();
  private readonly ui: Ui;
  private readonly settings: Settings;
  private room: Room;
  private lastLobby: LobbyState;
  private lastRound: RoundInfo | null = null;
  /** Het dier dat je volgt als je eruit ligt. */
  private watching: number | null = null;
  /** De code waarmee je op bezoek bent. Zo kun jij ook vrienden uitnodigen. */
  private visitCode: string | null = null;
  private joining = false;
  private peck = false;
  private jumpMemory = 0;
  private simulated = performance.now();
  private lastFrame = performance.now();
  private walked = 0;
  private lastPose: Pose | null = null;
  private readonly otherPecks = new Map<number, number>();
  private readonly otherAttacks = new Map<number, number>();
  private readonly angry = new Set<number>();
  private readonly flying = new Map<number, boolean>();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly garden: GameMap) {
    const { settings, isNew } = loadSettings();
    this.settings = settings;
    this.view = new SceneView(canvas, garden);
    this.controls = new Controls(canvas);
    this.controls.look.face(garden.spawn.yaw);
    this.room = new HostRoom(garden, settings.name, settings.animal);
    this.lastLobby = this.room.lobby;

    this.ui = new Ui(uiRoot, this.uiState(), {
      join: (code) => this.join(code),
      leaveGarden: () => this.goHome(),
      toggleReady: () => this.toggleReady(),
      backToGarden: () => this.room.backToGarden(),
      chooseMode: (mode) => this.chooseMode(mode),
      changeSettings: (change) => this.changeSettings(change),
      animalPortraits,
      panelChanged: (open) => {
        this.controls.setActive(!open);
        if (!open) this.controls.lock();
      },
    });

    this.controls.onPeck = () => this.usePeck();
    this.controls.onJump = () => (this.jumpMemory = JUMP_MEMORY);
    this.controls.onSwitchShoulder = () => this.changeSettings({ shoulder: this.settings.shoulder === 'left' ? 'right' : 'left' });
    this.controls.onMenu = () => this.ui.open('menu');
    this.controls.onUnlock = () => {
      if (!this.ui.openPanel && document.hasFocus()) this.ui.open('menu');
    };
    this.network.onVisitor = (channel) => {
      if (this.room instanceof HostRoom) this.room.accept(channel);
      else refuse(channel, 'host-away');
    };
    this.network.onChange = () => this.refresh();

    this.applySettings();
    this.refresh();
    if (isNew) this.ui.open('welcome');
  }

  start(): void {
    // Vóór het netwerk aanmelden: eerst afscheid nemen, dan pas de lijn sluiten.
    window.addEventListener('pagehide', () => this.room.leave());
    this.network.start();
    startTicker(STEP_MS, () => this.tick());
    const loop = (now: number) => {
      this.frame(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // --- Vaste stappen ---

  private tick(): void {
    const now = performance.now();
    // Na een lange pauze, zoals een dichtgeklapte laptop, niet alles inhalen.
    if (now - this.simulated > 500) this.simulated = now - 500;
    while (now - this.simulated >= STEP_MS) {
      this.simulated += STEP_MS;
      const input = { ...this.controls.movement(), yaw: this.controls.look.heading, peck: this.peck, jump: this.jumpMemory > 0 };
      this.peck = false;
      this.jumpMemory = Math.max(0, this.jumpMemory - 1);
      this.room.step(input, this.simulated / 1000);
    }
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
        this.sounds.coo();
      } else if (old.animal !== player.animal) {
        this.sounds.transform();
      } else if (old.ready !== player.ready && after.phase !== 'started' && before.phase !== 'started') {
        this.sounds.ready(player.ready);
      }
    }
    for (const player of before.players) {
      if (!after.players.some((p) => p.id === player.id)) this.ui.toast(`${player.name} is weggevlogen`);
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
      if (after.phase === 'shed') this.ui.close();
      if (after.phase === 'leaving') this.sounds.door();
      if (after.phase === 'playing') {
        const self = this.selfPose();
        if (self) this.controls.look.face(self.yaw);
        this.sounds.start();
        const alone = this.room.lobby.players.length === 1;
        const goal = after.mode === 'petryk' ? 'Pak het slablaadje!' : alone ? 'Stoppen doe je met Esc.' : 'Doe de andere dieren na!';
        this.ui.toast(`${alone ? 'Oefenronde: jij' : 'Jij'} bestuurt nu je dier. ${goal}`);
      }
    }
    this.petrykChanged(before?.mode === 'petryk' ? before : null, after?.mode === 'petryk' ? after : null);
    const outBefore = before?.mode === 'impostor' ? before.out : [];
    for (const player of after?.mode === 'impostor' ? after.out : []) {
      if (outBefore.includes(player)) continue;
      const name = this.lastLobby.players.find((p) => p.id === player)?.name;
      if (player === selfId) this.ui.toast(after?.phase === 'over' ? 'Je ligt eruit.' : 'Je ligt eruit. Je kijkt nu mee; klik om een ander dier te volgen.');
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

  private childDistance(): number {
    const child = this.room.map.petryk?.child;
    const self = this.lastPose;
    return child && self ? Math.hypot(child.x - self.x, child.z - self.z) : 0;
  }

  private nameOf(player: number): string {
    return this.room.lobby.players.find((p) => p.id === player)?.name ?? 'Iemand';
  }

  /** Een andere tuin: alles wat bij de vorige hoorde telt niet meer. */
  private enterMap(): void {
    const { map } = this.room;
    this.watching = null;
    this.lastPose = null;
    this.otherPecks.clear();
    this.otherAttacks.clear();
    this.angry.clear();
    this.flying.clear();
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
    const self = poses.find((pose) => pose.id === (this.watching ?? this.room.bodyId));
    if (!self) return;

    this.view.updateAnimals(poses.map((pose) => ({ ...pose, kind: this.kindOf(pose.id) })), dt);
    const { look } = this.controls;
    const { round, selfId } = this.room;
    // Zolang je dier vanzelf loopt, kijkt de camera met hem mee.
    if (round?.phase === 'shed' || round?.phase === 'leaving') look.face(look.heading + wrapAngle(self.yaw - look.heading) * Math.min(1, dt * 4));
    look.update(dt);
    this.view.updateCamera(self.x, self.y, self.z, look.cameraYaw, look.cameraPitch, this.settings.shoulder === 'left' ? -1 : 1, dt);
    this.view.updateFieldOfView(self.speed, dt);
    this.view.render(dt);

    this.ui.updateLabels(this.labels(self));
    if (round?.mode === 'petryk') this.guidePetryk(round, self, poses);

    this.ui.setPrompt(this.nearby(self));
    this.ui.setHint(!this.controls.locked && !this.ui.openPanel && round?.phase !== 'shed');
    this.ui.setSlow(isControlling(round, selfId) && self.slow);
    this.playMovement(self, poses);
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
    const { cameraYaw } = this.controls.look;
    const toward = (spot: { x: number; z: number } | null | undefined) =>
      spot ? wrapAngle(cameraYaw - Math.atan2(self.x - spot.x, self.z - spot.z)) : null;
    const carrier = holder === this.room.selfId ? null : poses.find((pose) => pose.carries);
    this.ui.pointPetryk({ leaf: toward(leaf ?? carrier), child: toward(callLeft > 0 ? this.room.map.petryk?.child : null) });
    if (callLeft > 0) this.sounds.setChildDistance(this.childDistance());
  }

  private playMovement(self: Pose, poses: Pose[]): void {
    const near = (pose: Pose) => !this.room.round || Math.hypot(pose.x - self.x, pose.z - self.z) < HEARING;
    if (this.lastPose?.id === self.id) {
      if (!this.isFlying(self)) this.walked += Math.min(0.1, Math.hypot(self.x - this.lastPose.x, self.z - this.lastPose.z));
      if (this.walked > STRIDE * strideScale(self.speed)) {
        this.walked = 0;
        this.sounds.step();
      }
    }
    this.lastPose = self;
    for (const pose of poses) {
      const { id, pecks, attacks, angry } = pose;
      const audible = near(pose);
      if (attacks > (this.otherAttacks.get(id) ?? attacks) && audible) this.sounds.hit();
      this.otherAttacks.set(id, attacks);
      if (angry && !this.angry.has(id)) {
        this.angry.add(id);
        if (audible) this.sounds.angry();
      } else if (!angry) this.angry.delete(id);
      const flying = this.isFlying(pose);
      const wasFlying = this.flying.get(id) ?? flying;
      if (audible && flying && !wasFlying && isBird(this.kindOf(id))) this.sounds.flap();
      if (audible && !flying && wasFlying) this.sounds.land();
      this.flying.set(id, flying);
      if (audible && pecks > (this.otherPecks.get(id) ?? pecks)) this.sounds.peck();
      this.otherPecks.set(id, pecks);
    }
  }

  private kindOf(id: number): AnimalKind {
    const { round, lobby } = this.room;
    if (round) return round.animals.find((animal) => animal.id === id)?.kind ?? DEFAULT_ANIMAL;
    return lobby.players.find((p) => p.id === id)?.animal ?? DEFAULT_ANIMAL;
  }

  private isFlying(pose: Pose): boolean {
    return pose.y - groundHeight(pose.x, pose.z, pose.y, this.room.map) > 0.03;
  }

  // --- Acties van de speler ---

  private nearby(self: Pose): InteractableId | null {
    return nearestInteractable(this.room.map, self.x, self.z)?.id ?? null;
  }

  private usePeck(): void {
    const { round, selfId } = this.room;
    if (round && round.phase !== 'shed' && round.phase !== 'leaving' && !isControlling(round, selfId)) return this.watchNext();
    this.peck = true;
    const self = this.selfPose();
    const near = self ? this.nearby(self) : null;
    if (near === 'start') this.toggleReady();
    else if (near) this.ui.open(near);
  }

  /** Wie eruit ligt, kijkt steeds met een ander levend dier mee. */
  private watchNext(): void {
    const alive = this.room.poses(performance.now() / 1000, 1).filter((pose) => !pose.dead).map(({ id }) => id).sort((a, b) => a - b);
    this.watching = alive.find((id) => id > (this.watching ?? -1)) ?? alive[0] ?? null;
  }

  private chooseMode(mode: GameMode): void {
    this.room.setMode(mode);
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
      const channel = await this.network.connect(code);
      const room = await GuestRoom.join(channel, this.garden, this.settings.name, this.settings.animal);
      room.onEnd = (reason) => {
        if (this.room === room) this.goHome(reason);
      };
      this.moveTo(room, code);
      this.ui.close();
      const host = room.lobby.players.find((p) => p.id === room.lobby.hostId);
      this.ui.toast(`Je landt in de tuin van ${host?.name ?? 'je vriend'}`);
      return null;
    } catch (error) {
      if (error instanceof JoinError) return problems[error.reason];
      console.error(error);
      return problems.failed;
    } finally {
      this.joining = false;
    }
  }

  private goHome(problem?: JoinProblem): void {
    this.moveTo(new HostRoom(this.garden, this.settings.name, this.settings.animal));
    if (problem) this.ui.toast(problems[problem], true);
    this.ui.close();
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
    this.sounds.coo();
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
    const { status } = this.network;
    const ownCode = status === 'online' ? this.network.code : null;
    const code = isHost ? ownCode : this.visitCode;
    return { lobby, selfId, isHost, round, code, status, settings: this.settings };
  }

  private refresh(): void {
    const state = this.uiState();
    this.ui.update(state);
    const { sign, modeBowl, startBowl } = this.view.garden;
    const host = state.lobby.players.find((p) => p.id === state.lobby.hostId)?.name ?? '';
    sign.write(
      [
        { text: 'KAMERCODE', size: 0.13 },
        { text: state.code ?? '…', size: 0.36 },
        ...(state.isHost ? [] : [{ text: `Tuin van ${host}`, size: 0.11 }]),
      ],
    );
    modeBowl.write([{ text: 'Gamemode', size: 0.24 }, { text: modeName(state.lobby.mode), size: 0.16 }]);
    startBowl.write([{ text: 'Start', size: 0.3 }, { text: startBowlText(state.lobby), size: 0.15 }]);
  }
}
