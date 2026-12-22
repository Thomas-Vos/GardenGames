import { house } from './house';
import { block, bush, round, type Part, type Thing } from './thing';

/** Namen van de materialen. In src/render/hideHouse.ts staat hoe ze eruitzien. */
export type HouseLook =
  | 'plaster' | 'warmPlaster' | 'coolPlaster' | 'tilePlaster' | 'white' | 'wood' | 'darkWood' | 'brick' | 'soot' | 'glow' | 'glass'
  | 'sofa' | 'cushion' | 'curtain' | 'curtainDark' | 'blanket' | 'sheet' | 'carton' | 'wicker' | 'leaf' | 'terracotta' | 'dark' | 'steel'
  | 'bear' | 'bearLight' | 'coatRed' | 'coatBlue' | 'coatYellow' | 'bookRed' | 'bookBlue' | 'bookGreen' | 'water';

type HousePart = Part<HouseLook>;
type HouseThing = Thing<HouseLook>;

const { kitchen } = house;

/** De vloeren van muur tot muur. De buitenkant is die van het huis zoals je dat vanuit de tuin ziet. */
export const rooms = {
  hal: { minX: 6.25, maxX: 13.25, minZ: -0.45, maxZ: 1.05 },
  woonkamer: { minX: 6.25, maxX: 10.2, minZ: -5, maxZ: -0.6 },
  slaapkamer: { minX: 10.35, maxX: 13.25, minZ: -5, maxZ: -0.6 },
  badkamer: { minX: 10.9, maxX: 13.25, minZ: 1.2, maxZ: 5.45 },
} as const;
const { hal, woonkamer, slaapkamer, badkamer } = rooms;

export const ROOM_HEIGHT = kitchen.height;
const DOOR_HEIGHT = 2.05;
const THICKNESS = 0.15;
const POST = 0.05;

/** Een opening in een muur. `at` is het midden, langs de muur gemeten. */
interface Opening {
  at: number;
  width: number;
  height: number;
}

const openings = {
  keuken: { at: kitchen.innerDoor.x, width: kitchen.innerDoor.width, height: DOOR_HEIGHT },
  badkamer: { at: 11.6, width: 0.95, height: DOOR_HEIGHT },
  /** Laag, dus precies goed voor een dier. Zo heeft ook de badkamer twee uitgangen. */
  kattenluik: { at: 12.85, width: 0.56, height: 0.52 },
  woonkamer: { at: 9, width: 1.2, height: DOOR_HEIGHT },
  slaapkamer: { at: 11.9, width: 0.95, height: DOOR_HEIGHT },
  tussendeur: { at: -3.9, width: 0.95, height: DOOR_HEIGHT },
} satisfies Record<string, Opening>;

/**
 * Een binnenmuur met openingen. `along` is de richting waarin de muur loopt en `across` waar hij
 * op de andere as staat. De twee kanten hebben elk hun eigen kleur.
 */
function wall(
  name: string, along: 'x' | 'z', across: number, from: number, to: number, sides: readonly [HouseLook, HouseLook], gaps: readonly Opening[],
): HouseThing {
  const parts: HousePart[] = [];
  const add = (look: HouseLook, start: number, end: number, bottom: number, top: number, offset: number, thickness: number) => {
    const middle = (start + end) / 2;
    parts.push(along === 'x'
      ? block(look, [end - start, top - bottom, thickness], [middle, bottom, across + offset])
      : block(look, [thickness, top - bottom, end - start], [across + offset, bottom, middle]));
  };
  const piece = (start: number, end: number, bottom: number) => {
    sides.forEach((look, i) => add(look, start, end, bottom, ROOM_HEIGHT, (i - 0.5) * (THICKNESS / 2), THICKNESS / 2));
    // De plint.
    if (bottom === 0) add('white', start, end, 0, 0.1, 0, THICKNESS + 0.03);
  };
  let start = from;
  for (const { at, width, height } of [...gaps].sort((a, b) => a.at - b.at)) {
    const [left, right] = [at - width / 2, at + width / 2];
    piece(start, left, 0);
    piece(left, right, height);
    // Het kozijn.
    add('white', left, left + POST, 0, height, 0, THICKNESS + 0.05);
    add('white', right - POST, right, 0, height, 0, THICKNESS + 0.05);
    add('white', left - 0.03, right + 0.03, height, height + 0.06, 0, THICKNESS + 0.05);
    start = right;
  }
  piece(start, to, 0);
  return { name, x: 0, z: 0, parts };
}

