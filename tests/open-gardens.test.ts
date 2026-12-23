import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garden } from '../src/maps/garden';
import { Announcer } from '../src/net/announcer';
import { Caller } from '../src/net/caller';
import { GardenList, MAX_LINES } from '../src/net/gardenList';
import { GARDENS_EVERY_MS, GardenWatch } from '../src/net/gardenWatch';
import { GuestRoom, JoinError } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { claimSeat } from '../src/net/listSeat';
import { Network, PREFIX } from '../src/net/network';
import { DEAF, LIST_ADDRESS, MAX_GARDENS, STALE, askGardens, bestGardens, parseGarden, parseGardens, parseListMessage, worthMoving, type OpenGarden } from '../src/net/openGardens';
import { OpenCode } from '../src/net/ownCode';
import { PROTOCOL_VERSION } from '../src/net/protocol';
import { findCompany, findGarden } from '../src/net/quickPlay';
import type { Channel } from '../src/net/room';
import { MAX_PLAYERS } from '../src/sim/lobby';
import { NO_INPUT } from '../src/sim/pigeon';
import { gardenText } from '../src/ui/rows';
import { FakeServer } from './fakePeers';
import { seeded } from './seeded';

const open = (code: string, change: Partial<OpenGarden> = {}): OpenGarden =>
  ({ code, v: PROTOCOL_VERSION, name: `Tuin ${code}`, players: 1, max: 8, mode: 'petryk', playing: false, ...change });

type Side = Channel & { closed: boolean; got: { type: string; [key: string]: unknown }[] };
/** Twee kanten van een lijn die meteen aankomt. */
function line(): [Side, Side] {
  const make = () => ({ onMessage: null, onClose: null, closed: false, got: [] }) as unknown as Side;
  const [a, b] = [make(), make()];
  for (const [from, to] of [[a, b], [b, a]] as const) {
    from.send = (message) => {
      if (from.closed) return;
      to.got.push(message as Side['got'][number]);
      to.onMessage?.(message);
    };
    from.close = () => {
      if (from.closed) return;
      from.closed = to.closed = true;
      to.onClose?.();
    };
  }
  return [a, b];
}

let server: FakeServer;
let hosts: Host[];
beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  hosts = [];
});
afterEach(() => vi.useRealTimers());

/** Iemand met een open tuin, zonder beeld. */
class Host {
  readonly caller = new Caller(server.make);
  readonly entrance = new Network(new OpenCode(), server.make);
  readonly announcer: Announcer;
  readonly room: HostRoom;
  constructor(readonly name: string, seed: string) {
    this.room = new HostRoom(garden, name);
    this.announcer = new Announcer({ call: () => this.caller.call(LIST_ADDRESS, 5000), claim: () => claimSeat(server.make), random: seeded(seed.charCodeAt(0)) });
    this.entrance.onVisitor = (channel) => this.room.accept(channel, { keep: false, open: true });
    void this.entrance.start().then(() => this.announcer.open(() => ({ ...this.room.status, code: this.entrance.code })));
    hosts.push(this);
  }
  close({ crash = false } = {}): void {
    hosts = hosts.filter((host) => host !== this);
    if (crash) return;
    this.announcer.close();
    this.entrance.stop();
    this.caller.close();
  }
}

async function pass(seconds: number): Promise<void> {
  for (let i = 0; i < seconds * 10; i++) {
    await vi.advanceTimersByTimeAsync(100);
    for (const { room, announcer } of hosts) {
      room.step(NO_INPUT, Date.now() / 1000);
      announcer.tick(Date.now() / 1000);
    }
  }
}

async function look(seconds = 6): Promise<string[] | string> {
  const answer = new Caller(server.make).call(LIST_ADDRESS, 5000).then(askGardens)
    .then((gardens) => gardens.map(({ name }) => name).sort(), (error: JoinError) => error.reason);
  await pass(seconds);
  return answer;
}
const keepers = () => hosts.filter(({ announcer }) => announcer.isKeeper).map(({ name }) => name);

