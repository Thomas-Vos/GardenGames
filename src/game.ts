import { Sounds } from './audio/sounds';
import { Controls } from './input/controls';
import type { GameMap, InteractableId } from './maps/types';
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
import { STEP, groundHeight } from './sim/pigeon';
import { startTicker } from './ticker';
import { problems } from './ui/messages';
import { Ui, startBowlText, type UiState } from './ui/ui';

const STEP_MS = STEP * 1000;
/** Zoveel meter per pootstap, voor het geluid. */
const STRIDE = 0.28;
/** Zoveel stappen onthoudt het spel een sprong die je net vóór het landen indrukt. */
const JUMP_MEMORY = 4;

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
  private readonly flying = new Map<number, boolean>();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly map: GameMap) {
    const { settings, isNew } = loadSettings();
    this.settings = settings;
    this.view = new SceneView(canvas, map);
    this.controls = new Controls(canvas);
    this.controls.look.face(map.spawn.yaw);
    this.room = new HostRoom(map, settings.name, settings.animal);
    this.lastLobby = this.room.lobby;

    this.ui = new Ui(uiRoot, this.uiState(), {
      join: (code) => this.join(code),
      leaveGarden: () => this.goHome(),
      toggleReady: () => this.toggleReady(),
      backToGarden: () => this.room instanceof HostRoom && this.room.backToGarden(),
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
    if (after.phase === 'countdown' && after.countdown !== before.countdown) this.sounds.tick();
    if (after.phase === 'started' && before.phase !== 'started') {
      this.sounds.start();
      this.ui.open('started');
    }
    this.refresh();
    if (after.phase !== 'started' && this.ui.openPanel === 'started') this.ui.close();
  }

  // --- Beeld ---

  private frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const clock = performance.now();
    const alpha = Math.min(1, Math.max(0, (clock - this.simulated) / STEP_MS));
    const poses = this.room.poses(clock / 1000, alpha);
    const self = poses.find((pose) => pose.id === this.room.selfId);
    if (!self) return;

    this.view.updateAnimals(poses.map((pose) => ({ ...pose, kind: this.kindOf(pose.id) })), dt);
    const { look } = this.controls;
    look.update(dt);
    this.view.updateCamera(self.x, self.y, self.z, look.cameraYaw, look.cameraPitch, this.settings.shoulder === 'left' ? -1 : 1, dt);
    this.view.updateFieldOfView(self.speed, dt);
    this.view.render(dt);

    const labels = new Map<number, { x: number; y: number }>();
    for (const { id } of poses) {
      const point = id === self.id ? null : this.view.labelPoint(id);
      if (point) labels.set(id, point);
    }
    this.ui.updateLabels(labels);

    this.ui.setPrompt(this.nearby(self));
    this.ui.setHint(!this.controls.locked && !this.ui.openPanel);
    this.playMovement(self, poses);
  }

  private playMovement(self: Pose, poses: Pose[]): void {
    if (this.lastPose?.id === self.id) {
      if (!this.isFlying(self)) this.walked += Math.min(0.1, Math.hypot(self.x - this.lastPose.x, self.z - this.lastPose.z));
      if (this.walked > STRIDE * strideScale(self.speed)) {
        this.walked = 0;
        this.sounds.step();
      }
    }
    this.lastPose = self;
    for (const pose of poses) {
      const { id, pecks } = pose;
      const flying = this.isFlying(pose);
      const wasFlying = this.flying.get(id) ?? flying;
      if (flying && !wasFlying && isBird(this.kindOf(id))) this.sounds.flap();
      if (!flying && wasFlying) this.sounds.land();
      this.flying.set(id, flying);
      if (pecks > (this.otherPecks.get(id) ?? pecks)) this.sounds.peck();
      this.otherPecks.set(id, pecks);
    }
  }

  private kindOf(id: number): AnimalKind {
    return this.room.lobby.players.find((p) => p.id === id)?.animal ?? DEFAULT_ANIMAL;
  }

  private isFlying(pose: Pose): boolean {
    return pose.y - groundHeight(pose.x, pose.z, pose.y, this.map) > 0.03;
  }

  // --- Acties van de speler ---

  private nearby(self: Pose): InteractableId | null {
    return nearestInteractable(this.map, self.x, self.z)?.id ?? null;
  }

  private usePeck(): void {
    this.peck = true;
    const self = this.room.poses(performance.now() / 1000, 1).find((pose) => pose.id === this.room.selfId);
    const near = self ? this.nearby(self) : null;
    if (near === 'start') this.toggleReady();
    else if (near) this.ui.open(near);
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
      const room = await GuestRoom.join(channel, this.map, this.settings.name, this.settings.animal);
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
    this.moveTo(new HostRoom(this.map, this.settings.name, this.settings.animal));
    if (problem) this.ui.toast(problems[problem], true);
    this.ui.close();
  }

  private moveTo(room: Room, visitCode: string | null = null): void {
    this.room.leave();
    this.room = room;
    this.visitCode = visitCode;
    this.lastLobby = room.lobby;
    this.otherPecks.clear();
    this.flying.clear();
    this.controls.look.face(this.map.spawn.yaw);
    this.view.clearAnimals();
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
    const { lobby, selfId, isHost } = this.room;
    const { status } = this.network;
    const ownCode = status === 'online' ? this.network.code : null;
    const code = isHost ? ownCode : this.visitCode;
    return { lobby, selfId, isHost, code, status, settings: this.settings };
  }

  private refresh(): void {
    const state = this.uiState();
    this.ui.update(state);
    const { sign, startBowl } = this.view.garden;
    const host = state.lobby.players.find((p) => p.id === state.lobby.hostId)?.name ?? '';
    sign.write(
      [
        { text: 'KAMERCODE', size: 0.13 },
        { text: state.code ?? '…', size: 0.36 },
        ...(state.isHost ? [] : [{ text: `Tuin van ${host}`, size: 0.11 }]),
      ],
    );
    startBowl.write([{ text: 'Start', size: 0.3 }, { text: startBowlText(state.lobby), size: 0.15 }]);
  }
}
