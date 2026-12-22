import { describe, expect, it } from 'vitest';
import { garden, layout } from '../src/maps/garden';
import { doorLeaf } from '../src/maps/house';
import { cameraDistance } from '../src/sim/camera';
import { nearestInteractable } from '../src/sim/interact';
import { MODES } from '../src/sim/modes';
import {
  JUMP_HEIGHT, NO_INPUT, PIGEON_HEIGHT, PIGEON_RADIUS, RUN_SPEED, STEP, WALK_SPEED,
  groundHeight, resolveCollisions, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState,
} from '../src/sim/pigeon';

const go = (moveX: number, moveZ: number): PigeonInput => ({ moveX, moveZ, yaw: 0, peck: false, jump: false, sprint: false });
const run = (moveX: number, moveZ: number): PigeonInput => ({ ...go(moveX, moveZ), sprint: true });

function walk(state: PigeonState, input: PigeonInput, seconds: number): PigeonState {
  for (let t = 0; t < seconds; t += STEP) state = stepPigeon(state, input, garden);
  return state;
}

describe('lopen', () => {
  it('kan opzij lopen terwijl hij vooruit blijft kijken', () => {
    const start = spawnPigeon(garden, 0);
    const end = walk(start, go(1, 0), 0.8);
    expect(end.x).toBeGreaterThan(start.x + 0.8);
    expect(end.yaw).toBe(0);
  });

  it('draait vloeiend en via de kortste kant naar de gevraagde richting', () => {
    const start = { ...spawnPigeon(garden, 0), yaw: 2.8 };
    const turn = { ...NO_INPUT, yaw: -2.8 };
    const first = stepPigeon(start, turn, garden);
    expect(Math.abs(first.yaw)).toBeGreaterThan(2.8);
    expect(walk(start, turn, 0.5).yaw).toBeCloseTo(-2.8, 5);
    expect(Math.abs(stepPigeon(spawnPigeon(garden, 0), { ...NO_INPUT, yaw: 2 }, garden).yaw)).toBeLessThan(0.5);
  });

  it('is schuin niet sneller dan rechtdoor', () => {
    const end = walk(spawnPigeon(garden, 0), go(1, -1), 0.5);
    expect(Math.hypot(end.vx, end.vz)).toBeCloseTo(WALK_SPEED, 5);
  });

  it('staat stil tijdens het pikken en telt elke pik één keer', () => {
    let state = stepPigeon(spawnPigeon(garden, 0), { ...NO_INPUT, peck: true }, garden);
    state = stepPigeon(state, { ...go(1, 0), peck: true }, garden);
    expect(state.pecks).toBe(1);
    expect(state.vx).toBe(0);
  });

  it('verandert de oude toestand niet', () => {
    const start = Object.freeze(spawnPigeon(garden, 0));
    expect(() => stepPigeon(start, go(1, 0), garden)).not.toThrow();
  });
});

describe('rennen', () => {
  const on = (x: number, z: number): PigeonState => ({ ...spawnPigeon(garden, 0), x, z, y: garden.terrain(x, z) });
  const speed = (s: PigeonState) => Math.hypot(s.vx, s.vz);

  it('gaat sneller dan lopen, in elke richting even snel', () => {
    for (const [x, z] of [[1, 0], [-1, 0], [0, -1], [1, -1], [-1, 1]] as const) {
      expect(speed(walk(on(0, 3), run(x, z), 0.4))).toBeCloseTo(RUN_SPEED, 5);
      expect(speed(walk(on(0, 3), go(x, z), 0.4))).toBeCloseTo(WALK_SPEED, 5);
    }
  });

  it('doet niets als je stilstaat of pikt', () => {
    expect(walk(on(0, 3), run(0, 0), 0.5)).toEqual(walk(on(0, 3), NO_INPUT, 0.5));
    expect(speed(stepPigeon(on(0, 3), { ...run(1, 0), peck: true }, garden))).toBe(0);
  });

  it('remt na het loslaten vloeiend af tot loopsnelheid', () => {
    let state = walk(on(0, 3), run(0, -1), 0.4);
    let last = speed(state);
    for (let i = 0; i < 6; i++) {
      state = stepPigeon(state, go(0, -1), garden);
      expect(speed(state)).toBeLessThanOrEqual(last + 1e-9);
      expect(last - speed(state)).toBeLessThan(0.41);
      last = speed(state);
    }
    expect(last).toBeCloseTo(WALK_SPEED, 5);
  });

  it('gaat niet door de bordjes, van voren en van achteren', () => {
    for (const bowl of Object.values(layout.bowls)) {
      for (const x of [-0.3, -0.1, 0, 0.2]) {
        expect(walk(on(bowl.x + x, bowl.z - 1.4), run(0, 1), 1).z).toBeLessThan(bowl.z - 0.31);
        // Springend kom je over de bak heen, tot tegen het bordje.
        const jumping = { ...run(0, -1), jump: true };
        let state = walk(on(bowl.x + x, bowl.z + 0.75), run(0, -1), 0.1);
        for (let i = 0; i < 40; i++) {
          state = stepPigeon(state, jumping, garden);
          if (state.y < 0.7) expect(state.z > bowl.z - 0.25 || state.z < bowl.z - 0.45).toBe(true);
        }
      }
    }
  });

  it('blijft op de grond, ook een heuvel af', () => {
    for (const x of [-3.2, 1.4, 3.4]) {
      let state = on(x, 4.7);
      for (let i = 0; i < 60; i++) {
        state = stepPigeon(state, run(0, -1), garden);
        expect(state.y).toBe(groundHeight(state.x, state.z, state.y, garden));
      }
    }
  });
});

