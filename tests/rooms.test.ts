import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garden } from '../src/maps/garden';
import { createCode, parseCode } from '../src/net/code';
import { GuestRoom, JoinError } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { PROTOCOL_VERSION, parseClientMessage, parseHostMessage } from '../src/net/protocol';
import { SILENCE_LIMIT, type Channel } from '../src/net/room';
import { MAX_PLAYERS } from '../src/sim/lobby';
import { JUMP_HEIGHT, NO_INPUT, RUN_SPEED, STEP, WALK_SPEED, type PigeonInput } from '../src/sim/pigeon';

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
afterEach(() => vi.useRealTimers());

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

describe('berichten controleren', () => {
  it.each([
    null, 'tekst', [], { type: 'onzin' },
    { type: 'input', seq: 1, input: { moveX: NaN, moveZ: 0, yaw: 0, peck: false, jump: false, sprint: false } },
    { type: 'input', seq: 1, input: { moveX: 50, moveZ: 0, yaw: 0, peck: false, jump: false, sprint: false } },
    { type: 'input', seq: 1, input: { moveX: 1, moveZ: 0, yaw: 0, peck: false, jump: false } },
    { type: 'input', seq: 1, input: { ...NO_INPUT, sprint: 3 } },
    { type: 'input', seq: -1, input: NO_INPUT },
    { type: 'ready', ready: 'ja' },
    { type: 'animal', animal: 'draak' },
    { type: 'join', v: 1, name: 'x'.repeat(5000) },
  ])('host negeert %j', (message) => expect(parseClientMessage(message)).toBeNull());

  it.each([
    { type: 'error', reason: 'verzonnen' },
    { type: 'positions', ack: 0, pigeons: [{ id: 1 }] },
    { type: 'lobby', lobby: { hostId: 0, phase: 'feest', countdown: 0, players: [] } },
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
