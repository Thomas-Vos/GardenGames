import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { orchard } from '../src/maps/orchard';
import type { Collider, GameMap } from '../src/maps/types';
import { cameraDistance, type Point } from '../src/sim/camera';
import { CameraRig } from '../src/sim/cameraRig';
import { NO_INPUT, STEP, spawnPigeon, stepPigeon } from '../src/sim/pigeon';
import { isOver } from '../src/sim/shape';
import { seeded } from './seeded';

interface Plan { yaw: number; pitch?: number; forward?: number; jump?: boolean; sprint?: boolean }
interface Frame { self: Point; camera: Point; /** De camera vanaf het dier gezien, los van lopen en draaien. */ aside: number; back: number }

/** Speelt een stukje lopen en kijken na zoals het spel het doet: vaste stappen, met beelden ertussen. */
function film(map: GameMap, [x, z]: readonly [number, number], seconds: number, fps: number, plan: (time: number) => Plan): Frame[] {
  const rig = new CameraRig();
  let current = { ...spawnPigeon(map, 0), x, z, y: map.terrain(x, z) };
  let previous = current;
  let simulated = 0;
  const frames: Frame[] = [];
  rig.jump(current.y);
  for (let time = 1 / fps; time < seconds; time += 1 / fps) {
    for (; time - simulated >= STEP; simulated += STEP) {
      const { yaw, forward = 0, jump = false, sprint = false } = plan(simulated);
      previous = current;
      current = stepPigeon(current, { ...NO_INPUT, yaw, jump, sprint, moveX: -Math.sin(yaw) * forward, moveZ: -Math.cos(yaw) * forward }, map);
    }
    const share = (time - simulated) / STEP;
    const mix = (key: 'x' | 'y' | 'z') => previous[key] + (current[key] - previous[key]) * share;
    const self = { x: mix('x'), y: mix('y'), z: mix('z') };
    const { yaw, pitch = 0.24 } = plan(time);
    rig.update(map, self, yaw, pitch, 1, 1 / fps);
    const [dx, dz] = [rig.position.x - self.x, rig.position.z - self.z];
    frames.push({
      self, camera: { ...rig.position },
      aside: dx * Math.cos(yaw) - dz * Math.sin(yaw), back: dx * Math.sin(yaw) + dz * Math.cos(yaw),
    });
  }
  // In het begin zoekt de camera zijn plek nog op.
  return frames.filter((_, i) => i > fps / 2);
}

const jumps = (frames: Frame[]) => frames.slice(1).map((frame, i) => Math.hypot(frame.aside - frames[i]!.aside, frame.back - frames[i]!.back));
const biggest = (frames: Frame[]) => Math.max(...jumps(frames));

/** Hoe vaak de camera omkeert tussen dichterbij en verder weg. Dat zie je als haperen. */
function reversals(frames: Frame[]): number {
  let count = 0;
  let way = 0;
  let last = frames[0]!.back;
  for (const { back } of frames) {
    if (Math.abs(back - last) < 0.003) continue;
    if (way === -Math.sign(back - last)) count++;
    way = Math.sign(back - last);
    last = back;
  }
  return count;
}

const LEFT = Math.PI / 2;

describe('afstand tot een muur', () => {
  const back = { x: 0, y: 0, z: 1 };

  it('verandert precies evenveel als je zelf opschuift', () => {
    for (let z = 4; z < 4.8; z += 0.01) {
      const before = cameraDistance(garden, { x: 0, y: 0.4, z }, back, 1.55);
      const after = cameraDistance(garden, { x: 0, y: 0.4, z: z + 0.01 }, back, 1.55);
      expect(before - after).toBeCloseTo(0.01, 5);
    }
  });

  it('is schuin langs een muur net zo precies', () => {
    const behind = (angle: number) => cameraDistance(garden, { x: 0, y: 0.4, z: 4.2 }, { x: Math.sin(angle), y: 0, z: Math.cos(angle) }, 1.55);
    for (let angle = 0; angle < 0.9; angle += 0.01) {
      expect(behind(angle)).toBeCloseTo(behind(0) / Math.cos(angle), 5);
    }
  });

  it('een paaltje houdt de camera niet tegen, de schuin openstaande keukendeur wel', () => {
    // De paal van de vogelverschrikker, onder zijn armen door.
    expect(cameraDistance(orchard, { x: -5.2, y: 0.4, z: -3.6 }, back, 1.4)).toBe(1.4);
    expect(cameraDistance(garden, { x: 6.5, y: 0.4, z: 2.7 }, back, 1.4)).toBeLessThan(0.6);
  });
});