describe('de lijst met open tuinen', () => {
  it('bestaat niet zonder open tuin', async () => expect(await look()).toBe('not-found'));

  it('laat iedereen met een open tuin zien, en één van hen houdt hem bij', async () => {
    for (const name of ['A', 'B', 'C', 'D']) new Host(name, name);
    await pass(25);
    expect(keepers()).toHaveLength(1);
    expect(await look()).toEqual(['A', 'B', 'C', 'D']);
  });

  it.each([{ crash: false }, { crash: true }])('gaat over naar een ander als de lijst-houder wegvalt: %j', async (how) => {
    for (const name of ['A', 'B', 'C']) new Host(name, name);
    await pass(25);
    const keeper = hosts.find(({ announcer }) => announcer.isKeeper)!;
    if (how.crash) server.registered.get(PREFIX + LIST_ADDRESS)!.die();
    keeper.close(how);
    // Na een crash hoort niemand iets. Dan duurt het tot de anderen de stilte opmerken.
    await pass(how.crash ? DEAF + 30 : 30);
    expect(keepers()).toHaveLength(1);
    expect(await look()).toEqual(hosts.map(({ name }) => name).sort());
    expect(await look()).not.toContain(keeper.name);
  });

  it('haalt een tuin die dichtgaat er meteen af', async () => {
    const [a] = [new Host('A', 'A'), new Host('B', 'B')];
    await pass(25);
    const other = hosts.find(({ announcer }) => !announcer.isKeeper)!;
    other.close();
    await pass(1);
    expect(await look()).toEqual([other === a ? 'B' : 'A']);
  });

  it('kent nooit lang twee lijst-houders, ook niet als het internet van de eerste hapert', async () => {
    for (const name of ['A', 'B', 'C']) new Host(name, name);
    await pass(25);
    const first = hosts.find(({ announcer }) => announcer.isKeeper)!;
    // De server verliest hem, en een ander pakt het adres voordat hij terug is.
    server.registered.get(PREFIX + LIST_ADDRESS)!.disconnect();
    expect(first.announcer.isKeeper).toBe(false);
    await pass(30);
    expect(keepers()).toHaveLength(1);
    expect(await look()).toEqual(['A', 'B', 'C']);
  });

  it('meldt snel dat er spelers bij kwamen', async () => {
    new Host('A', 'A');
    new Host('B', 'B');
    await pass(25);
    const other = hosts.find(({ announcer }) => !announcer.isKeeper)!;
    const [hostSide, guestSide] = line();
    other.room.accept(hostSide);
    guestSide.send({ type: 'join', v: PROTOCOL_VERSION, name: 'Gast', animal: 'pigeon', key: 'x', open: false });
    await pass(3);
    const caller = new Caller(server.make);
    const [gardens] = await Promise.all([caller.call(LIST_ADDRESS).then(askGardens), pass(1)]);
    expect(gardens.find(({ name }) => name === other.name)?.players).toBe(2);
  });

  it('loopt niet vast op een valse lijst-houder die alles aanneemt en niets zegt', async () => {
    const fake = await Promise.all([claimSeat(server.make), pass(1)]).then(([seat]) => seat);
    fake.onVisitor = () => {};
    const host = new Host('A', 'A');
    await pass(DEAF * 3);
    expect(host.entrance.status).toBe('online');
    expect(host.room.lobby.players).toHaveLength(1);
    expect(await look(8)).toBe('failed');
    // Zodra die weg is, werkt de lijst weer.
    fake.leave();
    await pass(DEAF + 15);
    expect(await look()).toEqual(['A']);
  });

  it('laat zijn oude adres los als de tuin dichtgaat, ook midden in een poging', async () => {
    const host = new Host('A', 'A');
    await vi.advanceTimersByTimeAsync(5);
    host.close();
    await pass(20);
    expect(server.registered.size).toBe(0);
  });

  it('staat los van de lijst van een andere versie van het lijst-bericht', () => expect(LIST_ADDRESS).toMatch(/^lijst-\d+$/));
});

