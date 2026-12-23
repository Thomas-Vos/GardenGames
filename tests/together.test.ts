import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garden } from '../src/maps/garden';
import { Caller } from '../src/net/caller';
import { CODE_LENGTH, parseCode } from '../src/net/code';
import { Door, MAX_ANSWERS, MAX_WAITING, refuse } from '../src/net/door';
import { FRIENDS_EVERY_MS, FriendWatch, Friends, MAX_FRIENDS } from '../src/net/friends';
import { askStatus, parseStatus, type GardenStatus } from '../src/net/gardenStatus';
import { GuestRoom, JoinError, type JoinProblem } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { inviteLink, readInvite } from '../src/net/invite';
import { Network, OCCUPIED_LIMIT_MS, PREFIX } from '../src/net/network';
import { OwnCode, claimTabKey } from '../src/net/ownCode';
import { PROTOCOL_VERSION } from '../src/net/protocol';
import type { Channel } from '../src/net/room';
import { TRIP_LIMIT_MS, Travel, type Trip } from '../src/net/travel';
import type { AnimalKind } from '../src/sim/animals';
import { MAX_PLAYERS } from '../src/sim/lobby';
import { NO_INPUT } from '../src/sim/pigeon';
import type { Store } from '../src/storage';
import { presenceText } from '../src/ui/rows';
import { tripProblem, tripText } from '../src/ui/messages';
import { FakeServer, fakeLocks, memoryStore } from './fakePeers';

let server: FakeServer;
let players: Player[];
beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  players = [];
});
afterEach(() => vi.useRealTimers());

/** Alles wat één tabblad van het spel doet, zonder beeld. */
class Player {
  room: HostRoom | GuestRoom;
  readonly network: Network<OwnCode>;
  readonly caller = new Caller(server.make);
  readonly travel: Travel;
  readonly problems: JoinProblem[] = [];
  readonly tabStore: Store;
  readonly ready: Promise<unknown>;
  key = '';

  constructor(
    readonly name: string,
    readonly browser: { store: Store; locks: ReturnType<typeof fakeLocks> } = { store: memoryStore(), locks: fakeLocks() },
    tab: Store = memoryStore(),
    readonly animal: AnimalKind = 'pigeon',
  ) {
    this.tabStore = tab;
    this.held = browser.locks.openTab();
    this.room = new HostRoom(garden, name, animal);
    this.network = new Network(new OwnCode(browser.store, tab, this.held.hold), server.make);
    this.network.onVisitor = (channel) => {
      if (this.room instanceof HostRoom) this.room.accept(channel, { keep: !this.network.own.temporary, open: false });
      else refuse(channel, 'host-away');
    };
    this.travel = new Travel(tab, {
      visit: ({ code }) => this.visit(code),
      arrive: (room, { code }) => this.arrive(room, code),
      failed: (problem) => this.problems.push(problem),
      changed: () => {},
    });
    this.ready = Promise.all([this.network.start(), claimTabKey(tab, this.held.hold).then((key) => (this.key = key))]);
    players.push(this);
  }
  private readonly held: { hold: ReturnType<ReturnType<typeof fakeLocks>['openTab']>['hold']; closeTab(): void };

  get code(): string {
    return this.network.code;
  }
  get names(): string[] {
    return this.room.lobby.players.map(({ name }) => name);
  }
  async visit(code: string): Promise<GuestRoom> {
    await this.ready;
    if (code === this.code) throw new JoinError('own-code');
    return GuestRoom.join(await this.caller.call(code), garden, this.name, this.animal, this.key);
  }
  arrive(room: GuestRoom, code: string): void {
    const host = room.lobby.players[0]!.name;
    this.room.leave();
    this.room = room;
    this.travel.remember({ code, host, open: false });
    room.onEnd = (reason) => {
      this.room = new HostRoom(garden, this.name, this.animal);
      this.problems.push(reason);
      if (reason === 'host-gone' || reason === 'lost') this.travel.depart({ code, host, kind: 'lost', open: false });
      else this.travel.stop();
    };
  }
  /** Sluit de pagina. `crash` is alsof de stroom uitvalt: niemand hoort iets. */
  close({ crash = false } = {}): void {
    players = players.filter((player) => player !== this);
    this.held.closeTab();
    if (crash) return;
    this.room.leave(true);
    this.network.stop();
    this.caller.close();
  }
  /** Zoals F5: hetzelfde tabblad in dezelfde browser begint opnieuw. */
  refresh(): Player {
    this.close();
    const next = new Player(this.name, this.browser, this.tabStore, this.animal);
    const { remembered } = next.travel;
    if (remembered) next.travel.depart({ ...remembered, kind: 'return' });
    return next;
  }
}