describe('springen', () => {
  const jump: PigeonInput = { ...NO_INPUT, jump: true };
  const bench = layout.bench;
  /** Op het gras, of `above` meter daarboven. */
  const at = (x: number, z: number, above = 0): PigeonState => ({ ...spawnPigeon(garden, 0), x, z, y: garden.terrain(x, z) + above });
  /** Hoogte boven het gras. */
  const height = (s: PigeonState) => s.y - garden.terrain(s.x, s.z);

  /** Springt één keer en geeft elke stand tot de landing terug. */
  function flight(state: PigeonState, direction = NO_INPUT): PigeonState[] {
    const states = [stepPigeon(state, { ...direction, jump: true }, garden)];
    const landed = (s: PigeonState) => s.vy === 0 && s.y <= groundHeight(s.x, s.z, s.y, garden);
    while (!landed(states.at(-1)!) && states.length < 100) states.push(stepPigeon(states.at(-1)!, direction, garden));
    return states;
  }

  it('gaat omhoog en komt weer op het gras', () => {
    const states = flight(at(0, 2));
    expect(Math.max(...states.map(height))).toBeCloseTo(JUMP_HEIGHT, 1);
    expect(height(states.at(-1)!)).toBe(0);
  });

  it('kan niet in de lucht nog eens springen', () => {
    let state = at(0, 2);
    let highest = 0;
    for (let i = 0; i < 15; i++) highest = Math.max(highest, height((state = stepPigeon(state, jump, garden))));
    expect(highest).toBeLessThan(JUMP_HEIGHT + 0.02);
  });

  it('kan niet pikken in de lucht', () => {
    const state = stepPigeon(stepPigeon(at(0, 2), jump, garden), { ...NO_INPUT, peck: true }, garden);
    expect(state.pecks).toBe(0);
  });

  it('kan op het bankje springen, blijft daar staan en stapt er weer af', () => {
    const landed = flight(at(bench.x + 0.7, bench.z), go(-1, 0)).at(-1)!;
    expect(landed.y).toBe(0.525);
    expect(walk(landed, NO_INPUT, 1).y).toBe(0.525);
    expect(height(walk(landed, go(1, 0), 1.5))).toBe(0);
  });

  it('loopt zonder sprong gewoon tegen het bankje', () => {
    const state = walk(at(bench.x + 1, bench.z), go(-1, 0), 1);
    expect(height(state)).toBe(0);
    expect(state.x).toBeGreaterThan(bench.x + 0.3);
  });

  it('komt niet boven op hoge voorwerpen of over de muren', () => {
    for (const { x, z } of [layout.table, layout.flowerPot]) {
      const end = flight(at(x, z + 0.8), go(0, -1)).at(-1)!;
      // Hooguit op de platte voet van de tafel.
      expect(height(end)).toBeLessThan(0.06);
    }
    expect(flight(at(layout.house.front - 0.3, 1), go(1, 0)).at(-1)!.x).toBeLessThan(layout.house.front);
    expect(flight(at(0, 4.7), go(0, 1)).at(-1)!.z).toBeLessThan(layout.bounds.maxZ);
  });

  const { table, tableLantern, bowls } = layout;
  const tableTop = table.top + garden.terrain(table.x, table.z);
  const stepping = layout.lanterns[0];

  it('kan via een lantaarn op de tafel springen', () => {
    const direction = go((table.x - stepping.x) / 1.1, (table.z - stepping.z) / 1.1);
    const landed = flight(at(stepping.x, stepping.z, 0.5), direction).at(-1)!;
    expect(landed.y).toBe(tableTop);
  });

  it('loopt op de tafel tegen de lantaarn aan, van alle kanten', () => {
    for (let i = 0; i < 12; i++) {
      const [sin, cos] = [Math.sin(i * 0.52), Math.cos(i * 0.52)];
      let state: PigeonState = { ...at(tableLantern.x + sin * 0.34, tableLantern.z + cos * 0.34), y: tableTop };
      for (let step = 0; step < 30; step++) {
        state = stepPigeon(state, go(-sin, -cos), garden);
        const distance = Math.hypot(state.x - tableLantern.x, state.z - tableLantern.z);
        if (state.y === tableTop) expect(distance).toBeGreaterThan(0.28);
      }
    }
  });

  it('kan onder het tafelblad lopen en stoot zijn kop bij een sprong', () => {
    const under = at(table.x + 0.5, table.z);
    expect(resolveCollisions(under.x, under.z, PIGEON_RADIUS, garden)).toEqual({ x: under.x, z: under.z });
    // Vanaf een verhoging, want van de grond af komt hij niet zo hoog.
    let state: PigeonState = { ...under, y: under.y + 0.4, vy: 3 };
    for (let i = 0; i < 30; i++) {
      state = stepPigeon(state, NO_INPUT, garden);
      expect(state.y + PIGEON_HEIGHT).toBeLessThanOrEqual(tableTop - 0.06 + 1e-9);
      expect(state.x).toBeCloseTo(under.x);
    }
    expect(height(state)).toBe(0);
  });

  it('loopt niet door de bordjes achter de voerbakken', () => {
    for (const bowl of Object.values(bowls)) {
      const end = walk(at(bowl.x, bowl.z - 1), go(0, 1), 1);
      expect(end.z).toBeLessThan(bowl.z - 0.31);
    }
  });

  it.each([['lopend', false], ['rennend', true]])('komt %s en springend nergens vast te zitten', (_, sprint) => {
    let state = spawnPigeon(garden, 0);
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 12000; i++) {
      const angle = Math.floor(i / 20) * 2.4 + random() * 0.3;
      state = stepPigeon(state, { ...go(Math.sin(angle), Math.cos(angle)), jump: random() < 0.1, sprint }, garden);
      expect(state.y).toBeGreaterThanOrEqual(groundHeight(state.x, state.z, state.y, garden) - 1e-9);
      expect(state.y).toBeLessThan(table.top + 0.5 + JUMP_HEIGHT);
      const free = resolveCollisions(state.x, state.z, PIGEON_RADIUS, garden, state.y);
      expect(Math.hypot(free.x - state.x, free.z - state.z)).toBeLessThan(0.17);
    }
  });
});

