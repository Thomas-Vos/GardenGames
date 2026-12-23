import { describe, expect, it } from 'vitest';
import { garden, layout } from '../src/maps/garden';
import { hideHouse } from '../src/maps/hideHouse';
import { orchard } from '../src/maps/orchard';
import { toPose } from '../src/net/room';
import { ANIMALS, type AnimalKind } from '../src/sim/animals';
import { NO_INPUT, PIGEON_RADIUS, STEP, groundHeight, resolveCollisions, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState } from '../src/sim/pigeon';
import { BATH_DELAY, digs, inSand, isBathing, likesSand, restInSand, shakeAt, shakeCount } from '../src/sim/sandBath';

const { sandbox, bowls } = layout;
const [sin, cos] = [Math.sin(sandbox.turn), Math.cos(sandbox.turn)];
/** Een plek gezien vanuit de zandbak: `forward` is de kant op van de open voorkant. */
const spot = (right: number, forward: number) => ({ x: sandbox.x + right * cos + forward * sin, z: sandbox.z + forward * cos - right * sin });
const at = ({ x, z }: { x: number; z: number }): PigeonState => ({ ...spawnPigeon(garden, 0), x, z, y: groundHeight(x, z, 0.02, garden) });
const way = (right: number, forward: number, more: Partial<PigeonInput> = {}): PigeonInput =>
  ({ ...NO_INPUT, moveX: right * cos + forward * sin, moveZ: forward * cos - right * sin, ...more });
const front = ({ x, z }: PigeonState) => (x - sandbox.x) * sin + (z - sandbox.z) * cos;

function walk(state: PigeonState, input: PigeonInput, seconds: number, each: (state: PigeonState) => void = () => {}): PigeonState {
  for (let t = 0; t < seconds; t += STEP) each((state = stepPigeon(state, input, garden)));
  return state;
}

describe('zandbak', () => {
  it('loop je aan de voorkant zo in en weer uit, zonder springen of haperen', () => {
    for (const sprint of [false, true]) {
      for (const right of [-0.5, -0.25, 0, 0.25, 0.5]) {
        let last = at(spot(right, 1.3));
        const steady = (state: PigeonState) => {
          expect(state.y).toBe(groundHeight(state.x, state.z, state.y, garden));
          last = state;
        };
        walk(last, way(0, -1, { sprint }), 0.35, steady);
        // Eenmaal op gang blijft de snelheid gelijk tot diep in het zand.
        const speed = Math.hypot(last.vx, last.vz);
        while (front(last) > 0.1) {
          const next = stepPigeon(last, way(0, -1, { sprint }), garden);
          expect(Math.hypot(next.vx, next.vz)).toBeGreaterThanOrEqual(speed - 1e-6);
          expect(front(next)).toBeLessThan(front(last) - 0.02);
          steady(next);
        }
        expect(inSand(last.x, last.z)).toBe(true);
        expect(front(walk(last, way(0, 1, { sprint }), 1.5, steady))).toBeGreaterThan(1);
      }
    }
  });

  it('kom je van elke plek in het zand binnen een paar tellen uit', () => {
    for (let right = -0.6; right <= 0.6; right += 0.2) {
      for (let forward = -0.4; forward <= 0.4; forward += 0.2) {
        // Eerst naar het midden, dan naar buiten. Nergens is springen voor nodig.
        let state = at(spot(right, forward));
        state = walk(state, way(-right, -forward), Math.hypot(right, forward) / 1.6);
        expect(front(walk(state, way(0, 1), 1.6)), `${right}, ${forward}`).toBeGreaterThan(0.9);
      }
    }
  });

  it('spring je van elke kant over de rand', () => {
    for (const [right, forward] of [[1, 0], [-1, 0], [0, -1]] as const) {
      let state = at(spot(right * 1.3, forward * 1.1));
      state = walk(state, way(-right, -forward, { jump: true }), 0.7);
      expect(Math.hypot(state.x - sandbox.x, state.z - sandbox.z)).toBeLessThan(1);
      expect(walk(at(spot(right * 1.3, forward * 1.1)), way(-right, -forward), 1).y).toBeLessThan(0.05);
    }
  });

  it('is groot genoeg voor een paar kippen tegelijk, en ligt vlak', () => {
    for (const [right, forward] of [[-0.55, -0.3], [0, -0.3], [0.55, -0.3], [-0.55, 0.25], [0, 0.25], [0.55, 0.25]] as const) {
      const { x, z } = spot(right, forward);
      expect(resolveCollisions(x, z, PIGEON_RADIUS, garden, 0.018)).toEqual({ x, z });
      expect(inSand(x, z)).toBe(true);
      expect(garden.terrain(x, z)).toBeLessThan(0.005);
    }
  });

  it('staat nergens in de weg', () => {
    // Van elke startplek recht naar elke bak en naar de keukendeur, zonder de rand te raken.
    const onlySandbox = { ...garden, colliders: garden.colliders.filter((c) => Math.hypot(c.x - sandbox.x, c.z - sandbox.z) < 1.1) };
    expect(onlySandbox.colliders).toHaveLength(9);
    const goals = [...Object.values(bowls), { x: layout.house.front, z: layout.house.door.z }];
    for (let player = 0; player < 8; player++) {
      const start = spawnPigeon(garden, player);
      for (const goal of goals) {
        for (let share = 0; share <= 1; share += 0.01) {
          const [x, z] = [start.x + (goal.x - start.x) * share, start.z + (goal.z - start.z) * share];
          expect(resolveCollisions(x, z, PIGEON_RADIUS, onlySandbox, garden.terrain(x, z)), `speler ${player} naar ${goal.x}, ${goal.z}`).toEqual({ x, z });
        }
      }
    }
    // En eromheen is overal ruimte voor een dier.
    const [w, d] = [sandbox.width / 2 + 0.3, sandbox.depth / 2 + 0.3];
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * Math.PI * 2;
      const { x, z } = spot(Math.max(-1, Math.min(1, Math.sin(t) * 1.5)) * w, Math.max(-1, Math.min(1, Math.cos(t) * 1.5)) * d);
      expect(resolveCollisions(x, z, PIGEON_RADIUS, garden, garden.terrain(x, z))).toEqual({ x, z });
    }
  });
});