async function pass(seconds: number): Promise<void> {
  for (let i = 0; i < seconds * 30; i++) {
    await vi.advanceTimersByTimeAsync(1000 / 30);
    for (const player of players) player.room.step(NO_INPUT, Date.now() / 1000);
  }
}

async function visit(guest: Player, host: Player): Promise<void> {
  const joining = guest.visit(host.code);
  joining.catch(() => {});
  await pass(1);
  guest.arrive(await joining, host.code);
  await pass(0.5);
}

describe('je eigen kamercode', () => {
  const claim = async (browser: Store, tab: Store, locks = fakeLocks()) => {
    const { hold, closeTab } = locks.openTab();
    const own = new OwnCode(browser, tab, hold);
    await own.claim();
    return { own, closeTab };
  };

  it('blijft hetzelfde na verversen', async () => {
    const browser = memoryStore();
    const locks = fakeLocks();
    const first = await claim(browser, memoryStore(), locks);
    first.closeTab();
    const second = await claim(browser, memoryStore(), locks);
    expect(first.own.code).toHaveLength(CODE_LENGTH);
    expect(second.own.code).toBe(first.own.code);
    expect(second.own.token).toBe(first.own.token);
    expect(second.own.temporary).toBe(false);
  });

  it('is in een tweede tabblad tijdelijk, en ook dat tabblad houdt zijn code na verversen', async () => {
    const browser = memoryStore();
    const locks = fakeLocks();
    const tab = memoryStore();
    const first = await claim(browser, memoryStore(), locks);
    const second = await claim(browser, tab, locks);
    expect(second.own.temporary).toBe(true);
    expect(second.own.code).not.toBe(first.own.code);
    expect(second.own.isMine(first.own.code)).toBe(true);
    expect(second.own.isMine(second.own.code)).toBe(false);
    second.closeTab();
    const again = await claim(browser, tab, locks);
    expect(again.own.code).toBe(second.own.code);
    // Een gekopieerd tabblad neemt de tijdelijke code mee, maar mag hem niet ook gebruiken.
    const copy = await claim(browser, memoryStore(Object.fromEntries([...tab.data].map(([key, value]) => [key, JSON.parse(value)]))), locks);
    expect([first.own.code, again.own.code]).not.toContain(copy.own.code);
  });

  it('is na Nieuwe code een andere, ook de volgende keer', async () => {
    const browser = memoryStore();
    const locks = fakeLocks();
    const { own, closeTab } = await claim(browser, memoryStore(), locks);
    const { code, token } = own;
    await own.renew();
    expect(own.code).not.toBe(code);
    expect(own.token).not.toBe(token);
    closeTab();
    expect((await claim(browser, memoryStore(), locks)).own.code).toBe(own.code);
  });

  it.each([['onzin'], [{ code: 'O0O0O', token: 'x' }], [{ code: 'ABCDE' }], [[1, 2]], [{ code: 5, token: null }]])('negeert kapotte opslag: %j', async (saved) => {
    const { own } = await claim(memoryStore({ 'garden-games-code': saved }), memoryStore());
    expect(parseCode(own.code)).toBe(own.code);
    expect(own.token).toMatch(/^[0-9a-f]{24}$/);
  });

  it('neemt geen verbinding over als tabbladen elkaar niet kunnen zien', async () => {
    const browser = memoryStore();
    const { hold } = fakeLocks().openTab();
    const one = new OwnCode(browser, memoryStore(), hold, false);
    const two = new OwnCode(browser, memoryStore(), fakeLocks().openTab().hold, false);
    await one.claim();
    await two.claim();
    expect(two.code).toBe(one.code);
    expect(two.token).not.toBe(one.token);
  });
});

