import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { orchard, petrykOrchard } from '../src/maps/orchard';
import { isClear } from '../src/sim/bot';
import { ImpostorRound } from '../src/sim/impostor';
import { CARRY_RUN_TIME, PetrykRound, THIEF_REFILL } from '../src/sim/petryk';
import { NO_INPUT, RUN_SPEED, STEP, WALK_SPEED, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState } from '../src/sim/pigeon';
import type { Body, Round } from '../src/sim/round';
import { FULL, JUMP_COST, REFILL, RUN_TIME, TIRED_UNTIL, freshStamina, refill, stepStamina, withRunTime, type Effort, type Stamina } from '../src/sim/stamina';
import { seeded } from './seeded';

const steps = (seconds: number) => Math.round(seconds / STEP);
const speed = ({ vx, vz }: PigeonState) => Math.hypot(vx, vz);
const EMPTY: Stamina = { left: 0, tired: true, runTime: RUN_TIME, refillPace: 1 };

/** Hoeveel seconden het duurt tot het balkje aan de voorwaarde voldoet. */
function timeUntil(stamina: Stamina, effort: Effort, done: (now: Stamina) => boolean): number {
  let count = 0;
  while (!done(stamina) && count < 1000) {
    stamina = stepStamina(stamina, effort, false)!;
    count++;
  }
  return count * STEP;
}

/** Rondjes over het gras, zodat je lang kunt rennen zonder ergens tegenaan te komen. */
const circle = (i: number, sprint = true): PigeonInput =>
  ({ ...NO_INPUT, moveX: Math.cos(i * STEP * 2), moveZ: Math.sin(i * STEP * 2), sprint });

function onGrass(stamina: Stamina | null): PigeonState {
  return { ...spawnPigeon(garden, 0), stamina };
}

describe('het balkje', () => {
  it.each([[RUN_TIME], [CARRY_RUN_TIME], [7]])('is na precies %d seconden rennen leeg', (runTime) => {
    expect(timeUntil(freshStamina(runTime), 'running', ({ left }) => left === 0)).toBeCloseTo(runTime, 6);
  });

  it('is vol na 8 seconden lopen of 5 seconden stilstaan', () => {
    expect(timeUntil(EMPTY, 'walking', ({ left }) => left === FULL)).toBeCloseTo(REFILL.walking, 6);
    expect(timeUntil(EMPTY, 'standing', ({ left }) => left === FULL)).toBeCloseTo(REFILL.standing, 6);
  });

  it('laat je na leegraken pas weer rennen vanaf een derde', () => {
    expect(stepStamina({ ...EMPTY, left: TIRED_UNTIL - 100 }, 'walking', false)!.tired).toBe(true);
    expect(stepStamina({ ...EMPTY, left: TIRED_UNTIL - 1 }, 'walking', false)!.tired).toBe(false);
    expect(timeUntil(EMPTY, 'walking', ({ tired }) => !tired)).toBeCloseTo(REFILL.walking / 3, 1);
    // Wie niet leeg is geweest, mag ook onder een derde blijven rennen.
    expect(stepStamina({ ...freshStamina(), left: 500 }, 'running', false)!.tired).toBe(false);
  });

  it('kost voor een sprong evenveel als een halve seconde rennen, en komt nooit onder nul of boven vol', () => {
    for (const runTime of [RUN_TIME, CARRY_RUN_TIME, 7]) {
      const run = stepStamina(freshStamina(runTime), 'running', false)!;
      const both = stepStamina(freshStamina(runTime), 'running', true)!;
      expect(run.left - both.left).toBe((FULL * JUMP_COST) / runTime);
    }
    expect(stepStamina({ ...freshStamina(), left: 10 }, 'standing', true)).toMatchObject({ left: 0, tired: true });
    expect(stepStamina(freshStamina(), 'standing', false)!.left).toBe(FULL);
  });

  it('blijft in hele getallen, zodat er op het netwerk niets afgerond wordt', () => {
    const random = seeded(4);
    let stamina = freshStamina();
    for (let i = 0; i < 5000; i++) {
      stamina = stepStamina(stamina, (['running', 'walking', 'standing'] as const)[Math.floor(random() * 3)]!, random() < 0.02)!;
      if (random() < 0.01) stamina = refill(withRunTime(stamina, 4 + Math.floor(random() * 4)), 0.5)!;
      expect(Number.isInteger(stamina.left)).toBe(true);
    }
  });
});

