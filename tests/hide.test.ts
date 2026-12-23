import { describe, expect, it } from 'vitest';
import { hideHouse } from '../src/maps/hideHouse';
import {
  HIDER_RUN_TIME, HIDE_TIME, HideRound, OUTSIDE_TIME, PRACTICE_ANIMALS, PRACTICE_HIDE_TIME, SEEKER_RUN_TIME, SEEK_TIME,
} from '../src/sim/hide';
import { NO_INPUT, STEP, type PigeonInput } from '../src/sim/pigeon';
import type { Body } from '../src/sim/round';
import { FULL, freshStamina } from '../src/sim/stamina';
import { seeded } from './seeded';

const KINDS = ['frog', 'rooster', 'pigeon', 'hedgehog', 'rabbit-lop'] as const;
const players = (count: number) => Array.from({ length: count }, (_, id) => ({ id, animal: KINDS[id % KINDS.length]! }));
const peck: PigeonInput = { ...NO_INPUT, peck: true };
const { spots } = hideHouse.hide;

const seconds = (time: number, step: () => void) => {
  for (let i = 0; i < Math.round(time / STEP); i++) step();
};
const start = (count: number, seed = 5, previous: number | null = null) => new HideRound(hideHouse, players(count), previous, seeded(seed));
const hidersOf = (round: HideRound, count: number) => players(count).map(({ id }) => id).filter((id) => id !== round.seeker);

