import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garden } from '../src/maps/garden';
import { createCode, parseCode } from '../src/net/code';
import { GuestRoom, JoinError } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { PROTOCOL_VERSION, parseClientMessage, parseHostMessage } from '../src/net/protocol';
import { SILENCE_LIMIT, type Channel } from '../src/net/room';
import { orchardLayout } from '../src/maps/orchard';
import type { ImpostorInfo } from '../src/sim/impostor';
import { MAX_PLAYERS } from '../src/sim/lobby';
import type { PetrykInfo } from '../src/sim/petryk';
import { CARRY_PACE, JUMP_HEIGHT, NO_INPUT, RUN_SPEED, STEP, WALK_SPEED, type PigeonInput } from '../src/sim/pigeon';
import { seeded } from './seeded';

/** Een nagebootste lijn. Berichten komen pas aan bij `deliver`, zoals op een echt netwerk. */
class FakeChannel implements Channel {
  onMessage: ((message: unknown) => void) | null = null;
  onClose: (() => void) | null = null;
  other!: FakeChannel;
  silent = false;
  readonly inbox: { at: number; message: unknown }[] = [];
  static time = 0;
  static delay = 0;

  static pair(): [FakeChannel, FakeChannel] {
    const a = new FakeChannel();
    const b = new FakeChannel();
    a.other = b;
    b.other = a;
    return [a, b];
  }
  send(message: unknown): void {
    if (!this.silent) this.other.inbox.push({ at: FakeChannel.time + FakeChannel.delay, message: JSON.parse(JSON.stringify(message)) });
  }
  close(): void {
    this.inbox.push({ at: Infinity, message: null });
    if (!this.silent) this.other.inbox.push({ at: FakeChannel.time + FakeChannel.delay, message: 'CLOSE' });
  }
  deliver(): void {
    while (this.inbox[0] && this.inbox[0].at <= FakeChannel.time) {
      const { message } = this.inbox.shift()!;
      if (message === 'CLOSE') this.onClose?.();
      else this.onMessage?.(message);
    }
  }
}

let channels: FakeChannel[] = [];
beforeEach(() => {
  channels = [];
  FakeChannel.time = 0;
  FakeChannel.delay = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const deliver = () => channels.forEach((c) => c.deliver());

async function visit(host: HostRoom, name: string): Promise<{ guest: GuestRoom; hostSide: FakeChannel; guestSide: FakeChannel }> {
  const [hostSide, guestSide] = FakeChannel.pair();
  channels.push(hostSide, guestSide);
  host.accept(hostSide);
  const joining = GuestRoom.join(guestSide, garden, name);
  hostSide.deliver();
  guestSide.deliver();
  return { guest: await joining, hostSide, guestSide };
}

function run(seconds: number, players: [HostRoom | GuestRoom, PigeonInput][]): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    FakeChannel.time += STEP;
    for (const [room, input] of players) room.step(input, FakeChannel.time);
    deliver();
  }
}

const reasonOf = (promise: Promise<unknown>) => promise.then(() => 'binnen', (e: JoinError) => e.reason);