describe('de code bij de PeerJS-server', () => {
  it('neemt na een crash de eigen oude verbinding meteen over', async () => {
    const host = new Player('Host');
    await pass(1);
    host.close({ crash: true });
    const again = new Player('Host', host.browser);
    await pass(1);
    expect(again.code).toBe(host.code);
    expect(again.network.status).toBe('online');
  });

  it('blijft een bezette code opnieuw proberen, met een melding', async () => {
    const browser = { store: memoryStore(), locks: fakeLocks() };
    const first = new Player('Host', browser);
    await pass(1);
    const { code } = first;
    first.close();
    const other = server.occupy(PREFIX + code);
    const host = new Player('Host', browser);
    await pass(30);
    expect(host.network.status).toBe('occupied');
    expect(host.code).toBe(code);
    server.registered.delete(PREFIX + code);
    expect(other).toBeDefined();
    await pass(4);
    expect(host.network.status).toBe('online');
    expect(host.code).toBe(code);
    expect(host.network.own.temporary).toBe(false);
  });

  it('kiest pas na ruime tijd een tijdelijke code en bewaart de vaste', async () => {
    const browser = { store: memoryStore(), locks: fakeLocks() };
    const first = new Player('Host', browser);
    await pass(1);
    const { code } = first;
    first.close();
    server.occupy(PREFIX + code);
    const host = new Player('Host', browser);
    await pass(OCCUPIED_LIMIT_MS / 1000 - 5);
    expect(host.code).toBe(code);
    await pass(12);
    expect(host.code).not.toBe(code);
    expect(host.network.own.temporary).toBe(true);
    expect(host.network.status).toBe('online');
    server.registered.delete(PREFIX + code);
    const next = host.refresh();
    await pass(1);
    expect(next.code).toBe(code);
  });

  it('geeft twee tabbladen elk een eigen tuin, en de een kan bij de ander op bezoek', async () => {
    const one = new Player('Een');
    await pass(1);
    const two = new Player('Twee', one.browser);
    await pass(1);
    expect([one.network.status, two.network.status]).toEqual(['online', 'online']);
    expect(two.code).not.toBe(one.code);
    await visit(two, one);
    expect(one.names).toEqual(['Een', 'Twee']);
  });

  it('laat de oude code na Nieuwe code meteen niet meer werken', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    const { code } = host;
    void host.network.renew();
    await pass(1);
    await expect(Promise.all([guest.visit(code), pass(1)])).rejects.toMatchObject({ reason: 'not-found' });
    await visit(guest, host);
    expect(host.names).toEqual(['Host', 'Gast']);
  });

  it('komt terug als de server even weg was, en houdt zijn gasten', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    server.down = true;
    server.registered.get(PREFIX + host.code)!.disconnect();
    await pass(5);
    expect(host.network.status).toBe('offline');
    server.down = false;
    await pass(12);
    expect(host.network.status).toBe('online');
    expect(host.names).toEqual(['Host', 'Gast']);
  });
});

describe('bellen', () => {
  it('vertelt een host niet wat jouw kamercode is', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    expect(server.visits).toHaveLength(1);
    expect(server.visits[0]!.from).not.toContain(guest.code);
  });

  it('houdt antwoorden uit elkaar als er meer tegelijk belt', async () => {
    const host = new Player('Host');
    await pass(1);
    const caller = new Caller(server.make);
    const results = Promise.allSettled([caller.call('AAAAA'), caller.call(host.code), caller.call('BBBBB')]);
    await pass(1);
    expect((await results).map((result) => (result.status === 'fulfilled' ? 'open' : (result.reason as JoinError).reason))).toEqual(['not-found', 'open', 'not-found']);
  });

  it('zegt het als de server weg is, en hangt op als niemand meer belt', async () => {
    server.down = true;
    const caller = new Caller(server.make);
    await expect(Promise.all([caller.call('AAAAA'), pass(1)])).rejects.toMatchObject({ reason: 'offline' });
    server.down = false;
    await expect(Promise.all([caller.call('AAAAA'), pass(1)])).rejects.toMatchObject({ reason: 'not-found' });
    expect(server.registered.size).toBe(1);
    await pass(25);
    expect(server.registered.size).toBe(0);
  });
});

describe('uitnodigingslink', () => {
  it('zet de code achter het hekje, waar de website hem niet ziet', () => {
    const link = inviteLink('https://voorbeeld.nl/GardenGames/#tuin=ABCDE', 'FGHJK');
    expect(link).toBe('https://voorbeeld.nl/GardenGames/#tuin=FGHJK');
    expect(readInvite(new URL(link).hash)).toBe('FGHJK');
  });

  it.each([
    ['', null], ['#', null], ['#iets', null], ['#tuin=abcde', 'ABCDE'], ['#Tuin=ABCDE.', 'ABCDE'], ['#tuin=ABCDE)', 'ABCDE'],
    ['#tuin=', 'bad'], ['#tuin=ABCD', 'bad'], ['#tuin=ABCD0', 'bad'], ['#tuin=<img src=x>', 'bad'], ['#tuin=%E0%A4%A', 'bad'], [`#tuin=${'A'.repeat(5000)}`, 'bad'],
  ])('leest %s', (hash, expected) => expect(readInvite(hash)).toBe(expected));
});

