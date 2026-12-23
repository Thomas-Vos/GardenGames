import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Look } from '../src/input/look';
import { garden } from '../src/maps/garden';
import { createCode, parseCode } from '../src/net/code';
import { GuestRoom, JoinError } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { PROTOCOL_VERSION, packPigeon, parseClientMessage, parseHostMessage } from '../src/net/protocol';
import { SILENCE_LIMIT, type Channel } from '../src/net/room';
import { hideHouse } from '../src/maps/hideHouse';
import { orchardLayout } from '../src/maps/orchard';
import { HEARTS, SAFE_TIME, START_SAFE_TIME, type FreeForAllInfo, type FreeForAllRound } from '../src/sim/freeForAll';
import type { TagInfo, TagRound } from '../src/sim/tag';
import { HIDER_RUN_TIME, HIDE_TIME, SEEKER_RUN_TIME, SEEK_TIME, type HideInfo, type HideRound } from '../src/sim/hide';
import type { ImpostorInfo, ImpostorRound } from '../src/sim/impostor';
import { MAX_PLAYERS } from '../src/sim/lobby';
import type { PetrykInfo } from '../src/sim/petryk';
import { CARRY_PACE, HEAD_LIMIT, JUMP_HEIGHT, NO_INPUT, RUN_SPEED, STEP, WALK_SPEED, lookOf, spawnPigeon, wrapAngle, type PigeonInput } from '../src/sim/pigeon';
import { NO_BODY } from '../src/sim/round';
import { FULL, freshStamina } from '../src/sim/stamina';
import { seeded } from './seeded';
import { openSpots } from './spots';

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

/** Een ronde Hide & seek met deze gasten. Iedereen staat nog op het kleed. */
async function hideAndSeek(seed: number, ...names: string[]) {
  channels = [];
  FakeChannel.time = 0;
  vi.spyOn(Math, 'random').mockImplementation(seeded(seed));
  const host = new HostRoom(garden, 'Host', 'frog');
  const visits = [];
  for (const name of names) visits.push(await visit(host, name));
  const guests = visits.map(({ guest }) => guest);
  host.setMode('hide');
  deliver();
  const rooms: (HostRoom | GuestRoom)[] = [host, ...guests];
  for (const room of rooms) room.setReady(true);
  const still = rooms.map((room): [HostRoom | GuestRoom, PigeonInput] => [room, NO_INPUT]);
  run(5.3, still);
  const game = () => (host as unknown as { game: HideRound }).game;
  const seeker = rooms.find((room) => room.selfId === game().seeker)!;
  return { host, guests, visits, rooms, still, game, seeker, hiders: rooms.filter((room) => room !== seeker) };
}
const hideInfo = (room: HostRoom | GuestRoom) => room.round as HideInfo;

const reasonOf = (promise: Promise<unknown>) => promise.then(() => 'binnen', (e: JoinError) => e.reason);

