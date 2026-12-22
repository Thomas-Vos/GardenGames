import { describe, expect, it } from 'vitest';
import { garden, layout } from '../src/maps/garden';
import { cameraDistance } from '../src/sim/camera';
import { nearestInteractable } from '../src/sim/interact';
import {
  JUMP_HEIGHT, NO_INPUT, PIGEON_HEIGHT, PIGEON_RADIUS, STEP, WALK_SPEED,
  groundHeight, resolveCollisions, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState,
} from '../src/sim/pigeon';

const go = (moveX: number, moveZ: number): PigeonInput => ({ moveX, moveZ, yaw: 0, peck: false, jump: false });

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

describe('springen', () => {
  const jump: PigeonInput = { ...NO_INPUT, jump: true };
  const bench = layout.bench;
  const at = (x: number, z: number): PigeonState => ({ ...spawnPigeon(garden, 0), x, z });

  /** Springt één keer en geeft elke stand tot de landing terug. */
  function flight(state: PigeonState, direction = NO_INPUT): PigeonState[] {
    const states = [stepPigeon(state, { ...direction, jump: true }, garden)];
    const landed = (s: PigeonState) => s.vy === 0 && s.y <= groundHeight(s.x, s.z, s.y, garden);
    while (!landed(states.at(-1)!) && states.length < 100) states.push(stepPigeon(states.at(-1)!, direction, garden));
    return states;
  }

  it('gaat omhoog en komt weer op het gras', () => {
    const states = flight(at(0, 2));
    expect(Math.max(...states.map((s) => s.y))).toBeCloseTo(JUMP_HEIGHT, 1);
    expect(states.at(-1)!.y).toBe(0);
  });

  it('kan niet in de lucht nog eens springen', () => {
    let state = at(0, 2);
    let highest = 0;
    for (let i = 0; i < 15; i++) highest = Math.max(highest, (state = stepPigeon(state, jump, garden)).y);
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
    expect(walk(landed, go(1, 0), 1.5).y).toBe(0);
  });

  it('loopt zonder sprong gewoon tegen het bankje', () => {
    const state = walk(at(bench.x + 1, bench.z), go(-1, 0), 1);
    expect(state.y).toBe(0);
    expect(state.x).toBeGreaterThan(bench.x + 0.3);
  });

  it('komt niet boven op hoge voorwerpen of over de muren', () => {
    for (const { x, z } of [layout.chair, layout.table, layout.flowerPot]) {
      const end = flight(at(x, z + 0.8), go(0, -1)).at(-1)!;
      expect(end.y).toBe(0);
    }
    expect(flight(at(garden.bounds.maxX - 0.3, 3), go(1, 0)).at(-1)!.x).toBeLessThan(garden.bounds.maxX);
  });

  const { table, tableLantern, bowls } = layout;
  const stepping = layout.lanterns[0];

  it('kan via een lantaarn op de tafel springen', () => {
    const direction = go((table.x - stepping.x) / 1.1, (table.z - stepping.z) / 1.1);
    const landed = flight({ ...at(stepping.x, stepping.z), y: 0.5 }, direction).at(-1)!;
    expect(landed.y).toBe(table.top);
  });

  it('loopt op de tafel tegen de lantaarn aan, van alle kanten', () => {
    for (let i = 0; i < 12; i++) {
      const [sin, cos] = [Math.sin(i * 0.52), Math.cos(i * 0.52)];
      let state: PigeonState = { ...at(tableLantern.x + sin * 0.34, tableLantern.z + cos * 0.34), y: table.top };
      for (let step = 0; step < 30; step++) {
        state = stepPigeon(state, go(-sin, -cos), garden);
        const distance = Math.hypot(state.x - tableLantern.x, state.z - tableLantern.z);
        if (state.y === table.top) expect(distance).toBeGreaterThan(0.28);
      }
    }
  });

  it('kan onder het tafelblad lopen en stoot zijn kop bij een sprong', () => {
    const under = at(table.x + 0.5, table.z);
    expect(resolveCollisions(under.x, under.z, PIGEON_RADIUS, garden)).toEqual({ x: under.x, z: under.z });
    // Vanaf een verhoging, want van de grond af komt hij niet zo hoog.
    let state: PigeonState = { ...under, y: 0.4, vy: 3 };
    for (let i = 0; i < 30; i++) {
      state = stepPigeon(state, NO_INPUT, garden);
      expect(state.y + PIGEON_HEIGHT).toBeLessThanOrEqual(table.top - 0.06 + 1e-9);
      expect(state.x).toBeCloseTo(under.x);
    }
    expect(state.y).toBe(0);
  });

  it('loopt niet door de bordjes achter de voerbakken', () => {
    for (const bowl of Object.values(bowls)) {
      const end = walk(at(bowl.x, bowl.z - 1), go(0, 1), 1);
      expect(end.z).toBeLessThan(bowl.z - 0.31);
    }
  });

  it('komt al springend nergens vast te zitten', () => {
    let state = spawnPigeon(garden, 0);
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 12000; i++) {
      const angle = Math.floor(i / 20) * 2.4 + random() * 0.3;
      state = stepPigeon(state, { ...go(Math.sin(angle), Math.cos(angle)), jump: random() < 0.1 }, garden);
      expect(state.y).toBeGreaterThanOrEqual(groundHeight(state.x, state.z, state.y, garden) - 1e-9);
      expect(state.y).toBeLessThan(table.top + 0.5 + JUMP_HEIGHT);
      const free = resolveCollisions(state.x, state.z, PIGEON_RADIUS, garden, state.y);
      expect(Math.hypot(free.x - state.x, free.z - state.z)).toBeLessThan(0.17);
    }
  });
});

describe('botsen', () => {
  it('blijft altijd binnen de tuin en buiten voorwerpen, waar je ook loopt', () => {
    let state = spawnPigeon(garden, 0);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      const angle = random() * Math.PI * 2;
      state = walk(state, go(Math.sin(angle), Math.cos(angle)), 1);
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

describe('voorwerpen gebruiken', () => {
  it('kan elk voorwerp bereiken zonder erin te staan', () => {
    for (const item of garden.interactables) {
      const spot = resolveCollisions(item.x + 0.01, item.z + 0.4, PIGEON_RADIUS, garden);
      expect(nearestInteractable(garden, spot.x, spot.z)?.id).toBe(item.id);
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
