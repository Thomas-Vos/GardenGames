import { roundMaps } from '../maps/rounds';
import type { GameMap } from '../maps/types';
import { DEFAULT_ANIMAL, type AnimalKind } from '../sim/animals';
import type { LobbyState } from '../sim/lobby';
import type { RoundInfo } from '../sim/modes';
import { lookOf, stepPigeon, type PigeonInput, type PigeonState } from '../sim/pigeon';
import type { Stamina } from '../sim/stamina';
import { PROTOCOL_VERSION, parseHostMessage, type ClientMessage, type HostReason, type PigeonEntry } from './protocol';
import { PoseBuffer, SILENCE_LIMIT, blendPose, isControlling, isSpectator, toPose, type Channel, type Pose, type Room } from './room';

/** Waarom meedoen niet lukte of waarom je de tuin uit bent. */
export type JoinProblem = HostReason | 'bad-code' | 'own-code' | 'not-found' | 'offline' | 'failed' | 'lost';

export class JoinError extends Error {
  constructor(readonly reason: JoinProblem) {
    super(reason);
  }
}

const WELCOME_TIMEOUT_MS = 8000;
const MAX_PENDING = 90;
/** Bij een groter verschil dan dit springt je duif, daaronder schuift hij rustig bij. */
const SNAP_DISTANCE = 1.2;

/**
 * De tuin van een ander. Je eigen duif loopt meteen, zonder op de host te
 * wachten. Zodra de host antwoordt, rekenen we vanaf zijn positie opnieuw.
 */
export class GuestRoom implements Room {
  readonly isHost = false;
  /** Wordt één keer aangeroepen als de tuin wegvalt. */
  onEnd: (reason: JoinProblem) => void = () => {};

  private readonly buffer = new PoseBuffer();
  /** Na een wissel van map of besturing geldt eerst de plek die de host geeft. */
  private placed = true;
  private pending: { seq: number; input: PigeonInput }[] = [];
  private seq = 0;
  private previous: PigeonState;
  private current: PigeonState;
  private offsetX = 0;
  private offsetZ = 0;
  private offsetY = 0;
  private now: number | null = null;
  private heard = true;
  private lastHeard = 0;
  private ended = false;

  private constructor(
    private readonly channel: Channel,
    private readonly garden: GameMap,
    readonly selfId: number,
    public lobby: LobbyState,
    /** Of je de code van deze tuin mag bewaren om later terug te komen. */
    readonly keep: boolean,
    /** De ronde die al bezig was toen je binnenkwam. */
    public round: RoundInfo | null,
    start: PigeonEntry,
  ) {
    this.previous = this.current = toState(start, null);
    channel.onMessage = (data) => this.receive(data);
    channel.onClose = () => this.end('host-gone');
  }

  get map(): GameMap {
    return this.round ? roundMaps[this.round.mode] : this.garden;
  }

  get heading() {
    return lookOf(this.current);
  }

  get stamina() {
    return this.current.stamina;
  }

  get bodyId(): number {
    return this.round?.bodyId ?? this.selfId;
  }

  private get predicts(): boolean {
    return this.placed && isControlling(this.round, this.selfId);
  }

  /** Vraagt of je erin mag en wacht op de eerste gegevens van de host. */
  static join(channel: Channel, map: GameMap, name: string, animal: AnimalKind = DEFAULT_ANIMAL, key = '', open = false): Promise<GuestRoom> {
    return new Promise((resolve, reject) => {
      let id: number | null = null;
      let keep = false;
      let lobby: LobbyState | null = null;
      let round: RoundInfo | null = null;
      const fail = (reason: JoinProblem) => {
        clearTimeout(timer);
        channel.onMessage = channel.onClose = null;
        channel.close();
        reject(new JoinError(reason));
      };
      const timer = setTimeout(() => fail('failed'), WELCOME_TIMEOUT_MS);
      channel.onClose = () => fail('failed');
      channel.onMessage = (data) => {
        const message = parseHostMessage(data);
        if (message?.type === 'error') return fail(message.reason);
        if (message?.type === 'welcome') ({ id, keep } = message);
        if (message?.type === 'lobby') lobby = message.lobby;
        if (message?.type === 'round') round = message.round;
        if (message?.type === 'positions' && id !== null && lobby) {
          // Kijk je alleen mee, dan heb je nog geen eigen plek. Neem die van een ander tot je er een krijgt.
          const self = isSpectator(round) ? message.pigeons[0] : message.pigeons.find((p) => p.id === id);
          if (!self) return;
          clearTimeout(timer);
          resolve(new GuestRoom(channel, map, id, lobby, keep, round, self));
        }
      };
      send(channel, { type: 'join', v: PROTOCOL_VERSION, name, animal, key, open });
    });
  }

