import { house } from './house';
import { block, bush, round, type Thing } from './thing';

/** Namen van de materialen. In src/render/house.ts en kitchen.ts staat hoe ze eruitzien. */
export type FacadeLook = 'stone' | 'white' | 'metal' | 'tiles' | 'glow';
export type KitchenLook = 'wood' | 'white' | 'brass' | 'steel' | 'dark' | 'red' | 'glow' | 'shade' | 'yellow' | 'brown' | 'blue' | 'clay' | 'sky' | 'apple' | 'orange' | 'lime';

const { front, door, kitchen, eaves, maxZ } = house;
const { counter, table, innerDoor } = kitchen;
const twice = [-1, 1] as const;

/** Wat er uit de voorgevel steekt en binnen bereik zit. */
export const facadeThings: readonly Thing<FacadeLook>[] = [
  { name: 'vensterbank', x: front, z: -1, parts: [block('stone', [0.3, 0.07, 2.7], [-0.02, 0.93, 0])] },
  { name: 'regenpijp', x: front - 0.06, z: maxZ - 0.35, parts: [round('metal', [0.045, 0.045, eaves], [0, 0, 0], { sides: 6 })] },
  {
    name: 'afdakje',
    x: front,
    z: door.z,
    parts: [
      block('tiles', [0.75, 0.07, door.width + 0.5], [-0.33, door.height + 0.265, 0], { tilt: [0, 0.32] }),
      ...twice.map((side) => block('white', [0.5, 0.05, 0.05], [-0.2, door.height + 0.095, side * (door.width / 2 + 0.12)], { tilt: [0, -0.75] })),
    ],
  },
  {
    name: 'lamp bij de deur',
    x: front,
    z: door.z - door.width / 2 - 0.35,
    parts: [
      block('metal', [0.06, 0.2, 0.1], [-0.03, 1.65, 0]),
      round('glow', [0.06, 0.045, 0.16], [-0.13, 1.64, 0], { sides: 6 }),
      round('metal', [0, 0.1, 0.09], [-0.13, 1.795, 0], { sides: 6 }),
    ],
  },
];

const stoveZ = kitchen.minZ + 1.15;
const sinkZ = kitchen.minZ + 2.3;

/** Losse spullen in de keuken. De grote meubels staan in house.ts. */
export const kitchenThings: readonly Thing<KitchenLook>[] = [
  {
    name: 'pan',
    x: kitchen.maxX - 0.24,
    z: stoveZ - 0.13,
    raise: counter.top,
    parts: [
      round('red', [0.13, 0.12, 0.16], [0, 0.01, 0], { sides: 12 }),
      round('red', [0.135, 0.135, 0.02], [0, 0.17, 0], { sides: 12 }),
      bush('dark', 0.022, [0, 0.183, 0]),
    ],
  },
  {
    name: 'kraan',
    x: kitchen.maxX - 0.09,
    z: sinkZ,
    raise: counter.top,
    parts: [round('steel', [0.018, 0.022, 0.26], [0, 0, 0], { sides: 8 }), block('steel', [0.2, 0.028, 0.028], [-0.09, 0.246, 0])],
  },
  {
    name: 'potjes op het aanrecht',
    x: kitchen.maxX - 0.13,
    z: counter.endZ - 0.2,
    raise: counter.top,
    parts: (['yellow', 'brown', 'blue'] as const).map((look, i) => round(look, [0.055, 0.055, 0.15 + i * 0.03], [0, 0, -i * 0.15], { sides: 8 })),
  },
  {
    name: 'fruitschaal',
    x: table.x,
    z: table.z,
    raise: table.top,
    parts: [
      round('white', [0.17, 0.09, 0.07], [0, 0, 0], { sides: 12 }),
      ...([[-0.06, 0.02, 'apple'], [0.06, 0.05, 'orange'], [0.01, -0.07, 'lime']] as const).map(([x, z, look]) => bush(look, 0.055, [x, 0.04, z], { detail: 1 })),
    ],
  },
  {
    name: 'lamp boven de tafel',
    x: table.x,
    z: table.z,
    parts: [
      round('dark', [0.006, 0.006, 0.75], [0, kitchen.height - 0.75, 0], { sides: 4, loose: 'cords' }),
      round('shade', [0.07, 0.24, 0.2], [0, kitchen.height - 0.9, 0], { sides: 12, open: true }),
      bush('glow', 0.06, [0, kitchen.height - 0.91, 0], { detail: 1 }),
    ],
  },
  {
    name: 'plank met kopjes',
    x: 9.2,
    z: kitchen.minZ + 0.08,
    parts: [
      block('wood', [0.9, 0.035, 0.16], [0, 1.3825, 0]),
      ...(['white', 'sky', 'white', 'clay'] as const).map((look, i) => round(look, [0.05, 0.04, 0.1], [-0.32 + i * 0.21, 1.417, 0.01], { sides: 8 })),
    ],
  },
];

/** Hoort bij de dichte binnendeur, en is dus weg als die open is. */
export const closedDoorThings: readonly Thing<KitchenLook>[] = [
  {
    name: 'deurknop',
    x: innerDoor.x + innerDoor.width / 2 - 0.15,
    z: kitchen.minZ + 0.08,
    parts: [bush('brass', 0.035, [0, 0.965, 0], { detail: 1 })],
  },
];
