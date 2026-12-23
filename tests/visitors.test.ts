import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { layout } from '../src/maps/layout';
import { NO_INPUT, PIGEON_HEIGHT, STEP, groundHeight, type PigeonInput } from '../src/sim/pigeon';
import { ATTACK_REACH } from '../src/sim/round';
import { SAFE_TIME, Visitors } from '../src/sim/visitors';

const peck: PigeonInput = { ...NO_INPUT, peck: true };
/** Vrij gras, ver van de voerbakken en het kleed. */
const LAWN = { x: 1, z: -1.8 };

const wait = (visitors: Visitors, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) visitors.tick();
};

function party(count: number): Visitors {
  const visitors = new Visitors(garden);
  for (let id = 0; id < count; id++) visitors.add(id);
  wait(visitors, SAFE_TIME + STEP);
  return visitors;
}

/** Zet iemand ergens neer. Een `yaw` van 0 kijkt naar kleinere z. */
function put(visitors: Visitors, id: number, x: number, z: number, change: { y?: number; yaw?: number } = {}): void {
  const visitor = visitors.get(id);
  visitor.state = { ...visitor.state, x, z, y: garden.terrain(x, z), yaw: 0, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, ...change };
}

/** Pikt en vertelt wie er opnieuw begon. */
function strike(visitors: Visitors, attacker: number, yaw = 0): number[] {
  const lives = visitors.all.map(({ id, state }) => [id, state.life] as const);
  visitors.control(attacker, { ...peck, yaw });
  return lives.filter(([id, life]) => visitors.get(id).state.life !== life).map(([id]) => id);
}

describe('aanvallen in de lobbytuin', () => {
  it('raakt wie vlak voor je staat, en die begint meteen op een startplek', () => {
    const visitors = party(2);
    put(visitors, 1, LAWN.x, LAWN.z);
    put(visitors, 0, LAWN.x, LAWN.z + 0.4);
    expect(strike(visitors, 0)).toEqual([1]);
    const { state } = visitors.get(1);
    expect(Math.hypot(state.x - garden.spawn.x, state.z - garden.spawn.z)).toBeCloseTo(garden.spawn.radius, 5);
    expect(state).toMatchObject({ life: 1, vx: 0, vz: 0, vy: 0, peckLeft: 0, slowLeft: 0 });
    expect(visitors.get(0).attacks).toBe(1);
    // Meteen weer lopen.
    visitors.control(1, { ...NO_INPUT, moveX: 1 });
    expect(visitors.get(1).state.x).toBeGreaterThan(state.x);
  });

  it.each([
    ['te ver weg', 0, ATTACK_REACH + 0.1, 0, 0],
    ['achter je', 0, 0.4, 0, Math.PI],
    ['een stuk hoger', 0, 0.4, PIGEON_HEIGHT + 0.05, 0],
  ])('mist wie %s staat', (_, dx, dz, up, yaw) => {
    const visitors = party(2);
    put(visitors, 1, LAWN.x, LAWN.z, { y: garden.terrain(LAWN.x, LAWN.z) + up });
    put(visitors, 0, LAWN.x + dx, LAWN.z + dz, { yaw });
    expect(strike(visitors, 0, yaw)).toEqual([]);
    expect(visitors.get(0).attacks).toBe(0);
    expect(visitors.get(0).state.pecks).toBe(1);
  });

  it('werkt ook boven op de tafel', () => {
    const { x, z, top } = layout.table;
    const visitors = party(2);
    put(visitors, 1, x - 0.2, z - 0.15, { y: top });
    put(visitors, 0, x - 0.2, z + 0.25, { y: top });
    for (const id of [0, 1]) expect(groundHeight(visitors.get(id).state.x, visitors.get(id).state.z, top, garden)).toBe(top);
    expect(strike(visitors, 0)).toEqual([1]);
    expect(visitors.get(1).state.y).toBeLessThan(0.3);
  });

  it('raakt alleen de beste van twee', () => {
    const visitors = party(3);
    put(visitors, 1, LAWN.x, LAWN.z);
    put(visitors, 2, LAWN.x + 0.3, LAWN.z + 0.1);
    put(visitors, 0, LAWN.x, LAWN.z + 0.3);
    expect(strike(visitors, 0)).toEqual([1]);
  });

  it('beschermt je heel even na het landen, ook als er meteen weer gepikt wordt', () => {
    const visitors = party(2);
    const attempt = () => {
      put(visitors, 1, LAWN.x, LAWN.z);
      put(visitors, 0, LAWN.x, LAWN.z + 0.4);
      return strike(visitors, 0);
    };
    expect(attempt()).toEqual([1]);
    expect(attempt()).toEqual([]);
    wait(visitors, SAFE_TIME - 0.1);
    expect(attempt()).toEqual([]);
    wait(visitors, 0.2);
    expect(attempt()).toEqual([1]);
    expect(visitors.get(1).state.life).toBe(2);
  });

  it('kiest een vrije plek, ook in een volle tuin, en niet naast de aanvaller', () => {
    const visitors = party(8);
    for (let id = 0; id < 8; id++) {
      put(visitors, 7, LAWN.x, LAWN.z);
      put(visitors, 6, LAWN.x, LAWN.z + 0.4);
      expect(strike(visitors, 6)).toEqual([7]);
      const { state } = visitors.get(7);
      for (const other of visitors.all) {
        if (other.id !== 7) expect(Math.hypot(other.state.x - state.x, other.state.z - state.z)).toBeGreaterThan(0.45);
      }
      wait(visitors, SAFE_TIME + STEP);
    }
    // De aanvaller staat zelf op het kleed: dan kom je aan de overkant terug.
    const duo = party(2);
    const { x, z, radius } = garden.spawn;
    put(duo, 1, x, z + radius - 0.4);
    put(duo, 0, x, z + radius);
    expect(strike(duo, 0)).toEqual([1]);
    expect(duo.get(1).state.z).toBeCloseTo(z - radius, 5);
  });

  it('laat iedereen bij een voerbak gewoon pikken, en raakt daar alleen wie je echt aankijkt', () => {
    const { x, z } = layout.bowls.start;
    const visitors = party(2);
    // Naast elkaar, allebei met de kop naar de bak.
    put(visitors, 0, x - 0.2, z + 0.55, { yaw: -0.35 });
    put(visitors, 1, x + 0.2, z + 0.55, { yaw: 0.35 });
    expect(strike(visitors, 0, -0.35)).toEqual([]);
    expect(strike(visitors, 1, 0.35)).toEqual([]);
    put(visitors, 0, x - 0.2, z + 0.55, { yaw: -Math.PI / 2 });
    expect(strike(visitors, 0, -Math.PI / 2)).toEqual([1]);
  });

  it('verandert niets als je alleen bent', () => {
    const visitors = party(1);
    expect(strike(visitors, 0)).toEqual([]);
    expect(visitors.get(0)).toMatchObject({ attacks: 0, state: { life: 0, pecks: 1 } });
  });
});
