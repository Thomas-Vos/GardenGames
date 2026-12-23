import { describe, expect, it } from 'vitest';
import { roundMaps } from '../src/maps/rounds';
import { yardLayout } from '../src/maps/yardLayout';
import type { AnimalKind } from '../src/sim/animals';
import { Bot, isClear, type Spot } from '../src/sim/bot';
import {
  ARROW_AFTER, FIGHTERS, FIGHT_TIME, FreeForAllRound, HEARTS, SAFE_TIME, START_SAFE_TIME, type FighterInfo,
} from '../src/sim/freeForAll';
import { nextStep } from '../src/sim/path';
import { NO_INPUT, PIGEON_RADIUS, STEP, groundHeight, resolveCollisions, spawnPigeon, stepPigeon, type PigeonInput } from '../src/sim/pigeon';
import { LEAVE_TIME, SHED_TIME, type Body } from '../src/sim/round';
import { FULL, REFILL, RUN_TIME } from '../src/sim/stamina';
import { seeded } from './seeded';
import { openSpots } from './spots';

const map = roundMaps.ffa;
/** Hier staan de spelers los van elkaar, aan de kant. */
const PARKED = openSpots(map, FIGHTERS);
const park = (body: Body, id: number) => put(body, PARKED[id]!.x, PARKED[id]!.z);
const inShed = ({ x, z }: Spot, { minX, maxX, minZ, maxZ } = yardLayout.start) => x > minX && x < maxX && z > minZ && z < maxZ;
const KINDS: AnimalKind[] = ['frog', 'rooster', 'pigeon', 'hedgehog', 'rabbit-lop'];
const PECK: PigeonInput = { ...NO_INPUT, peck: true };

const run = (time: number, step: () => void) => {
  for (let i = 0; i < Math.round(time / STEP); i++) step();
};

const start = (count: number, seed = 5) =>
  new FreeForAllRound(map, Array.from({ length: count }, (_, id) => ({ id, animal: KINDS[id % KINDS.length]! })), seeded(seed));

function toFight(round: FreeForAllRound): FreeForAllRound {
  run(SHED_TIME + LEAVE_TIME + 6, () => round.phase !== 'playing' && round.phase !== 'over' && round.tick());
  return round;
}

/** Acht spelers, dus zonder AI-dieren. Iedereen staat los van elkaar en is te raken. */
function fighting(count = FIGHTERS, seed = 5): FreeForAllRound {
  const round = toFight(start(count, seed));
  expect(round.phase).toBe('playing');
  run(START_SAFE_TIME + 0.1, () => round.tick());
  for (let id = 0; id < count; id++) park(round.bodyOf(id)!, id);
  return round;
}

