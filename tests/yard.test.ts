import { describe, expect, it } from 'vitest';
import type { GameMap } from '../src/maps/types';
import { petrykYard, yard } from '../src/maps/yard';
import { yardLayout } from '../src/maps/yardLayout';
import { Bot } from '../src/sim/bot';
import { ANGRY_TIME, ImpostorRound } from '../src/sim/impostor';
import { LEAF_REACH, PetrykRound, ROUND_TIME } from '../src/sim/petryk';
import { NO_INPUT, PIGEON_RADIUS, STEP, groundHeight, resolveCollisions, spawnPigeon, stepPigeon, type PigeonState } from '../src/sim/pigeon';
import { LEAVE_TIME, ROUND_ANIMALS, SHED_TIME, type Body, type Round } from '../src/sim/round';
import { isOver } from '../src/sim/shape';
import { seeded } from './seeded';

const { bounds, start, hedge, carport, pond, leaf, child } = yardLayout;
const seconds = (time: number, step: () => void) => {
  for (let i = 0; i < Math.round(time / STEP); i++) step();
};
const at = (x: number, z: number, y = yard.terrain(x, z)): PigeonState => ({ ...spawnPigeon(yard, 0), x, z, y });
const isFree = (map: GameMap, x: number, z: number, y = map.terrain(x, z)) => {
  const free = resolveCollisions(x, z, PIGEON_RADIUS, map, y);
  return Math.hypot(free.x - x, free.z - z) < 1e-9;
};
const inShed = (x: number, z: number) => x > start.minX && x < start.maxX && z > start.minZ && z < start.maxZ;

/** Hokjes van tien centimeter, net naast de ronde maten: precies op de rand van een blok telt een plek als vrij. */
const size = 0.1;
const cell = (i: number) => i * size + 0.0137;

/** Alle hokjes waar je lopend kunt komen vanaf een plek, zonder te springen. */
function walkable(map: GameMap, from: { x: number; z: number }): Set<string> {
  const key = (i: number, j: number) => `${i},${j}`;
  const first: [number, number] = [Math.round(from.x / size), Math.round(from.z / size)];
  const seen = new Set([key(...first)]);
  const queue = [first];
  while (queue.length) {
    const [i, j] = queue.pop()!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [ni, nj] = [i + di, j + dj];
      if (seen.has(key(ni, nj)) || !isFree(map, cell(ni), cell(nj))) continue;
      seen.add(key(ni, nj));
      queue.push([ni, nj]);
    }
  }
  return seen;
}