describe('samen in een tuin', () => {
  it('laat beide spelers elkaar zien', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    run(0.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.lobby).toEqual(host.lobby);
    expect(guest.lobby.players.map((p) => p.name)).toEqual(['Thomas', 'Sander']);
    expect(guest.poses(FakeChannel.time, 1).map((p) => p.id).sort()).toEqual([0, 1]);
    expect(host.poses(FakeChannel.time, 1).map((p) => p.id).sort()).toEqual([0, 1]);
  });

  it.each([['lopende', false], ['rennende', true]])('laat een %s gast op beide schermen op dezelfde plek uitkomen, ook met 150 ms vertraging', async (_, sprint) => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    FakeChannel.delay = 0.15;
    const directions: [number, number][] = [[1, 0], [0, -1], [-1, 0], [-0.7, 0.7]];
    for (const [moveX, moveZ] of directions) run(1.2, [[host, NO_INPUT], [guest, { moveX, moveZ, yaw: 0, peck: false, jump: false, sprint }]]);
    run(1.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    const onGuest = guest.poses(FakeChannel.time, 1).find((p) => p.id === 1)!;
    const onHost = host.poses(FakeChannel.time, 1).find((p) => p.id === 1)!;
    expect(onHost.x).toBeCloseTo(onGuest.x, 2);
    expect(onHost.z).toBeCloseTo(onGuest.z, 2);
    expect(Math.hypot(onGuest.x, onGuest.z - 3)).toBeGreaterThan(0.5);
  });

  it('laat je eigen duif meteen lopen, zonder schokken door de host', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    FakeChannel.delay = 0.15;
    let last = guest.poses(0, 1)[0]!;
    for (let i = 0; i < 40; i++) {
      run(STEP, [[host, NO_INPUT], [guest, { moveX: 0, moveZ: -1, yaw: 0, peck: false, jump: false, sprint: false }]]);
      const pose = guest.poses(FakeChannel.time, 1)[0]!;
      expect(pose.z).toBeLessThan(last.z);
      expect(last.z - pose.z).toBeLessThan(0.08);
      last = pose;
    }
  });

  it('stuurt een pik door', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    run(STEP, [[host, NO_INPUT], [guest, { ...NO_INPUT, peck: true }]]);
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(host.poses(FakeChannel.time, 1).find((p) => p.id === 1)!.pecks).toBe(1);
  });

  it('laat de host een sprong van de gast zien', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    FakeChannel.delay = 0.1;
    const start = guest.poses(FakeChannel.time, 1)[0]!.y;
    let onHost = 0;
    let onGuest = 0;
    for (let i = 0; i < 40; i++) {
      run(STEP, [[host, NO_INPUT], [guest, { ...NO_INPUT, jump: i === 0 }]]);
      onHost = Math.max(onHost, host.poses(FakeChannel.time, 1).find((p) => p.id === 1)!.y);
      onGuest = Math.max(onGuest, guest.poses(FakeChannel.time, 1)[0]!.y);
    }
    expect(onGuest - start).toBeCloseTo(JUMP_HEIGHT, 1);
    expect(onHost - start).toBeCloseTo(JUMP_HEIGHT, 1);
    expect(guest.poses(FakeChannel.time, 1)[0]!.y).toBeCloseTo(start, 3);
  });

  it('laat iedereen zien in welk dier je verandert', async () => {
    const host = new HostRoom(garden, 'Thomas', 'frog');
    const { guest } = await visit(host, 'Sander');
    const { guest: other } = await visit(host, 'Derde');
    const animals = (room: HostRoom | GuestRoom) => room.lobby.players.map((p) => p.animal);
    deliver();
    expect(animals(guest)).toEqual(['frog', 'pigeon', 'pigeon']);
    guest.setAnimal('hedgehog');
    run(0.2, [[host, NO_INPUT], [guest, NO_INPUT], [other, NO_INPUT]]);
    for (const room of [host, guest, other]) expect(animals(room)).toEqual(['frog', 'hedgehog', 'pigeon']);
  });

  it('laat je niet meer veranderen als het spel bezig is', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    host.setReady(true);
    guest.setReady(true);
    run(6, [[host, NO_INPUT], [guest, NO_INPUT]]);
    guest.setAnimal('frog');
    run(0.2, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(host.lobby.players[1]!.animal).toBe('pigeon');
  });

  it('start samen als iedereen klaar is', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    host.setReady(true);
    guest.setReady(true);
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.lobby.phase).toBe('countdown');
    run(5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.lobby.phase).toBe('started');
    host.backToGarden();
    deliver();
    expect(guest.lobby.phase).toBe('garden');
  });
});