describe('zandbad', () => {
  /** Hoe lang een dier na dit alles stilstaat in het zand. */
  function rest(kind: AnimalKind, place: { x: number; z: number }, inputs: readonly [PigeonInput, number][], map = garden): number {
    let state = at(place);
    let total = 0;
    for (const [input, seconds] of inputs) {
      for (let t = 0; t < seconds; t += STEP) {
        const before = toPose(0, state);
        state = stepPigeon(state, input, garden);
        total = restInSand(total, kind, before, toPose(0, state), groundHeight(state.x, state.z, state.y, garden), map, STEP);
      }
    }
    return total;
  }
  const still = [NO_INPUT, 2] as [PigeonInput, number];
  const middle = spot(0, 0);

  it('nemen kippen en de haan, en konijnen graven', () => {
    const bathers = ANIMALS.map(({ kind }) => kind).filter((kind) => isBathing(rest(kind, middle, [still]))).sort();
    expect(bathers).toEqual(['chicken-brown', 'chicken-white', 'chicken-black', 'rooster', 'rabbit-brown', 'rabbit-white', 'rabbit-dutch', 'rabbit-lop'].sort());
    expect(ANIMALS.filter(({ kind }) => likesSand(kind))).toHaveLength(8);
    expect(ANIMALS.filter(({ kind }) => digs(kind))).toHaveLength(4);
  });

  it('begint pas na even stilstaan, en alleen in het zand van de lobbytuin', () => {
    expect(isBathing(rest('rooster', middle, [[NO_INPUT, BATH_DELAY / 2]]))).toBe(false);
    for (const place of [spot(0, 1), spot(1.2, 0), { x: 0, z: 3.1 }]) expect(rest('rooster', place, [still])).toBe(0);
    for (const map of [orchard, hideHouse]) expect(rest('rooster', middle, [still], map)).toBe(0);
  });

  it('stopt meteen bij lopen, pikken, springen en omvallen', () => {
    for (const input of [way(0, 1), { ...NO_INPUT, peck: true }, { ...NO_INPUT, jump: true }]) {
      expect(rest('chicken-white', middle, [still, [input, STEP * 1.5]])).toBeLessThan(STEP * 1.5);
    }
    const pose = toPose(0, at(middle));
    for (const change of [{ dead: true }, { life: pose.life + 1 }, { attacks: pose.attacks + 1 }]) {
      expect(restInSand(5, 'chicken-white', pose, { ...pose, ...change }, pose.y, garden, STEP)).toBe(0);
    }
    expect(restInSand(5, 'chicken-white', pose, pose, pose.y, garden, STEP)).toBeGreaterThan(5);
  });

  it('wisselt schudden af met stil liggen', () => {
    expect(shakeAt(BATH_DELAY)).toBe(0);
    const strengths = Array.from({ length: 200 }, (_, i) => shakeAt(BATH_DELAY + i * 0.05));
    expect(Math.max(...strengths)).toBeGreaterThan(0.95);
    expect(strengths.filter((strength) => strength === 0).length).toBeGreaterThan(60);
    expect(shakeCount(0)).toBe(-1);
    expect(shakeCount(BATH_DELAY + 10)).toBeGreaterThanOrEqual(2);
  });
});
