import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { hideHouse } from '../src/maps/hideHouse';
import { rooms } from '../src/maps/hideHouseThings';
import { house } from '../src/maps/house';
import type { GameMap } from '../src/maps/types';
import { cameraDistance } from '../src/sim/camera';
import { HIDER_RUN_TIME, HIDE_TIME, inSight } from '../src/sim/hide';
import { NO_INPUT, PIGEON_HEIGHT, PIGEON_RADIUS, STEP, groundHeight, resolveCollisions, spawnPigeon, stepPigeon, type PigeonState } from '../src/sim/pigeon';
import { ATTACK_REACH, aim } from '../src/sim/round';
import { isOver } from '../src/sim/shape';
import { freshStamina } from '../src/sim/stamina';

const { spots, inside } = hideHouse.hide;
const at = (x: number, z: number, y = 0): PigeonState => ({ ...spawnPigeon(hideHouse, 0), x, z, y });

/** Dezelfde map met alleen de botsvormen in de buurt. Verder dan een meter komt een dier in één zet niet, en zo rekent de test veel sneller. */
const nearby = new Map<string, GameMap>();
function around({ x, z }: PigeonState): GameMap {
  const [cx, cz] = [Math.round(x), Math.round(z)];
  const key = `${cx},${cz}`;
  let map = nearby.get(key);
  if (!map) {
    map = { ...hideHouse, colliders: hideHouse.colliders.filter((c) => isOver(c, cx, cz, 2)) };
    nearby.set(key, map);
  }
  return map;
}

/** Vakjes van tien centimeter breed; hoogtes die maar een beetje schelen tellen als dezelfde plek. */
const CELL = 0.1;
const keyOf = ({ x, y, z }: { x: number; y: number; z: number }) => `${Math.round(x / CELL)},${Math.round(y / 0.1)},${Math.round(z / CELL)}`;
const DIRECTIONS = Array.from({ length: 8 }, (_, i) => [Math.sin((i * Math.PI) / 4), Math.cos((i * Math.PI) / 4)] as const);

/**
 * Loopt met de echte beweging van een dier vanaf de keukendeur alle plekken in het huis af, ook springend.
 * `next` zegt waar je vanaf elke plek komt, zodat we ook de weg terug kunnen nalopen.
 */
function explore() {
  const start = at(house.front + 0.6, house.door.z - 0.2);
  const known = new Map<string, PigeonState>([[keyOf(start), start]]);
  const next = new Map<string, string[]>();
  const queue = [start];
  while (queue.length) {
    const from = queue.pop()!;
    const map = around(from);
    const reached: string[] = [];
    for (const [moveX, moveZ] of DIRECTIONS) {
      for (const jump of [false, true]) {
        let state = { ...from, vx: 0, vz: 0, vy: 0 };
        for (let i = 0; i < 40; i++) {
          // Na een klein stukje los, en dan wachten tot het dier weer staat.
          const moves = i < (jump ? 9 : 4);
          state = stepPigeon(state, { ...NO_INPUT, moveX: moves ? moveX : 0, moveZ: moves ? moveZ : 0, jump: jump && i === 0 }, map);
          if (i >= 9 && state.vy === 0 && Math.hypot(state.vx, state.vz) < 0.01) break;
        }
        if (state.x < house.front + 0.3) continue;
        const key = keyOf(state);
        reached.push(key);
        if (known.has(key)) continue;
        known.set(key, state);
        queue.push(state);
      }
    }
    next.set(keyOf(from), reached);
  }
  return { start: keyOf(start), known, next };
}