function put(body: Body, x: number, z: number, yaw = 0): void {
  body.state = { ...body.state, x, z, y: map.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
}

const fighterOf = (round: FreeForAllRound, player: number): FighterInfo => round.info(0).fighters.find((fighter) => fighter.player === player)!;
const winnersOf = (round: FreeForAllRound) => round.info(0).winners.map((body) => round.info(0).fighters.find((fighter) => fighter.body === body)!.player);

/** Laat een speler een ander van dichtbij pikken. Daarna is het slachtoffer weer te raken, tenzij `wait` uit staat. */
function hit(round: FreeForAllRound, attacker: number, victim: number, wait = true): void {
  const [from, to] = [round.bodyOf(attacker)!, round.bodyOf(victim)!];
  put(to, 0, 0);
  put(from, 0, 0.4);
  round.control(attacker, PECK);
  park(from, attacker);
  if (!wait) return;
  run(SAFE_TIME + 0.1, () => round.tick());
  park(to, victim);
}

const knockOut = (round: FreeForAllRound, attacker: number, victim: number) => {
  for (let i = 0; i < HEARTS; i++) hit(round, attacker, victim, i < HEARTS - 1);
};

describe('begin van Free for All', () => {
  it('geeft iedereen zijn eigen dier en vult aan met verschillende AI-dieren', () => {
    for (const count of [1, 3, 8]) {
      const round = start(count);
      const { fighters, animals } = round.info(0);
      expect(fighters).toHaveLength(FIGHTERS);
      for (let id = 0; id < count; id++) expect(round.bodyOf(id)!.kind).toBe(KINDS[id % KINDS.length]);
      const ai = fighters.filter(({ player }) => player === null).map(({ body }) => animals.find(({ id }) => id === body)!.kind);
      expect(ai).toHaveLength(FIGHTERS - count);
      expect(new Set(ai).size).toBe(ai.length);
      for (const { hearts, hits } of fighters) expect([hearts, hits]).toEqual([HEARTS, 0]);
    }
  });

  it('laat iedereen eerst uit de schuur lopen, zonder te vechten', () => {
    for (let seed = 1; seed < 8; seed++) {
      const round = start(3, seed);
      run(SHED_TIME + LEAVE_TIME - 0.5, () => {
        round.control(0, PECK);
        round.tick();
        expect(round.info(0).timeLeft).toBe(FIGHT_TIME);
      });
      for (const { attacks } of round.bodies) expect(attacks).toBe(0);
      toFight(round);
      expect(round.phase).toBe('playing');
      for (const { state } of round.bodies) expect(inShed(state)).toBe(false);
      for (const { hearts } of round.info(0).fighters) expect(hearts).toBe(HEARTS);
    }
  });

  it('beschermt iedereen de eerste seconden', () => {
    const round = toFight(start(8));
    hit(round, 0, 1, false);
    expect(fighterOf(round, 1).hearts).toBe(HEARTS);
    run(START_SAFE_TIME, () => round.tick());
    hit(round, 0, 1, false);
    expect(fighterOf(round, 1).hearts).toBe(HEARTS - 1);
  });
});

describe('harten', () => {
  it('kost één hart per treffer, duwt je weg en maakt je even onraakbaar', () => {
    const round = fighting();
    const version = round.version;
    hit(round, 0, 1, false);
    expect(round.version).toBeGreaterThan(version);
    const victim = round.bodyOf(1)!;
    expect(victim.state.vz).toBeLessThan(-1);
    expect(victim.state.vy).toBeGreaterThan(0);
    expect([fighterOf(round, 0).hits, round.bodyOf(0)!.attacks]).toEqual([1, 1]);
    // Alleen wie er net naast staat, slaat raak. Tijdens het knipperen telt niets.
    run(SAFE_TIME - 0.2, () => round.tick());
    hit(round, 2, 1, false);
    expect(fighterOf(round, 1).hearts).toBe(HEARTS - 1);
    run(0.3, () => round.tick());
    hit(round, 2, 1, false);
    expect(fighterOf(round, 1).hearts).toBe(HEARTS - 2);
  });

  it('raakt alleen wie dichtbij en voor je staat', () => {
    const round = fighting();
    const [from, to] = [round.bodyOf(0)!, round.bodyOf(1)!];
    const { pecks } = from.state;
    for (const [x, z, yaw] of [[0, 0.8, 0], [0, 0.4, Math.PI]] as const) {
      put(to, 0, 0);
      put(from, x, z, yaw);
      round.control(0, { ...PECK, yaw });
      run(0.5, () => round.control(0, { ...NO_INPUT, yaw }));
    }
    expect(from.state.pecks).toBe(pecks + 2);
    expect(fighterOf(round, 1).hearts).toBe(HEARTS);
  });

  it('laat je na het laatste hart omvallen, en dan doe je niets meer', () => {
    const round = fighting();
    knockOut(round, 0, 1);
    const body = round.bodyOf(1)!;
    expect(body.dead).toBe(true);
    expect(round.controls(1)).toBe(false);
    const { x, z, pecks } = body.state;
    run(1, () => {
      round.control(1, { ...PECK, moveX: 1, sprint: true });
      round.tick();
    });
    expect(round.bodyOf(1)!.state).toMatchObject({ x, z, pecks });
    expect(round.info(0).fighters.at(-1)!.player).toBe(1);
    // Een gevallen dier vangt ook geen treffers meer op.
    hit(round, 0, 1);
    expect(fighterOf(round, 0).hits).toBe(HEARTS);
  });

  it('kan bovenop een voorwerp omvallen zonder erin te zakken', () => {
    const round = fighting();
    knockOut(round, 0, 1);
    const { x, y, z } = round.bodyOf(1)!.state;
    expect(y).toBeCloseTo(groundHeight(x, z, y, map));
  });
});

describe('stamina bij Free for All', () => {
  it('vult half zo snel, voor spelers en voor AI-dieren', () => {
    const round = toFight(start(2));
    for (const { state } of round.bodies) expect(state.stamina).toEqual({ left: FULL, tired: false, runTime: RUN_TIME, refillPace: 0.5 });
    const body = round.bodyOf(0)!;
    body.state = { ...body.state, stamina: { ...body.state.stamina!, left: 0, tired: true } };
    run(REFILL.standing, () => round.control(0, NO_INPUT));
    expect(body.state.stamina!.left).toBe(FULL / 2);
  });
});

describe('einde van Free for All', () => {
  it('laat de laatste speler winnen en houdt de volgorde bij', () => {
    const round = fighting(8);
    for (const victim of [3, 1, 7, 2, 6, 4]) knockOut(round, 0, victim);
    expect(round.phase).toBe('playing');
    knockOut(round, 5, 0);
    expect(round.phase).toBe('over');
    expect(winnersOf(round)).toEqual([5]);
    expect(round.info(0).fighters.map(({ player }) => player)).toEqual([5, 0, 4, 6, 2, 7, 1, 3]);
  });

  it('stopt meteen als alle spelers eruit liggen, en dan winnen de AI-dieren', () => {
    const round = toFight(start(1, 4));
    run(FIGHT_TIME, () => round.phase === 'playing' && round.tick());
    expect(round.phase).toBe('over');
    expect(round.bodyOf(0)!.dead).toBe(true);
    const { fighters, winners } = round.info(0);
    const left = fighters.filter(({ hearts }) => hearts > 0);
    expect(winners).toEqual(left.length === 1 ? [left[0]!.body] : []);
    expect(left.every(({ player }) => player === null)).toBe(true);
  });

  it('kijkt na de tijd eerst naar harten en dan naar treffers', () => {
    const wait = (round: FreeForAllRound) => run(FIGHT_TIME + 1, () => round.phase === 'playing' && round.tick());
    const byHits = fighting();
    for (let id = 1; id < 8; id++) hit(byHits, id === 1 ? 2 : 1, id);
    hit(byHits, 2, 0);
    // Iedereen heeft nu twee harten; speler 1 raakte het vaakst.
    wait(byHits);
    expect(winnersOf(byHits)).toEqual([1]);
    expect(byHits.info(0).timeLeft).toBe(0);

    const byHearts = fighting();
    for (let id = 1; id < 8; id++) hit(byHearts, id === 1 ? 2 : 1, id);
    wait(byHearts);
    expect(winnersOf(byHearts)).toEqual([0]);

    const draw = fighting();
    wait(draw);
    expect(winnersOf(draw)).toHaveLength(8);
  });

  it('zet na een tijdje de pijlen aan, en na afloop weer uit', () => {
    const round = toFight(start(8));
    run(ARROW_AFTER - 1, () => round.tick());
    expect(round.info(0).arrows).toBe(false);
    run(2, () => round.tick());
    expect(round.info(0).arrows).toBe(true);
    run(FIGHT_TIME, () => round.tick());
    expect(round.info(0)).toMatchObject({ phase: 'over', arrows: false });
  });
});

describe('weggaan bij Free for All', () => {
  it('haalt iemand die in de schuur vertrekt uit het gevecht en begint gewoon', () => {
    const round = start(3);
    run(1, () => round.tick());
    round.leave(2);
    run(5, () => round.tick());
    round.leave(1);
    toFight(round);
    expect(round.phase).toBe('playing');
    expect(round.bodies).toHaveLength(FIGHTERS - 2);
    expect(round.info(0).fighters).toHaveLength(FIGHTERS - 2);
  });

  it('laat iemand tijdens het gevecht omvallen en wijst zo nodig een winnaar aan', () => {
    const round = fighting(8);
    for (let id = 1; id < 7; id++) round.leave(id);
    expect(round.bodies.filter(({ dead }) => dead)).toHaveLength(6);
    expect(round.phase).toBe('playing');
    round.leave(7);
    expect([round.phase, winnersOf(round)]).toEqual(['over', [0]]);
  });

  it('stopt als de laatste levende speler vertrekt, en niet als een gevallen speler dat doet', () => {
    const round = toFight(start(3));
    run(START_SAFE_TIME + 0.1, () => round.tick());
    const count = () => round.info(0).fighters.filter(({ hearts }) => hearts > 0).length;
    round.leave(1);
    const before = count();
    round.leave(1);
    expect([round.phase, count()]).toEqual(['playing', before]);
    round.leave(2);
    round.leave(0);
    expect([round.phase, round.info(0).winners]).toEqual(['over', []]);
  });

  it('wint meteen als de anderen al in de schuur vertrokken', () => {
    const round = start(8);
    for (let id = 1; id < 8; id++) round.leave(id);
    toFight(round);
    expect([round.phase, winnersOf(round)]).toEqual(['over', [0]]);
  });
});

describe('AI-dieren in het gevecht', () => {
  it('vindt vanaf elke vrije plek lopend de weg naar elke andere plek', { timeout: 20000 }, () => {
    const random = seeded(8);
    const spot = (): Spot => {
      const { minX, maxX, minZ, maxZ } = map.bounds;
      for (;;) {
        const found = { x: minX + random() * (maxX - minX), z: minZ + random() * (maxZ - minZ) };
        const free = resolveCollisions(found.x, found.z, PIGEON_RADIUS + 0.1, map, map.terrain(found.x, found.z));
        if (Math.hypot(free.x - found.x, free.z - found.z) < 1e-6 && !inShed(found)) return found;
      }
    };
    let around = 0;
    for (let i = 0; i < 60; i++) {
      const [from, to] = [spot(), spot()];
      if (!isClear(map, from, to)) around++;
      const bot = new Bot(random);
      let state = { ...spawnPigeon(map, 0), ...from, y: map.terrain(from.x, from.z) };
      let step: Spot | null = null;
      let time = 0;
      while (Math.hypot(state.x - to.x, state.z - to.z) > 0.4 && time < 40) {
        if (Math.round(time / STEP) % 12 === 0) step = nextStep(map, state, to);
        state = stepPigeon(state, bot.chase(state, step ?? to), map);
        time += STEP;
      }
      expect(time, `van ${JSON.stringify(from)} naar ${JSON.stringify(to)}`).toBeLessThan(20);
    }
    expect(around).toBeGreaterThan(15);
  });

  it('valt niet met zijn allen dezelfde aan', () => {
    const round = toFight(start(1, 4));
    const targets = () => {
      const { fighters } = round as unknown as { fighters: Map<{ body: Body; player: number | null }, { target: { body: Body } | null }> };
      return [...fighters].filter(([{ body, player }]) => player === null && !body.dead).map(([, { target }]) => target?.body);
    };
    let worst = 0;
    run(4, () => {
      round.tick();
      const all = targets();
      worst = Math.max(worst, ...all.map((body) => (body ? all.filter((other) => other === body).length : 0)));
    });
    // Een geraakt AI-dier mag wraak nemen, dus er kan er heel even eentje bij komen.
    expect(worst).toBeLessThanOrEqual(3);
  });

  it('vindt ook een speler die zich in een hoek verstopt', { timeout: 20000 }, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const round = toFight(start(1, seed));
      put(round.bodyOf(0)!, 8.6, -2);
      let time = 0;
      while (round.phase === 'playing') {
        round.tick();
        time += STEP;
      }
      expect(time).toBeLessThan(FIGHT_TIME);
      expect(round.bodyOf(0)!.dead).toBe(true);
    }
  });

  it('is te verslaan door een gewone speler, maar niet altijd', { timeout: 40000 }, () => {
    let wins = 0;
    const times: number[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const random = seeded(seed * 7);
      const round = toFight(new FreeForAllRound(map, [{ id: 0, animal: 'pigeon' }], random));
      const play = ordinaryPlayer(round, random);
      let time = 0;
      while (round.phase === 'playing') {
        round.control(0, play());
        round.tick();
        time += STEP;
      }
      times.push(time);
      if (winnersOf(round).includes(0)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(2);
    expect(wins).toBeLessThanOrEqual(16);
    expect(Math.max(...times)).toBeLessThanOrEqual(FIGHT_TIME + 1);
    expect(times.sort((a, b) => a - b)[10]).toBeGreaterThan(20);
  });
});

/** Rent naar de dichtstbijzijnde, pikt na 0,4 tot 0,9 seconde en loopt dan even weg. */
function ordinaryPlayer(round: FreeForAllRound, random: () => number): () => PigeonInput {
  const bot = new Bot(random);
  let [wait, back] = [0.5, 0];
  return () => {
    const self = round.bodyOf(0)!;
    const { state } = self;
    const distance = ({ state: { x, z } }: Body) => Math.hypot(x - state.x, z - state.z);
    const enemy = round.bodies.filter((body) => body !== self && !body.dead).sort((a, b) => distance(a) - distance(b))[0];
    if (!enemy) return NO_INPUT;
    const { x, z } = enemy.state;
    back -= STEP;
    if (back > 0) return bot.chase(state, { x: 2 * state.x - x, z: 2 * state.z - z });
    if (distance(enemy) > 0.58) return bot.chase(state, nextStep(map, state, enemy.state) ?? enemy.state);
    wait -= STEP;
    const yaw = Math.atan2(state.x - x, state.z - z);
    if (wait > 0) return { ...NO_INPUT, yaw };
    wait = 0.4 + random() * 0.5;
    back = 0.8 + random() * 0.4;
    return { ...NO_INPUT, yaw, peck: true };
  };
}