describe('een dier met stamina', () => {
  it('rent 5 seconden en loopt daarna, tot het balkje weer voor een derde vol is', () => {
    let state = onGrass(freshStamina());
    for (let i = 0; i < steps(4.9); i++) state = stepPigeon(state, circle(i), garden);
    expect(speed(state)).toBeCloseTo(RUN_SPEED, 1);
    for (let i = 0; i < steps(0.5); i++) state = stepPigeon(state, circle(i + steps(4.9)), garden);
    expect(state.stamina!.tired).toBe(true);
    expect(speed(state)).toBeCloseTo(WALK_SPEED, 1);
    let waited = 0;
    // Shift ingedrukt houden maakt niet uit: hij rent vanzelf weer als het kan.
    while (speed(state) < WALK_SPEED + 0.3 && waited < 300) state = stepPigeon(state, circle(waited++ + steps(5.4)), garden);
    expect(waited * STEP).toBeGreaterThan(1.8);
    expect(waited * STEP).toBeLessThan(2.8);
  });

  it('kan ook met een leeg balkje springen', () => {
    const state = stepPigeon(onGrass(EMPTY), { ...NO_INPUT, jump: true }, garden);
    expect(state.vy).toBeGreaterThan(0);
    expect(state.stamina!.left).toBe(0);
  });

  it('wordt niet moe van Shift als het stilstaat', () => {
    let state = onGrass({ ...freshStamina(), left: 1000 });
    for (let i = 0; i < 30; i++) state = stepPigeon(state, { ...NO_INPUT, sprint: true }, garden);
    expect(state.stamina!.left).toBeGreaterThan(1000);
  });

  it('heeft niets aan heel snel tikken op Shift', () => {
    const distance = (sprints: (i: number, state: PigeonState) => boolean) => {
      let state = onGrass(freshStamina());
      let total = 0;
      for (let i = 0; i < steps(30); i++) {
        state = stepPigeon(state, circle(i, sprints(i, state)), garden);
        total += speed(state) * STEP;
      }
      return total;
    };
    const honest = distance(() => true);
    for (const [on, off] of [[1, 1], [1, 2], [2, 1], [1, 3], [3, 3]] as const) {
      expect(distance((i) => i % (on + off) < on)).toBeLessThan(honest * 1.04);
    }
  });

  it('rent zonder stamina onbeperkt, zoals in de lobbytuin', () => {
    let state = spawnPigeon(garden, 0);
    expect(state.stamina).toBeNull();
    for (let i = 0; i < steps(20); i++) state = stepPigeon(state, circle(i), garden);
    expect(speed(state)).toBeCloseTo(RUN_SPEED, 1);
    expect(state.stamina).toBeNull();
  });
});

function play<R extends Round>(round: R): R {
  for (let i = 0; i < steps(30) && round.phase !== 'playing'; i++) round.tick();
  expect(round.phase).toBe('playing');
  return round;
}

function put(body: Body, x: number, z: number, stamina: Partial<Stamina> = {}): void {
  body.state = {
    ...body.state, x, z, y: orchard.terrain(x, z), yaw: 0, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, slowLeft: 0,
    stamina: { ...body.state.stamina!, ...stamina },
  };
}

