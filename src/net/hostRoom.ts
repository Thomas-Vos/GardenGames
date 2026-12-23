import { roundMaps } from '../maps/rounds';
import type { GameMap } from '../maps/types';
import type { AnimalKind } from '../sim/animals';
import { FreeForAllRound } from '../sim/freeForAll';
import { HideRound } from '../sim/hide';
import { ImpostorRound } from '../sim/impostor';
import { Lobby, type LobbyState } from '../sim/lobby';
import type { GameMode, RoundGame, RoundInfo } from '../sim/modes';
import { PetrykRound } from '../sim/petryk';
import { STEP, type PigeonInput, type PigeonState } from '../sim/pigeon';
import { Visitors } from '../sim/visitors';
import { FINE, PROTOCOL_VERSION, packPigeon, parseClientMessage, type ClientMessage, type Condition, type HostMessage, type HostReason } from './protocol';
import { PoseBuffer, SILENCE_LIMIT, STEPS_PER_UPDATE, blendPose, toPose, type Channel, type Pose, type Room } from './room';

const HOST_ID = 0;
/** Meer dan een seconde aan wachtende invoer heeft geen zin. */
const MAX_QUEUE = 30;
/**
 * Elke stap van de host geeft een gast tegoed voor net iets meer dan één stap.
 * Zo kan een gast een hapering inhalen, maar nooit blijvend sneller lopen.
 */
const CREDIT_PER_STEP = 1.05;
const MAX_CREDIT = 10;

interface Guest {
  channel: Channel;
  queue: { seq: number; input: PigeonInput }[];
  ack: number;
  credit: number;
  lastHeard: number;
}

/** Je eigen tuin. Deze browser berekent alle duiven en beslist wie erin mag. */
export class HostRoom implements Room {
  readonly isHost = true;
  readonly selfId = HOST_ID;
  lobby: LobbyState;
  round: RoundInfo | null = null;

  private game: RoundGame | null = null;
  /** Wie bij Hide & seek de vorige keer zocht. */
  private lastSeeker: number | null = null;
  private sentVersion = -1;
  private readonly rules: Lobby;
  /** Iedereen in de lobbytuin, de host ook. */
  private readonly visitors: Visitors;
  private readonly guests = new Map<number, Guest>();
  private readonly waiting = new Map<Channel, number>();
  private readonly buffer = new PoseBuffer();
  private previous: PigeonState;
  private current: PigeonState;
  private nextId = HOST_ID + 1;
  private steps = 0;
  private now = 0;
  private open = true;

  constructor(private readonly garden: GameMap, name: string, animal?: AnimalKind) {
    this.rules = new Lobby(HOST_ID, name, animal);
    this.lobby = this.rules.state();
    this.visitors = new Visitors(garden);
    this.visitors.add(HOST_ID);
    this.previous = this.current = this.visitors.get(HOST_ID).state;
  }

  get map(): GameMap {
    return this.game?.map ?? this.garden;
  }

  get heading() {
    return this.current.yaw;
  }

  get stamina() {
    return this.current.stamina;
  }

  get bodyId(): number {
    return this.game?.bodyOf(HOST_ID)?.id ?? HOST_ID;
  }

  /** Iemand klopt aan. Die hoort pas bij de tuin na een geldig `join`-bericht. */
  accept(channel: Channel): void {
    if (!this.open) return refuse(channel, 'host-stopped');
    this.waiting.set(channel, this.now);
    channel.onClose = () => this.waiting.delete(channel);
    channel.onMessage = (data) => {
      const message = parseClientMessage(data);
      if (message?.type !== 'join') return;
      this.waiting.delete(channel);
      if (message.v !== PROTOCOL_VERSION) return refuse(channel, 'version');
      if (this.rules.isFull) return refuse(channel, 'full');
      if (this.rules.hasStarted) return refuse(channel, 'started');
      this.admit(channel, message.name, message.animal);
    };
  }

  step(input: PigeonInput, now: number): void {
    this.now = now;
    this.previous = this.current;
    const animals = this.game ?? this.visitors;
    animals.control(HOST_ID, input);

    for (const [id, guest] of [...this.guests]) {
      if (now - guest.lastHeard > SILENCE_LIMIT) {
        guest.channel.close();
        this.dismiss(id);
        continue;
      }
      guest.credit = Math.min(MAX_CREDIT, guest.credit + CREDIT_PER_STEP);
      while (guest.credit >= 1) {
        const next = guest.queue.shift();
        if (!next) break;
        guest.credit -= 1;
        animals.control(id, next.input);
        guest.ack = next.seq;
      }
    }
    for (const [channel, since] of [...this.waiting]) {
      if (now - since <= SILENCE_LIMIT) continue;
      this.waiting.delete(channel);
      channel.close();
    }

    if (this.game) {
      this.game.tick();
      this.current = this.game.bodyOf(HOST_ID)!.state;
      this.publishRound();
    } else {
      this.visitors.tick();
      this.current = this.visitors.get(HOST_ID).state;
    }
    // Geraakt of verplaatst: je staat meteen op je nieuwe plek, zonder erheen te schuiven.
    if (this.current.life !== this.previous.life) this.previous = this.current;
    if (this.rules.tick(STEP)) {
      this.publishLobby();
      if (this.rules.hasStarted && !this.game) this.startRound();
    }
    if (++this.steps % STEPS_PER_UPDATE === 0) this.publishPositions();
  }