describe('wie de lijst bijhoudt, vertrouwt niemand', () => {
  const make = () => new GardenList(() => open('AAAAA'), 0);

  it('zet een tuin erop en vergeet hem als die niets meer zegt', () => {
    const list = make();
    const [near, far] = line();
    list.accept(near);
    far.send({ type: 'open', garden: open('BBBBB') });
    expect(far.got).toEqual([{ type: 'ok' }]);
    expect(list.gardens.map(({ code }) => code)).toEqual(['AAAAA', 'BBBBB']);
    list.tick(STALE - 1);
    expect(list.gardens).toHaveLength(2);
    list.tick(STALE + 1);
    expect(list.gardens).toHaveLength(1);
    expect(far.closed).toBe(true);
  });

  it('kent per lijn maar één tuin en laat niemand een ander overschrijven', () => {
    const list = make();
    const lines = [line(), line()];
    for (const [near] of lines) list.accept(near);
    lines[0]![1].send({ type: 'open', garden: open('BBBBB') });
    lines[0]![1].send({ type: 'open', garden: open('CCCCC') });
    lines[1]![1].send({ type: 'open', garden: open('AAAAA', { name: 'Nep' }) });
    lines[1]![1].send({ type: 'open', garden: open('CCCCC', { name: 'Nep' }) });
    expect(list.gardens.map(({ name }) => name)).toEqual(['Tuin AAAAA', 'Tuin CCCCC']);
  });

  it('hangt op bij te veel berichten, te veel lijnen en wie niets zegt', () => {
    const list = make();
    const [near, far] = line();
    list.accept(near);
    for (let i = 0; i < 100; i++) far.send({ type: 'list' });
    expect(far.closed).toBe(true);
    expect(far.got.length).toBeLessThan(10);
    const many = Array.from({ length: MAX_LINES + 10 }, line);
    for (const [side] of many) list.accept(side);
    expect(many.filter(([, side]) => side.closed)).toHaveLength(10);
    list.tick(6);
    expect(many.every(([, side]) => side.closed)).toBe(true);
  });

  it('stuurt nooit meer dan het maximum', () => {
    const list = make();
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < MAX_LINES; i++) {
      const [near, far] = line();
      list.accept(near);
      far.send({ type: 'open', garden: open(`BBB${letters[i % 31]}${letters[Math.floor(i / 31)]}`) });
    }
    expect(list.gardens).toHaveLength(MAX_GARDENS);
  });

  it.each([
    null, 5, 'list', [], {}, { type: 'open' }, { type: 'open', garden: null }, { type: 'open', garden: open('00000') }, { type: 'open', garden: open('AAAAA', { players: 0 }) },
    { type: 'open', garden: open('AAAAA', { players: 1.5 }) }, { type: 'open', garden: open('AAAAA', { name: 'x'.repeat(9999) }) }, { type: 'open', garden: { ...open('AAAAA'), v: 'x' } },
    { type: 'open', garden: { ...open('AAAAA'), code: 'A'.repeat(9999) } }, { type: 'gardens', gardens: [] },
  ])('negeert onzin: %j', (data) => {
    expect(parseListMessage(data)).toBeNull();
    const list = make();
    const [near, far] = line();
    list.accept(near);
    far.send(data);
    expect(list.gardens).toHaveLength(1);
  });
});

