import { afterEach, describe, expect, it, vi } from 'vitest';
import { garden } from '../src/maps/garden';
import { GuestRoom } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { PROTOCOL_VERSION } from '../src/net/protocol';
import { isBlind, isControlling, isSpectator } from '../src/net/room';
import { MAX_PLAYERS, participants } from '../src/sim/lobby';
import { MODES, type GameMode, type RoundGame, type RoundInfo } from '../src/sim/modes';
import { NO_INPUT, STEP, type PigeonInput } from '../src/sim/pigeon';
import { NO_BODY, type RoundPhase } from '../src/sim/round';
import { line, type Side } from './line';
import { seeded } from './seeded';

const ALL = MODES.map(({ mode }) => mode);
const gameOf = (host: HostRoom) => (host as unknown as { game: RoundGame | null }).game;

afterEach(() => vi.restoreAllMocks());

/** Een gast zonder beeld. Zo zien we precies wat de host hem stuurt. */
function enter(host: HostRoom, name: string, key = name): Side {
  const [hostSide, guestSide] = line();
  host.accept(hostSide);
  guestSide.send({ type: 'join', v: PROTOCOL_VERSION, name, animal: 'frog', key, open: false });
  return guestSide;
}
const last = <T>(side: Side, type: string) => side.got.filter((message) => message.type === type).at(-1) as unknown as T;
const roundOf = (side: Side) => last<{ round: RoundInfo } | undefined>(side, 'round')?.round;
const idOf = (side: Side) => last<{ id: number }>(side, 'welcome').id;

class Table {
  time = 0;
  seq = 0;
  readonly host = new HostRoom(garden, 'Host');
  readonly sides: Side[] = [];
  constructor(mode: GameMode, readonly guests: number, seed = 5) {
    vi.spyOn(Math, 'random').mockImplementation(seeded(seed));
    this.host.setMode(mode);
    for (let i = 0; i < guests; i++) this.sides.push(enter(this.host, `Gast ${i + 1}`));
    this.start();
  }
  start(): void {
    this.host.setReady(true);
    for (const side of this.sides) side.send({ type: 'ready', ready: true });
    this.run(5.2);
  }
  run(seconds: number, input: PigeonInput = NO_INPUT): void {
    for (let i = 0; i < seconds / STEP; i++) {
      this.time += STEP;
      this.seq++;
      for (const side of this.sides) side.send({ type: 'input', seq: this.seq, input });
      this.host.step(input, this.time);
    }
  }
  until(phase: RoundPhase): void {
    for (let i = 0; i < 400 && this.host.round?.phase !== phase; i++) this.run(1);
    expect(this.host.round?.phase).toBe(phase);
  }
}