describe('de schuurtjestuin', () => {
  it('heeft geen steile helling en zet elk voorwerp recht', () => {
    const { terrain } = yard;
    for (let x = bounds.minX; x <= bounds.maxX; x += 0.1) {
      for (let z = bounds.minZ; z <= bounds.maxZ; z += 0.1) {
        expect(terrain(x, z)).toBeGreaterThanOrEqual(0);
        expect(Math.hypot(terrain(x + 0.01, z) - terrain(x - 0.01, z), terrain(x, z + 0.01) - terrain(x, z - 0.01)) / 0.02).toBeLessThan(0.3);
      }
    }
    for (const c of yard.colliders) {
      const [w, d] = c.kind === 'circle' ? [c.r, c.r] : [c.halfW, c.halfD];
      for (const [x, z] of [[0, 0], [-w, -d], [w, -d], [-w, d], [w, d]] as const) expect(terrain(c.x + x, c.z + z), `${c.x}, ${c.z}`).toBeLessThan(0.012);
    }
  });

  it('heeft in de schuur plek voor iedereen, en de deur gaat echt open en dicht', () => {
    for (const { x, z } of yard.start.slots) expect(isFree(yard, x, z), `${x}, ${z}`).toBe(true);
    expect(yard.start.slots).toHaveLength(ROUND_ANIMALS);
    const [from] = yard.start.slots as [{ x: number; z: number }];
    const outside = `${Math.round(leaf.x / size)},${Math.round(leaf.z / size)}`;
    expect(walkable(yard, from).has(outside)).toBe(false);
    expect(walkable(yard.start.open, from).has(outside)).toBe(true);
  });

  it('kun je vanaf de schuur helemaal door, zonder afgesloten hoekjes', () => {
    for (const map of [yard, petrykYard]) {
      const reached = walkable(map, map.start.exit.at(-1)!);
      const closed: string[] = [];
      for (let i = Math.ceil(bounds.minX / size); i <= bounds.maxX / size; i++) {
        for (let j = Math.ceil(bounds.minZ / size); j <= bounds.maxZ / size; j++) {
          const [x, z] = [cell(i), cell(j)];
          if (!inShed(x, z) && isFree(map, x, z) && !reached.has(`${i},${j}`)) closed.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
      expect(closed).toEqual([]);
    }
  });

  it('heeft kortere routes: het gangetje, de heg, de overkapping en door het water', () => {
    const walk = (from: [number, number], moveX: number, moveZ: number, time: number) => {
      let state = at(...from);
      seconds(time, () => (state = stepPigeon(state, { ...NO_INPUT, moveX, moveZ }, yard)));
      return state;
    };
    const alley = (start.maxX + bounds.maxX) / 2;
    expect(walk([alley, 0], 0, -1, 4).z).toBeLessThan(start.minZ - 0.5);
    expect(walk([hedge.x, hedge.z - 1], 0, 1, 1.5).z).toBeGreaterThan(hedge.z + 0.5);
    expect(walk([hedge.x + 1.2, hedge.z - 1], 0, 1, 1.5).z).toBeLessThan(hedge.z);
    expect(walk([-7.6, carport.minZ - 0.5], 0, 1, 2).z).toBeGreaterThan(carport.maxZ - 0.6);
    expect(walk([pond.maxX + 0.5, 4.45], -1, 0, 3).x).toBeLessThan(pond.minX);
  });

  it('kom je springend overal op, maar nooit hoger dan de regenton', () => {
    const random = seeded(17);
    const tops = yard.colliders.filter((c) => c.height <= yardLayout.highest + 1e-9 && c.height > 0.1);
    let highest = 0;
    for (let i = 0; i < tops.length * 3; i++) {
      const { x, z, height } = tops[i % tops.length]!;
      let state = at(x, z, height);
      for (let n = 0; n < 240; n++) {
        const angle = Math.floor(n / 25) * 2.4 + i;
        state = stepPigeon(state, { ...NO_INPUT, moveX: Math.sin(angle), moveZ: Math.cos(angle), jump: random() < 0.3, sprint: random() < 0.5 }, yard);
        if (state.y <= groundHeight(state.x, state.z, state.y, yard) + 1e-9) highest = Math.max(highest, state.y);
      }
    }
    expect(highest).toBeCloseTo(yardLayout.highest, 5);
  }, 20000);
});

const sides = [['zonder kindje', yard, 71], ['met kindje', petrykYard, 72]] as const;

describe('AI-dieren in de schuurtjestuin', () => {
  it.each(sides)('blijven nergens hangen, ook niet nadat ze boos achter iemand aan renden, %s', (_, map, seed) => {
    const random = seeded(seed);
    const spot = () => {
      for (;;) {
        const [x, z] = [bounds.minX + random() * (bounds.maxX - bounds.minX), bounds.minZ + random() * (bounds.maxZ - bounds.minZ)];
        if (!inShed(x, z) && isFree(map, x, z)) return { x, z, y: map.terrain(x, z) };
      }
    };
    const near = ({ x, z }: { x: number; z: number }) => {
      for (;;) {
        const place = { x: x + (random() - 0.5) * 3, z: z + (random() - 0.5) * 3 };
        if (!inShed(place.x, place.z) && isFree(map, place.x, place.z)) return { ...place, y: map.terrain(place.x, place.z) };
      }
    };
    // Om de beurt een willekeurige plek en een plek vlak bij een voorwerp.
    const things = map.colliders.filter((c) => c.height < 4);
    for (let i = 0; i < 700; i++) {
      const bot = new Bot(random);
      const from = i % 2 ? spot() : near(things[(i / 2) % things.length]!);
      const goal = i % 3 ? near(from) : spot();
      let state: PigeonState = { ...spawnPigeon(map, 0), ...from };
      let still = 0;
      for (let time = 0; time < ANGRY_TIME + 12; time += STEP) {
        const angry = time < ANGRY_TIME && Math.hypot(state.x - goal.x, state.z - goal.z) > 0.5;
        state = stepPigeon(state, angry ? bot.chase(state, goal) : bot.wander(state, map), map);
        still = Math.hypot(state.vx, state.vz) < 0.05 && state.peckLeft === 0 ? still + STEP : 0;
        if (still >= 3) expect.fail(`vast op ${state.x.toFixed(2)}, ${state.y.toFixed(2)}, ${state.z.toFixed(2)}`);
      }
    }
  }, 90000);
});

/** Laat iedereen de schuur uit lopen. */
function begin<T extends Round>(round: T): T {
  seconds(SHED_TIME + LEAVE_TIME + 4, () => round.phase !== 'playing' && round.tick());
  expect(round.phase).toBe('playing');
  for (const { state } of round.bodies) expect(inShed(state.x, state.z), `${state.x}, ${state.z}`).toBe(false);
  return round;
}

const put = (body: Body, x: number, z: number, yaw = 0) => {
  body.state = { ...body.state, x, z, y: yard.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
};

describe('een ronde in de schuurtjestuin', () => {
  it('laat iedereen op tijd naar buiten en goed verspreid beginnen', () => {
    for (let seed = 1; seed < 16; seed++) {
      const { bodies } = begin(new ImpostorRound(yard, [0, 1, 2], seeded(seed)));
      const xs = bodies.map(({ state }) => state.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(5);
    }
  }, 30000);

  it('kun je Impostor Finder spelen tot er één over is', () => {
    const round = begin(new ImpostorRound(yard, [0, 1, 2], seeded(4)));
    const [a, b, c] = [0, 1, 2].map((player) => round.bodyOf(player)!) as [Body, Body, Body];
    const wild = round.bodies.filter((body) => ![a, b, c].includes(body));
    seconds(30, () => {
      round.tick();
      for (const { state } of wild) {
        expect(inShed(state.x, state.z)).toBe(false);
        const free = resolveCollisions(state.x, state.z, PIGEON_RADIUS, yard, state.y);
        expect(Math.hypot(free.x - state.x, free.z - state.z)).toBeLessThan(0.05);
      }
    });
    for (const bot of wild) put(bot, -7.5, -4);
    for (const victim of [b, c]) {
      put(victim, 0.5, 2.6);
      put(a, 0.5, 3);
      seconds(0.6, () => round.control(0, NO_INPUT));
      round.control(0, { ...NO_INPUT, peck: true });
      expect(victim.dead).toBe(true);
    }
    expect(round.phase).toBe('over');
    expect(round.winner).toBe(0);
  }, 20000);

  it('kun je Petryk spelen: blaadje pakken, naar het kindje lopen en de tijd uitspelen', () => {
    const round = begin(new PetrykRound(petrykYard, [{ id: 0, animal: 'frog' }, { id: 1, animal: 'pigeon' }], seeded(6)));
    const body = round.bodyOf(0)!;
    put(round.bodyOf(1)!, -7.5, -4);
    expect(round.info(0).leaf).toMatchObject(leaf);
    put(body, leaf.x + LEAF_REACH + 0.5, leaf.z);
    const walkTo = (goals: readonly { x: number; z: number }[]) => {
      for (const goal of goals) {
        seconds(8, () => {
          const [dx, dz] = [goal.x - body.state.x, goal.z - body.state.z];
          if (Math.hypot(dx, dz) < (goal === child ? 0.5 : 0.15)) return;
          round.control(0, { ...NO_INPUT, moveX: dx / Math.hypot(dx, dz), moveZ: dz / Math.hypot(dx, dz), yaw: Math.atan2(-dx, -dz) });
          round.tick();
        });
      }
    };
    walkTo([leaf]);
    expect(round.info(0).holder).toBe(0);
    walkTo([{ x: 1.9, z: 3.4 }, child]);
    expect(Math.hypot(body.state.x - child.x, body.state.z - child.z)).toBeLessThan(0.6);
    // Nu blijven staan tot het kindje geroepen heeft.
    seconds(ROUND_TIME + 5, () => {
      if (round.phase === 'over') return;
      round.control(0, NO_INPUT);
      round.tick();
    });
    expect(round.phase).toBe('over');
    expect(round.info(0).scores.find(({ player }) => player === 0)!.points).toBeGreaterThan(0);
  }, 30000);
});

it('zet de vijver op een plek zonder iets eronder dat uitsteekt, behalve de stapstenen', () => {
  const inside = petrykYard.colliders.filter((c) => c.x > pond.minX && c.x < pond.maxX && c.z > pond.minZ && c.z < pond.maxZ && isOver(c, c.x, c.z, 0));
  expect(inside.map(({ height }) => height)).toEqual([0.12, 0.12, 0.12]);
});