function put(body: Body, { x, z, y = 0 }: { x: number; z: number; y?: number }, yaw = 0): void {
  body.state = { ...body.state, x, z, y, yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
}

/** Een ronde waarin het zoeken net begint. Elke verstopper zit op een eigen plek. */
function seeking(count: number, seed = 5): HideRound {
  const round = start(count, seed);
  hidersOf(round, count).forEach((id, i) => put(round.bodyOf(id)!, spots[i]!));
  seconds(HIDE_TIME, () => round.tick());
  expect(round.phase).toBe('playing');
  return round;
}

/** Zet de zoeker pal op een verstopper en laat hem pikken. */
function find(round: HideRound, hider: Body): void {
  put(round.bodyOf(round.seeker)!, hider.state);
  round.control(round.seeker, peck);
}

describe('begin van Hide & seek', () => {
  it('zet iedereen als eigen dier op het kleed, met de kop naar het huis', () => {
    const round = start(5);
    expect(round.phase).toBe('hiding');
    for (const { id, animal } of players(5)) {
      const { kind, state } = round.bodyOf(id)!;
      expect(kind).toBe(animal);
      expect(Math.abs(state.x)).toBeLessThan(1.6);
      expect(Math.abs(state.z - 3.1)).toBeLessThan(1);
      expect(-Math.sin(state.yaw)).toBeCloseTo(1);
    }
    expect(round.bodies).toHaveLength(5);
  });

  it('kiest een willekeurige zoeker, maar niet twee keer achter elkaar dezelfde', () => {
    const seekers = new Set(Array.from({ length: 40 }, (_, i) => start(4, i * 7919 + 1).seeker));
    expect([...seekers].sort()).toEqual([0, 1, 2, 3]);
    for (let i = 1; i < 40; i++) expect(start(4, i * 7919, 2).seeker).not.toBe(2);
    expect(start(2, 3, 0).seeker).toBe(1);
    expect(start(1, 3, 0).seeker).toBe(0);
  });

  it('houdt de zoeker vast zolang de anderen zich verstoppen', () => {
    const round = start(3);
    const { seeker } = round;
    const [hider] = hidersOf(round, 3);
    const before = [round.bodyOf(seeker)!.state.x, round.bodyOf(hider!)!.state.x];
    seconds(2, () => {
      for (const id of [seeker, hider!]) round.control(id, { ...NO_INPUT, moveX: 1, yaw: -Math.PI / 2, peck: id === seeker });
      round.tick();
    });
    expect(round.bodyOf(seeker)!.state.x).toBe(before[0]);
    expect(round.bodyOf(seeker)!.state.pecks).toBe(0);
    expect(round.bodyOf(hider!)!.state.x).toBeGreaterThan(before[1]! + 1);
    expect(round.info(seeker).timeLeft).toBe(HIDE_TIME - 2);
  });
});

describe('geheimhouding', () => {
  it('geeft de zoeker tijdens het verstoppen alleen zijn eigen dier', () => {
    const round = start(4);
    const [hider] = hidersOf(round, 4);
    expect(round.visibleTo(round.seeker)).toEqual([round.bodyOf(round.seeker)]);
    expect(round.visibleTo(hider!)).toHaveLength(4);
    seconds(HIDE_TIME, () => round.tick());
    expect(round.visibleTo(round.seeker)).toHaveLength(4);
  });

  it('vertelt de zoeker pas na afloop wie welk dier is, en nooit een plek', () => {
    const round = seeking(3);
    const { seeker } = round;
    const [first, second] = hidersOf(round, 3);
    expect(round.info(seeker).names).toEqual([]);
    expect(round.info(first!).names).toHaveLength(3);
    expect(Object.keys(round.info(seeker)).sort()).toEqual(
      ['animals', 'bodyId', 'caught', 'found', 'hidden', 'mode', 'names', 'outside', 'phase', 'placed', 'result', 'seeker', 'timeLeft'],
    );
    for (const animal of round.info(seeker).animals) expect(Object.keys(animal).sort()).toEqual(['id', 'kind']);
    // Buiten zijn is alleen je eigen zaak.
    put(round.bodyOf(first!)!, { x: 4, z: 1.5 });
    seconds(1, () => round.tick());
    expect(round.info(first!).outside).toBe(OUTSIDE_TIME - 1);
    for (const id of [seeker, second!]) expect(round.info(id).outside).toBeNull();
  });
});

describe('zoeken', () => {
  it('vindt een verstopper door vlak bij hem te pikken; die ligt er dan uit', () => {
    const round = seeking(3);
    const [first, second] = hidersOf(round, 3);
    find(round, round.bodyOf(first!)!);
    expect(round.bodyOf(first!)!.dead).toBe(true);
    expect(round.controls(first!)).toBe(false);
    expect(round.info(round.seeker)).toMatchObject({ phase: 'playing', found: [first], caught: 1, hidden: 1, result: null });
    expect(round.controls(second!)).toBe(true);
  });

  it('vindt niemand dwars door de muur, en een verstopper kan zelf niemand vinden', () => {
    const round = seeking(3);
    const [first, second] = hidersOf(round, 3);
    put(round.bodyOf(first!)!, { x: 7, z: -0.26 });
    put(round.bodyOf(round.seeker)!, { x: 7, z: -0.78 }, Math.PI);
    round.control(round.seeker, peck);
    expect(round.bodyOf(round.seeker)!.state.pecks).toBe(1);
    put(round.bodyOf(second!)!, { x: 7, z: -0.26 });
    round.control(second!, peck);
    expect(round.bodyOf(second!)!.state.pecks).toBe(1);
    expect(round.info(round.seeker).caught).toBe(0);
  });

  it('laat de zoeker winnen als iedereen gevonden is, en dan staat alles stil', () => {
    const round = seeking(3);
    for (const id of hidersOf(round, 3)) {
      find(round, round.bodyOf(id)!);
      seconds(0.6, () => round.tick());
    }
    expect(round.info(round.seeker)).toMatchObject({ phase: 'over', result: 'found', hidden: 0, caught: 2 });
    const { x } = round.bodyOf(round.seeker)!.state;
    round.control(round.seeker, { ...NO_INPUT, moveX: 1 });
    seconds(1, () => round.tick());
    expect(round.bodyOf(round.seeker)!.state.x).toBeCloseTo(x);
    expect(round.info(round.seeker).names).toHaveLength(3);
  });

  it('laat de verstoppers winnen als de tijd op is', () => {
    const round = seeking(3);
    const [first] = hidersOf(round, 3);
    find(round, round.bodyOf(first!)!);
    seconds(SEEK_TIME - 1, () => round.tick());
    expect(round.info(0)).toMatchObject({ phase: 'playing', timeLeft: 1 });
    seconds(1, () => round.tick());
    expect(round.info(0)).toMatchObject({ phase: 'over', result: 'time', timeLeft: 0, found: [first], hidden: 1 });
  });
});

describe('buiten het huis', () => {
  it('zet wie te laat is op een eigen, vrije verstopplek', () => {
    for (let seed = 1; seed < 30; seed++) {
      const round = start(8, seed);
      const hiders = hidersOf(round, 8);
      put(round.bodyOf(hiders[0]!)!, spots[3]!);
      seconds(HIDE_TIME, () => round.tick());
      const places = hiders.map((id) => round.bodyOf(id)!.state);
      expect(round.info(hiders[0]!).placed).toBe(false);
      expect(places[0]!.life).toBe(0);
      for (const [i, place] of places.entries()) {
        expect(spots.some((spot) => Math.hypot(spot.x - place.x, spot.y - place.y, spot.z - place.z) < 0.01)).toBe(true);
        if (i) expect(round.info(hiders[i]!).placed).toBe(true);
        if (i) expect(place.life).toBe(1);
        for (const other of places.slice(i + 1)) expect(Math.hypot(other.x - place.x, other.z - place.z)).toBeGreaterThan(0.6);
      }
    }
  });

  it('wie tijdens het zoeken te lang buiten is ligt eruit, maar even buiten mag', () => {
    const round = seeking(3);
    const [first] = hidersOf(round, 3);
    const body = round.bodyOf(first!)!;
    put(body, { x: 4, z: 1.5, y: hideHouse.terrain(4, 1.5) });
    seconds(OUTSIDE_TIME - 0.5, () => round.tick());
    expect(body.dead).toBe(false);
    put(body, spots[0]!);
    round.tick();
    expect(round.info(first!).outside).toBeNull();
    put(body, { x: 4, z: 1.5, y: hideHouse.terrain(4, 1.5) });
    seconds(OUTSIDE_TIME + 0.1, () => round.tick());
    expect(body.dead).toBe(true);
    expect(round.info(0).found).toEqual([first]);
    // De zoeker mag wel naar buiten.
    put(round.bodyOf(round.seeker)!, { x: 4, z: 1.5, y: hideHouse.terrain(4, 1.5) });
    seconds(OUTSIDE_TIME + 1, () => round.tick());
    expect(round.phase).toBe('playing');
  });
});

describe('stamina', () => {
  /** Rent rondjes en telt hoe lang dat lukt. */
  function runs(round: HideRound, player: number): number {
    const body = round.bodyOf(player)!;
    let count = 0;
    while (!body.state.stamina!.tired && count < 1000) {
      const angle = count * STEP * 3;
      round.control(player, { ...NO_INPUT, moveX: Math.cos(angle), moveZ: Math.sin(angle), sprint: true });
      count++;
    }
    return count * STEP;
  }

  it('laat de zoeker 7 seconden rennen en verstoppers 4, en iedereen begint vol', () => {
    const round = start(4);
    const hiders = hidersOf(round, 4);
    expect(round.bodyOf(round.seeker)!.state.stamina).toEqual(freshStamina(SEEKER_RUN_TIME));
    for (const id of hiders) expect(round.bodyOf(id)!.state.stamina).toEqual(freshStamina(HIDER_RUN_TIME));
    expect(runs(round, hiders[0]!)).toBeCloseTo(4, 1);
    seconds(HIDE_TIME, () => round.tick());
    put(round.bodyOf(round.seeker)!, { x: 0, z: 3.1, y: hideHouse.terrain(0, 3.1) });
    expect(runs(round, round.seeker)).toBeCloseTo(7, 1);
  });

  it('geeft AI-dieren in een oefenronde de stamina van een verstopper', () => {
    const round = start(1);
    for (const body of round.bodies) {
      expect(body.state.stamina!.runTime).toBe(body === round.bodyOf(0) ? SEEKER_RUN_TIME : HIDER_RUN_TIME);
    }
  });

  it('laat de zoeker vol beginnen, maar vult een verstopper niet bij, ook niet als hij op een plek gezet wordt', () => {
    const round = start(3);
    const [inside, late] = hidersOf(round, 3);
    put(round.bodyOf(inside!)!, spots[0]!);
    seconds(HIDE_TIME - STEP, () => round.tick());
    const used = { left: 1000, tired: true, runTime: HIDER_RUN_TIME, refillPace: 1 };
    for (const id of [inside!, late!]) {
      const body = round.bodyOf(id)!;
      body.state = { ...body.state, stamina: used };
    }
    round.tick();
    expect(round.phase).toBe('playing');
    expect(round.info(late!).placed).toBe(true);
    for (const id of [inside!, late!]) expect(round.bodyOf(id)!.state.stamina).toEqual(used);
    expect(round.bodyOf(round.seeker)!.state.stamina).toEqual({ left: FULL, tired: false, runTime: SEEKER_RUN_TIME, refillPace: 1 });
  });
});

describe('weggaan', () => {
  it('stopt de ronde als de zoeker weggaat, in elke fase', () => {
    const early = start(3);
    early.leave(early.seeker);
    expect(early.info(hidersOf(early, 3)[0]!)).toMatchObject({ phase: 'over', result: 'left' });
    const late = seeking(3);
    late.leave(late.seeker);
    expect(late.info(hidersOf(late, 3)[0]!)).toMatchObject({ phase: 'over', result: 'left' });
    seconds(1, () => late.tick());
    expect(late.info(hidersOf(late, 3)[0]!).result).toBe('left');
  });

  it('telt een vertrokken verstopper niet meer mee', () => {
    const round = seeking(4);
    const [first, second, third] = hidersOf(round, 4);
    round.leave(first!);
    expect(round.bodies).toHaveLength(3);
    expect(round.info(round.seeker)).toMatchObject({ phase: 'playing', hidden: 2, caught: 0 });
    find(round, round.bodyOf(second!)!);
    round.leave(third!);
    expect(round.info(round.seeker)).toMatchObject({ phase: 'over', result: 'found', found: [second] });
    round.leave(third!);
    round.leave(99);
    expect(round.phase).toBe('over');
  });

  it('niemand wint als alle verstoppers weggaan voordat er een gevonden is', () => {
    const round = start(2);
    round.leave(hidersOf(round, 2)[0]!);
    expect(round.info(round.seeker)).toMatchObject({ phase: 'over', result: 'left', hidden: 0 });
  });
});

describe('oefenronde', () => {
  it('jij zoekt, en AI-dieren zitten elk op een andere verstopplek', () => {
    const round = start(1);
    expect(round.seeker).toBe(0);
    expect(round.bodies).toHaveLength(1 + PRACTICE_ANIMALS);
    expect(round.info(0).hidden).toBe(PRACTICE_ANIMALS);
    seconds(PRACTICE_HIDE_TIME, () => round.tick());
    expect(round.phase).toBe('playing');
    const hidden = round.bodies.filter((body) => body !== round.bodyOf(0));
    const places = hidden.map(({ state }) => spots.findIndex((spot) => Math.hypot(spot.x - state.x, spot.y - state.y, spot.z - state.z) < 0.05));
    expect(places).not.toContain(-1);
    expect(new Set(places).size).toBe(PRACTICE_ANIMALS);
    // Ze blijven zitten, maar maken wel af en toe geluid.
    seconds(60, () => round.tick());
    for (const [i, { state }] of hidden.entries()) expect(Math.hypot(spots[places[i]!]!.x - state.x, spots[places[i]!]!.z - state.z)).toBeLessThan(0.05);
    expect(Math.max(...hidden.map(({ state }) => state.pecks))).toBeGreaterThan(0);
    for (const body of hidden) {
      find(round, body);
      seconds(0.6, () => round.tick());
    }
    expect(round.info(0)).toMatchObject({ phase: 'over', result: 'found', caught: PRACTICE_ANIMALS, found: [] });
  });

  it('met meer spelers zijn er geen AI-dieren', () => {
    for (const count of [2, 8]) expect(start(count).bodies).toHaveLength(count);
  });
});