  poses(now: number, alpha: number): Pose[] {
    const { bodyId } = this;
    const condition = this.game?.bodyOf(HOST_ID) ?? { ...FINE, attacks: this.visitors.get(HOST_ID).attacks };
    const self = blendPose(toPose(bodyId, this.previous, condition), toPose(bodyId, this.current, condition), alpha);
    self.pecks = this.current.pecks;
    return [self, ...this.buffer.sample(now)];
  }

  setReady(ready: boolean): void {
    this.rules.setReady(HOST_ID, ready);
    this.publishLobby();
  }

  setName(name: string): void {
    this.rules.rename(HOST_ID, name);
    this.publishLobby();
  }

  setAnimal(animal: AnimalKind): void {
    this.rules.setAnimal(HOST_ID, animal);
    this.publishLobby();
  }

  setMode(mode: GameMode): void {
    this.rules.setMode(mode);
    this.publishLobby();
  }

  backToGarden(): void {
    this.game = this.round = null;
    this.visitors.reset();
    this.previous = this.current = this.visitors.get(HOST_ID).state;
    this.buffer.clear();
    this.rules.reset();
    this.publishLobby();
    this.publishPositions();
  }

  leave(): void {
    this.open = false;
    for (const channel of [...this.waiting.keys(), ...[...this.guests.values()].map((g) => g.channel)]) {
      refuse(channel, 'host-stopped');
    }
    this.waiting.clear();
    this.guests.clear();
  }

  private admit(channel: Channel, name: string, animal: AnimalKind): void {
    const id = this.nextId++;
    const guest: Guest = { channel, queue: [], ack: 0, credit: 0, lastHeard: this.now };
    this.guests.set(id, guest);
    this.visitors.add(id);
    channel.onClose = () => this.dismiss(id);
    channel.onMessage = (data) => {
      const message = parseClientMessage(data);
      if (!message) return;
      guest.lastHeard = this.now;
      this.handle(id, guest, message);
    };
    this.rules.add(id, name, animal);
    send(channel, { type: 'welcome', id });
    this.publishLobby();
    this.publishPositions();
  }

  private handle(id: number, guest: Guest, message: ClientMessage): void {
    switch (message.type) {
      case 'input': {
        const newest = guest.queue.at(-1)?.seq ?? guest.ack;
        if (message.seq <= newest) return;
        guest.queue.push({ seq: message.seq, input: message.input });
        if (guest.queue.length > MAX_QUEUE) guest.ack = guest.queue.shift()!.seq;
        return;
      }
      case 'ready':
        this.rules.setReady(id, message.ready);
        return this.publishLobby();
      case 'name':
        this.rules.rename(id, message.name);
        return this.publishLobby();
      case 'animal':
        this.rules.setAnimal(id, message.animal);
        return this.publishLobby();
      case 'join':
        return;
    }
  }

  private dismiss(id: number): void {
    if (!this.guests.delete(id)) return;
    this.game?.leave(id);
    this.visitors.remove(id);
    this.rules.remove(id);
    this.publishLobby();
    this.publishRound();
    this.publishPositions();
  }

  private publishLobby(): void {
    this.lobby = this.rules.state();
    for (const { channel } of this.guests.values()) send(channel, { type: 'lobby', lobby: this.lobby });
  }

  private startRound(): void {
    const { mode, players } = this.lobby;
    this.game = this.createRound(mode, players);
    this.sentVersion = -1;
    this.previous = this.current = this.game.bodyOf(HOST_ID)!.state;
    this.buffer.clear();
    this.publishRound();
    this.publishPositions();
  }

  private createRound(mode: GameMode, players: LobbyState['players']): RoundGame {
    switch (mode) {
      case 'impostor': return new ImpostorRound(roundMaps.impostor, players.map(({ id }) => id));
      case 'petryk': return new PetrykRound(roundMaps.petryk, players);
      case 'ffa': return new FreeForAllRound(roundMaps.ffa, players);
      case 'hide': {
        const round = new HideRound(roundMaps.hide, players, this.lastSeeker);
        this.lastSeeker = round.seeker;
        return round;
      }
    }
  }

  /** Vertelt elke speler alleen wat die mag weten. */
  private publishRound(): void {
    if (!this.game || this.game.version === this.sentVersion) return;
    this.sentVersion = this.game.version;
    this.round = this.game.info(HOST_ID);
    for (const [id, { channel }] of this.guests) send(channel, { type: 'round', round: this.game.info(id) });
  }

  private publishPositions(): void {
    const { game } = this;
    const everyone: (Condition & { id: number; state: PigeonState })[] = game?.bodies
      ?? this.visitors.all.map(({ id, state, attacks }) => ({ ...FINE, id, state, attacks }));
    // Ook de host krijgt alleen te zien wat hij als speler mag weten.
    const own = game?.visibleTo?.(HOST_ID) ?? everyone;
    this.buffer.push(this.now, own.filter(({ id }) => id !== this.bodyId).map((animal) => toPose(animal.id, animal.state, animal)));
    const pigeons = everyone.map((animal) => packPigeon(animal.id, animal.state, animal));
    for (const [id, { channel, ack }] of this.guests) {
      const visible = game?.visibleTo?.(id).map((animal) => animal.id);
      send(channel, {
        type: 'positions', ack, stamina: game?.bodyOf(id)?.state.stamina ?? null,
        pigeons: visible ? pigeons.filter((pigeon) => visible.includes(pigeon.id)) : pigeons,
      });
    }
  }
}

function send(channel: Channel, message: HostMessage): void {
  channel.send(message);
}

export function refuse(channel: Channel, reason: HostReason): void {
  channel.onMessage = channel.onClose = null;
  send(channel, { type: 'error', reason });
  channel.close();
}

