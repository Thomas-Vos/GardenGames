import { house, houseColliders } from './house';
import { createTerrain, type Hill } from './terrain';
import type { Collider, GameMap } from './types';

/** Plekken van alle voorwerpen. Botsingen en 3D-beeld gebruiken dezelfde getallen. */
export const layout = {
  /** Alleen de tuin zelf, zonder het huis. */
  bounds: { minX: -6, maxX: 6, minZ: -5, maxZ: 5 },
  hammock: { x: -1, z: -3.7, length: 3.2 },
  plants: [
    { x: -3.7, z: -4.2 },
    { x: 1.9, z: -4.3 },
  ],
  chair: { x: -4.9, z: -2.2 },
  table: { x: 4.3, z: -2.4, radius: 0.46, top: 1.13 },
  /** Staat op de tafel en is een stuk kleiner dan die op het gras. */
  tableLantern: { x: 4.4, z: -2.4, size: 0.75 },
  lanterns: [
    { x: 3.5, z: -1.7 },
    { x: 5, z: -1.6 },
  ],
  flowerPot: { x: 5.1, z: 1 },
  bench: { x: -5.4, z: 3.5 },
  /** Vastgeschroefd op een paal van de schutting; `x` is de voorkant van die paal. */
  sign: { x: -5.92, z: 1 },
  bowls: {
    mode: { x: -2.55, z: 0.5 },
    animal: { x: -0.85, z: 0.2 },
    settings: { x: 0.85, z: 0.2 },
    start: { x: 2.55, z: 0.5 },
  },
  rug: { x: 0, z: 3.1, width: 3.2, depth: 2 },
  /** Langs de rechterkant, met de keuken erin. */
  house,
} as const;

/**
 * Kleine glooiingen in het gras. Ze liggen tussen de voorwerpen en muren in, want daaronder
 * moet de grond vlak zijn. De tests controleren dat.
 */
const hills: Hill[] = [
  { x: 0.9, z: 2.9, height: 0.15, radius: 2 },
  { x: -3.2, z: 2.5, height: 0.22, radius: 1.95 },
  { x: 3.4, z: 2.9, height: 0.26, radius: 2 },
  { x: -2.4, z: -1.8, height: 0.22, radius: 2.1 },
  { x: 1.4, z: -2, height: 0.26, radius: 2 },
];

const { hammock, chair, table, tableLantern, bench, flowerPot, sign, bowls } = layout;

const terrain = createTerrain(hills);

/** Hoogtes gemeten vanaf de grond waar het voorwerp op staat. */
const standing: Collider[] = [
  { kind: 'circle', x: hammock.x - hammock.length / 2, z: hammock.z, r: 0.12, height: 1.5 },
  { kind: 'circle', x: hammock.x + hammock.length / 2, z: hammock.z, r: 0.12, height: 1.5 },
  ...layout.plants.map((p): Collider => ({ kind: 'circle', ...p, r: 0.36, height: 1.1 })),
  { kind: 'box', x: chair.x, z: chair.z, halfW: 0.5, halfD: 0.5, height: 1.1 },
  { kind: 'circle', x: table.x, z: table.z, r: 0.3, height: table.top - 0.06 },
  { kind: 'circle', x: table.x, z: table.z, r: table.radius, base: table.top - 0.06, height: table.top },
  {
    kind: 'circle',
    x: tableLantern.x,
    z: tableLantern.z,
    r: 0.17 * tableLantern.size,
    base: table.top,
    height: table.top + 0.5 * tableLantern.size,
  },
  ...layout.lanterns.map((p): Collider => ({ kind: 'circle', ...p, r: 0.17, height: 0.5 })),
  { kind: 'circle', x: flowerPot.x, z: flowerPot.z, r: 0.38, height: 0.9 },
  { kind: 'box', x: bench.x, z: bench.z, halfW: 0.3, halfD: 0.85, height: 0.525 },
  ...Object.values(bowls).map((p): Collider => ({ kind: 'circle', ...p, r: 0.3, height: 0.12 })),
  // Het bordje achter elke voerbak, met de palen daar weer achter.
  ...Object.values(bowls).map((p): Collider => ({ kind: 'box', x: p.x, z: p.z - 0.345, halfW: 0.34, halfD: 0.04, height: 0.74 })),
];

const { minX, maxX, minZ, maxZ } = layout.bounds;
/** De map loopt door tot achter in de keuken. */
const bounds = { minX, maxX: house.kitchen.maxX, minZ, maxZ: house.kitchen.maxZ };

/** De keuken is dieper dan de tuin, dus de heg houdt je hier tegen in plaats van de rand van de map. */
const hedge: Collider = {
  kind: 'box',
  x: (minX + maxX) / 2,
  z: (maxZ + bounds.maxZ) / 2,
  halfW: (maxX - minX) / 2,
  halfD: (bounds.maxZ - maxZ) / 2,
  height: house.eaves,
};

const inGarden = standing.map((c): Collider => {
  const ground = terrain(c.x, c.z);
  return { ...c, height: c.height + ground, ...(c.base === undefined ? {} : { base: c.base + ground }) };
});

export const garden: GameMap = {
  id: 'garden',
  bounds,
  terrain,
  colliders: [...inGarden, hedge, ...houseColliders],
  interactables: [
    { id: 'sign', x: sign.x + 0.3, z: sign.z, reach: 1.1 },
    { id: 'mode', ...bowls.mode, reach: 0.8 },
    { id: 'animal', ...bowls.animal, reach: 0.8 },
    { id: 'settings', ...bowls.settings, reach: 0.8 },
    { id: 'start', ...bowls.start, reach: 0.8 },
  ],
  spawn: { x: layout.rug.x, z: layout.rug.z, radius: 0.7, yaw: 0 },
};