/** Een dunne laag verf op een buitenmuur. */
const skin = (name: string, look: HouseLook, minX: number, maxX: number, minZ: number, maxZ: number): HouseThing => ({
  name, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
  parts: [block(look, [maxX - minX, ROOM_HEIGHT, maxZ - minZ], [0, 0, 0])],
});

const ceiling = (minX: number, maxX: number, minZ: number, maxZ: number): HouseThing => ({
  name: 'plafond', x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
  parts: [block('white', [maxX - minX, 0.3, maxZ - minZ], [0, ROOM_HEIGHT, 0])],
});

const PAINT = 0.01;
const walls: readonly HouseThing[] = [
  wall('muur tussen hal en keuken', 'x', (hal.maxZ + badkamer.minZ) / 2, hal.minX, hal.maxX, ['warmPlaster', 'plaster'], [openings.keuken, openings.badkamer, openings.kattenluik]),
  wall('muur langs de hal', 'x', (hal.minZ + woonkamer.maxZ) / 2, hal.minX, hal.maxX, ['coolPlaster', 'warmPlaster'], [openings.woonkamer, openings.slaapkamer]),
  wall('muur tussen woonkamer en slaapkamer', 'z', (woonkamer.maxX + slaapkamer.minX) / 2, woonkamer.minZ, woonkamer.maxZ, ['coolPlaster', 'coolPlaster'], [openings.tussendeur]),
  {
    // De keuken heeft aan zijn eigen kant al een muur van vijf centimeter.
    name: 'muur achter de keuken', x: (kitchen.maxX + 0.05 + badkamer.minX) / 2, z: (badkamer.minZ + badkamer.maxZ) / 2,
    parts: [block('tilePlaster', [badkamer.minX - kitchen.maxX - 0.05, ROOM_HEIGHT, badkamer.maxZ - badkamer.minZ], [0, 0, 0])],
  },
  skin('muur van de woonkamer', 'coolPlaster', woonkamer.minX, woonkamer.minX + PAINT, woonkamer.minZ, woonkamer.maxZ),
  skin('muur van de woonkamer', 'coolPlaster', woonkamer.minX, woonkamer.maxX, woonkamer.minZ, woonkamer.minZ + PAINT),
  skin('muur van de slaapkamer', 'coolPlaster', slaapkamer.minX, slaapkamer.maxX, slaapkamer.minZ, slaapkamer.minZ + PAINT),
  skin('muur van de slaapkamer', 'coolPlaster', slaapkamer.maxX - PAINT, slaapkamer.maxX, slaapkamer.minZ, slaapkamer.maxZ),
  skin('muur van de hal', 'warmPlaster', hal.minX, hal.minX + PAINT, hal.minZ, hal.maxZ),
  skin('muur van de hal', 'warmPlaster', hal.maxX - PAINT, hal.maxX, hal.minZ, hal.maxZ),
  skin('muur van de badkamer', 'tilePlaster', badkamer.maxX - PAINT, badkamer.maxX, badkamer.minZ, badkamer.maxZ),
  skin('muur van de badkamer', 'tilePlaster', badkamer.minX, badkamer.maxX, badkamer.maxZ - PAINT, badkamer.maxZ),
  ceiling(hal.minX, hal.maxX, woonkamer.minZ, badkamer.minZ),
  ceiling(kitchen.maxX, badkamer.maxX, badkamer.minZ, badkamer.maxZ),
];