/** Twee kanten van een lijn die meteen aankomt. */
function line(): [Channel, Channel & { closed: boolean; got: unknown[] }] {
  const make = () => ({ onMessage: null, onClose: null, closed: false, got: [] }) as unknown as Channel & { closed: boolean; got: unknown[] };
  const [a, b] = [make(), make()];
  const wire = (from: typeof a, to: typeof a) => {
    from.send = (message) => {
      to.got.push(message);
      to.onMessage?.(message);
    };
    from.close = () => {
      from.closed = true;
      if (!to.closed) to.onClose?.();
      to.closed = true;
    };
  };
  wire(a, b);
  wire(b, a);
  return [a, b];
}

const status: GardenStatus = { v: PROTOCOL_VERSION, name: 'Host', players: 2, max: 8, mode: 'petryk', playing: false, away: false };

describe('vragen hoe het gaat', () => {
  it('krijgt antwoord zonder in de tuin te komen', async () => {
    const host = new HostRoom(garden, 'Host');
    const [hostSide, guestSide] = line();
    host.accept(hostSide);
    const answer = await askStatus(guestSide);
    expect(answer).toEqual({ v: PROTOCOL_VERSION, name: 'Host', players: 1, max: MAX_PLAYERS, mode: 'impostor', playing: false, away: false });
    expect(host.lobby.players).toHaveLength(1);
    expect(guestSide.closed).toBe(true);
  });

  it('krijgt na te veel vragen even geen antwoord, maar binnenkomen kan nog', () => {
    const host = new HostRoom(garden, 'Host');
    const ask = () => {
      const [hostSide, guestSide] = line();
      host.accept(hostSide);
      guestSide.send({ type: 'ask' });
      expect(guestSide.closed).toBe(true);
      return guestSide.got.length;
    };
    expect(Array.from({ length: 50 }, ask).filter(Boolean)).toHaveLength(MAX_ANSWERS);
    const [hostSide, guestSide] = line();
    host.accept(hostSide);
    guestSide.send({ type: 'join', v: PROTOCOL_VERSION, name: 'Gast', animal: 'pigeon', key: '', open: false });
    expect(host.lobby.players).toHaveLength(2);
    host.step(NO_INPUT, 3);
    host.step(NO_INPUT, 4.5);
    expect(ask()).toBe(1);
  });

  it('stuurt iemand niet weg die binnenkwam voordat de tuin de tijd wist', () => {
    const host = new HostRoom(garden, 'Host');
    const [hostSide, guestSide] = line();
    host.accept(hostSide);
    guestSide.send({ type: 'join', v: PROTOCOL_VERSION, name: 'Gast', animal: 'pigeon', key: '', open: false });
    host.step(NO_INPUT, 500);
    host.step(NO_INPUT, 501);
    expect(host.lobby.players).toHaveLength(2);
  });

  it('laat niet eindeloos veel mensen zwijgend voor de deur staan', () => {
    const door = new Door(() => status);
    const lines = Array.from({ length: MAX_WAITING + 5 }, line);
    for (const [hostSide] of lines) door.knock(hostSide, () => {});
    expect(lines.filter(([, guest]) => guest.closed)).toHaveLength(5);
    door.tick(100);
    expect(lines.filter(([, guest]) => guest.closed)).toHaveLength(5);
    door.tick(109);
    expect(lines.every(([, guest]) => guest.closed)).toBe(true);
  });

  it.each([
    null, 'status', { type: 'status' }, { type: 'status', ...status, players: -1 }, { type: 'status', ...status, players: 1e9 },
    { type: 'status', ...status, name: 'x'.repeat(201) }, { type: 'status', ...status, name: { toString: 'x' } }, { type: 'status', ...status, away: 1 },
  ])('gelooft geen onzin: %j', (data) => expect(parseStatus(data)).toBeNull());

  it('leest ook een andere versie, en maakt de naam veilig', () => {
    const other = parseStatus({ type: 'status', ...status, v: 999, mode: 'nieuw', name: '  <b>\u202Elange naam die niet past</b>  ', extra: 1 })!;
    expect(other.mode).toBeNull();
    expect(Array.from(other.name).length).toBeLessThanOrEqual(16);
    expect(presenceText(other)).toEqual({ text: 'online, met een andere versie van het spel', canJoin: false });
  });

  it('wacht niet eeuwig op een oude versie die geen antwoord geeft', async () => {
    const [, guestSide] = line();
    await expect(Promise.all([askStatus(guestSide), vi.advanceTimersByTimeAsync(7000)])).rejects.toMatchObject({ reason: 'failed' });
  });
});