describe.each([60, 144])('de camera hapert niet bij %i beelden per seconde', (fps) => {
  it('als je slingerend vlak langs het huis loopt', () => {
    const frames = film(garden, [5.6, -1], 3, fps, (time) => ({ yaw: Math.sin(time * 5) * 0.12, forward: 1 }));
    expect(biggest(frames)).toBeLessThan(0.04);
    // Het dier zelf slingert ook: dat zijn vijf keer heen en weer.
    expect(reversals(frames)).toBeLessThan(10);
  });

  it('als je bijna recht langs de schuur of een heg loopt', () => {
    for (const [map, start, yaw] of [[garden, [-3, -4.7], -LEFT + 0.05], [orchard, [-5, 2.6], -LEFT + 0.04]] as const) {
      const frames = film(map, start, 2.5, fps, () => ({ yaw, forward: 1 }));
      expect(biggest(frames)).toBeLessThan(0.08);
      expect(reversals(frames)).toBeLessThan(5);
    }
  });

  it('als je door de keukendeur naar binnen loopt', () => {
    expect(biggest(film(garden, [4.6, 3.1], 2.5, fps, () => ({ yaw: -LEFT, forward: 1 })))).toBeLessThan(0.12);
  });

  it('als je stilstaat, ook klem in een hoek', () => {
    for (const yaw of [0.3, 1.9, 3.5, 5.1]) {
      const frames = film(garden, [-5.7, -4.7], 4, fps, () => ({ yaw }));
      expect(biggest(frames.slice(fps * 2))).toBeLessThan(0.001);
    }
  });

  it('als je langzaam ronddraait in de schuur', () => {
    const frames = film(orchard, [0.5, -9.6], 8, fps, (time) => ({ yaw: time * 1.2 }));
    expect(biggest(frames)).toBeLessThan(0.04);
    expect(reversals(frames)).toBeLessThan(10);
  });
});

describe('de camera zit nergens in een muur en kijkt er niet doorheen', () => {
  const isIn = (c: Collider, { x, y, z }: Point) => y < c.height && y > (c.base ?? 0) && isOver(c, x, z, 0);
  // Een paaltje of plankje mag er even tussen staan.
  const isBig = (c: Collider) => (c.kind === 'circle' ? Math.PI * c.r ** 2 : c.halfW * c.halfD * 4) > 0.06;

  it.each([
    ['de tuin', garden, [0, 3]],
    ['de keuken', garden, [7.2, 2.2]],
    ['de boomgaard', orchard, [0, 0]],
    ['de schuur', orchard, [-1, -9.6]],
  ] as const)('in %s', (_name, map, start) => {
    const big = map.colliders.filter(isBig);
    // Over lage voorwerpen kijk je heen, langs een muur of heg niet.
    const walls = big.filter((c) => c.height > 0.8 && c.base === undefined);
    for (let seed = 1; seed <= 4; seed++) {
      const random = seeded(seed);
      const legs = Array.from({ length: 22 }, () => ({
        turn: (random() - 0.5) * 4, pitch: random() * 1.5 - 0.4, forward: random() < 0.8 ? 1 : -1, jump: random() < 0.3, sprint: random() < 0.4,
      }));
      const frames = film(map, start, 20, 60, (time) => {
        const leg = Math.floor(time);
        const share = time - leg;
        const yaw = legs.slice(0, leg).reduce((sum, { turn }) => sum + turn, 0) + legs[leg]!.turn * share;
        const pitch = legs[leg]!.pitch + (legs[leg + 1]!.pitch - legs[leg]!.pitch) * share;
        return { ...legs[leg]!, yaw, pitch, jump: legs[leg]!.jump && share > 0.5 && share < 0.6 };
      });
      for (const { self, camera } of frames) {
        const { x, y, z } = camera;
        const inside = x > map.bounds.minX && x < map.bounds.maxX && z > map.bounds.minZ && z < map.bounds.maxZ && y > map.terrain(x, z);
        if (!inside || big.some((c) => isIn(c, camera))) expect({ self, camera }).toBe('buiten een muur');
        for (let share = 0; share < 1; share += 0.1) {
          const eye = self.y + 0.4;
          const point = { x: self.x + (x - self.x) * share, y: eye + (y - eye) * share, z: self.z + (z - self.z) * share };
          if (walls.some((c) => isIn(c, point))) expect({ self, camera, share }).toBe('vrij zicht');
        }
      }
    }
  });
});