describe('Impostor Finder', () => {
  const impostor = (seed: number) => play(new ImpostorRound(orchard, [0, 1], seeded(seed)));

  it('laat iedereen met een vol balkje beginnen, spelers en AI-dieren gelijk', () => {
    // Een AI-dier dat al aan het rennen was, heeft er in de eerste stap al iets van gebruikt.
    for (const { state } of impostor(3).bodies) {
      expect(state.stamina).toMatchObject({ tired: false, runTime: RUN_TIME });
      expect(state.stamina!.left).toBeGreaterThan(FULL * 0.99);
    }
  });

  it('laat AI-dieren niet harder rennen dan hun balkje toelaat', () => {
    const round = impostor(8);
    const bots = round.bodies.filter((b) => b !== round.bodyOf(0) && b !== round.bodyOf(1));
    let ran = 0;
    for (let i = 0; i < steps(60); i++) {
      round.tick();
      for (const { state } of bots) if (speed(state) > WALK_SPEED + 0.2) ran++;
    }
    expect(ran).toBeGreaterThan(0);
    for (let i = 0; i < steps(60); i++) {
      for (const bot of bots) bot.state = { ...bot.state, stamina: EMPTY };
      round.tick();
      if (i > 10) for (const { state } of bots) expect(speed(state)).toBeLessThan(WALK_SPEED + 0.01);
    }
  }, 20000);

  /** Valt een AI-dier aan en rent daarna steeds naar de vrije kant. Geeft terug of het dier hem te pakken kreeg. */
  function chased(seed: number, used: number): boolean {
    const round = impostor(seed);
    const me = round.bodyOf(0)!;
    const target = round.bodies.find((b) => b !== me && b !== round.bodyOf(1) && isClear(orchard, b.state, { x: b.state.x, z: b.state.z + 0.5 })
      && Math.abs(b.state.y - orchard.terrain(b.state.x, b.state.z)) < 0.01)!;
    const left = Math.round(FULL * (1 - used / RUN_TIME));
    put(me, target.state.x, target.state.z + 0.4, { left });
    round.control(0, { ...NO_INPUT, peck: true });
    const angry = round.bodies.find((b) => b.angry)!;
    const before = angry.state.stamina;
    let heading = 0;
    for (let i = 0; i < steps(5.2); i++) {
      round.tick();
      const { state } = me;
      if (state.slowLeft > 0) return true;
      if (angry.angry) expect(angry.state.stamina).toEqual(before);
      let best = -Infinity;
      for (let k = 0; k < 24; k++) {
        const angle = (k / 24) * Math.PI * 2;
        const to = { x: state.x + Math.sin(angle) * 1.4, z: state.z + Math.cos(angle) * 1.4 };
        const score = Math.hypot(to.x - angry.state.x, to.z - angry.state.z) + 0.25 * Math.cos(angle - heading);
        if (score > best && isClear(orchard, state, to)) [best, heading] = [score, angle];
      }
      round.control(0, { ...NO_INPUT, moveX: Math.sin(heading), moveZ: Math.cos(heading), sprint: true });
    }
    return false;
  }

  it('laat je met een vol balkje meestal ontsnappen aan een boos dier, en bijna nooit als je al gerend hebt', () => {
    const seeds = Array.from({ length: 10 }, (_, i) => i + 1);
    expect(seeds.filter((seed) => chased(seed, 0)).length).toBeLessThanOrEqual(3);
    expect(seeds.filter((seed) => chased(seed, 3)).length).toBeGreaterThanOrEqual(8);
  }, 60000);
});

describe('Petryk', () => {
  const { leaf } = petrykOrchard.petryk;

  function holding() {
    const round = play(new PetrykRound(petrykOrchard, [{ id: 0, animal: 'frog' }, { id: 1, animal: 'rooster' }], seeded(5)));
    const [thief, holder] = [round.bodyOf(0)!, round.bodyOf(1)!];
    put(thief, 3, -1);
    put(holder, leaf.x, leaf.z);
    round.tick();
    expect(round.info(0).holder).toBe(1);
    put(holder, 3, 1);
    return { round, thief, holder };
  }

  it('geeft wie het blaadje heeft 4 seconden rennen in plaats van 5', () => {
    const { holder, thief } = holding();
    expect(holder.state.stamina).toEqual(freshStamina(CARRY_RUN_TIME));
    expect(thief.state.stamina).toEqual(freshStamina());
  });

  it.each([
    ['een deels leeg balkje', 1000, false, 1000 + FULL * THIEF_REFILL],
    ['een leeg balkje', 0, true, FULL * THIEF_REFILL],
    ['een bijna vol balkje', FULL - 100, false, FULL],
  ])('geeft wie afpakt een half balkje erbij: %s', (_, left, tired, expected) => {
    const { round, thief, holder } = holding();
    for (let i = 0; i < steps(1.1); i++) round.tick();
    put(holder, 3, 1, { left: 5000 });
    // Wie staat te pikken, rust in die ene stap ook even uit.
    const rest = left === FULL - 100 ? 0 : FULL / (REFILL.standing / STEP);
    put(thief, 3, 1.4, { left, tired });
    round.control(0, { ...NO_INPUT, peck: true });
    expect(round.info(0).holder).toBe(0);
    expect(thief.state.stamina).toEqual({ left: Math.round(expected + rest), tired: false, runTime: CARRY_RUN_TIME, refillPace: 1 });
    // De vorige drager houdt wat hij had, maar rent er weer gewoon 5 seconden op.
    expect(holder.state.stamina).toEqual({ left: 5000, tired: false, runTime: RUN_TIME, refillPace: 1 });
  });
});
