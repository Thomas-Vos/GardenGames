import type { Collider, GameMap } from './types';

/** Plekken van alle voorwerpen. Botsingen en 3D-beeld gebruiken dezelfde getallen. */
export const layout = {
  bounds: { minX: -6, maxX: 6, minZ: -5, maxZ: 5 },
  hammock: { x: -1, z: -3.7, length: 3.2 },
  plants: [
    { x: -3.7, z: -4.2 },
    { x: 1.9, z: -4.3 },
  ],
  chair: { x: -4.9, z: -2.2 },
  table: { x: 4.3, z: -2.4 },
  lanterns: [
    { x: 3.5, z: -1.7 },
    { x: 5, z: -1.6 },
  ],
  flowerPot: { x: 5.1, z: 1 },
  bench: { x: -5.4, z: 3.5 },
  sign: { x: -5.9, z: 0.9 },
  bowls: {
    mode: { x: -2.55, z: 0.5 },
    animal: { x: -0.85, z: 0.2 },
    settings: { x: 0.85, z: 0.2 },
    start: { x: 2.55, z: 0.5 },
  },
  rug: { x: 0, z: 3.1, width: 3.2, depth: 2 },
} as const;

const { hammock, chair, table, bench, flowerPot, sign, bowls } = layout;

const colliders: Collider[] = [
  { kind: 'circle', x: hammock.x - hammock.length / 2, z: hammock.z, r: 0.12, height: 1.5 },
  { kind: 'circle', x: hammock.x + hammock.length / 2, z: hammock.z, r: 0.12, height: 1.5 },
  ...layout.plants.map((p): Collider => ({ kind: 'circle', ...p, r: 0.36, height: 1.1 })),
  { kind: 'box', x: chair.x, z: chair.z, halfW: 0.5, halfD: 0.5, height: 1.1 },
  { kind: 'circle', x: table.x, z: table.z, r: 0.3, height: 1.1 },
  ...layout.lanterns.map((p): Collider => ({ kind: 'circle', ...p, r: 0.17, height: 0.5 })),
  { kind: 'circle', x: flowerPot.x, z: flowerPot.z, r: 0.38, height: 0.9 },
  { kind: 'box', x: bench.x, z: bench.z, halfW: 0.3, halfD: 0.85, height: 0.525 },
  ...Object.values(bowls).map((p): Collider => ({ kind: 'circle', ...p, r: 0.3, height: 0.12 })),
];

export const garden: GameMap = {
  id: 'garden',
  bounds: layout.bounds,
  colliders,
  interactables: [
    { id: 'sign', x: sign.x + 0.3, z: sign.z, reach: 1.1 },
    { id: 'mode', ...bowls.mode, reach: 0.8 },
    { id: 'animal', ...bowls.animal, reach: 0.8 },
    { id: 'settings', ...bowls.settings, reach: 0.8 },
    { id: 'start', ...bowls.start, reach: 0.8 },
  ],
  spawn: { x: layout.rug.x, z: layout.rug.z, radius: 0.7, yaw: 0 },
};
