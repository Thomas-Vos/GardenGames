import { describe, expect, it } from 'vitest';
import { garden, layout } from '../src/maps/garden';
import { toWorld, isOver } from '../src/sim/shape';
import { CameraRig } from '../src/sim/cameraRig';
import { MAX_PLAYERS } from '../src/sim/lobby';
import { MODES } from '../src/sim/modes';
import { PIGEON_RADIUS, resolveCollisions, spawnPigeon } from '../src/sim/pigeon';
import { bowlBoard } from '../src/maps/gardenThings';

const { bowls, freeBowl, sign } = layout;
type Bowl = { x: number; z: number; turn: number; reach: number; size?: number };
const all = Object.entries<Bowl>(bowls);
const modes = MODES.map(({ mode }): Bowl => bowls[mode]);
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Een plek naast of voor een bak, meegedraaid met die bak. */
const beside = ({ x, z, turn, size = 1 }: Bowl, right: number, forward: number) =>
  toWorld({ kind: 'box', x, z, turn, halfW: 0, halfD: 0, height: 0 }, right * size, forward * size);

/** Punten verspreid over de voorkant van een bordje. */
const boardOf = (bowl: Bowl) => [-0.3, 0, 0.3].flatMap((right) => [0.34, 0.5, 0.66].map((y) => ({ ...beside(bowl, right, bowlBoard.front + 0.02), y: y * (bowl.size ?? 1) })));

/** Waar de camera staat als je net op het kleed bent geland. */
function cameraAt(index: number, side: number) {
  const rig = new CameraRig();
  const start = spawnPigeon(garden, index);
  for (let i = 0; i < 120; i++) rig.update(garden, start, garden.spawn.yaw, 0.24, side, 1 / 60);
  return rig;
}

describe('plekken van de voerbakken', () => {
  it('staan verspreid, niet op een rij', () => {
    // Op een lijn door twee bakken staat hooguit nog één andere.
    for (const [from, a] of all) {
      for (const [to, b] of all) {
        if (a === b) continue;
        const inRow = all.filter(([, { x, z }]) => Math.abs((b.x - a.x) * (a.z - z) - (a.x - x) * (b.z - a.z)) / gap(a, b) < 0.25);
        expect(inRow.length, `${from} en ${to}`).toBeLessThanOrEqual(3);
      }
    }
    const depths = all.map(([, { z }]) => z);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(1.2);
  });

  it('houden de gamemodes bij elkaar, met plek voor nog een', () => {
    const others = [bowls.animal, bowls.settings, bowls.start];
    for (const mode of modes) {
      expect(mode.x).toBeLessThan(bowls.start.x - 1);
      const nearest = Math.min(...modes.filter((other) => other !== mode).map((other) => gap(mode, other)));
      for (const other of others) expect(gap(mode, other)).toBeGreaterThan(nearest);
    }
    for (const taken of garden.interactables) expect(gap(freeBowl, taken), taken.id).toBeGreaterThan(freeBowl.reach + taken.reach);
    expect(Math.min(...modes.map((mode) => gap(freeBowl, mode)))).toBeLessThan(2);
    // Ook een dier dat om die plek heen loopt, komt nergens tegenaan.
    for (const [right, forward] of [[-0.34, -0.38], [0.34, -0.38], [-0.3, 0.3], [0.3, 0.3], [0, 0]] as const) {
      const { x, z } = beside(freeBowl, right, forward);
      expect(resolveCollisions(x, z, PIGEON_RADIUS * 2, garden)).toEqual({ x, z });
    }
  });

  it('hebben Start in het midden en Instellingen bij de kamercode', () => {
    expect(Math.hypot(bowls.start.x, bowls.start.z)).toBeLessThan(0.6);
    for (const [, bowl] of all) if (bowl !== bowls.settings) expect(gap(bowl, sign)).toBeGreaterThan(gap(bowls.settings, sign));
    expect(gap(bowls.settings, sign)).toBeLessThan(2.3);
  });

  it('geven iedereen tegelijk plek om Start', () => {
    const { x, z, reach } = bowls.start;
    const places = Array.from({ length: 48 }, (_, i) => (i * Math.PI) / 24)
      .map((angle) => ({ x: x + Math.sin(angle) * reach * 0.9, z: z + Math.cos(angle) * reach * 0.9 }))
      .filter((spot) => gap(resolveCollisions(spot.x, spot.z, PIGEON_RADIUS, garden), spot) === 0);
    const standing: { x: number; z: number }[] = [];
    for (const spot of places) if (standing.every((other) => gap(other, spot) > PIGEON_RADIUS * 2)) standing.push(spot);
    expect(standing.length).toBeGreaterThanOrEqual(MAX_PLAYERS);
  });

  it('staan op vlakke grond, met hun bordjes', () => {
    for (const bowl of [...all.map(([, bowl]) => bowl), freeBowl]) {
      for (const right of [-0.34, 0, 0.34]) for (const forward of [-0.38, 0, 0.3]) {
        const { x, z } = beside(bowl, right, forward);
        expect(garden.terrain(x, z)).toBeLessThan(0.005);
      }
    }
  });

  it.each([['rechter', 1], ['linker', -1]])('zijn vanaf het kleed allemaal te lezen, over de %s schouder', (_, side) => {
    for (let player = 0; player < MAX_PLAYERS; player++) {
      const { position, yaw } = cameraAt(player, side);
      for (const [name, bowl] of all) {
        for (const point of boardOf(bowl)) {
          const steps = 300;
          for (let i = 1; i < steps; i++) {
            const at = (from: number, to: number) => from + ((to - from) * i) / steps;
            const [x, y, z] = [at(position.x, point.x), at(position.y, point.y), at(position.z, point.z)];
            const blocker = garden.colliders.find((c) => y < c.height && y > (c.base ?? 0) && isOver(c, x, z, 0));
            expect(blocker, `${name} vanaf startplek ${player}`).toBeUndefined();
          }
          // Binnen beeld op een breed scherm: ruim 46 graden naar elke kant.
          const angle = Math.atan2(position.x - point.x, position.z - point.z) - yaw;
          expect(Math.abs(angle), `${name} vanaf startplek ${player}`).toBeLessThan(0.93);
        }
        // En je kijkt er nooit scherp van opzij tegenaan.
        const askew = Math.atan2(position.x - bowl.x, position.z - bowl.z) - bowl.turn;
        expect(Math.abs(askew), name).toBeLessThan(0.7);
      }
    }
  });
});