const twice = [-1, 1] as const;

/** Een doos op zijn kant. De open kant kijkt naar +z. */
const cardboardBox = (x: number, z: number): HouseThing => ({
  name: 'kartonnen doos', x, z,
  parts: [
    ...twice.map((side) => block<HouseLook>('carton', [0.03, 0.54, 0.6], [side * 0.285, 0, 0])),
    block('carton', [0.6, 0.54, 0.03], [0, 0, -0.285]),
    block('carton', [0.6, 0.03, 0.6], [0, 0.51, 0]),
  ],
});

/** Doek in plooien, van `from` tot `to`. Je kunt er alleen omheen. */
function drape(name: string, along: 'x' | 'z', across: number, from: number, to: number, height: number, looks: readonly [HouseLook, HouseLook]): HouseThing {
  const count = Math.round((to - from) / 0.15);
  const width = (to - from) / count;
  const folds = Array.from({ length: count }, (_, i): HousePart => {
    const at = from + (i + 0.5) * width;
    const offset = i % 2 ? 0.02 : -0.02;
    const look = looks[i % 2]!;
    return along === 'x' ? block(look, [width, height, 0.05], [at, 0.03, across + offset]) : block(look, [0.05, height, width], [across + offset, 0.03, at]);
  });
  const rail: HousePart = along === 'x'
    ? block('dark', [to - from + 0.1, 0.04, 0.04], [(from + to) / 2, height + 0.03, across])
    : block('dark', [0.04, 0.04, to - from + 0.1], [across, height + 0.03, (from + to) / 2]);
  return { name, x: 0, z: 0, parts: [...folds, rail] };
}

const inHall: readonly HouseThing[] = [
  {
    name: 'kapstok met jassen', x: 6.74, z: 0,
    parts: [
      ...(['coatRed', 'coatBlue', 'coatYellow'] as const).flatMap((look, i) => {
        const z = -0.27 + i * 0.33;
        return [block<HouseLook>(look, [0.09, 1.15, 0.33], [0, 0.1, z]), block<HouseLook>(look, [0.08, 0.14, 0.2], [0, 1.25, z])];
      }),
      block('darkWood', [0.05, 0.05, 1.05], [0, 1.39, 0.075]),
      block('darkWood', [0.05, 1.5, 0.05], [0, 0, 0.575]),
    ],
  },
  {
    name: 'halbankje', x: 9.15, z: 0.84,
    parts: [
      block('wood', [1.1, 0.05, 0.42], [0, 0.45, 0]),
      ...twice.map((side) => block<HouseLook>('wood', [0.05, 0.45, 0.42], [side * 0.525, 0, 0])),
    ],
  },
  {
    name: 'laarzen', x: 9.87, z: 0.88,
    parts: twice.flatMap((side) => [
      round<HouseLook>('coatYellow', [0.055, 0.05, 0.28], [side * 0.075, 0, 0.04], { sides: 7 }),
      block<HouseLook>('coatYellow', [0.09, 0.08, 0.16], [side * 0.075, 0, -0.04]),
    ]),
  },
  cardboardBox(12.92, -0.12),
  { name: 'schilderij', x: 10.7, z: hal.minZ + 0.02, parts: [block('wood', [0.8, 0.55, 0.03], [0, 1.2, 0]), block('bookBlue', [0.68, 0.43, 0.04], [0, 1.26, 0.002])] },
];

const hearth = { x: 8, width: 1.5, depth: 0.62, opening: 0.9, height: 0.62 };
const pillar = (hearth.width - hearth.opening) / 2;