describe('wie de lijst leest, vertrouwt die ook niet', () => {
  it('houdt over wat klopt en gooit de rest weg', () => {
    const gardens = parseGardens({ type: 'gardens', gardens: [open('AAAAA'), null, open('AAAAA', { name: 'dubbel' }), { code: 'BBBBB' }, open('CCCCC', { mode: 'onbekend' as never }), 7] })!;
    expect(gardens.map(({ code, mode }) => [code, mode])).toEqual([['AAAAA', 'petryk'], ['CCCCC', null]]);
    expect(parseGardens({ type: 'gardens', gardens: 'x' })).toBeNull();
    expect(parseGardens({ type: 'gardens', gardens: Array.from({ length: 5000 }, () => open('AAAAA')) })).toHaveLength(1);
  });

  it('bewaart alleen bekende velden en maakt een naam kort en veilig', () => {
    const parsed = parseGarden({ ...open('AAAAA', { name: '<img src=x onerror=alert(1)>\u202E' }), plek: 'Utrecht' })!;
    expect(Object.keys(parsed).sort()).toEqual(['code', 'max', 'mode', 'name', 'players', 'playing', 'v']);
    expect(Array.from(parsed.name).length).toBeLessThanOrEqual(16);
  });

  it('laat vol en een andere versie zien, maar niet kiezen', () => {
    expect(gardenText(open('AAAAA', { players: 3 }))).toEqual({ text: 'Petryk, 3 van 8 spelers', canJoin: true });
    expect(gardenText(open('AAAAA', { players: 8 }))).toEqual({ text: 'Petryk, 8 van 8 spelers, vol', canJoin: false });
    expect(gardenText(open('AAAAA', { v: 1, mode: null }))).toEqual({ text: '1 van 8 spelers, andere versie van het spel', canJoin: false });
  });

  it('vraagt de lijst alleen op zolang iemand kijkt', async () => {
    const ask = vi.fn().mockRejectedValueOnce(new JoinError('not-found')).mockRejectedValueOnce(new JoinError('failed')).mockResolvedValue([open('AAAAA')]);
    const watch = new GardenWatch(ask, () => {});
    watch.open();
    expect(watch.found).toBe('checking');
    await vi.advanceTimersByTimeAsync(10);
    expect(watch.found).toEqual([]);
    await vi.advanceTimersByTimeAsync(GARDENS_EVERY_MS);
    expect(watch.found).toBe('failed');
    await vi.advanceTimersByTimeAsync(GARDENS_EVERY_MS);
    expect(watch.found).toHaveLength(1);
    watch.close();
    await vi.advanceTimersByTimeAsync(GARDENS_EVERY_MS * 5);
    expect(ask).toHaveBeenCalledTimes(3);
  });
});

describe('snel spelen', () => {
  it('kiest de volste tuin met plek, en nooit de eigen tuin of een andere versie', () => {
    const gardens = [open('AAAAA', { players: 2 }), open('BBBBB', { players: 8 }), open('CCCCC', { players: 5 }), open('DDDDD', { players: 7, v: 1 }), open('EEEEE', { players: 6 })];
    expect(bestGardens(gardens, 'EEEEE').map(({ code }) => code)).toEqual(['CCCCC', 'AAAAA']);
  });

  const room = () => ({ leave: vi.fn() }) as unknown as GuestRoom;

  it('probeert de volgende als een tuin niet bestaat, en geeft het na een paar op', async () => {
    const gardens = ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE'].map((code) => open(code));
    const inside = room();
    const visit = vi.fn(async ({ code }: OpenGarden) => {
      if (code !== 'CCCCC') throw new JoinError('not-found');
      return inside;
    });
    const search = { ask: async () => gardens, visit, ownCode: null, wanted: () => true };
    expect((await findGarden(search))?.room).toBe(inside);
    visit.mockRejectedValue(new JoinError('not-found')).mockClear();
    expect(await findGarden(search)).toBeNull();
    expect(visit).toHaveBeenCalledTimes(3);
  });

  it('gaat verder zonder lijst, en stopt als je niet meer wilt', async () => {
    const base = { visit: async () => room(), ownCode: null, wanted: () => true };
    expect(await findGarden({ ...base, ask: () => Promise.reject(new JoinError('failed')) })).toBeNull();
    const late = room();
    let wanted = true;
    const visit = async () => {
      wanted = false;
      return late;
    };
    expect(await findGarden({ ask: async () => [open('AAAAA')], visit, ownCode: null, wanted: () => wanted })).toBeNull();
    expect(late.leave).toHaveBeenCalled();
  });

  it('laat van twee wachtenden er precies één verhuizen', async () => {
    const gardens = [open('AAAAA'), open('BBBBB')];
    expect([worthMoving(gardens, 'AAAAA')?.code, worthMoving(gardens, 'BBBBB')?.code]).toEqual([undefined, 'AAAAA']);
    expect(worthMoving([...gardens, open('ZZZZZ', { players: 2 })], 'AAAAA')?.code).toBe('ZZZZZ');
    const search = { ask: async () => gardens, visit: async () => room(), wanted: () => true };
    expect(await findCompany({ ...search, ownCode: 'AAAAA' })).toBeNull();
    expect((await findCompany({ ...search, ownCode: 'BBBBB' }))?.garden.code).toBe('AAAAA');
  });

  it('brengt je echt in een open tuin', async () => {
    const host = new Host('A', 'A');
    await pass(10);
    const caller = new Caller(server.make);
    const [found] = await Promise.all([findGarden({
      ask: async () => askGardens(await caller.call(LIST_ADDRESS)), ownCode: null, wanted: () => true,
      visit: async ({ code }) => GuestRoom.join(await caller.call(code), garden, 'Gast', 'frog', 'sleutel', true),
    }), pass(3)]);
    expect(found?.room.lobby.players.map(({ name }) => name)).toEqual(['A', 'Gast']);
    expect(found?.room.keep).toBe(false);
    expect(host.room.lobby.players).toHaveLength(2);
  });
});

