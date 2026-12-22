import type { Collider } from './types';

/**
 * Plekken en maten van het huis. `front` is de gevel aan de tuin; achter de gevel
 * ligt de keuken. Een nieuwe kamer krijgt net als de keuken een eigen blok, en een
 * gat in `solidParts` waar je er doorheen kunt.
 */
export const house = {
  front: 6,
  minZ: -5.3,
  maxZ: 5.7,
  depth: 7.5,
  eaves: 5.3,
  ridge: 8.9,
  wall: 0.25,
  door: {
    z: 3.1,
    width: 1.05,
    height: 2.1,
    /** Dikte van het kozijn. */
    post: 0.07,
    /** Hoe ver de deur naar binnen openstaat, in radialen. */
    angle: 1,
    mat: { width: 0.8, depth: 0.5 },
  },
  kitchen: {
    /** Het vloeroppervlak, van muur tot muur. */
    minX: 6.25,
    maxX: 10.75,
    minZ: 1.2,
    maxZ: 5.45,
    height: 2.7,
    /** Aanrecht en bovenkastjes langs de achterwand, van de linkermuur tot de koelkast. */
    counter: { depth: 0.65, top: 0.92, endZ: 4.65 },
    cupboards: { depth: 0.36, bottom: 1.65, top: 2.25 },
    fridge: { z: 5.05, width: 0.7, depth: 0.68, height: 1.85 },
    table: { x: 8.2, z: 4.45, width: 1.4, depth: 0.8, top: 0.76, thickness: 0.05 },
    /** `turn` 0 kijkt naar +z; de rugleuning zit aan de andere kant. */
    chairs: [
      { x: 7.75, z: 3.72, turn: 0 },
      { x: 8.65, z: 3.72, turn: 0 },
      { x: 9.25, z: 4.45, turn: -Math.PI / 2 },
    ],
    chair: { size: 0.4, seat: 0.46, back: 0.95 },
    bin: { x: 6.6, z: 5.1, r: 0.18, height: 0.6 },
    /** Dicht in de lobby. Bij Hide & seek loop je hier naar de rest van het huis. */
    innerDoor: { x: 7.7, width: 0.95, height: 2.05 },
  },
} as const;

/** Waar het scharnier van de keukendeur zit en hoe lang de deur is. */
export const doorLeaf = {
  x: house.front + 0.16,
  z: house.door.z + house.door.width / 2 - house.door.post,
  length: house.door.width - house.door.post * 2,
};

/** Een blok van hoek tot hoek. */
function block(minX: number, maxX: number, minZ: number, maxZ: number, height: number, base?: number): Collider {
  return {
    kind: 'box',
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
    halfW: (maxX - minX) / 2,
    halfD: (maxZ - minZ) / 2,
    height,
    ...(base === undefined ? {} : { base }),
  };
}

const { front, wall, door, kitchen } = house;
const inside = front + wall;
const doorLeft = door.z - door.width / 2 + door.post;
const doorRight = door.z + door.width / 2 - door.post;

/** De kamers achter de binnendeur. In de lobby zijn die dicht; bij Hide & seek komen er echte kamers. */
export const closedRooms: Collider = block(inside, kitchen.maxX, house.minZ, kitchen.minZ, house.eaves);

/** De gevel en alles boven de keuken. */
const solidParts: Collider[] = [
  block(front, inside, house.minZ, doorLeft, house.eaves),
  block(front, inside, doorRight, house.maxZ, house.eaves),
  block(front, inside, doorLeft, doorRight, house.eaves, door.height - door.post),
  block(inside, kitchen.maxX, kitchen.minZ, kitchen.maxZ, house.eaves, kitchen.height),
];

/** De deur staat schuin en een blok kan niet draaien, dus is hij een rij smalle palen. */
const leafParts = Array.from({ length: 11 }, (_, i): Collider => {
  const along = (i / 10) * (doorLeaf.length - 0.05);
  return {
    kind: 'circle',
    x: doorLeaf.x + Math.sin(door.angle) * along,
    z: doorLeaf.z - Math.cos(door.angle) * along,
    r: 0.05,
    height: door.height,
  };
});

const { counter, cupboards, fridge, table, chairs, chair, bin } = kitchen;

const furniture: Collider[] = [
  block(kitchen.maxX - counter.depth, kitchen.maxX, kitchen.minZ, counter.endZ, counter.top),
  block(kitchen.maxX - cupboards.depth, kitchen.maxX, kitchen.minZ, counter.endZ, cupboards.top, cupboards.bottom),
  block(kitchen.maxX - fridge.depth, kitchen.maxX, fridge.z - fridge.width / 2, kitchen.maxZ, fridge.height),
  block(table.x - table.width / 2, table.x + table.width / 2, table.z - table.depth / 2, table.z + table.depth / 2, table.top, table.top - table.thickness),
  ...tableLegs().map((leg): Collider => ({ kind: 'circle', ...leg, r: 0.04, height: table.top - table.thickness })),
  ...chairs.flatMap(({ x, z, turn }): Collider[] => {
    const half = chair.size / 2;
    // De rugleuning is een dunne plank aan de achterkant.
    const back = half - 0.03;
    const [bx, bz] = [-Math.sin(turn) * back, -Math.cos(turn) * back];
    const [w, d] = Math.abs(bx) > Math.abs(bz) ? [0.03, half] : [half, 0.03];
    return [
      { kind: 'box', x, z, halfW: half, halfD: half, height: chair.seat },
      { kind: 'box', x: x + bx, z: z + bz, halfW: w, halfD: d, height: chair.back },
    ];
  }),
  { kind: 'circle', ...bin },
];

export function tableLegs(): { x: number; z: number }[] {
  const { x, z, width, depth } = house.kitchen.table;
  return [-1, 1].flatMap((a) => [-1, 1].map((b) => ({ x: x + a * (width / 2 - 0.08), z: z + b * (depth / 2 - 0.08) })));
}

export const houseColliders: readonly Collider[] = [...solidParts, ...leafParts, ...furniture];