const inLivingRoom: readonly HouseThing[] = [
  {
    name: 'open haard', x: hearth.x, z: woonkamer.minZ + hearth.depth / 2,
    parts: [
      ...twice.map((side) => block<HouseLook>('brick', [pillar, hearth.height, hearth.depth], [(side * (hearth.opening + pillar)) / 2, 0, 0])),
      block('brick', [hearth.width, ROOM_HEIGHT - hearth.height, hearth.depth], [0, hearth.height, 0]),
      block('soot', [hearth.opening, hearth.height, 0.06], [0, 0, 0.03 - hearth.depth / 2]),
      block('darkWood', [hearth.width + 0.2, 0.07, 0.2], [0, 1.05, hearth.depth / 2]),
    ],
  },
  {
    name: 'houtstapel', x: 6.88, z: -4.8,
    parts: [0, 1, 2].map((i) => block<HouseLook>(i % 2 ? 'wood' : 'darkWood', [0.6 - i * 0.12, 0.13, 0.34], [0, i * 0.13, 0])),
  },
  {
    name: 'staande lamp', x: 6.5, z: -4.1,
    parts: [
      round('dark', [0.13, 0.13, 0.03], [0, 0, 0]),
      round('dark', [0.018, 0.018, 1.4], [0, 0.03, 0], { sides: 6 }),
      round('glow', [0.1, 0.19, 0.24], [0, 1.4, 0]),
    ],
  },
  {
    name: 'lage kast', x: 9.17, z: -4.79,
    parts: [
      block('wood', [0.84, 0.6, 0.42], [0, 0, 0]),
      ...twice.map((side) => block<HouseLook>('darkWood', [0.36, 0.44, 0.02], [side * 0.2, 0.08, 0.215])),
    ],
  },
  {
    name: 'boekenkast', x: 9.89, z: -4.79,
    parts: [
      block('wood', [0.6, 1.2, 0.42], [0, 0, 0]),
      ...[0.12, 0.5, 0.86].flatMap((y, row) => Array.from({ length: 7 }, (_, i) =>
        block<HouseLook>((['bookRed', 'bookBlue', 'bookGreen'] as const)[(i * 2 + row) % 3]!, [0.06, 0.2 + ((i + row) % 3) * 0.03, 0.02], [-0.22 + i * 0.073, y, 0.215]))),
    ],
  },
  {
    // De rug en de armen lopen door tot de grond, dus je kunt er alleen van voren onder.
    name: 'bank', x: 8.3, z: -2.6,
    parts: [
      block('sofa', [1.8, 0.15, 0.85], [0, 0.5, 0]),
      block('sofa', [1.8, 1.05, 0.14], [0, 0, 0.355]),
      ...twice.map((side) => block<HouseLook>('sofa', [0.14, 0.82, 0.85], [side * 0.83, 0, 0])),
      ...twice.map((side) => block<HouseLook>('cushion', [0.4, 0.3, 0.12], [side * 0.5, 0.65, 0.22], { tilt: [-0.2, 0] })),
    ],
  },
  { name: 'poef', x: 7.2, z: -3.65, parts: [round('cushion', [0.24, 0.25, 0.32], [0, 0, 0], { sides: 12 })] },
  drape('gordijn', 'z', 6.75, -3, -1.15, 2.1, ['curtain', 'curtainDark']),
  {
    name: 'raam', x: 6.27, z: -2.1,
    parts: [block('white', [0.03, 1.2, 1.3], [0, 0.95, 0]), ...twice.map((side) => block<HouseLook>('glass', [0.04, 1.04, 0.54], [0.002, 1.03, side * 0.3]))],
  },
  {
    name: 'grote plant', x: 9.72, z: -1.22,
    parts: [
      round('terracotta', [0.2, 0.15, 0.4], [0, 0, 0], { sides: 12 }),
      ...([[0, 0.32, 0, 0.26], [0.14, 0.5, 0.1, 0.22], [-0.13, 0.55, 0.06, 0.22], [0.02, 0.78, -0.08, 0.2], [0.1, 0.12, 0.2, 0.19], [0.2, 0.2, -0.02, 0.18]] as const)
        .map(([x, y, z, r]) => bush<HouseLook>('leaf', r, [x, y, z], { detail: 1, lump: 0.14, loose: 'leaves' })),
    ],
  },
];