describe('glooiingen', () => {
  const { terrain, bounds, colliders } = garden;
  const slope = (x: number, z: number) =>
    Math.hypot(terrain(x + 0.01, z) - terrain(x - 0.01, z), terrain(x, z + 0.01) - terrain(x, z - 0.01)) / 0.02;

  it('zijn te zien, maar nergens hoog of steil', () => {
    let highest = 0;
    for (let x = bounds.minX; x <= bounds.maxX; x += 0.05) {
      for (let z = bounds.minZ; z <= bounds.maxZ; z += 0.05) {
        highest = Math.max(highest, terrain(x, z));
        expect(terrain(x, z)).toBeGreaterThanOrEqual(0);
        expect(slope(x, z)).toBeLessThan(0.3);
      }
    }
    expect(highest).toBeGreaterThan(0.2);
    expect(highest).toBeLessThan(0.35);
  });

  it('laten elk voorwerp recht en zonder kier staan', () => {
    for (const c of colliders.filter((c) => c.base === undefined)) {
      const [w, d] = c.kind === 'circle' ? [c.r * 0.7, c.r * 0.7] : [c.halfW, c.halfD];
      for (const [x, z] of [[-w, -d], [w, -d], [-w, d], [w, d]] as const) {
        expect(Math.abs(terrain(c.x + x, c.z + z) - terrain(c.x, c.z))).toBeLessThan(0.012);
      }
    }
  });

  it('laten de deurmat vlak liggen', () => {
    const { front, door } = layout.house;
    for (const z of [-1, 0, 1]) {
      for (const x of [0, 0.3, door.mat.depth + 0.04]) {
        expect(terrain(front - x, door.z + (z * door.mat.width) / 2)).toBeLessThan(0.002);
      }
    }
  });

  it('houden een lopende duif op de grond, omhoog en omlaag', () => {
    for (const x of [-3.2, 1.4, 3.4]) {
      let state: PigeonState = { ...spawnPigeon(garden, 0), x, z: 4.7, y: terrain(x, 4.7) };
      for (let i = 0; i < 90; i++) {
        state = stepPigeon(state, go(0, -1), garden);
        expect(state.y).toBe(groundHeight(state.x, state.z, state.y, garden));
        expect(state.vy).toBe(0);
      }
    }
  });

  it('laten je springen als je hoogte afgerond van de host komt', () => {
    const start = spawnPigeon(garden, 1);
    const rounded = { ...start, y: Math.ceil(start.y * 1e4) / 1e4 };
    expect(stepPigeon(rounded, { ...NO_INPUT, jump: true }, garden).vy).toBeGreaterThan(0);
  });
});