describe('ronde Impostor Finder', () => {
  async function started() {
    const host = new HostRoom(garden, 'Thomas', 'frog');
    const { guest, hostSide } = await visit(host, 'Sander');
    host.setReady(true);
    guest.setReady(true);
    run(5.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    return { host, guest, hostSide };
  }
  const own = (room: HostRoom | GuestRoom) => room.poses(FakeChannel.time, 1).find((p) => p.id === room.bodyId)!;

  it('zet iedereen in de schuur, met elk een eigen geheim dier', async () => {
    const { host, guest } = await started();
    for (const room of [host, guest]) {
      expect(room.round!.phase).toBe('shed');
      expect(room.map.id).toBe('orchard');
      expect(room.poses(FakeChannel.time, 1)).toHaveLength(15);
      expect((room.round as ImpostorInfo).reveal).toEqual([]);
    }
    expect(host.bodyId).not.toBe(guest.bodyId);
    expect(host.round!.animals).toEqual(guest.round!.animals);
  });

  it('verraadt in geen enkel bericht wie een mens is', async () => {
    const { host, guest, hostSide } = await started();
    const sent: { type: string; pigeons?: object[] }[] = [];
    const send = hostSide.send.bind(hostSide);
    hostSide.send = (message) => { sent.push(message as never); send(message); };
    run(18, [[host, NO_INPUT], [guest, { ...NO_INPUT, moveX: 0.5 }]]);
    const positions = sent.filter((m) => m.type === 'positions');
    expect(positions.length).toBeGreaterThan(100);
    for (const { pigeons } of positions) expect(new Set(pigeons!.map((p) => Object.keys(p).join())).size).toBe(1);
    const rounds = sent.filter((m) => m.type === 'round');
    expect(rounds.length).toBeGreaterThan(0);
    // Het nummer van het dier van de host komt alleen in de lijst van alle dieren voor.
    for (const message of rounds) expect(JSON.stringify(message).split(String(host.bodyId))).toHaveLength(2);
  });

  it('geeft na de schuur de besturing, op beide schermen op dezelfde plek', async () => {
    const { host, guest } = await started();
    FakeChannel.delay = 0.1;
    run(17, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.round!.phase).toBe('playing');
    const before = own(guest);
    run(0.8, [[host, NO_INPUT], [guest, { ...NO_INPUT, moveX: -Math.sign(before.x || 1) }]]);
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    const after = own(guest);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.3);
    const onHost = host.poses(FakeChannel.time, 1).find((p) => p.id === guest.bodyId)!;
    expect(onHost.x).toBeCloseTo(after.x, 2);
    expect(onHost.z).toBeCloseTo(after.z, 2);
  });

  it('eindigt als de ander weggaat, en brengt je daarna terug naar de tuin', async () => {
    const { host, guest } = await started();
    const { bodyId } = guest;
    guest.leave();
    run(0.2, [[host, NO_INPUT]]);
    expect(host.round).toMatchObject({ phase: 'over', winner: 0 });
    expect((host.round as ImpostorInfo).reveal).toContainEqual({ player: 1, body: bodyId });
    host.backToGarden();
    expect(host.round).toBeNull();
    expect(host.bodyId).toBe(host.selfId);
    expect(host.map.id).toBe('garden');
    expect(host.poses(FakeChannel.time, 1)).toHaveLength(1);
  });

  it('brengt ook de gast terug in de tuin, en die kan daar weer lopen', async () => {
    const { host, guest } = await started();
    host.backToGarden();
    run(0.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.round).toBeNull();
    expect(guest.map.id).toBe('garden');
    const { z } = own(guest);
    run(0.5, [[host, NO_INPUT], [guest, { ...NO_INPUT, moveZ: -1 }]]);
    expect(own(guest).z).toBeLessThan(z - 0.4);
  });
});

describe('gamemode kiezen', () => {
  it('kan alleen de host, en iedereen ziet de keuze', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest, guestSide } = await visit(host, 'Sander');
    guest.setMode();
    guestSide.send({ type: 'mode', mode: 'petryk' });
    run(0.2, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(host.lobby.mode).toBe('impostor');
    host.setReady(true);
    guest.setReady(true);
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.lobby.phase).toBe('countdown');
    host.setMode('petryk');
    run(0.2, [[host, NO_INPUT], [guest, NO_INPUT]]);
    for (const room of [host, guest]) {
      expect(room.lobby).toMatchObject({ mode: 'petryk', phase: 'garden', players: [{ ready: false }, { ready: false }] });
    }
  });
});