const inBedroom: readonly HouseThing[] = [
  {
    name: 'bed', x: 12.65, z: -4.03,
    parts: [
      block('wood', [1.2, 0.05, 1.94], [0, 0.5, 0]),
      block('blanket', [1.18, 0.1, 1.42], [0, 0.55, 0.25]),
      block('sheet', [1.18, 0.1, 0.5], [0, 0.55, -0.71]),
      block('sheet', [0.8, 0.09, 0.32], [0, 0.65, -0.74]),
      block('wood', [1.2, 1.05, 0.06], [0, 0, -0.94]),
      ...twice.map((side) => block<HouseLook>('wood', [0.06, 0.5, 0.06], [side * 0.57, 0, 0.94])),
    ],
  },
  {
    name: 'ladekast', x: 13.02, z: -2.67,
    parts: [
      block('white', [0.46, 1.2, 0.76], [0, 0, 0]),
      ...[0.1, 0.46, 0.82].map((y) => block<HouseLook>('wood', [0.02, 0.3, 0.66], [-0.235, y, 0])),
    ],
  },
  {
    name: 'kledingkast', x: 10.67, z: -2.4,
    parts: [
      ...twice.map((side) => block<HouseLook>('darkWood', [0.64, 2, 0.04], [0, 0, side * 0.54])),
      block('darkWood', [0.64, 0.05, 1.12], [0, 2, 0]),
      // De ene deur is dicht, de andere staat wijd open.
      block('wood', [0.04, 1.98, 0.54], [0.3, 0.02, -0.29]),
      block('wood', [0.4, 1.98, 0.03], [0.52, 0.02, 0.545]),
      block('dark', [0.03, 0.03, 1.04], [0, 1.82, 0]),
      ...(['coatBlue', 'sheet', 'coatRed', 'bookGreen'] as const).map((look, i) => block<HouseLook>(look, [0.36, 0.85, 0.09], [-0.02, 0.97, -0.4 + i * 0.25])),
    ],
  },
  {
    name: 'bureau', x: 10.82, z: -0.88,
    parts: [
      block('wood', [0.94, 0.05, 0.56], [0, 0.72, 0]),
      block('white', [0.04, 0.72, 0.56], [0.45, 0, 0]),
      round('steel', [0.02, 0.07, 0.28], [-0.25, 0.77, 0.05], { sides: 8 }),
      round('glow', [0.05, 0.1, 0.12], [-0.25, 1.05, 0.05], { sides: 8 }),
    ],
  },
  {
    name: 'grote knuffelbeer', x: 12.7, z: -1.3, turn: 0.4,
    parts: [
      bush('bear', 0.27, [0, 0, 0], { detail: 1 }),
      bush('bear', 0.2, [0, 0.46, 0], { detail: 1 }),
      ...twice.map((side) => bush<HouseLook>('bear', 0.075, [side * 0.14, 0.76, 0])),
      bush('bearLight', 0.09, [0, 0.5, -0.15], { detail: 1 }),
      ...twice.map((side) => bush<HouseLook>('dark', 0.022, [side * 0.07, 0.69, -0.17])),
      ...twice.map((side) => bush<HouseLook>('bear', 0.1, [side * 0.16, 0, -0.2])),
    ],
  },
  {
    name: 'raam', x: 11.2, z: slaapkamer.minZ + 0.02,
    parts: [block('white', [1.1, 1.1, 0.03], [0, 1, 0]), ...twice.map((side) => block<HouseLook>('glass', [0.45, 0.94, 0.04], [side * 0.25, 1.08, 0.002]))],
  },
];

