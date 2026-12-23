import { roundMaps } from '../maps/rounds';
import type { GameMap } from '../maps/types';
import type { AnimalKind } from '../sim/animals';
import { FreeForAllRound } from '../sim/freeForAll';
import { HideRound } from '../sim/hide';
import { ImpostorRound } from '../sim/impostor';
import { Lobby, MAX_PLAYERS, type LobbyState } from '../sim/lobby';
import type { GameMode, RoundGame, RoundInfo } from '../sim/modes';
import { PetrykRound } from '../sim/petryk';
import { STEP, lookOf, type PigeonInput, type PigeonState } from '../sim/pigeon';
import { TagRound } from '../sim/tag';
import { Visitors } from '../sim/visitors';
import { Door, refuse, type JoinMessage } from './door';
import type { GardenStatus } from './gardenStatus';
import { FINE, PROTOCOL_VERSION, packPigeon, parseClientMessage, type ClientMessage, type Condition, type HostMessage } from './protocol';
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

/** Langs welke weg iemand binnenkomt. */
export interface Entrance {
  /** De gast mag de code waarmee hij kwam bewaren. */
  keep: boolean;
  /** Dit is de ingang voor iedereen, van een tuin die open staat. */
  open: boolean;
}

/** Zoveel keer achter elkaar mag een gast zijn naam, dier of klaar veranderen, en daarna nog zoveel per seconde. */
const MAX_CHANGES = 10;
const CHANGES_PER_SECOND = 2;

interface Guest {
  channel: Channel;
  /** Hiermee herkennen we iemand die opnieuw binnenkomt. Leeg als hij niets meestuurde. */
  key: string;
  queue: { seq: number; input: PigeonInput }[];
  ack: number;
  credit: number;
  changes: number;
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
  /** Wie eruit gezet is, komt er in deze tuin niet meer in. */
  private readonly removed = new Set<string>();
  private readonly door = new Door(() => this.status);
  private readonly buffer = new PoseBuffer();
  private previous: PigeonState;
  private current: PigeonState;
  private nextId = HOST_ID + 1;
  private steps = 0;
  /** Null tot de eerste stap: pas dan is bekend hoe laat het is. */
  private now: number | null = null;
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
    return lookOf(this.current);
  }

  get stamina() {
    return this.current.stamina;
  }

  get bodyId(): number {
    return this.game?.bodyOf(HOST_ID)?.id ?? HOST_ID;
  }

  /** Wat iemand hoort die alleen vraagt hoe het gaat. */
  get status(): GardenStatus {
    const { players, hostId, mode, phase } = this.lobby;
    return {
      v: PROTOCOL_VERSION, name: players.find(({ id }) => id === hostId)!.name, players: players.length, max: MAX_PLAYERS,
      mode, playing: phase === 'started', away: false,
    };
  }

  /**
   * Iemand klopt aan. Die hoort pas bij de tuin na een geldig `join`-bericht.
   */
  accept(channel: Channel, entrance: Entrance = { keep: true, open: false }): void {
    if (!this.open) return refuse(channel, 'host-stopped');
    this.door.knock(channel, (message) => this.enter(channel, message, entrance));
  }

  /** Zet iemand uit de tuin. Die kan niet zomaar terugkomen. */
  remove(id: number): void {
    const guest = this.guests.get(id);
    if (!guest) return;
    if (guest.key) this.removed.add(guest.key);
    refuse(guest.channel, 'removed');
    this.dismiss(id);
  }

  private enter(channel: Channel, message: JoinMessage, { keep, open }: Entrance): void {
    if (message.v !== PROTOCOL_VERSION) return refuse(channel, 'version');
    if (this.removed.has(message.key)) return refuse(channel, 'removed');
    if (message.open && !open) return refuse(channel, 'not-open');
    // Dezelfde speler komt terug na een haperende verbinding. De oude verbinding is dan dood of overbodig.
    for (const [id, guest] of [...this.guests]) {
      if (!message.key || guest.key !== message.key) continue;
      refuse(guest.channel, 'replaced');
      this.dismiss(id);
    }
    if (this.rules.isFull) return refuse(channel, 'full');
    this.admit(channel, message, keep);
  }

  step(input: PigeonInput, now: number): void {
    // Wie al vóór de eerste stap binnenkwam, heeft pas vanaf nu iets van zich laten horen.
    if (this.now === null) for (const guest of this.guests.values()) guest.lastHeard = now;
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
      guest.changes = Math.min(MAX_CHANGES, guest.changes + CHANGES_PER_SECOND * STEP);
      while (guest.credit >= 1) {
        const next = guest.queue.shift();
        if (!next) break;
        guest.credit -= 1;
        animals.control(id, next.input);
        guest.ack = next.seq;
      }
    }
    this.door.tick(now);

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
    self.emotes = this.current.emotes;
    self.emote = self.dead ? 0 : this.current.emote;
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

  leave(closing = false): void {
    const reason = closing ? 'host-gone' : 'host-stopped';
    this.open = false;
    this.door.close(reason);
    for (const { channel } of this.guests.values()) refuse(channel, reason);
    this.guests.clear();
  }

  private admit(channel: Channel, { name, animal, key }: JoinMessage, keep: boolean): void {
    const id = this.nextId++;
    const guest: Guest = { channel, key, queue: [], ack: 0, credit: 0, changes: MAX_CHANGES, lastHeard: this.now ?? 0 };
    this.guests.set(id, guest);
    this.visitors.add(id);
    channel.onClose = () => this.dismiss(id);
    channel.onMessage = (data) => {
      const message = parseClientMessage(data);
      if (!message) return;
      guest.lastHeard = this.now ?? 0;
      this.handle(id, guest, message);
    };
    this.rules.add(id, name, animal);
    send(channel, { type: 'welcome', id, keep });
    this.publishLobby();
    // Tijdens een ronde kijkt een nieuwe gast alleen mee.
    if (this.game) send(channel, { type: 'round', round: this.game.info(id) });
    this.publishPositions();
  }

  private handle(id: number, guest: Guest, message: ClientMessage): void {
    // Elke verandering gaat naar iedereen. Zo kan één gast de tuin niet overspoelen.
    if (message.type !== 'input' && --guest.changes < 0) return void (guest.changes = 0);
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
      case 'ask':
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
      case 'tag': return new TagRound(roundMaps.tag, players);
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
    this.buffer.push(this.now ?? 0, own.filter(({ id }) => id !== this.bodyId).map((animal) => toPose(animal.id, animal.state, animal)));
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

