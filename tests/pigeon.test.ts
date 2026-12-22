import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { cameraDistance } from '../src/sim/camera';
import { nearestInteractable } from '../src/sim/interact';
import {
  NO_INPUT, PIGEON_RADIUS, STEP, WALK_SPEED,
  resolveCollisions, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState,
} from '../src/sim/pigeon';

const go = (moveX: number, moveZ: number): PigeonInput => ({ moveX, moveZ, peck: false });

function walk(state: PigeonState, input: PigeonInput, seconds: number): PigeonState {
  for (let t = 0; t < seconds; t += STEP) state = stepPigeon(state, input, garden);
  return state;
}

describe('lopen', () => {
  it('loopt vooruit en kijkt in de looprichting', () => {
    const start = spawnPigeon(garden, 0);
    const end = walk(start, go(1, 0), 0.8);
    expect(end.x).toBeGreaterThan(start.x + 0.8);
    expect(end.yaw).toBeCloseTo(-Math.PI / 2, 2);
  });

  it('is schuin niet sneller dan rechtdoor', () => {
    const end = walk(spawnPigeon(garden, 0), go(1, -1), 0.5);
    expect(Math.hypot(end.vx, end.vz)).toBeCloseTo(WALK_SPEED, 5);
  });

  it('staat stil tijdens het pikken en telt elke pik één keer', () => {
    let state = stepPigeon(spawnPigeon(garden, 0), { ...NO_INPUT, peck: true }, garden);
    state = stepPigeon(state, { moveX: 1, moveZ: 0, peck: true }, garden);
    expect(state.pecks).toBe(1);
    expect(state.vx).toBe(0);
  });

  it('verandert de oude toestand niet', () => {
    const start = Object.freeze(spawnPigeon(garden, 0));
    expect(() => stepPigeon(start, go(1, 0), garden)).not.toThrow();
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