describe('Hide & seek met host en gasten', () => {
  type HideGame = Awaited<ReturnType<typeof hideAndSeek>>;
  /** Een ronde waarin de host zoekt, of juist een gast. */
  async function withSeeker(isHost: boolean): Promise<HideGame> {
    for (let seed = 1; seed < 60; seed++) {
      const round = await hideAndSeek(seed, 'Sander', 'Lotte');
      if (round.seeker.isHost === isHost) return round;
      vi.restoreAllMocks();
    }
    throw new Error('geen passende ronde gevonden');
  }
  const SEEKERS = [['de host', true], ['een gast', false]] as const;

  it('begint op het kleed, zonder schuur, en iedereen kent dezelfde zoeker', async () => {
    const { rooms, game, seeker } = await hideAndSeek(3, 'Sander', 'Lotte');
    for (const room of rooms) {
      expect(room.map).toBe(hideHouse);
      expect(hideInfo(room)).toMatchObject({ mode: 'hide', phase: 'hiding', seeker: seeker.selfId, bodyId: game().bodyOf(room.selfId)!.id });
    }
  });

  it.each(SEEKERS)('stuurt de zoeker tijdens het verstoppen geen enkele plek van een ander (%s zoekt)', async (_, isHost) => {
    const { seeker, hiders, still, visits, guests } = await withSeeker(isHost);
    const heard: string[] = [];
    const index = guests.indexOf(seeker as GuestRoom);
    if (index >= 0) {
      const { guestSide } = visits[index]!;
      const receive = guestSide.onMessage!;
      guestSide.onMessage = (message) => {
        heard.push(JSON.stringify(message));
        receive(message);
      };
    }
    run(3, still.map(([room, input]) => [room, hiders.includes(room) ? { ...input, moveX: 1, yaw: -Math.PI / 2 } : input]));
    expect(seeker.poses(FakeChannel.time, 1).map(({ id }) => id)).toEqual([seeker.bodyId]);
    expect(hideInfo(seeker).names).toEqual([]);
    for (const hider of hiders) {
      expect(hider.poses(FakeChannel.time, 1)).toHaveLength(3);
      for (const text of heard.filter((message) => message.includes('"positions"'))) expect(text).not.toContain(`"id":${hider.bodyId}`);
    }
    if (index >= 0) expect(heard.some((message) => message.includes('"positions"'))).toBe(true);
  });

  it.each(SEEKERS)('laat de zoeker pas na het verstoppen los, en dan ziet die de anderen weer (%s zoekt)', async (_, isHost) => {
    const { seeker, hiders, still, game } = await withSeeker(isHost);
    const push = still.map(([room, input]): [HostRoom | GuestRoom, PigeonInput] => [room, room === seeker ? { ...input, moveX: 1, yaw: -Math.PI / 2 } : input]);
    const x = () => game().bodyOf(seeker.selfId)!.state.x;
    const before = x();
    run(5, push);
    expect(x()).toBe(before);
    run(HIDE_TIME - 5, push);
    expect(hideInfo(seeker).phase).toBe('playing');
    run(1.5, push);
    expect(x()).toBeGreaterThan(before + 1.5);
    expect(seeker.poses(FakeChannel.time, 1)).toHaveLength(3);
    const self = seeker.poses(FakeChannel.time, 1).find(({ id }) => id === seeker.bodyId)!;
    expect(Math.abs(self.x - x())).toBeLessThan(0.1);
    // De anderen stonden nog op het kleed en zitten nu allemaal in het huis.
    for (const hider of hiders) {
      expect(hideInfo(hider).placed).toBe(true);
      expect(hider.poses(FakeChannel.time, 1).find(({ id }) => id === hider.bodyId)!.x).toBeGreaterThan(6.2);
    }
  });

  it('een verstopper loopt gewoon door als het zoeken begint', async () => {
    const { hiders, still, game } = await hideAndSeek(3, 'Sander', 'Lotte');
    const guest = hiders.find((room) => !room.isHost)!;
    const body = game().bodyOf(guest.selfId)!;
    body.state = { ...body.state, x: 7.2, z: 0.3, y: 0 };
    run(HIDE_TIME - 6, still);
    const walk = still.map(([room, input]): [HostRoom | GuestRoom, PigeonInput] => [room, room === guest ? { ...input, moveX: 0.12 } : input]);
    let last = guest.poses(FakeChannel.time, 1).find(({ id }) => id === guest.bodyId)!.x;
    for (let i = 0; i < 8 / STEP; i++) {
      run(STEP, walk);
      const { x } = guest.poses(FakeChannel.time, 1).find(({ id }) => id === guest.bodyId)!;
      expect(x).toBeGreaterThan(last - 0.01);
      expect(x).toBeLessThan(last + 0.05);
      last = x;
    }
    expect(hideInfo(guest).phase).toBe('playing');
  });

  it.each(SEEKERS)('speelt een hele ronde uit, en host en gasten zien dezelfde uitslag (%s zoekt)', async (_, isHost) => {
    const { seeker, hiders, still, game, rooms, host } = await withSeeker(isHost);
    run(HIDE_TIME, still);
    for (const hider of hiders) {
      const place = game().bodyOf(hider.selfId)!.state;
      const body = game().bodyOf(seeker.selfId)!;
      body.state = { ...body.state, x: place.x, y: place.y, z: place.z, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
      run(0.5, still.map(([room, input], i) => [room, room === seeker ? { ...input, peck: true } : still[i]![1]]));
    }
    run(0.3, still);
    for (const room of rooms) expect(hideInfo(room)).toMatchObject({ phase: 'over', result: 'found', hidden: 0, caught: 2, names: expect.any(Array) });
    expect(hideInfo(seeker).names).toHaveLength(3);
    host.backToGarden();
    deliver();
    for (const room of rooms) expect(room.map).toBe(garden);
    for (const room of rooms) expect(room.round).toBeNull();
  }, 20000);

  it('stopt netjes als de zoeker weggaat, en telt een vertrokken verstopper niet mee', async () => {
    const { seeker, hiders, still, game } = await withSeeker(false);
    run(HIDE_TIME + 1, still);
    const guest = hiders.find((room) => !room.isHost)!;
    guest.leave();
    run(0.3, still.filter(([room]) => room !== guest));
    expect(hideInfo(seeker)).toMatchObject({ phase: 'playing', hidden: 1 });
    expect(game().bodies).toHaveLength(2);
    seeker.leave();
    run(0.3, still.filter(([room]) => room.isHost));
    expect(hideInfo(hiders.find((room) => room.isHost)!)).toMatchObject({ phase: 'over', result: 'left' });
  });

  it.each([0, 0.15])('rekent de stamina van een verstopper op beide schermen gelijk, ook als hij op een plek gezet wordt (%d s vertraging)', async (delay) => {
    const { hiders, still, game } = await hideAndSeek(3, 'Sander', 'Lotte');
    FakeChannel.delay = delay;
    const guest = hiders.find((room) => !room.isHost)!;
    const mine: string[] = [];
    const theirs: string[] = [];
    const own = () => guest.poses(FakeChannel.time, 1).find(({ id }) => id === guest.bodyId)!;
    const step = (i: number, runs = true) => {
      const before = own();
      const lap = { ...NO_INPUT, moveX: Math.cos(i * STEP * 3), moveZ: Math.sin(i * STEP * 3), sprint: true };
      run(STEP, still.map(([room, input]) => [room, room === guest && runs ? lap : input]));
      const after = own();
      if (after.life === before.life) expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(RUN_SPEED * STEP * 1.05);
      mine.push(JSON.stringify(guest.stamina));
      theirs.push(JSON.stringify(game().bodyOf(guest.selfId)!.state.stamina));
    };
    run(1, still);
    for (let i = 0; i < 8 / STEP; i++) step(i);
    const emptyAt = (list: string[]) => list.findIndex((value) => value.includes('true'));
    const lag = emptyAt(theirs) - emptyAt(mine);
    expect(emptyAt(mine) * STEP).toBeCloseTo(HIDER_RUN_TIME, 0);
    expect(lag * STEP).toBeLessThan(delay + 0.1);
    expect(theirs.slice(lag + 30)).toEqual(mine.slice(30, mine.length - lag));
    // Hij blijft buiten rennen tot het zoeken begint, en staat dan ineens binnen met hetzelfde balkje.
    run(HIDE_TIME - 10.5, still);
    for (let i = 0; i < 3 / STEP; i++) step(i);
    expect(hideInfo(guest)).toMatchObject({ phase: 'playing', placed: true });
    run(0.5, still);
    const left = guest.stamina!.left;
    expect(left).toBeLessThan(FULL);
    FakeChannel.delay = 0;
    run(8, still);
    expect(guest.stamina).toEqual(game().bodyOf(guest.selfId)!.state.stamina);
    expect(guest.stamina!.left).toBe(FULL);
  }, 20000);

  it('vertelt de zoeker nooit iets over de stamina van een ander', async () => {
    const { seeker, hiders, still, visits, guests, game } = await withSeeker(false);
    const { guestSide } = visits[guests.indexOf(seeker as GuestRoom)]!;
    const heard: { type: string; stamina?: unknown }[] = [];
    const receive = guestSide.onMessage!;
    guestSide.onMessage = (message) => {
      heard.push(message as never);
      receive(message);
    };
    const lap = (i: number) => still.map(([room, input]): [HostRoom | GuestRoom, PigeonInput] =>
      [room, hiders.includes(room) ? { ...input, moveX: Math.cos(i * STEP * 3), moveZ: Math.sin(i * STEP * 3), sprint: true } : input]);
    for (let i = 0; i < 5 / STEP; i++) run(STEP, lap(i));
    for (const hider of hiders) expect(game().bodyOf(hider.selfId)!.state.stamina!.left).toBeLessThan(FULL / 2);
    run(HIDE_TIME - 5, still);
    for (let i = 0; i < 2 / STEP; i++) run(STEP, lap(i));
    expect(hideInfo(seeker).phase).toBe('playing');
    const positions = heard.filter(({ type }) => type === 'positions');
    expect(positions.length).toBeGreaterThan(400);
    for (const { stamina, ...rest } of positions) {
      expect(stamina).toEqual(freshStamina(SEEKER_RUN_TIME));
      expect(JSON.stringify(rest)).not.toMatch(/stamina|tired|runTime/);
    }
    for (const message of heard.filter(({ type }) => type !== 'positions')) expect(JSON.stringify(message)).not.toMatch(/stamina|tired|runTime/);
  }, 20000);

  it('wisselt de volgende ronde van zoeker', async () => {
    const { host, rooms, still, seeker } = await hideAndSeek(3, 'Sander');
    let last = seeker.selfId;
    for (let i = 0; i < 4; i++) {
      host.backToGarden();
      deliver();
      for (const room of rooms) room.setReady(true);
      run(5.3, still);
      expect(hideInfo(host).seeker).not.toBe(last);
      last = hideInfo(host).seeker;
    }
  });

  it('laat de verstoppers winnen als de tijd op is', async () => {
    const { host, guests, still, game } = await hideAndSeek(3, 'Sander');
    run(HIDE_TIME, still);
    (game() as unknown as { timeLeft: number }).timeLeft = 1;
    expect(SEEK_TIME).toBe(180);
    run(1.3, still);
    for (const room of [host, ...guests]) expect(hideInfo(room)).toMatchObject({ phase: 'over', result: 'time', hidden: 1, caught: 0 });
  });

  it('keurt een kapot bericht over de ronde af', () => {
    const round = {
      mode: 'hide', phase: 'hiding', bodyId: 1000, animals: [{ id: 1000, kind: 'frog' }], seeker: 0, timeLeft: 12, found: [], caught: 0, hidden: 2,
      outside: null, placed: false, names: [{ player: 1, body: 1000 }], result: null,
    };
    expect(parseHostMessage({ type: 'round', round })).toEqual({ type: 'round', round });
    for (const wrong of [{ seeker: -1 }, { timeLeft: 'lang' }, { found: ['x'] }, { hidden: null }, { outside: 'ja' }, { placed: 1 }, { names: [{ player: 1 }] }, { result: 'feest' }, { caught: 0.5 }]) {
      expect(parseHostMessage({ type: 'round', round: { ...round, ...wrong } }), JSON.stringify(wrong)).toBeNull();
    }
  });
});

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
    // Onderweg schuift hij langs de rand van de zandbak.
    const directions: [number, number][] = [[1, 0], [0, -1], [-1, 0], [-0.9, 0.4]];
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

describe('aanvallen in de lobbytuin', () => {
  const at = (room: HostRoom | GuestRoom, id: number) => room.poses(FakeChannel.time, 1).find((p) => p.id === id)!;
  const north: PigeonInput = { ...NO_INPUT, moveZ: -1 };
  const peck: PigeonInput = { ...NO_INPUT, peck: true };

  /** De gast en een toeschouwer kijken toe terwijl de host naar de gast loopt, of andersom. Beiden staan op het gras achter de voerbakken. */
  async function duel(delay = 0.1) {
    const host = new HostRoom(garden, 'Thomas', 'frog');
    const { guest } = await visit(host, 'Sander');
    const { guest: witness } = await visit(host, 'Derde');
    const rooms = [host, guest, witness] as const;
    FakeChannel.delay = delay;
    const all = (seconds: number, inputs: [PigeonInput, PigeonInput], each = () => {}) => {
      for (let i = 0; i < Math.round(seconds / STEP); i++) {
        run(STEP, [[host, inputs[0]], [guest, inputs[1]], [witness, NO_INPUT]]);
        each();
      }
    };
    // De gast gaat vooruit en de host komt erachteraan tot hij er vlak achter staat.
    all(1.2, [NO_INPUT, north]);
    const target = () => Math.hypot(at(host, 1).x - at(host, 0).x, at(host, 1).z - at(host, 0).z);
    for (let i = 0; i < 300 && target() > 0.45; i++) {
      const [me, you] = [at(host, 0), at(host, 1)];
      const yaw = Math.atan2(me.x - you.x, me.z - you.z);
      all(STEP, [{ ...NO_INPUT, yaw, moveX: -Math.sin(yaw), moveZ: -Math.cos(yaw) }, NO_INPUT]);
    }
    const [me, you] = [at(host, 0), at(host, 1)];
    const yaw = Math.atan2(me.x - you.x, me.z - you.z);
    all(1, [{ ...NO_INPUT, yaw }, { ...NO_INPUT, yaw: yaw + Math.PI }]);
    return { host, guest, witness, rooms, all, yaw };
  }
  const onRug = ({ x, z }: { x: number; z: number }) => Math.hypot(x - garden.spawn.x, z - garden.spawn.z) < garden.spawn.radius + 0.01;

  it.each([['de host', 0, 1], ['de gast', 1, 0]])('%s raakt de ander, en niemand ziet die door de tuin schuiven', async (_, attacker, victim) => {
    const { guest, rooms, all, yaw } = await duel();
    const facing = [yaw, yaw + Math.PI] as const;
    const inputs = (action: PigeonInput): [PigeonInput, PigeonInput] => [
      { ...(attacker === 0 ? action : NO_INPUT), yaw: facing[0] }, { ...(attacker === 1 ? action : NO_INPUT), yaw: facing[1] },
    ];
    const start = at(rooms[0], victim);
    const jumps = rooms.map(() => 0);
    const last = rooms.map((room) => at(room, victim));
    const follow = () => rooms.forEach((room, i) => {
      const pose = at(room, victim);
      const moved = Math.hypot(pose.x - last[i]!.x, pose.z - last[i]!.z);
      // Of hij staat nog bijna op zijn plek, of hij is in één keer op het kleed. Nooit ergens ertussen.
      if (pose.life === last[i]!.life) expect(moved).toBeLessThan(0.1);
      else {
        jumps[i]!++;
        expect(Math.hypot(last[i]!.x - start.x, last[i]!.z - start.z)).toBeLessThan(0.1);
        expect(onRug(pose)).toBe(true);
      }
      last[i] = pose;
    });
    all(STEP, inputs(peck), follow);
    all(1, inputs(NO_INPUT), follow);
    expect(jumps).toEqual([1, 1, 1]);
    for (const room of rooms) {
      expect(at(room, victim).life).toBe(1);
      expect(at(room, attacker)).toMatchObject({ life: 0, attacks: 1 });
      expect(at(room, victim).x).toBeCloseTo(at(guest, victim).x, 2);
    }
  });

  it('trekt een gast die wegrent niet terug naar zijn oude plek', async () => {
    const { host, guest, all, yaw } = await duel(0.15);
    let last = at(guest, 1);
    let restarted = false;
    const away: PigeonInput = { ...NO_INPUT, moveX: 1, sprint: true };
    const follow = () => {
      const pose = at(guest, 1);
      if (pose.life > last.life) restarted = true;
      else if (restarted) expect(Math.hypot(pose.x - last.x, pose.z - last.z)).toBeLessThan(0.12);
      last = pose;
    };
    all(STEP, [{ ...peck, yaw }, NO_INPUT], follow);
    all(0.8, [NO_INPUT, away], follow);
    all(1, [NO_INPUT, NO_INPUT], follow);
    expect(restarted).toBe(true);
    expect(at(host, 1).x).toBeCloseTo(at(guest, 1).x, 2);
    expect(at(host, 1).z).toBeCloseTo(at(guest, 1).z, 2);
    // Vanaf het kleed gelopen, niet vanaf het gras.
    expect(at(guest, 1).z).toBeGreaterThan(garden.spawn.z - garden.spawn.radius - 0.1);
  });

  it('laat klaar-status, naam, dier, gamemode en aftellen met rust', async () => {
    const { host, guest, all, yaw } = await duel();
    guest.setAnimal('hedgehog');
    guest.setReady(true);
    all(0.5, [{ ...NO_INPUT, yaw }, NO_INPUT]);
    const before = structuredClone(host.lobby);
    all(STEP, [{ ...peck, yaw }, NO_INPUT]);
    all(0.5, [NO_INPUT, NO_INPUT]);
    expect(at(host, 1).life).toBe(1);
    expect(host.lobby).toEqual(before);
    expect(guest.lobby).toEqual(before);
  });

  it('kan tegen weggaan vlak na een treffer', async () => {
    const { host, guest, witness, all, yaw } = await duel();
    all(STEP, [{ ...peck, yaw }, NO_INPUT]);
    guest.leave();
    run(1, [[host, { ...peck, yaw }], [witness, NO_INPUT]]);
    for (const room of [host, witness]) expect(room.poses(FakeChannel.time, 1).map((p) => p.id).sort()).toEqual([0, 2]);
  });

  it('begint een ronde gewoon, ook als er net iemand geraakt is, en daarna is de tuin weer als nieuw', async () => {
    const { host, guest, witness, all, yaw } = await duel();
    for (const room of [host, guest, witness]) room.setReady(true);
    all(4.9, [{ ...NO_INPUT, yaw }, NO_INPUT]);
    expect(host.lobby.phase).toBe('countdown');
    all(STEP, [{ ...peck, yaw }, NO_INPUT]);
    all(0.6, [NO_INPUT, NO_INPUT]);
    for (const room of [host, guest]) {
      expect(room.round!.phase).toBe('shed');
      for (const pose of room.poses(FakeChannel.time, 1)) expect(pose).toMatchObject({ life: 0, attacks: 0, dead: false });
    }
    host.backToGarden();
    all(0.5, [NO_INPUT, NO_INPUT]);
    for (const room of [host, guest]) {
      for (const pose of room.poses(FakeChannel.time, 1)) {
        expect(pose).toMatchObject({ life: 0, attacks: 0 });
        expect(onRug(pose)).toBe(true);
      }
    }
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

  it('laat ook de gast zien dat hij geraakt wordt en omvalt', async () => {
    const { host, guest } = await started();
    run(17, [[host, NO_INPUT], [guest, NO_INPUT]]);
    const { game } = host as unknown as { game: ImpostorRound };
    const [attacker, victim] = [game.bodyOf(0)!, game.bodyOf(1)!];
    const { x, z } = victim.state;
    // Op de grond, want in de lucht kun je niet pikken.
    attacker.state = { ...attacker.state, x, y: game.map.terrain(x, z + 0.2), z: z + 0.2, yaw: 0, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
    run(STEP, [[host, { ...NO_INPUT, peck: true }], [guest, NO_INPUT]]);
    run(0.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(own(guest).dead).toBe(true);
    expect(guest.poses(FakeChannel.time, 1).find((p) => p.id === attacker.id)!.attacks).toBe(1);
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

describe('stamina tussen host en gast', () => {
  /** Een vrije plek waar je rondjes kunt rennen. */
  const PLACE = { x: 3, z: 0 };
  const lap = (i: number, sprint = true): PigeonInput => ({ ...NO_INPUT, moveX: Math.cos(i * STEP * 3), moveZ: Math.sin(i * STEP * 3), sprint });

  async function playing() {
    vi.spyOn(Math, 'random').mockImplementation(seeded(3));
    const host = new HostRoom(garden, 'Thomas', 'frog');
    const visitor = await visit(host, 'Sander');
    const { guest } = visitor;
    expect([host.stamina, guest.stamina]).toEqual([null, null]);
    host.setReady(true);
    guest.setReady(true);
    run(5.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    for (let i = 0; i < 30 && guest.round!.phase !== 'playing'; i++) run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    const { game } = host as unknown as { game: ImpostorRound };
    const bodies = [game.bodyOf(0)!, game.bodyOf(1)!] as const;
    bodies.forEach((body, i) => {
      const [x, z] = [PLACE.x - i * 6, PLACE.z];
      body.state = { ...body.state, x, z, y: game.map.terrain(x, z), vx: 0, vz: 0, vy: 0, stamina: freshStamina() };
    });
    run(1, [[host, NO_INPUT], [guest, NO_INPUT]]);
    return { ...visitor, host, game, bodies };
  }

  it.each([0, 0.15])('rekent op beide schermen precies hetzelfde, zonder schok bij leegraken (%d s vertraging)', async (delay) => {
    const { host, guest, bodies } = await playing();
    FakeChannel.delay = delay;
    const own = () => guest.poses(FakeChannel.time, 1).find((p) => p.id === guest.bodyId)!;
    const mine: string[] = [];
    const theirs: string[] = [];
    let last = own();
    let emptied = false;
    for (let i = 0; i < 12 / STEP; i++) {
      run(STEP, [[host, NO_INPUT], [guest, { ...lap(i), jump: i % 97 === 50 }]]);
      const pose = own();
      const moved = Math.hypot(pose.x - last.x, pose.z - last.z);
      expect(moved).toBeLessThan(RUN_SPEED * STEP * 1.05);
      if (i > 15) expect(moved).toBeGreaterThan(WALK_SPEED * STEP * 0.9);
      last = pose;
      mine.push(JSON.stringify(guest.stamina));
      theirs.push(JSON.stringify(bodies[1].state.stamina));
      emptied ||= guest.stamina!.tired;
    }
    expect(emptied).toBe(true);
    // De host loopt een vast aantal stappen achter, en verder is elk getal gelijk.
    const emptyAt = (list: string[]) => list.findIndex((value) => value.includes('true'));
    const lag = emptyAt(theirs) - emptyAt(mine);
    expect(lag * STEP).toBeLessThan(delay + 0.1);
    expect(theirs.slice(lag + 60)).toEqual(mine.slice(60, mine.length - lag));
    run(1.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    expect(own().x).toBeCloseTo(bodies[1].state.x, 2);
    expect(own().z).toBeCloseTo(bodies[1].state.z, 2);
  }, 20000);

  it('vertelt een speler alleen zijn eigen stamina', async () => {
    const { host, guest, hostSide, bodies } = await playing();
    const sent: { type: string; stamina?: unknown; pigeons?: object[] }[] = [];
    const send = hostSide.send.bind(hostSide);
    hostSide.send = (message) => { sent.push(structuredClone(message) as never); send(message); };
    for (let i = 0; i < 6 / STEP; i++) run(STEP, [[host, lap(i)], [guest, NO_INPUT]]);
    expect(bodies[0].state.stamina!.left).toBeLessThan(FULL);
    const positions = sent.filter((m) => m.type === 'positions');
    expect(positions.length).toBeGreaterThan(50);
    // De host rent zich moe, maar de gast hoort alleen dat hij zelf uitgerust is.
    for (const { stamina, pigeons } of positions) {
      expect(stamina).toEqual(freshStamina());
      expect(JSON.stringify(pigeons)).not.toMatch(/stamina|tired|runTime/);
    }
    for (const pose of guest.poses(FakeChannel.time, 1)) expect(pose).not.toHaveProperty('stamina');
  });

  it('laat een gast niet langer rennen door extra of verzonnen invoer te sturen', async () => {
    const { host, guestSide, game, bodies } = await playing();
    let seq = 100000;
    let ran = 0;
    for (let i = 0; i < 5.5 / STEP; i++) {
      for (let j = 0; j < 4; j++) guestSide.send({ type: 'input', seq: ++seq, input: { ...lap(i), stamina: freshStamina() }, stamina: freshStamina() });
      run(STEP, [[host, NO_INPUT]]);
      if (Math.hypot(bodies[1].state.vx, bodies[1].state.vz) > WALK_SPEED + 0.3) ran += STEP;
    }
    expect(game.phase).toBe('playing');
    expect(bodies[1].state.stamina!.tired).toBe(true);
    expect(ran).toBeLessThan(5.2);
  });

  it('is in de lobbytuin onbeperkt, ook na een ronde', async () => {
    const { host, guest } = await playing();
    expect(host.stamina).not.toBeNull();
    expect(guest.stamina).not.toBeNull();
    host.backToGarden();
    run(0.5, [[host, NO_INPUT], [guest, NO_INPUT]]);
    for (let i = 0; i < 8 / STEP; i++) run(STEP, [[host, lap(i)], [guest, lap(i)]]);
    for (const room of [host, guest]) {
      expect(room.stamina).toBeNull();
      expect(Math.abs(room.poses(FakeChannel.time, 1).find((p) => p.id === room.bodyId)!.speed)).toBeGreaterThan(WALK_SPEED + 0.5);
    }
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

describe('Free for All met host en gast', () => {
  const info = (room: HostRoom | GuestRoom) => room.round as FreeForAllInfo;
  const own = (room: HostRoom | GuestRoom) => room.poses(FakeChannel.time, 1).find(({ id }) => id === room.bodyId)!;

  /** Het gevecht is net begonnen en iedereen is te raken. De spelers staan naast elkaar, de AI-dieren doen niets. */
  async function fighting(seed = 6) {
    vi.spyOn(Math, 'random').mockImplementation(seeded(seed));
    const host = new HostRoom(garden, 'Host', 'frog');
    const { guest, guestSide } = await visit(host, 'Gast');
    guest.setAnimal('rooster');
    host.setMode('ffa');
    deliver();
    host.setReady(true);
    guest.setReady(true);
    const still: [HostRoom | GuestRoom, PigeonInput][] = [[host, NO_INPUT], [guest, NO_INPUT]];
    for (let i = 0; i < 30 && host.round?.phase !== 'playing'; i++) run(1, still);
    const { game } = host as unknown as { game: FreeForAllRound };
    vi.spyOn(game as unknown as { fight(): void }, 'fight').mockImplementation(() => {});
    run(START_SAFE_TIME, still);
    const put = (player: number, x: number, z: number, yaw = 0) => {
      const body = game.bodyOf(player)!;
      body.state = { ...body.state, x, z, y: game.map.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0 };
    };
    // Ver genoeg van de AI-dieren, die nu als standbeelden staan.
    game.bodies.filter(({ id }) => id !== host.bodyId && id !== guest.bodyId)
      .forEach((body, i) => {
        const { x, z } = openSpots(game.map, 6)[i]!;
        body.state = { ...body.state, x, z, y: game.map.terrain(x, z) };
      });
    put(0, 0, 0);
    put(1, 0, 0.4);
    run(0.3, still);
    return { host, guest, guestSide, game, still, put };
  }

  it('geeft iedereen zijn eigen dier en laat zien wie AI is', async () => {
    const { host, guest } = await fighting();
    for (const room of [host, guest]) {
      expect(room.round).toMatchObject({ mode: 'ffa', phase: 'playing' });
      const kinds = info(room).fighters.filter(({ player }) => player !== null)
        .map(({ player, body }) => [player, info(room).animals.find(({ id }) => id === body)!.kind]);
      expect(kinds.sort()).toEqual([[0, 'frog'], [1, 'rooster']]);
      expect(info(room).fighters).toHaveLength(8);
    }
  });

  it('laat host en gast dezelfde harten zien, met 100 ms vertraging', async () => {
    const { host, guest, still } = await fighting();
    FakeChannel.delay = 0.1;
    run(STEP, [[host, NO_INPUT], [guest, { ...NO_INPUT, peck: true }]]);
    run(0.5, still);
    const hearts = (room: HostRoom | GuestRoom) => info(room).fighters.find(({ player }) => player === 0)!.hearts;
    expect([hearts(host), hearts(guest)]).toEqual([HEARTS - 1, HEARTS - 1]);
    run(1, still);
    // De duw tegen een gast komt ook goed over: na afloop staat die bij allebei op dezelfde plek.
    const aim = own(host);
    const target = own(guest);
    const yaw = Math.atan2(aim.x - target.x, aim.z - target.z);
    const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
    for (let i = 0; i < 60 && Math.hypot(own(host).x - own(guest).x, own(host).z - own(guest).z) > 0.45; i++) {
      run(STEP, [[host, { ...NO_INPUT, yaw, moveX: dx, moveZ: dz }], [guest, NO_INPUT]]);
    }
    run(0.4, [[host, { ...NO_INPUT, yaw }], [guest, NO_INPUT]]);
    const before = own(guest);
    run(STEP, [[host, { ...NO_INPUT, yaw, peck: true }], [guest, NO_INPUT]]);
    run(1.5, still);
    run(0.3, [[guest, NO_INPUT]]);
    expect(info(guest).fighters.find(({ player }) => player === 1)!.hearts).toBe(HEARTS - 1);
    const after = own(guest);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.15);
    const onHost = host.poses(FakeChannel.time, 1).find(({ id }) => id === guest.bodyId)!;
    expect(Math.hypot(onHost.x - after.x, onHost.z - after.z)).toBeLessThan(0.02);
    expect({ ...info(guest), bodyId: 0 }).toEqual({ ...info(host), bodyId: 0 });
  });

  it('laat een gast niet sneller aanvallen of doorvechten na zijn laatste hart', async () => {
    const { host, guestSide, game, put, still, guest } = await fighting();
    // Honderd pikken in één keer: tijdens het knipperen telt er maar één.
    let seq = 1e6;
    for (let i = 0; i < 100; i++) guestSide.send({ type: 'input', seq: ++seq, input: { ...NO_INPUT, peck: true } });
    run(SAFE_TIME - 0.3, [[host, NO_INPUT]]);
    expect(info(host).fighters.find(({ player }) => player === 0)!.hearts).toBe(HEARTS - 1);
    for (let i = 0; i < HEARTS; i++) {
      run(SAFE_TIME + 0.1, [[host, NO_INPUT]]);
      put(1, 0, 0);
      put(0, 0, 0.4);
      run(STEP, [[host, { ...NO_INPUT, peck: true }]]);
    }
    expect(game.bodyOf(1)!.dead).toBe(true);
    run(0.2, still);
    const { x, z } = own(guest);
    for (let i = 0; i < 30; i++) guestSide.send({ type: 'input', seq: ++seq, input: { ...NO_INPUT, moveX: 1, sprint: true, peck: true } });
    run(1, still);
    expect(own(guest)).toMatchObject({ x, z, dead: true });
    expect(guest.round!.phase).toBe('playing');
  });

  it('gaat door als de gast weggaat, en begint daarna schoon met een andere gamemode', async () => {
    const { host, guest } = await fighting();
    guest.leave();
    run(0.2, [[host, NO_INPUT]]);
    expect(info(host).phase).toBe('playing');
    expect(info(host).fighters.at(-1)).toMatchObject({ player: 1, hearts: 0 });
    host.backToGarden();
    expect([host.round, host.map.id]).toEqual([null, 'garden']);
    host.setMode('petryk');
    host.setReady(true);
    run(5.5, [[host, NO_INPUT]]);
    expect(host.round).toMatchObject({ mode: 'petryk', phase: 'shed' });
    expect(host.poses(FakeChannel.time, 1).some(({ dead }) => dead)).toBe(false);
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

  it('laat wie tijdens een ronde komt alleen meekijken', async () => {
    const host = new HostRoom(garden, 'Thomas');
    const { guest } = await visit(host, 'Sander');
    host.setReady(true);
    guest.setReady(true);
    run(6, [[host, NO_INPUT], [guest, NO_INPUT]]);
    const late = await visit(host, 'Te laat');
    expect(late.guest.round?.bodyId).toBe(NO_BODY);
    expect(host.lobby.players.map(({ watching }) => watching)).toEqual([false, false, true]);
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

const ffaRound: FreeForAllInfo = {
  mode: 'ffa', phase: 'playing', bodyId: 1000, animals: [{ id: 1000, kind: 'frog' }, { id: 1001, kind: 'pigeon' }], timeLeft: 12, arrows: true,
  fighters: [{ body: 1000, player: 0, hearts: 3, hits: 1 }, { body: 1001, player: null, hearts: 0, hits: 0 }], winners: [],
};

const tagRound: TagInfo = {
  mode: 'tag', phase: 'playing', bodyId: 1000, animals: [{ id: 1000, kind: 'frog' }, { id: 1001, kind: 'pigeon' }], timeLeft: 12, tagger: 1, headStart: 0, wait: 2, safe: 0,
  scores: [{ player: 0, body: 1000, seconds: 3 }, { player: 1, body: 1001, seconds: 165 }], winners: [],
};

describe('Tikkertje met host en gast', () => {
  const info = (room: HostRoom | GuestRoom) => room.round as TagInfo;
  const own = (room: HostRoom | GuestRoom) => room.poses(FakeChannel.time, 1).find(({ id }) => id === room.bodyId)!;

  it('begint niet alleen, en laat de gast stilstaan en daarna tikken', async () => {
    // Bij dit getal is de gast de eerste tikker.
    vi.spyOn(Math, 'random').mockImplementation(seeded(1));
    const host = new HostRoom(garden, 'Host', 'frog');
    host.setMode('tag');
    host.setReady(true);
    run(6, [[host, NO_INPUT]]);
    expect([host.round, host.lobby.phase]).toEqual([null, 'garden']);

    const { guest, guestSide } = await visit(host, 'Gast');
    guest.setAnimal('rooster');
    deliver();
    host.setReady(true);
    guest.setReady(true);
    const still: [HostRoom | GuestRoom, PigeonInput][] = [[host, NO_INPUT], [guest, NO_INPUT]];
    for (let i = 0; i < 300 && host.round?.phase !== 'playing'; i++) run(0.1, still);
    for (const room of [host, guest]) {
      expect(info(room)).toMatchObject({ mode: 'tag', phase: 'playing', tagger: 1 });
      expect(info(room).animals.map(({ kind }) => kind).sort()).toEqual(['frog', 'rooster']);
    }
    // Hoeveel hij ook stuurt, tijdens de voorsprong komt hij niet vooruit.
    run(1, still);
    const before = own(guest);
    for (let i = 0; i < 100; i++) guestSide.send({ type: 'input', seq: 1e6 + i, input: { ...NO_INPUT, moveX: 1, sprint: true, peck: true } });
    run(1, still);
    expect(own(guest)).toMatchObject({ x: before.x, z: before.z });
    // Een kapot of onbekend bericht laat alles zoals het was.
    const known = guest.round;
    for (const round of [null, { ...tagRound, tagger: 'ik' }, { ...tagRound, mode: 'verstoppertje' }]) guest['receive']({ type: 'round', round });
    expect(guest.round).toBe(known);
    run(4, still);

    const { game } = host as unknown as { game: TagRound };
    const put = (player: number, x: number, z: number) => {
      const body = game.bodyOf(player)!;
      body.state = { ...body.state, x, z, y: game.map.terrain(x, z), yaw: 0, head: 0, vx: 0, vz: 0, vy: 0 };
    };
    put(0, 0, 0);
    put(1, 0, 0.4);
    // De invoer van hierboven had hoge nummers, dus de gast stuurt nu zelf hogere.
    guestSide.send({ type: 'input', seq: 2e6, input: { ...NO_INPUT, peck: true } });
    run(0.5, still);
    for (const room of [host, guest]) expect(info(room)).toMatchObject({ tagger: 0, safe: 1 });
    guest.leave();
    run(0.3, [[host, NO_INPUT]]);
    expect(info(host)).toMatchObject({ phase: 'over', winners: [], scores: [{ player: 0 }] });
    expect(host.poses(FakeChannel.time, 1)).toHaveLength(1);
    host.backToGarden();
    expect([host.round, host.map.id]).toEqual([null, 'garden']);
  });
});

describe('berichten controleren', () => {
  it('laat een goed bericht over Tikkertje door, zonder extra velden', () => {
    for (const round of [tagRound, { ...tagRound, tagger: null, safe: null }]) {
      expect(parseHostMessage({ type: 'round', round: { ...round, extra: 1 } })).toEqual({ type: 'round', round });
    }
  });

  it('laat een goed bericht over Free for All door, zonder extra velden', () => {
    expect(parseHostMessage({ type: 'round', round: { ...ffaRound, extra: 1 } })).toEqual({ type: 'round', round: ffaRound });
  });

  it('laat een kop op zijn uiterste stand door, ook na het afronden', () => {
    for (const head of [HEAD_LIMIT, -HEAD_LIMIT]) {
      const pigeon = packPigeon(1, { ...spawnPigeon(garden, 1), head });
      expect(parseHostMessage({ type: 'positions', ack: 0, stamina: null, pigeons: [pigeon] })).toMatchObject({ pigeons: [{ head }] });
    }
  });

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
    { type: 'positions', ack: 0, stamina: null, pigeons: [{ id: 1 }] },
    ...[undefined, 3, {}, { ...freshStamina(), left: -1 }, { ...freshStamina(), left: FULL + 1 }, { ...freshStamina(), left: 0.5 }, { ...freshStamina(), tired: 1 }, { ...freshStamina(), runTime: 0 }, { ...freshStamina(), refillPace: 0 }, { ...freshStamina(), refillPace: '1' }]
      .map((stamina) => ({ type: 'positions', ack: 0, stamina, pigeons: [] })),
    ...[HEAD_LIMIT + 0.01, -2, NaN, '1', undefined].map((head) => ({ type: 'positions', ack: 0, stamina: null, pigeons: [{ ...packPigeon(1, spawnPigeon(garden, 1)), head }] })),
    ...[-1, 0.5, '1', undefined].map((life) => ({ type: 'positions', ack: 0, stamina: null, pigeons: [{ ...packPigeon(1, spawnPigeon(garden, 1)), life }] })),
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
    { type: 'round', round: { ...ffaRound, arrows: 1 } },
    { type: 'round', round: { ...ffaRound, winners: ['ik'] } },
    ...[{ hearts: 4 }, { hearts: -1 }, { hits: 0.5 }, { player: 'ik' }, { body: null }].map((wrong) =>
      ({ type: 'round', round: { ...ffaRound, fighters: [{ body: 1000, player: 0, hearts: 3, hits: 1, ...wrong }] } })),
    ...[{ tagger: 'ik' }, { tagger: undefined }, { timeLeft: 181 }, { headStart: -1 }, { headStart: 99 }, { wait: 0.5 }, { safe: -1 }, { scores: null }, { winners: ['ik'] },
      { scores: [{ player: 0, body: 1000, seconds: NaN }] }, { scores: [{ player: null, body: 1000, seconds: 1 }] }, { scores: [{ player: 0, body: 1000, seconds: 500 }] }]
      .map((wrong) => ({ type: 'round', round: { ...tagRound, ...wrong } })),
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

describe('om zich heen kijken', () => {
  it('ziet er bij de host, de gast zelf en een andere gast hetzelfde uit', async () => {
    const host = new HostRoom(garden, 'Host');
    const { guest } = await visit(host, 'Gast');
    const { guest: witness } = await visit(host, 'Kijker');
    FakeChannel.delay = 0.1;
    const view = (room: HostRoom | GuestRoom) => room.poses(FakeChannel.time, 1).find(({ id }) => id === guest.selfId)!;
    const watch = (seconds: number, input: PigeonInput) => {
      run(seconds, [[host, NO_INPUT], [guest, input], [witness, NO_INPUT]]);
      return [host, guest, witness].map(view);
    };
    const start = guest.heading;
    // Alleen de kop, dan ook het lijf, en lopend weer recht.
    for (const { yaw, head } of watch(1, { ...NO_INPUT, yaw: start + 0.7 })) {
      expect(yaw).toBeCloseTo(start, 3);
      expect(head).toBeCloseTo(0.7, 3);
    }
    for (const { yaw, head } of watch(1, { ...NO_INPUT, yaw: start + 2 })) {
      expect(yaw).toBeCloseTo(start + 2 - HEAD_LIMIT, 3);
      expect(head).toBeCloseTo(HEAD_LIMIT, 3);
    }
    for (const { yaw, head } of watch(1, { ...NO_INPUT, yaw: start + 2, moveX: -Math.sin(start + 2), moveZ: -Math.cos(start + 2) })) {
      expect(yaw).toBeCloseTo(start + 2, 3);
      expect(head).toBeCloseTo(0, 3);
    }
  });
});

describe('snel draaien', () => {
  it('gaat bij de host en bij een gast met vertraging dezelfde kant op', async () => {
    const host = new HostRoom(garden, 'Host');
    const { guest } = await visit(host, 'Gast');
    FakeChannel.delay = 0.1;
    const rooms = [host, guest];
    const looks = rooms.map(({ heading }) => {
      const look = new Look();
      look.face(heading);
      return look;
    });
    const totals = [0, 0];
    let seen = 0;
    const hostView = () => lookOf(host.poses(FakeChannel.time, 1).find(({ id }) => id === guest.selfId)!);
    run(0.5, [[host, { ...NO_INPUT, yaw: host.heading }], [guest, { ...NO_INPUT, yaw: guest.heading }]]);
    let last = hostView();
    for (let i = 0; i < 60; i++) {
      if (i < 6) for (const look of looks) look.turn(-0.95, 0);
      const before = rooms.map(({ heading }) => heading);
      run(STEP, rooms.map((room, j) => [room, { ...NO_INPUT, yaw: looks[j]!.steer(room.heading) }]));
      rooms.forEach(({ heading }, j) => {
        const turn = wrapAngle(heading - before[j]!);
        expect(turn).toBeLessThan(1e-3);
        totals[j]! += turn;
      });
      const now = hostView();
      expect(wrapAngle(now - last)).toBeLessThan(1e-3);
      seen += wrapAngle(now - last);
      last = now;
    }
    for (const total of [...totals, seen]) expect(total).toBeCloseTo(-5.7, 2);
  });
});