describe('ronde Petryk', () => {
  const { leaf } = orchardLayout;
  const own = (room: HostRoom | GuestRoom) => room.poses(FakeChannel.time, 1).find((p) => p.id === room.bodyId)!;
  const info = (room: HostRoom | GuestRoom) => room.round as PetrykInfo;

  async function started(seconds = 5.5) {
    // Een vast begin: wie rechtdoor loopt, komt dan nooit toevallig tegen een boom.
    vi.spyOn(Math, 'random').mockImplementation(seeded(3));
    const host = new HostRoom(garden, 'Thomas', 'frog');
    const { guest } = await visit(host, 'Sander');
    host.setMode('petryk');
    guest.setAnimal('rooster');
    host.setReady(true);
    guest.setReady(true);
    run(seconds, [[host, NO_INPUT], [guest, NO_INPUT]]);
    return { host, guest };
  }

  /** Laat een speler naar een plek rennen, zonder om voorwerpen heen te hoeven. */
  function runTo(room: HostRoom | GuestRoom, other: HostRoom | GuestRoom, target: () => { x: number; z: number }, done: () => boolean): void {
    for (let i = 0; i < 12 / STEP && !done(); i++) {
      const { x, z } = own(room);
      const [dx, dz] = [target().x - x, target().z - z];
      const length = Math.max(1, Math.hypot(dx, dz));
      run(STEP, [[room, { ...NO_INPUT, moveX: dx / length, moveZ: dz / length, yaw: Math.atan2(-dx, -dz), sprint: true }], [other, NO_INPUT]]);
    }
    expect(done()).toBe(true);
  }

  it('geeft iedereen zijn eigen dier, zonder geheimen', async () => {
    const { host, guest } = await started();
    for (const room of [host, guest]) {
      expect(room.map.petryk).toBeDefined();
      const kinds = info(room).scores.map(({ player, body }) => [player, info(room).animals.find(({ id }) => id === body)!.kind]);
      expect(kinds).toEqual([[0, 'frog'], [1, 'rooster']]);
    }
    expect(guest.bodyId).toBe(info(host).scores[1]!.body);
  });

  it('laat host en gast hetzelfde zien, ook met het blaadje en 100 ms vertraging', async () => {
    const { host, guest } = await started();
    FakeChannel.delay = 0.1;
    run(17, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(guest.round!.phase).toBe('playing');
    runTo(guest, host, () => leaf, () => info(guest).holder === 1);
    run(0.2, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(own(guest).carries).toBe(true);
    // Rennend met het blaadje moet de gast precies dezelfde snelheid voorspellen als de host, zonder schokken.
    let last = own(guest);
    for (let i = 0; i < 30; i++) {
      run(STEP, [[host, NO_INPUT], [guest, { ...NO_INPUT, moveX: -1, sprint: true }]]);
      const pose = own(guest);
      if (i > 15) expect(last.x - pose.x).toBeCloseTo(RUN_SPEED * CARRY_PACE * STEP, 3);
      last = pose;
    }
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    const onHost = host.poses(FakeChannel.time, 1).find((p) => p.id === guest.bodyId)!;
    expect(onHost.carries).toBe(true);
    expect(onHost.x).toBeCloseTo(own(guest).x, 2);
    expect(onHost.z).toBeCloseTo(own(guest).z, 2);
    // De host staat even stil, zodat ook zijn laatste bericht aankomt. Anders kan de klok net een seconde schelen.
    run(0.2, [[guest, NO_INPUT]]);
    expect({ ...info(guest), bodyId: 0 }).toEqual({ ...info(host), bodyId: 0 });
  });

  it('laat het blaadje liggen als de gast weggaat, en daarna start Impostor Finder zonder resten', async () => {
    const { host, guest } = await started();
    run(17, [[host, NO_INPUT], [guest, NO_INPUT]]);
    runTo(guest, host, () => leaf, () => info(guest).holder === 1);
    guest.leave();
    run(0.2, [[host, NO_INPUT]]);
    expect(info(host)).toMatchObject({ phase: 'playing', holder: null, scores: [{ player: 0 }] });
    expect(info(host).leaf).not.toBeNull();
    host.backToGarden();
    expect([host.round, host.map.id]).toEqual([null, 'garden']);
    const { guest: next } = await visit(host, 'Derde');
    host.setMode('impostor');
    host.setReady(true);
    next.setReady(true);
    run(5.5, [[host, NO_INPUT], [next, NO_INPUT]]);
    for (const room of [host, next]) {
      expect(room.round).toMatchObject({ mode: 'impostor', phase: 'shed', out: [] });
      expect(room.map.petryk).toBeUndefined();
      expect(room.poses(FakeChannel.time, 1).some((pose) => pose.carries)).toBe(false);
    }
  });
});

describe('weggaan', () => {
  it('haalt een vertrokken gast uit de tuin', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    guest.leave();
    deliver();
    expect(host.lobby.players).toHaveLength(1);
    expect(host.poses(1, 1)).toHaveLength(1);
  });

  it('vertelt gasten dat de host stopt', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    const ended = vi.fn();
    guest.onEnd = ended;
    host.leave();
    deliver();
    expect(ended).toHaveBeenCalledExactlyOnceWith('host-stopped');
  });

  it('merkt aan beide kanten dat de lijn stilvalt', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest, hostSide, guestSide } = await visit(host, 'Sander');
    const ended = vi.fn();
    guest.onEnd = ended;
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    hostSide.silent = guestSide.silent = true;
    run(SILENCE_LIMIT + 1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(ended).toHaveBeenCalledExactlyOnceWith('lost');
    expect(host.lobby.players).toHaveLength(1);
  });
});