describe('botsen', () => {
  it.each([['loopt', go], ['rent', run]])('blijft altijd binnen de tuin en buiten voorwerpen, waar je ook %s', (_, move) => {
    let state = spawnPigeon(garden, 0);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      const angle = random() * Math.PI * 2;
      state = walk(state, move(Math.sin(angle), Math.cos(angle)), 1);
      const { minX, maxX, minZ, maxZ } = garden.bounds;
      expect(state.x).toBeGreaterThanOrEqual(minX + PIGEON_RADIUS - 1e-6);
      expect(state.x).toBeLessThanOrEqual(maxX - PIGEON_RADIUS + 1e-6);
      expect(state.z).toBeGreaterThanOrEqual(minZ + PIGEON_RADIUS - 1e-6);
      expect(state.z).toBeLessThanOrEqual(maxZ - PIGEON_RADIUS + 1e-6);
      const again = resolveCollisions(state.x, state.z, PIGEON_RADIUS, garden);
      expect(Math.hypot(again.x - state.x, again.z - state.z)).toBeLessThan(0.02);
    }
  });

  it('kan tot voor de keukendeur lopen', () => {
    const { front, door } = layout.house;
    const spot = { x: front - PIGEON_RADIUS, z: door.z };
    expect(resolveCollisions(spot.x, spot.z, PIGEON_RADIUS, garden)).toEqual(spot);
  });

  it('komt niet vast te zitten op een startplek', () => {
    for (let i = 0; i < 8; i++) {
      const { x, z } = spawnPigeon(garden, i);
      expect(resolveCollisions(x, z, PIGEON_RADIUS, garden)).toEqual({ x, z });
    }
  });
});

