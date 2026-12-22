import type { GameMode } from '../sim/modes';
import { createTerrain } from './terrain';
import type { Collider, PetrykMap, RoundMap } from './types';

const beds = [{ x: -7.4, z: -4.6 }, { x: -7.4, z: -2.9 }, { x: -7.4, z: -1.2 }] as const;
const bed = { width: 2.6, depth: 0.9, height: 0.3 } as const;

/** Tien plekken in elk bed: kolen, wortels, en een bed met pompoenen en kolen door elkaar. */
const vegetables = beds.flatMap(({ x, z }, row) =>
  Array.from({ length: 10 }, (_, i) => ({
    x: x - bed.width / 2 + 0.3 + (i % 5) * 0.5,
    z: z + (i < 5 ? -0.2 : 0.2),
    kind: row === 1 ? ('carrot' as const) : row === 0 || i % 2 ? ('cabbage' as const) : ('pumpkin' as const),
  })));

/** De boomgaard: een grote tuin met moestuin, vijver en een schuur waar elke ronde begint. */
export const orchardLayout = {
  /** Alleen de tuin zelf, zonder de schuur. */
  bounds: { minX: -10, maxX: 10, minZ: -8, maxZ: 8 },
  shed: {
    /** Binnenmaten; de voorkant is de achterrand van de tuin. */
    minX: -3.75, maxX: 1.75, minZ: -11.25, maxZ: -8.25,
    wall: 0.25,
    height: 2.3,
    door: { x: -1, width: 1.5, height: 1.9 },
  },
  trees: [
    { x: -6.2, z: 3.6, size: 1.05 },
    { x: 1.6, z: 5.2, size: 0.95 },
    { x: 6.8, z: 3.2, size: 1.1 },
  ],
  pond: { x: 5.2, z: -3.6, radius: 1.9 },
  /** Stenen op de rand van de vijver. */
  stones: [0.3, 1.1, 2.0, 2.7, 3.9, 4.6, 5.6].map((angle, i) => ({
    x: 5.2 + Math.sin(angle) * 2, z: -3.6 + Math.cos(angle) * 2, r: 0.16 + (i % 3) * 0.03,
  })),
  beds,
  bed,
  vegetables,
  /** Straal van een kool of pompoen. */
  vegetable: 0.13,
  scarecrow: { x: -5.2, z: -2.9, turn: 0.5 },
  hedges: [
    { x: -3.4, z: 3.2, width: 2.6, depth: 0.6 },
    { x: 3.6, z: 1.2, width: 0.6, depth: 2.6 },
  ],
  hedgeHeight: 0.85,
  bales: [
    { x: 7.5, z: -7.2, level: 0 },
    { x: 8.75, z: -7.2, level: 0 },
    { x: 8.1, z: -7.2, level: 1 },
  ],
  bale: { width: 1.15, depth: 0.6, height: 0.5 },
  /** `leg` is hoe diep de poten zijn. Naast een poot moet een dier passen, anders zit een AI-dier vast onder de tafel. */
  picnic: { x: 5.4, z: 6.3, width: 1.8, depth: 0.8, top: 0.74, seat: 0.42, leg: 0.4 },
  barrow: { x: -5, z: -6.4, turn: 0.7 },
  logs: { x: 3.7, z: -7.5, width: 1.8, depth: 0.6, height: 0.6 },
  /** Alleen bij Petryk: het blaadje midden op het gras, en het kindje bij de achterste schutting. */
  leaf: { x: 0, z: 0 },
  child: { x: -1.6, z: 6.3, yaw: 0, r: 0.27, height: 1.1 },
} as const;

const terrain = createTerrain([
  { x: 0.5, z: -3.2, height: 0.3, radius: 2.4 },
  { x: -3.4, z: 0, height: 0.25, radius: 2.2 },
  { x: 0.4, z: 2.5, height: 0.26, radius: 2.2 },
  { x: 7.3, z: 0.4, height: 0.25, radius: 2.3 },
  { x: -7.9, z: 5.8, height: 0.2, radius: 1.8 },
]);

const { bounds: lawn, shed, trees, stones, vegetable, scarecrow, hedges, hedgeHeight, bales, bale, picnic, barrow, logs } = orchardLayout;
const { door } = shed;
const TALL = 4;

function box(x: number, z: number, width: number, depth: number, height: number, base?: number, turn = 0): Collider {
  return { kind: 'box', x, z, halfW: width / 2, halfD: depth / 2, height, ...(base === undefined ? {} : { base }), ...(turn ? { turn } : {}) };
}