describe('toelaten', () => {
  it('weigert een volle tuin', async () => {
    const host = new HostRoom(garden, 'Thomas');
    for (let i = 1; i < MAX_PLAYERS; i++) await visit(host, `Vriend ${i}`);
    expect(await reasonOf(visit(host, 'Te laat'))).toBe('full');
    expect(host.lobby.players).toHaveLength(MAX_PLAYERS);
  });

  it('weigert als het spel al bezig is', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    host.setReady(true);
    guest.setReady(true);
    run(6, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(await reasonOf(visit(host, 'Te laat'))).toBe('started');
  });

  it('weigert een andere versie', () => {
    const host = new HostRoom(garden, 'Thomas');
    const [hostSide, guestSide] = FakeChannel.pair();
    host.accept(hostSide);
    const answers: unknown[] = [];
    guestSide.onMessage = (m) => answers.push(m);
    guestSide.send({ type: 'join', v: PROTOCOL_VERSION + 1, name: 'Oud' });
    hostSide.deliver();
    guestSide.deliver();
    expect(answers).toEqual([{ type: 'error', reason: 'version' }]);
  });

  it('geeft op als de host niets terugzegt', async () => {
    vi.useFakeTimers();
    const [, guestSide] = FakeChannel.pair();
    const result = reasonOf(GuestRoom.join(guestSide, garden, 'Sander'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe('failed');
  });
});

const petrykRound: PetrykInfo = {
  mode: 'petryk', phase: 'playing', bodyId: 1000, animals: [{ id: 1000, kind: 'frog' }], timeLeft: 12,
  scores: [{ player: 0, body: 1000, points: 3, visits: 1 }], holder: 0, leaf: null, callLeft: 4, winners: [],
};

describe('berichten controleren', () => {
  it('laat een goed bericht over Petryk door, zonder extra velden', () => {
    for (const round of [petrykRound, { ...petrykRound, holder: null, leaf: { x: 1, y: 0, z: -2 } }]) {
      expect(parseHostMessage({ type: 'round', round: { ...round, extra: 1 } })).toEqual({ type: 'round', round });
    }
  });

  it.each([
    null, 'tekst', [], { type: 'onzin' },
    { type: 'input', seq: 1, input: { moveX: NaN, moveZ: 0, yaw: 0, peck: false, jump: false, sprint: false } },
    { type: 'input', seq: 1, input: { moveX: 50, moveZ: 0, yaw: 0, peck: false, jump: false, sprint: false } },
    { type: 'input', seq: 1, input: { moveX: 1, moveZ: 0, yaw: 0, peck: false, jump: false } },
    { type: 'input', seq: 1, input: { ...NO_INPUT, sprint: 3 } },
    { type: 'input', seq: -1, input: NO_INPUT },
    { type: 'ready', ready: 'ja' },
    { type: 'animal', animal: 'draak' },
    { type: 'mode', mode: 'petryk' },
    { type: 'join', v: 1, name: 'x'.repeat(5000) },
  ])('host negeert %j', (message) => expect(parseClientMessage(message)).toBeNull());

  it.each([
    { type: 'error', reason: 'verzonnen' },
    { type: 'positions', ack: 0, pigeons: [{ id: 1 }] },
    { type: 'lobby', lobby: { hostId: 0, phase: 'feest', mode: 'petryk', countdown: 0, players: [] } },
    { type: 'lobby', lobby: { hostId: 0, phase: 'garden', mode: 'schaken', countdown: 0, players: [] } },
    { type: 'lobby', lobby: { hostId: 0, phase: 'garden', countdown: 0, players: [] } },
    { type: 'round', round: { ...petrykRound, mode: 'schaken' } },
    { type: 'round', round: { ...petrykRound, timeLeft: -1 } },
    { type: 'round', round: { ...petrykRound, callLeft: 1.5 } },
    { type: 'round', round: { ...petrykRound, holder: 'ik' } },
    { type: 'round', round: { ...petrykRound, leaf: { x: 0, z: 0 } } },
    { type: 'round', round: { ...petrykRound, scores: [{ player: 0, body: 1000, points: NaN, visits: 0 }] } },
    { type: 'round', round: { ...petrykRound, winners: [null] } },
    { type: 'round', round: { ...petrykRound, animals: [{ id: 1000, kind: 'draak' }] } },
  ])('gast negeert %j', (message) => expect(parseHostMessage(message)).toBeNull());

  it.each([['lopen', false, WALK_SPEED], ['rennen', true, RUN_SPEED]])('laat een gast niet sneller %s door extra invoer te sturen', async (_, sprint, speed) => {
    const host = new HostRoom(garden, 'Thomas');
    const { guestSide } = await visit(host, 'Snel');
    const start = host.poses(9, 1).find((p) => p.id === 1)!;
    let seq = 0;
    for (let i = 0; i < 1.5 / STEP; i++) {
      for (let j = 0; j < 4; j++) guestSide.send({ type: 'input', seq: ++seq, input: { moveX: 1, moveZ: 0, yaw: 0, peck: false, jump: false, sprint } });
      run(STEP, [[host, NO_INPUT]]);
    }
    const end = host.poses(FakeChannel.time + 1, 1).find((p) => p.id === 1)!;
    // Anderhalve seconde, met hooguit een beetje inhaalruimte. Het gras is hier vrij.
    expect(end.x - start.x).toBeGreaterThan(1.5 * speed * 0.88);
    expect(end.x - start.x).toBeLessThan(1.5 * speed * 1.08);
  });
});

describe('kamercode', () => {
  it('maakt codes die je weer kunt invullen', () => {
    for (let i = 0; i < 200; i++) {
      const code = createCode();
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
      expect(parseCode(` ${code.slice(0, 2).toLowerCase()}-${code.slice(2)} `)).toBe(code);
    }
  });

  it.each(['', 'ABCD', 'ABCDEF', 'ABC0E', 'ABÇDE'])('weigert "%s"', (text) => expect(parseCode(text)).toBeNull());
});