describe('het huis van Hide & seek', () => {
  it('elke verstopplek is bereikbaar vanaf de keukendeur, en nergens zit je vast', () => {
    const { start, known, next } = explore();
    const places = [...known.values()];
    for (const spot of spots) {
      const near = places.some((p) => Math.hypot(p.x - spot.x, p.z - spot.z) < 0.13 && Math.abs(p.y - spot.y) < 0.03);
      expect(near, `${spot.name} (${spot.room})`).toBe(true);
    }
    // De weg terug: van welke plekken kom je weer bij de deur?
    const before = new Map<string, string[]>();
    for (const [from, reached] of next) for (const to of reached) before.set(to, [...(before.get(to) ?? []), from]);
    const back = new Set([start]);
    const queue = [start];
    while (queue.length) {
      for (const from of before.get(queue.pop()!) ?? []) {
        if (back.has(from)) continue;
        back.add(from);
        queue.push(from);
      }
    }
    const stuck = [...known].filter(([key]) => !back.has(key)).map(([, { x, y, z }]) => [x, y, z].map((n) => n.toFixed(2)).join(' '));
    expect(stuck).toEqual([]);
    expect(places.length).toBeGreaterThan(1500);
  }, 120000);

  it('op elke verstopplek past een dier, en het staat er stil', () => {
    for (const { name, x, y, z } of spots) {
      expect(groundHeight(x, z, y, hideHouse), name).toBeCloseTo(y);
      const free = resolveCollisions(x, z, PIGEON_RADIUS, hideHouse, y);
      expect(Math.hypot(free.x - x, free.z - z), name).toBeLessThan(1e-6);
      let state = at(x, z, y);
      for (let i = 0; i < 30; i++) state = stepPigeon(state, NO_INPUT, hideHouse);
      expect(state, name).toMatchObject({ x, z });
      expect(state.y, name).toBeCloseTo(y);
    }
  });

  it('elke verstopper is te vinden, van een plek waar een ander dier kan staan', () => {
    for (const { name, x, y, z } of spots) {
      let ways = 0;
      for (let i = 0; i < 24; i++) {
        for (const distance of [0.34, 0.45, 0.6]) {
          const [sx, sz] = [x + Math.sin(i / 4) * distance, z + Math.cos(i / 4) * distance];
          for (const height of [0, y]) {
            const sy = groundHeight(sx, sz, height, hideHouse);
            const free = resolveCollisions(sx, sz, PIGEON_RADIUS, hideHouse, sy);
            if (Math.hypot(free.x - sx, free.z - sz) > 1e-6) continue;
            const seeker = { x: sx, y: sy, z: sz, yaw: Math.atan2(sx - x, sz - z), head: 0 };
            const hider = { x, y, z, yaw: 0, head: 0 };
            if (aim(seeker, hider) !== null && inSight(hideHouse, seeker, hider)) ways++;
          }
        }
      }
      expect(ways, name).toBeGreaterThan(0);
    }
  });

  it('je vindt niemand door een muur, een gordijn of de achterkant van de bank', () => {
    const pairs = [
      ['muur van de hal', { x: 7, z: -0.8 }, { x: 7, z: -0.25 }],
      ['gordijn', { x: 6.97, z: -2.1 }, { x: 6.49, z: -2.1 }],
      ['bank', { x: 8.3, z: -2 }, { x: 8.3, z: -2.55 }],
      ['doos', { x: 6.62, z: 2 }, { x: 6.62, z: 1.48 }],
    ] as const;
    const seen = pairs.map(([name, from, to]) => {
      expect(Math.hypot(from.x - to.x, from.z - to.z), name).toBeLessThan(ATTACK_REACH);
      return inSight(hideHouse, { ...from, y: 0, yaw: 0, head: 0 }, { ...to, y: 0, yaw: 0, head: 0 });
    });
    // Alleen de doos is van voren open.
    expect(seen).toEqual([false, false, false, true]);
  });

  it('heeft vijf kamers met genoeg plekken, die niet op elkaar liggen', () => {
    expect(new Set(spots.map(({ room }) => room)).size).toBe(5);
    expect(spots.length).toBeGreaterThanOrEqual(15);
    for (const a of spots) {
      expect(a.x > inside.minX && a.x < inside.maxX && a.z > inside.minZ && a.z < inside.maxZ, a.name).toBe(true);
      for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.name} en ${b.name}`).toBeGreaterThan(0.6);
    }
  });

  it('verandert niets aan de lobby: daar blijft de binnendeur dicht', () => {
    const { innerDoor, minZ } = house.kitchen;
    const walk = (map: typeof garden) => {
      let state = at(innerDoor.x, minZ + 0.6);
      for (let i = 0; i < 60; i++) state = stepPigeon(state, { ...NO_INPUT, moveZ: -1 }, map);
      return state.z;
    };
    expect(walk(garden)).toBeGreaterThan(minZ);
    expect(walk(hideHouse)).toBeLessThan(0);
    expect(garden.bounds.maxX).toBe(house.kitchen.maxX);
  });

  it('de camera blijft binnen en komt nergens in een muur of meubel', () => {
    for (const { minX, maxX, minZ, maxZ } of Object.values(rooms)) {
      for (let x = minX + 0.25; x < maxX; x += 0.45) {
        for (let z = minZ + 0.25; z < maxZ; z += 0.45) {
          const y = groundHeight(x, z, 0, hideHouse);
          const free = resolveCollisions(x, z, PIGEON_RADIUS, hideHouse, y);
          if (Math.hypot(free.x - x, free.z - z) > 1e-6) continue;
          for (let i = 0; i < 8; i++) {
            for (const pitch of [0, 0.35, 0.8]) {
              const target = new THREE.Vector3(x, y + PIGEON_HEIGHT, z);
              const direction = new THREE.Vector3(Math.sin(i) * Math.cos(pitch), Math.sin(pitch), Math.cos(i) * Math.cos(pitch));
              const distance = cameraDistance(hideHouse, target, direction, 1.55);
              const camera = target.addScaledVector(direction, distance);
              const blocked = hideHouse.colliders.some((c) => c.kind === 'box' && !c.turn && camera.y < c.height && camera.y > (c.base ?? 0)
                && Math.abs(camera.x - c.x) < c.halfW && Math.abs(camera.z - c.z) < c.halfD);
              expect(blocked, `${x}, ${z}`).toBe(false);
              expect(camera.y).toBeLessThan(house.kitchen.height);
            }
          }
        }
      }
    }
  });

  it('een verstopper haalt met zijn eigen stamina elke verstopplek ruim binnen de verstoptijd', () => {
    // De kortste weg over de vloer, in vakjes, vanaf het kleed.
    const size = 0.15;
    const place = (i: number, j: number) => ({ x: i * size, z: j * size });
    const fits = (x: number, z: number) => {
      const y = hideHouse.terrain(x, z);
      const free = resolveCollisions(x, z, PIGEON_RADIUS + 0.01, around(at(x, z)), y);
      return Math.hypot(free.x - x, free.z - z) < 1e-6;
    };
    const { spawn } = hideHouse;
    const first = [Math.round(spawn.x / size), Math.round(spawn.z / size)] as const;
    const from = new Map<string, string | null>([[first.join(), null]]);
    const queue: (readonly [number, number])[] = [first];
    for (let n = 0; n < queue.length; n++) {
      const [i, j] = queue[n]!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const key = [i + di, j + dj].join();
        const { x, z } = place(i + di, j + dj);
        if (from.has(key) || x < -2 || x > inside.maxX || z < inside.minZ || z > 5 || !fits(x, z)) continue;
        from.set(key, [i, j].join());
        queue.push([i + di, j + dj]);
      }
    }
    const times = new Map<string, number>();
    for (const spot of spots) {
      const far = ([i, j]: readonly [number, number]) => Math.hypot(i * size - spot.x, j * size - spot.z);
      const goal = queue.reduce((best, cell) => (far(cell) < far(best) ? cell : best));
      // Van een hoge plek of een plek met een opstapje tellen we de weg tot ervoor.
      expect(far(goal), spot.name).toBeLessThan(1);
      const path: { x: number; z: number }[] = [];
      for (let key: string | null = goal.join(); key; key = from.get(key)!) {
        const [i, j] = key.split(',').map(Number) as [number, number];
        path.unshift(place(i, j));
      }
      let state: PigeonState = { ...spawnPigeon(hideHouse, 0), x: spawn.x, z: spawn.z, y: hideHouse.terrain(spawn.x, spawn.z), stamina: freshStamina(HIDER_RUN_TIME) };
      let time = 0;
      for (const { x, z } of path) {
        while (Math.hypot(x - state.x, z - state.z) > 0.12 && time < 60) {
          state = stepPigeon(state, { ...NO_INPUT, moveX: (x - state.x) * 20, moveZ: (z - state.z) * 20, sprint: true }, around(state));
          time += STEP;
        }
      }
      times.set(spot.room, Math.max(times.get(spot.room) ?? 0, time));
    }
    expect(times.size).toBe(5);
    for (const [room, time] of times) expect(time, room).toBeLessThan(HIDE_TIME * 0.6);
  }, 60000);

  it('je rent ruim binnen de verstoptijd van het kleed naar de verste kamer', () => {
    // Een vaste route door de keuken, de hal en de slaapkamer.
    const route = [[5.6, 3.05], [7.3, 2.6], [7.7, 1.4], [7.9, 0.3], [11.9, 0.25], [11.9, -1.2], [11.6, -4.3]] as const;
    let state = spawnPigeon(hideHouse, 0);
    let time = 0;
    for (const [x, z] of route) {
      while (Math.hypot(x - state.x, z - state.z) > 0.15 && time < 40) {
        const distance = Math.hypot(x - state.x, z - state.z);
        state = stepPigeon(state, { ...NO_INPUT, moveX: (x - state.x) / distance, moveZ: (z - state.z) / distance, sprint: true }, hideHouse);
        time += STEP;
      }
    }
    expect(Math.hypot(11.6 - state.x, -4.3 - state.z)).toBeLessThan(0.2);
    expect(time).toBeLessThan(HIDE_TIME / 2);
  });
});