describe('wie de baas is over een tuin', () => {
  const enter = (host: HostRoom, key: string, how: { open?: boolean; viaOpen?: boolean } = {}) => {
    const [hostSide, guestSide] = line();
    host.accept(hostSide, { keep: !how.viaOpen, open: how.viaOpen === true });
    guestSide.send({ type: 'join', v: PROTOCOL_VERSION, name: 'Gast', animal: 'pigeon', key, open: how.open === true });
    return guestSide;
  };
  const reason = (side: Side) => side.got.find(({ type }) => type === 'error')?.reason;

  it('kan iemand eruit zetten, en die komt niet terug', () => {
    const host = new HostRoom(garden, 'Host');
    const guest = enter(host, 'a');
    const friend = enter(host, 'b');
    host.remove(host.lobby.players[1]!.id);
    expect(reason(guest)).toBe('removed');
    expect(guest.closed).toBe(true);
    expect(host.lobby.players).toHaveLength(2);
    expect(reason(enter(host, 'a'))).toBe('removed');
    expect(reason(enter(host, 'a', { open: true, viaOpen: true }))).toBe('removed');
    expect(reason(friend)).toBeUndefined();
    expect(host.lobby.players).toHaveLength(2);
    host.remove(0);
    host.remove(99);
    expect(host.lobby.players).toHaveLength(2);
  });

  it('kan ook tijdens een ronde iemand eruit zetten', () => {
    const host = new HostRoom(garden, 'Host');
    const guest = enter(host, 'a');
    enter(host, 'b');
    host.setReady(true);
    guest.send({ type: 'ready', ready: true });
    host.lobby.players.slice(2).forEach(({ id }) => host.remove(id));
    for (let i = 0; i < 200; i++) host.step(NO_INPUT, i / 30);
    expect(host.round).not.toBeNull();
    host.remove(1);
    expect(reason(guest)).toBe('removed');
    for (let i = 200; i < 400; i++) host.step(NO_INPUT, i / 30);
    expect(host.lobby.players).toHaveLength(1);
  });

  it('laat niemand via de lijst in een besloten tuin', () => {
    const host = new HostRoom(garden, 'Host');
    expect(reason(enter(host, 'a', { open: true }))).toBe('not-open');
    expect(host.lobby.players).toHaveLength(1);
    expect(reason(enter(host, 'a', { open: true, viaOpen: true }))).toBeUndefined();
  });

  it('laat hooguit het maximum toe, ook via de open ingang', () => {
    const host = new HostRoom(garden, 'Host');
    for (let i = 0; i < 12; i++) enter(host, `k${i}`, { open: true, viaOpen: true });
    expect(host.lobby.players).toHaveLength(MAX_PLAYERS);
  });

  it('stuurt niet eindeloos door als een gast steeds van naam verandert', () => {
    const host = new HostRoom(garden, 'Host');
    const guest = enter(host, 'a');
    const before = guest.got.length;
    for (let i = 0; i < 500; i++) guest.send({ type: 'name', name: `Naam ${i}` });
    expect(guest.got.length - before).toBeLessThanOrEqual(10);
    for (let i = 0; i < 60; i++) host.step(NO_INPUT, i / 30);
    guest.send({ type: 'name', name: 'Later' });
    expect(host.lobby.players[1]!.name).toBe('Later');
  });
});
