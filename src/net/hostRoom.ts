import type { GameMap } from '../maps/types';
import type { AnimalKind } from '../sim/animals';
import { Lobby, type LobbyState } from '../sim/lobby';
import { STEP, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState } from '../sim/pigeon';
import { PROTOCOL_VERSION, packPigeon, parseClientMessage, type ClientMessage, type HostMessage, type HostReason } from './protocol';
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
  state: PigeonState;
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

  private readonly rules: Lobby;
  private readonly guests = new Map<number, Guest>();
  private readonly waiting = new Map<Channel, number>();
  private readonly buffer = new PoseBuffer();
  private previous: PigeonState;
  private current: PigeonState;
  private nextId = HOST_ID + 1;
  private steps = 0;
  private now = 0;
  private open = true;

  constructor(private readonly map: GameMap, name: string, animal?: AnimalKind) {
    this.rules = new Lobby(HOST_ID, name, animal);
    this.lobby = this.rules.state();
    this.previous = this.current = spawnPigeon(map, HOST_ID);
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
    this.current = stepPigeon(this.current, input, this.map);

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
        guest.state = stepPigeon(guest.state, next.input, this.map);
        guest.ack = next.seq;
      }
    }
    for (const [channel, since] of [...this.waiting]) {
      if (now - since <= SILENCE_LIMIT) continue;
      this.waiting.delete(channel);
      channel.close();
    }

    if (this.rules.tick(STEP)) this.publishLobby();
    if (++this.steps % STEPS_PER_UPDATE === 0) this.publishPositions();
  }

  poses(now: number, alpha: number): Pose[] {
    const self = blendPose(toPose(HOST_ID, this.previous), toPose(HOST_ID, this.current), alpha);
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

  /** Na het testscherm: iedereen terug naar de tuin. */
  backToGarden(): void {
    this.rules.reset();
    this.publishLobby();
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
    const guest: Guest = { channel, state: spawnPigeon(this.map, id), queue: [], ack: 0, credit: 0, lastHeard: this.now };
    this.guests.set(id, guest);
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
    this.rules.remove(id);
    this.publishLobby();
    this.publishPositions();
  }

  private publishLobby(): void {
    this.lobby = this.rules.state();
    for (const { channel } of this.guests.values()) send(channel, { type: 'lobby', lobby: this.lobby });
  }

  private publishPositions(): void {
    const guests = [...this.guests];
    this.buffer.push(this.now, guests.map(([id, guest]) => toPose(id, guest.state)));
    if (guests.length === 0) return;
    const pigeons = [packPigeon(HOST_ID, this.current), ...guests.map(([id, guest]) => packPigeon(id, guest.state))];
    for (const [, guest] of guests) send(guest.channel, { type: 'positions', ack: guest.ack, pigeons });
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