describe.each(ALL)('meekijken bij %s', (mode) => {
  it('laat je binnen zonder dier, en iedereen ziet dat', () => {
    const table = new Table(mode, 2);
    table.until('playing');
    const late = enter(table.host, 'Laat');
    const round = roundOf(late)!;
    expect(round.mode).toBe(mode);
    expect(round.bodyId).toBe(NO_BODY);
    expect(isSpectator(round)).toBe(true);
    expect(isControlling(round, idOf(late))).toBe(false);
    expect(isBlind(round, idOf(late))).toBe(false);
    expect(gameOf(table.host)!.bodyOf(idOf(late))).toBeNull();
    for (const side of [table.sides[0]!, late]) {
      const { players } = last<{ lobby: typeof table.host.lobby }>(side, 'lobby').lobby;
      expect(players.map(({ name, watching }) => [name, watching])).toEqual([['Host', false], ['Gast 1', false], ['Gast 2', false], ['Laat', true]]);
    }
    expect(participants(table.host.lobby)).toHaveLength(3);
    expect(last<{ pigeons: unknown[] }>(late, 'positions').pigeons).toHaveLength(gameOf(table.host)!.bodies.length);
  });

  it('verandert niets aan de ronde, wat je ook stuurt en hoe vaak je ook komt en gaat', () => {
    const play = (withSpectators: boolean) => {
      const table = new Table(mode, 2, 11);
      const watchers: Side[] = [];
      const news: string[] = [];
      for (let i = 0; i < 60; i++) {
        if (withSpectators && i % 7 === 0) watchers.push(enter(table.host, `Kijker ${i}`));
        for (const watcher of watchers) {
          watcher.send({ type: 'input', seq: i + 1, input: { ...NO_INPUT, moveZ: -1, peck: true, jump: true, sprint: true } });
          watcher.send({ type: 'ready', ready: true });
          watcher.send({ type: 'animal', animal: 'rooster' });
        }
        if (withSpectators && i % 7 === 5) watchers.pop()!.close();
        table.run(1, { ...NO_INPUT, yaw: i, moveZ: -1, peck: i % 3 === 0 });
        news.push(JSON.stringify([table.host.round, gameOf(table.host)!.bodies]));
      }
      return news;
    };
    const [without, withThem] = [play(false), play(true)];
    withThem.forEach((news, i) => expect(news).toBe(without[i]));
  });

  it('telt nergens mee in de stand of de uitslag', () => {
    const table = new Table(mode, 1);
    table.run(1);
    const late = enter(table.host, 'Laat');
    table.until('playing');
    table.sides[0]!.close();
    table.sides.length = 0;
    table.run(1);
    const id = idOf(late);
    const round = table.host.round!;
    if (round.mode === 'impostor') {
      // Er is één echte speler over. De kijker houdt de ronde niet aan de gang.
      expect(round).toMatchObject({ phase: 'over', winner: 0 });
      expect(round.reveal.map(({ player }) => player)).not.toContain(id);
      expect(round.out).not.toContain(id);
    }
    if (round.mode === 'petryk') expect(round.scores.map(({ player }) => player)).toEqual([0]);
    if (round.mode === 'ffa') expect(round.fighters.map(({ player }) => player)).not.toContain(id);
    if (round.mode === 'tag') {
      expect(round).toMatchObject({ phase: 'over', winners: [] });
      expect(round.scores.map(({ player }) => player)).toEqual([0]);
    }
    if (round.mode === 'hide') {
      expect(round).toMatchObject({ phase: 'over', result: 'left' });
      expect(round.names.map(({ player }) => player)).not.toContain(id);
    }
  });

  it('speelt de volgende ronde gewoon mee', () => {
    const table = new Table(mode, 1);
    const late = enter(table.host, 'Laat');
    table.host.backToGarden();
    expect(table.host.lobby.players.every(({ watching }) => !watching)).toBe(true);
    table.sides.push(late);
    table.start();
    expect(gameOf(table.host)!.bodyOf(idOf(late))).not.toBeNull();
    expect(roundOf(late)!.bodyId).toBe(gameOf(table.host)!.bodyOf(idOf(late))!.id);
  });

  it('laat hooguit het maximum toe, kijkers meegeteld', () => {
    const table = new Table(mode, 5);
    const late = Array.from({ length: 4 }, (_, i) => enter(table.host, `Laat ${i}`));
    expect(late.map((side) => side.closed)).toEqual([false, false, true, true]);
    expect(last<{ reason: string }>(late[2]!, 'error').reason).toBe('full');
    expect(table.host.lobby.players).toHaveLength(MAX_PLAYERS);
    late[0]!.close();
    expect(enter(table.host, 'Toch').closed).toBe(false);
  });

  it('werkt ook als je binnenkomt terwijl de uitslag er staat', () => {
    const table = new Table(mode, 1);
    table.until('playing');
    table.sides[0]!.close();
    table.sides.length = 0;
    if (mode === 'petryk' || mode === 'ffa') table.until('over');
    expect(table.host.round!.phase).toBe('over');
    expect(roundOf(enter(table.host, 'Laat'))).toMatchObject({ phase: 'over', bodyId: NO_BODY });
  });

  it('laat wie wegviel en terugkomt meekijken', () => {
    const table = new Table(mode, 2);
    table.until('playing');
    const old = table.sides[0]!;
    const back = enter(table.host, 'Gast 1', 'Gast 1');
    expect(old.closed).toBe(true);
    expect(roundOf(back)!.bodyId).toBe(NO_BODY);
    expect(table.host.lobby.players).toHaveLength(3);
  });

  it('kan door de host uit de tuin gezet worden', () => {
    const table = new Table(mode, 2);
    const late = enter(table.host, 'Laat');
    const before = JSON.stringify(gameOf(table.host)!.info(0));
    table.host.remove(idOf(late));
    expect(late.closed).toBe(true);
    expect(JSON.stringify(gameOf(table.host)!.info(0))).toBe(before);
  });

  it('laat een echte gast meekijken en daarna weer zelf lopen', async () => {
    const table = new Table(mode, 1);
    table.until('playing');
    const [hostSide, guestSide] = line();
    table.host.accept(hostSide);
    const guest = await GuestRoom.join(guestSide, garden, 'Laat', 'frog', 'laat');
    expect(guest.map).toBe(table.host.map);
    const run = (seconds: number, input: PigeonInput) => {
      for (let i = 0; i < seconds / STEP; i++) {
        guest.step(input, table.time + STEP);
        table.run(STEP * 0.99);
      }
    };
    run(1, { ...NO_INPUT, moveZ: -1 });
    const poses = guest.poses(table.time, 1);
    expect(poses.map(({ id }) => id).sort()).toEqual(gameOf(table.host)!.bodies.map(({ id }) => id).sort());
    expect(guest.stamina).toBeNull();
    table.host.backToGarden();
    run(0.5, NO_INPUT);
    expect(guest.round).toBeNull();
    const own = () => guest.poses(table.time, 1).find(({ id }) => id === guest.selfId)!;
    const start = own();
    run(1, { ...NO_INPUT, moveZ: -1 });
    expect(Math.hypot(own().x - start.x, own().z - start.z)).toBeGreaterThan(0.5);
  });
});