describe('vrienden', () => {
  it('onthoudt waar je was, de laatste bovenaan, en niet te veel', () => {
    const store = memoryStore();
    const friends = new Friends(store);
    friends.add('ABCDE', 'Sander');
    friends.add('FGHJK', 'Thomas');
    friends.add('ABCDE', 'Sander 2');
    expect(new Friends(store).list).toEqual([{ code: 'ABCDE', name: 'Sander 2' }, { code: 'FGHJK', name: 'Thomas' }]);
    friends.remove('ABCDE');
    expect(new Friends(store).list).toEqual([{ code: 'FGHJK', name: 'Thomas' }]);
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < 30; i++) friends.add(`AAAA${letters[i]}`, 'x');
    expect(friends.list).toHaveLength(MAX_FRIENDS);
  });

  it('gooit kapotte vrienden weg', () => {
    const saved = [null, 5, { code: 'ABCDE' }, { code: '00000', name: 'x' }, { code: 'fghjk', name: ' Ok ' }, { code: 'FGHJK', name: 'dubbel' }];
    expect(new Friends(memoryStore({ 'garden-games-friends': saved })).list).toEqual([{ code: 'FGHJK', name: 'Ok' }]);
    expect(new Friends(memoryStore({ 'garden-games-friends': 'onzin' })).list).toEqual([]);
  });

  it('vraagt alleen iets zolang het lijstje open is, en rustig', async () => {
    const friends = new Friends(memoryStore());
    for (const code of ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE']) friends.add(code, 'x');
    let now = 0;
    let most = 0;
    const ask = vi.fn(async (code: string): Promise<GardenStatus> => {
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, 100));
      now--;
      if (code === 'AAAAA') throw new JoinError('not-found');
      if (code === 'BBBBB') throw new JoinError('offline');
      return { ...status, name: 'Nieuwe naam' };
    });
    const watch = new FriendWatch(friends, ask, () => {});
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ask).not.toHaveBeenCalled();
    watch.open();
    expect(watch.rows.every(({ presence }) => presence === 'checking')).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ask).toHaveBeenCalledTimes(5);
    expect(most).toBeLessThanOrEqual(3);
    const row = (code: string) => watch.rows.find((friend) => friend.code === code)!;
    expect([row('AAAAA').presence, row('BBBBB').presence]).toEqual(['offline', 'unknown']);
    expect(row('CCCCC')).toMatchObject({ name: 'Nieuwe naam', presence: { players: 2 } });
    await vi.advanceTimersByTimeAsync(FRIENDS_EVERY_MS);
    expect(ask).toHaveBeenCalledTimes(10);
    watch.close();
    await vi.advanceTimersByTimeAsync(FRIENDS_EVERY_MS * 3);
    expect(ask).toHaveBeenCalledTimes(10);
  });

  it('legt uit of je erheen kunt', () => {
    expect(presenceText(status)).toEqual({ text: 'online, 2 van 8 spelers', canJoin: true });
    expect(presenceText({ ...status, players: 8 }).canJoin).toBe(false);
    expect(presenceText({ ...status, away: true }).text).toContain('op bezoek');
    expect(presenceText('offline')).toEqual({ text: 'offline', canJoin: false });
  });
});