describe('keuken', () => {
  const { front, door, kitchen } = layout.house;
  const at = (x: number, z: number): PigeonState => ({ ...spawnPigeon(garden, 0), x, z, y: garden.terrain(x, z) });
  const outside = at(front - 1, door.z - 0.12);

  it('loop je door de open deur in, en ook weer uit', () => {
    const inside = walk(outside, go(1, -0.03), 1.6);
    expect(inside.x).toBeGreaterThan(kitchen.minX + 1);
    expect(inside.y).toBe(0);
    expect(walk(inside, go(-1, 0.03), 1.6).x).toBeLessThan(front - 0.5);
  });

  it('kom je alleen door de deur binnen', () => {
    for (let z = layout.bounds.minZ + 0.2; z < layout.bounds.maxZ; z += 0.1) {
      if (Math.abs(z - door.z) < door.width / 2 + 0.1) continue;
      let state = { ...at(front - 0.2, z), y: 0 };
      for (let i = 0; i < 40; i++) state = stepPigeon(state, { ...go(1, 0), jump: true }, garden);
      expect(state.x).toBeLessThan(front);
    }
  });

  it.each([['loop', go], ['ren', run]])('%s je niet door de deur zelf of door de muren', (_, move) => {
    // Tegen de open deur aan schuif je erlangs, maar je komt er nooit doorheen.
    let state = at(6.55, 4.6);
    for (let i = 0; i < 60; i++) {
      state = stepPigeon(state, move(0, -1), garden);
      const along = Math.min(doorLeaf.length, Math.max(0, (state.x - doorLeaf.x) * Math.sin(door.angle) - (state.z - doorLeaf.z) * Math.cos(door.angle)));
      const gap = Math.hypot(state.x - doorLeaf.x - Math.sin(door.angle) * along, state.z - doorLeaf.z + Math.cos(door.angle) * along);
      expect(gap).toBeGreaterThan(PIGEON_RADIUS);
    }
    state = at(8, 2.6);
    let seed = 23;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 12000; i++) {
      const angle = Math.floor(i / 20) * 2.4 + random() * 0.3;
      state = stepPigeon(state, { ...move(Math.sin(angle), Math.cos(angle)), jump: random() < 0.1 }, garden);
      expect(state.y + PIGEON_HEIGHT).toBeLessThan(kitchen.height);
      if (state.x > kitchen.minX) {
        expect(state.z).toBeGreaterThan(kitchen.minZ + PIGEON_RADIUS - 0.01);
        expect(state.z).toBeLessThan(kitchen.maxZ - PIGEON_RADIUS + 0.01);
        expect(state.x).toBeLessThan(kitchen.maxX - PIGEON_RADIUS + 0.01);
      }
      const free = resolveCollisions(state.x, state.z, PIGEON_RADIUS, garden, state.y);
      expect(Math.hypot(free.x - state.x, free.z - state.z)).toBeLessThan(0.17);
    }
  });

  it('kun je onder de tafel door lopen', () => {
    const { table } = kitchen;
    const end = walk(at(table.x, table.z - 1), go(0, 1), 1);
    expect(end.z).toBeGreaterThan(table.z + 0.4);
  });

  it('houdt de camera onder het plafond', () => {
    const target = { x: 8, y: 0.4, z: 2.6 };
    for (let i = 0; i < 12; i++) {
      for (const pitch of [0.2, 0.8, 1.3]) {
        const direction = { x: Math.sin(i / 2) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(i / 2) * Math.cos(pitch) };
        const distance = cameraDistance(garden, target, direction, 5);
        expect(target.y + direction.y * distance).toBeLessThan(kitchen.height);
        expect(target.x + direction.x * distance).toBeLessThan(kitchen.maxX);
        expect(target.z + direction.z * distance).toBeGreaterThan(kitchen.minZ);
      }
    }
  });
});

describe('voorwerpen gebruiken', () => {
  it('kan elk voorwerp bereiken zonder erin te staan', () => {
    for (const item of garden.interactables) {
      const spot = resolveCollisions(item.x + 0.01, item.z + 0.4, PIGEON_RADIUS, garden);
      expect(nearestInteractable(garden, spot.x, spot.z)?.id).toBe(item.id);
    }
  });

  it('laat nooit twee voorwerpen tegelijk in bereik zijn', () => {
    garden.interactables.forEach((a, i) => {
      for (const b of garden.interactables.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} en ${b.id}`).toBeGreaterThan(a.reach + b.reach - 1e-9);
      }
    });
  });

  it('heeft de gamemodes bij elkaar aan de linkerkant, los van de andere bakken', () => {
    const { animal, settings, start } = layout.bowls;
    const modes = MODES.map(({ mode }) => layout.bowls[mode].x).sort((a, b) => a - b);
    const last = modes.at(-1)!;
    expect(last).toBeLessThanOrEqual(layout.rug.x - layout.rug.width / 2);
    const widest = Math.max(...modes.slice(1).map((x, i) => x - modes[i]!));
    for (const other of [animal, settings, start]) expect(other.x - last).toBeGreaterThan(widest * 2);
  });

  it('heeft vlakke grond onder de voerbakken en hun bordjes', () => {
    for (const { x, z } of Object.values(layout.bowls)) {
      for (const dx of [-0.34, 0, 0.34]) {
        for (const dz of [-0.38, 0, 0.3]) expect(garden.terrain(x + dx, z + dz)).toBeLessThan(0.005);
      }
    }
  });

  it('vindt niets op het kleed', () => {
    expect(nearestInteractable(garden, garden.spawn.x, garden.spawn.z)).toBeNull();
  });
});

describe('camera', () => {
  it('komt dichterbij bij een muur en houdt afstand op open gras', () => {
    const back = { x: 0, y: 0.3, z: 0.954 };
    expect(cameraDistance(garden, { x: 0, y: 0.4, z: 1.5 }, back, 1.6)).toBeCloseTo(1.6);
    expect(cameraDistance(garden, { x: 0, y: 0.4, z: 4.5 }, back, 1.6)).toBeLessThan(0.5);
  });
});