describe('meekijken verraadt niets', () => {
  it('geeft bij Impostor Finder precies hetzelfde als aan wie eruit ligt', () => {
    const table = new Table('impostor', 3);
    table.until('playing');
    const late = enter(table.host, 'Laat');
    const game = gameOf(table.host)!;
    // Gast 1 ligt eruit, zoals na een aanval.
    const victim = game.bodyOf(1)!;
    victim.dead = true;
    (game as unknown as { out: number[]; version: number }).out.push(1);
    (game as unknown as { version: number }).version++;
    table.run(0.5);
    const [seen, seenByOut] = [roundOf(late)!, roundOf(table.sides[0]!)!];
    expect(seen).toEqual({ ...seenByOut, bodyId: NO_BODY });
    expect(seen).toMatchObject({ reveal: [], out: [1], winner: null });
    expect(last<object>(late, 'positions')).toEqual({ ...last<object>(table.sides[0]!, 'positions'), ack: 0, stamina: null });
    // Aan geen enkel bericht is te zien welk dier van een speler is.
    const text = JSON.stringify(late.got.filter(({ type }) => type === 'round' || type === 'positions'));
    expect(text).not.toMatch(/"player"|"name"/);
  });

  it('kiest een kijker nooit als zoeker, en vertelt de zoeker niets extra', () => {
    for (let seed = 1; seed < 12; seed++) {
      const table = new Table('hide', 2, seed);
      const late = enter(table.host, 'Laat');
      const round = roundOf(late)!;
      expect(round.mode === 'hide' && round.seeker).not.toBe(idOf(late));
      table.run(1);
      const seeker = round.mode === 'hide' ? round.seeker : -1;
      if (seeker === 0) continue;
      expect(last<{ pigeons: unknown[] }>(table.sides[seeker - 1]!, 'positions').pigeons).toHaveLength(1);
      expect(roundOf(table.sides[seeker - 1]!)).toMatchObject({ names: [] });
    }
  });
});