  step(input: PigeonInput, now: number): void {
    if (this.ended) return;
    this.now = now;
    if (this.heard) {
      this.heard = false;
      this.lastHeard = now;
    } else if (now - this.lastHeard > SILENCE_LIMIT) {
      this.channel.close();
      return this.end('lost');
    }

    const entry = { seq: ++this.seq, input };
    this.pending.push(entry);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    this.previous = this.current;
    if (this.predicts) this.current = stepPigeon(this.current, input, this.map);
    this.offsetX *= 0.8;
    this.offsetZ *= 0.8;
    this.offsetY *= 0.8;
    send(this.channel, { type: 'input', ...entry });
  }

  poses(now: number, alpha: number): Pose[] {
    const others = this.buffer.sample(now);
    if (!this.predicts) return others;
    const { bodyId } = this;
    const latest = others.find((pose) => pose.id === bodyId);
    const self = blendPose(toPose(bodyId, this.previous, latest), toPose(bodyId, this.current, latest), alpha);
    self.x += this.offsetX;
    self.z += this.offsetZ;
    self.y = Math.max(this.map.terrain(self.x, self.z), self.y + this.offsetY);
    self.pecks = this.current.pecks;
    self.emotes = this.current.emotes;
    self.emote = self.dead ? 0 : this.current.emote;
    return [self, ...others.filter((pose) => pose.id !== bodyId)];
  }

  setReady(ready: boolean): void {
    send(this.channel, { type: 'ready', ready });
  }

  setName(name: string): void {
    send(this.channel, { type: 'name', name });
  }

  setAnimal(animal: AnimalKind): void {
    send(this.channel, { type: 'animal', animal });
  }

  setMode(): void {}

  backToGarden(): void {}

  leave(): void {
    this.ended = true;
    this.channel.close();
  }

  private receive(data: unknown): void {
    const message = parseHostMessage(data);
    if (!message || this.ended) return;
    this.heard = true;
    if (message.type === 'lobby') {
      this.lobby = message.lobby;
      if (this.round && message.lobby.phase !== 'started') this.changeRound(null);
    }
    if (message.type === 'round') this.changeRound(message.round);
    if (message.type === 'positions') this.reconcile(message.ack, message.stamina, message.pigeons);
    if (message.type === 'error') {
      this.channel.close();
      this.end(message.reason);
    }
  }

  private changeRound(round: RoundInfo | null): void {
    const before = this.round;
    this.round = round;
    if (!before !== !round) this.buffer.clear();
    if (!before !== !round || (!isControlling(before, this.selfId) && isControlling(round, this.selfId))) this.placed = false;
  }

  private reconcile(ack: number, stamina: Stamina | null, pigeons: PigeonEntry[]): void {
    if (this.now !== null) this.buffer.push(this.now, pigeons.map((p) => toPose(p.id, p, p)));
    const self = pigeons.find((p) => p.id === this.bodyId);
    if (!self) return;

    this.pending = this.pending.filter((entry) => entry.seq > ack);
    let state = toState(self, stamina);
    if (!this.predicts) {
      this.previous = this.current = state;
      this.offsetX = this.offsetZ = this.offsetY = 0;
      if (this.placed || !isControlling(this.round, this.selfId)) return;
      // Vanaf hier loopt je dier weer meteen. Het schuift bij vanaf waar je het net nog zag.
      this.placed = true;
      const seen = this.now === null ? undefined : this.buffer.sample(this.now).find((pose) => pose.id === this.bodyId);
      if (!seen) return;
      this.offsetX = seen.x - state.x;
      this.offsetZ = seen.z - state.z;
      this.offsetY = seen.y - state.y;
      return;
    }
    for (const { input } of this.pending) state = stepPigeon(state, input, this.map);
    if (state.life !== this.current.life) {
      // Geraakt: je staat meteen op je nieuwe plek, zonder erheen te schuiven.
      this.previous = this.current = state;
      this.offsetX = this.offsetZ = this.offsetY = 0;
      return;
    }

    const shiftX = state.x - this.current.x;
    const shiftZ = state.z - this.current.z;
    const shiftY = state.y - this.current.y;
    this.previous = {
      ...this.previous,
      x: this.previous.x + shiftX,
      z: this.previous.z + shiftZ,
      y: this.previous.y + shiftY,
    };
    this.current = state;
    this.offsetX -= shiftX;
    this.offsetZ -= shiftZ;
    this.offsetY -= shiftY;
    if (Math.hypot(this.offsetX, this.offsetZ) > SNAP_DISTANCE) this.offsetX = this.offsetZ = this.offsetY = 0;
  }

  private end(reason: JoinProblem): void {
    if (this.ended) return;
    this.ended = true;
    this.channel.onMessage = this.channel.onClose = null;
    this.onEnd(reason);
  }
}

function send(channel: Channel, message: ClientMessage): void {
  channel.send(message);
}

function toState({ id: _id, attacks: _attacks, angry: _angry, dead: _dead, ...state }: PigeonEntry, stamina: Stamina | null): PigeonState {
  return { ...state, stamina };
}