const between = (minX: number, maxX: number, minZ: number, maxZ: number, height: number, base?: number) =>
  box((minX + maxX) / 2, (minZ + maxZ) / 2, maxX - minX, maxZ - minZ, height, base);

const doorLeft = door.x - door.width / 2;
const doorRight = door.x + door.width / 2;

const colliders: Collider[] = [
  // Naast en rond de schuur
  between(lawn.minX, shed.minX, shed.minZ, lawn.minZ, TALL),
  between(shed.maxX, lawn.maxX, shed.minZ, lawn.minZ, TALL),
  between(shed.minX, doorLeft, shed.maxZ, lawn.minZ, TALL),
  between(doorRight, shed.maxX, shed.maxZ, lawn.minZ, TALL),
  between(doorLeft, doorRight, shed.maxZ, lawn.minZ, TALL, door.height),
  between(shed.minX, shed.maxX, shed.minZ, shed.maxZ, TALL, shed.height),
  // In de tuin
  ...trees.map(({ x, z, size }): Collider => ({ kind: 'circle', x, z, r: 0.24 * size, height: 3 })),
  ...stones.map(({ x, z, r }): Collider => ({ kind: 'circle', x, z, r, height: r })),
  ...beds.map(({ x, z }) => box(x, z, bed.width, bed.depth, bed.height)),
  // Wortelloof buigt mee; kolen en pompoenen niet.
  ...vegetables.filter(({ kind }) => kind !== 'carrot').map(({ x, z }): Collider => ({ kind: 'circle', x, z, r: vegetable, height: bed.height + 0.15 })),
  // Vogelverschrikker: paal, romp, armen, en hoofd met hoed. Onder de armen kun je door.
  { kind: 'circle', x: scarecrow.x, z: scarecrow.z, r: 0.06, height: 1.65 },
  box(scarecrow.x, scarecrow.z, 0.4, 0.2, 1.23, 0.73, scarecrow.turn),
  box(scarecrow.x, scarecrow.z, 1.32, 0.15, 1.2, 1.04, scarecrow.turn),
  { kind: 'circle', x: scarecrow.x, z: scarecrow.z, r: 0.27, height: 1.65, base: 1.25 },
  ...hedges.map(({ x, z, width, depth }) => box(x, z, width, depth, hedgeHeight)),
  ...bales.map(({ x, z, level }) =>
    box(x, z, bale.width, bale.depth, (level + 1) * bale.height, level ? level * bale.height : undefined)),
  box(picnic.x, picnic.z, picnic.width, picnic.depth, picnic.top, picnic.top - 0.06),
  ...[-1, 1].map((side) => box(picnic.x + side * 0.6, picnic.z, 0.1, picnic.leg, picnic.top - 0.06)),
  ...[-1, 1].map((side) => box(picnic.x, picnic.z + side * 0.78, picnic.width, 0.26, picnic.seat)),
  box(barrow.x, barrow.z, 1.04, 0.52, 0.53, undefined, barrow.turn),
  box(logs.x, logs.z, logs.width, logs.depth, logs.height),
];

const base = {
  id: 'orchard',
  bounds: { minX: lawn.minX, maxX: lawn.maxX, minZ: shed.minZ, maxZ: lawn.maxZ },
  terrain,
  interactables: [],
  spawn: { x: 0, z: 0, radius: 1, yaw: 0 },
};

export const orchard: RoundMap = {
  ...base,
  colliders: [...colliders, between(doorLeft, doorRight, shed.maxZ, lawn.minZ, door.height)],
  start: {
    slots: Array.from({ length: 15 }, (_, i) => ({ x: door.x + ((i % 5) - 2) * 0.85, z: shed.maxZ - 0.95 - Math.floor(i / 5) * 0.7 })),
    // Met de kop naar de deur.
    yaw: Math.PI,
    exit: [{ x: door.x, z: shed.maxZ - 0.45 }, { x: door.x, z: lawn.minZ + 0.8 }],
    open: { ...base, colliders },
  },
};

const { leaf, child } = orchardLayout;
/** Hoog genoeg voor de zwaaiende arm. */
const childBody: Collider = { kind: 'circle', x: child.x, z: child.z, r: child.r, height: child.height };

/** Dezelfde boomgaard, met het slablaadje en het kindje erbij. */
export const petrykOrchard: PetrykMap = {
  ...orchard,
  colliders: [...orchard.colliders, childBody],
  start: { ...orchard.start, open: { ...orchard.start.open, colliders: [...colliders, childBody] } },
  petryk: { leaf, child },
};

/** Op welke map je elke gamemode speelt. */
export const roundMaps: Record<GameMode, RoundMap> = { impostor: orchard, petryk: petrykOrchard };