describe('onderweg', () => {
  it('brengt gasten vanzelf terug als de host ververst, met naam en dier', async () => {
    const host = new Player('Host');
    const one = new Player('Een', undefined, undefined, 'frog');
    const two = new Player('Twee');
    await pass(1);
    await visit(one, host);
    await visit(two, host);
    const { code } = host;
    const again = host.refresh();
    await pass(6);
    expect([one.problems, two.problems]).toEqual([['host-gone'], ['host-gone']]);
    expect(again.code).toBe(code);
    expect([...again.names].sort()).toEqual(['Een', 'Host', 'Twee']);
    expect(again.room.lobby.players.find(({ name }) => name === 'Een')?.animal).toBe('frog');
    expect(one.names).toHaveLength(3);
    expect(one.travel.trip).toBeNull();
  });

  it('komt ook uit een ronde terug in de lobby', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    guest.room.setReady(true);
    host.room.setReady(true);
    await pass(8);
    expect(guest.room.round).not.toBeNull();
    const again = host.refresh();
    await pass(6);
    expect(again.names).toEqual(['Host', 'Gast']);
    expect(guest.room.round).toBeNull();
    expect(guest.room.lobby.phase).toBe('garden');
  });

  it('geeft het op als de host wegblijft, en blijft dan in de eigen tuin', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    host.close();
    await pass(TRIP_LIMIT_MS.lost / 1000 - 10);
    expect(guest.travel.trip).not.toBeNull();
    await pass(12);
    expect(guest.travel.trip).toBeNull();
    expect(guest.problems.at(-1)).toBe('not-found');
    expect(guest.room.isHost).toBe(true);
    expect(guest.travel.remembered).toBeNull();
  });

  it('gaat meteen naar huis als de host zelf vertrekt', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    host.room.leave();
    await pass(0.5);
    expect(guest.problems).toEqual(['host-stopped']);
    expect(guest.travel.trip).toBeNull();
  });

  it('brengt een gast die ververst terug naar dezelfde tuin, zonder dubbele speler', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    const again = guest.refresh();
    await pass(3);
    expect(again.room.isHost).toBe(false);
    expect(host.names).toEqual(['Host', 'Gast']);
  });

  it('herkent iemand van wie de verbinding wegviel, zodat die zijn naam houdt', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    await visit(guest, host);
    guest.close({ crash: true });
    const again = new Player('Gast', guest.browser, guest.tabStore);
    again.travel.depart({ ...again.travel.remembered!, kind: 'return' });
    await pass(2);
    expect(host.names).toEqual(['Host', 'Gast']);
  });

  it('stopt als je toch niet meer wilt, ook als het antwoord al onderweg is', async () => {
    const host = new Player('Host');
    const guest = new Player('Gast');
    await pass(1);
    guest.travel.depart({ code: host.code, host: null, kind: 'invite', open: false });
    await vi.advanceTimersByTimeAsync(21);
    expect(server.visits).toHaveLength(1);
    guest.travel.stop();
    await pass(3);
    expect(guest.room.isHost).toBe(true);
    expect(host.names).toEqual(['Host']);
    expect(guest.travel.remembered).toBeNull();
  });

  const travelWith = (visit: () => Promise<GuestRoom>, tab = memoryStore()) => {
    const failed = vi.fn();
    const travel = new Travel(tab, { visit, arrive: () => {}, failed, changed: () => {} });
    return { travel, failed, tab };
  };
  const trip: Trip = { code: 'ABCDE', host: null, kind: 'invite', open: false };

  it.each(['full', 'host-away', 'own-code', 'removed'] as const)('probeert het niet eindeloos bij %s', async (reason) => {
    const visit = vi.fn(() => Promise.reject(new JoinError(reason)));
    const { travel, failed } = travelWith(visit);
    travel.depart(trip);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(visit).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledWith(reason, trip);
    expect(travel.remembered).toBeNull();
  });

  it('onthoudt de tuin als alleen de versie niet klopt, want dan moet je juist verversen', async () => {
    const { travel } = travelWith(() => Promise.reject(new JoinError('version')));
    travel.depart(trip);
    await vi.advanceTimersByTimeAsync(10);
    expect(travel.trip).toBeNull();
    expect(travel.remembered?.code).toBe('ABCDE');
  });

  it('blijft bij een uitnodiging die nergens heen gaat niet lang hangen', async () => {
    const visit = vi.fn(() => Promise.reject(new JoinError('not-found')));
    const { travel, failed } = travelWith(visit);
    travel.depart(trip);
    await vi.advanceTimersByTimeAsync(TRIP_LIMIT_MS.invite + 1000);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(visit.mock.calls.length).toBeLessThan(10);
  });

  it.each([['onzin'], [{ code: 'x' }], [{ code: 5, host: 5 }], [null]])('negeert een kapotte herinnering: %j', (saved) => {
    expect(travelWith(() => Promise.reject(new Error()), memoryStore({ 'garden-games-visit': saved })).travel.remembered).toBeNull();
  });

  it('legt in gewone taal uit wat er gebeurt', () => {
    expect(tripText({ code: 'ABCDE', host: 'Sander', kind: 'lost', open: false }).title).toBe('De host is even weg');
    expect(tripProblem('not-found', trip)).toContain('nu niet open');
    expect(tripProblem('not-found', { ...trip, kind: 'lost', host: 'Sander' })).toContain('Sander is niet teruggekomen');
    expect(tripProblem('full', trip)).toBe('Deze tuin is vol.');
  });
});