const bath = { x: 12.55, z: 5.075, width: 1.4, depth: 0.75, height: 0.5, rim: 0.07 };

const inBathroom: readonly HouseThing[] = [
  {
    name: 'wasmachine', x: 12.95, z: 2.55,
    parts: [
      block('white', [0.6, 0.85, 0.6], [0, 0, 0]),
      block('steel', [0.02, 0.36, 0.36], [-0.305, 0.22, 0]),
      block('dark', [0.02, 0.26, 0.26], [-0.32, 0.27, 0]),
      block('steel', [0.02, 0.08, 0.5], [-0.305, 0.72, 0]),
    ],
  },
  {
    name: 'linnenkast', x: 13, z: 3.18,
    parts: [
      block('coolPlaster', [0.5, 1.4, 0.64], [0, 0, 0]),
      ...[0.1, 0.75].map((y) => block<HouseLook>('white', [0.02, 0.56, 0.54], [-0.255, y, 0])),
    ],
  },
  {
    // Een opstapje: via de krat en de wasmachine spring je boven op de linnenkast.
    name: 'krat', x: 12.96, z: 2,
    parts: [0, 1, 2].map((i) => block<HouseLook>(i % 2 ? 'darkWood' : 'wood', [0.46, 0.14, 0.42], [0, i * 0.14, 0])),
  },
  {
    name: 'wasmand', x: 11.28, z: 3.45,
    parts: [
      block('sheet', [0.64, 0.03, 0.64], [0, 0, 0]),
      ...twice.map((side) => block<HouseLook>('wicker', [0.04, 0.42, 0.68], [side * 0.32, 0, 0])),
      ...twice.map((side) => block<HouseLook>('wicker', [0.6, 0.42, 0.04], [0, 0, side * 0.32])),
    ],
  },
  {
    name: 'bad', x: bath.x, z: bath.z,
    parts: [
      block('white', [bath.width, 0.1, bath.depth], [0, 0, 0]),
      ...twice.map((side) => block<HouseLook>('white', [bath.rim, bath.height, bath.depth], [(side * (bath.width - bath.rim)) / 2, 0, 0])),
      ...twice.map((side) => block<HouseLook>('white', [bath.width, bath.height, bath.rim], [0, 0, (side * (bath.depth - bath.rim)) / 2])),
    ],
  },
  { name: 'kraan van het bad', x: 13.17, z: bath.z, parts: [round('steel', [0.02, 0.02, 0.25], [0, 0.5, 0], { sides: 6 }), block('steel', [0.16, 0.03, 0.03], [-0.07, 0.72, 0])] },
  drape('douchegordijn', 'x', 4.62, 10.92, 11.37, 2, ['sheet', 'water']),
  {
    name: 'wastafel', x: 11.09, z: 2.25,
    parts: [
      block('white', [0.38, 0.14, 0.5], [0, 0.68, 0]),
      round('white', [0.06, 0.08, 0.68], [-0.06, 0, 0], { sides: 8 }),
      round('steel', [0.015, 0.015, 0.14], [-0.13, 0.82, 0], { sides: 6 }),
      block('glass', [0.02, 0.6, 0.46], [-0.18, 1.15, 0]),
    ],
  },
];

const lamps = ([[9.6, 0.3], [8.2, -3.2], [11.7, -2.7], [11.9, 3.3]] as const).map(([x, z]): HouseThing => ({
  name: 'plafondlamp', x, z, parts: [round('glow', [0.2, 0.15, 0.09], [0, ROOM_HEIGHT - 0.09, 0], { sides: 12 })],
}));

/** Alles wat er bij Hide & seek achter de keuken bij komt, en één doos in de keuken zelf. */
export const hideHouseThings: readonly HouseThing[] = [
  ...walls, ...inHall, ...inLivingRoom, ...inBedroom, ...inBathroom, cardboardBox(6.62, 1.55), ...lamps,
];
