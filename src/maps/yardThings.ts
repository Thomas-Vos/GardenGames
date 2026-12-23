import { block, bush, round, type Part, type Thing } from './thing';
import { yardLayout } from './yardLayout';

/** Namen van de materialen. In src/render/yard.ts staat hoe ze eruitzien. */
export type YardLook =
  | 'wood' | 'darkWood' | 'plank' | 'bark' | 'light' | 'cushion' | 'stone' | 'metal' | 'terracotta' | 'zinc'
  | 'leaf' | 'soil' | 'roof' | 'trim' | 'flower' | 'lilac';

type YardThing = Thing<YardLook>;
type YardPart = Part<YardLook>;

const { trees, bench, hedge, carport, brig } = yardLayout;
const twice = [-1, 1] as const;

const treeThings = trees.flatMap(({ x, z, size, bench: seat }): YardThing[] => [
  {
    name: 'boom', x, z, size, turn: x,
    ...(seat ? {} : { shadow: [1.3, 1.3] as const }),
    // De kruin hangt zo hoog dat je er nooit bij komt; die staat in src/render/yard.ts.
    parts: [round('bark', [0.17, 0.24, 2.9], [0, 0, 0], { sides: 7 })],
  },
  ...(seat ? [{
    name: 'bank rond de boom', x, z, shadow: [2, 2] as const,
    parts: [
      round('plank', [bench.radius, bench.radius, 0.07], [0, bench.height - 0.07, 0], { sides: 8 }),
      ...Array.from({ length: 8 }, (_, i): YardPart => {
        const angle = ((i + 0.5) * Math.PI) / 4;
        return block('darkWood', [0.08, bench.height - 0.07, 0.08], [Math.sin(angle) * 0.6, 0, Math.cos(angle) * 0.6], { turn: angle });
      }),
    ],
  } satisfies YardThing] : []),
]);

/** Struiken staan in groepjes. De bol zakt een stukje de grond in. */
const shrub = (x: number, z: number, r: number, flowers?: 'flower' | 'lilac'): YardThing => ({
  name: 'struik', x, z, turn: x * 3 + z, shadow: [r * 2.8, r * 2.8],
  parts: [
    bush('leaf', r, [0, -r * 0.35, 0], { detail: 2, lump: 0.09 }),
    ...(flowers ? Array.from({ length: 11 }, (_, i): YardPart => {
      const angle = i * 2.4;
      const up = 0.25 + (i % 5) * 0.17;
      return bush(flowers, 0.045, [Math.sin(angle) * r * Math.cos(up), r * 0.6 + Math.sin(up) * r, Math.cos(angle) * r * Math.cos(up)], { loose: 'leaves' });
    }) : []),
  ],
});

/** Losse planten in de grond. Alleen het hart houdt je tegen; de bladeren tekent src/render/plants.ts. */
export const groundPlants = [
  { x: -5.6, z: -3.9 }, { x: -1.6, z: -5.9 }, { x: 2.5, z: -4.6 }, { x: -5.7, z: 5.3 },
  { x: -5.2, z: 6.5 }, { x: 2.9, z: 2.9 }, { x: -6, z: 2.4 }, { x: 8.5, z: -5.2 },
] as const;

const hedgeEnd = (hedge.width - hedge.hole.width) / 2;

/** Een plantenbak van hout, vol bloemen. Hoog genoeg om naar iets hogers te springen. */
const planter = (x: number, z: number, w: number, d: number, flowers: 'flower' | 'lilac'): YardThing => ({
  name: 'plantenbak', x, z, shadow: [w * 1.3, d * 1.7],
  parts: [
    block('plank', [w, 0.4, d], [0, 0, 0]),
    block('soil', [w - 0.08, 0.02, d - 0.08], [0, 0.39, 0]),
    ...Array.from({ length: Math.round((w * d) / 0.05) }, (_, i): YardPart => {
      const across = Math.max(w, d);
      const along = ((i % 6) / 5 - 0.5) * (across - 0.24);
      const aside = ((i % 2) - 0.5) * (Math.min(w, d) - 0.24);
      const [px, pz] = w > d ? [along, aside] : [aside, along];
      return bush(i % 3 ? 'leaf' : flowers, i % 3 ? 0.09 : 0.055, [px, i % 3 ? 0.36 : 0.5, pz], { loose: 'leaves' });
    }),
  ],
});

const table: YardThing = {
  name: 'tuintafel', x: 6.1, z: 3.4, shadow: [2.4, 1.4],
  parts: [
    ...[-0.3, 0, 0.3].map((z) => block('light', [1.9, 0.05, 0.28], [0, 0.69, z])),
    // Smalle balk onder het blad, zodat je er nergens doorheen steekt.
    block('light', [1.7, 0.05, 0.7], [0, 0.65, 0]),
    ...twice.flatMap((a) => twice.map((b) => block('light', [0.08, 0.66, 0.08], [a * 0.82, 0, b * 0.36]))),
  ],
};

/** Zo ver van de tafel dat er tussen poot en bank altijd een dier past. */
const benches = twice.map((side): YardThing => ({
  name: 'tuinbank', x: 6.1, z: 3.4 + side * 1.12, whole: true, shadow: [2, 0.7],
  parts: [
    block('light', [1.7, 0.05, 0.32], [0, 0.38, 0]),
    ...twice.map((end) => block('light', [0.07, 0.38, 0.3], [end * 0.72, 0, 0])),
  ],
}));

const lounger = (x: number): YardThing => ({
  name: 'ligbed', x, z: 5.95, shadow: [0.9, 2.1],
  parts: [
    block('light', [0.62, 0.06, 1.75], [0, 0.2, 0]),
    block('cushion', [0.54, 0.07, 1.2], [0, 0.26, -0.24]),
    // De rugleuning in drie stapjes, zodat je er schuin tegenop kunt springen.
    ...[0, 1, 2].map((i) => block('cushion', [0.54, 0.1 + i * 0.12, 0.17], [0, 0.26, 0.44 + i * 0.17])),
    ...twice.flatMap((a) => twice.map((b) => block('light', [0.06, 0.2, 0.06], [a * 0.27, 0, b * 0.78]))),
  ],
});

/** Muurtje tussen het terras en het donkere deel. */
const wall: YardThing = {
  name: 'muurtje', x: 3.6, z: 4.1, shadow: [0.6, 3],
  parts: [
    block('stone', [0.24, 0.32, 2.6], [0, 0, 0]),
    ...Array.from({ length: 5 }, (_, i) => block('light', [0.3, 0.05, 0.51], [0, 0.32, (i - 2) * 0.52])),
  ],
};

const step: YardThing = {
  name: 'stoep', x: 8.75, z: yardLayout.house.doors.z,
  parts: [block('stone', [0.5, 0.14, 2.2], [0, 0, 0])],
};

const barrel = (x: number, z: number): YardThing => ({
  name: 'regenton', x, z, shadow: [0.9, 0.9],
  parts: [
    round('darkWood', [0.27, 0.27, 0.94], [0, 0, 0], { sides: 12 }),
    round('metal', [0.29, 0.29, 0.05], [0, 0.18, 0], { sides: 12 }),
    round('metal', [0.29, 0.29, 0.05], [0, 0.7, 0], { sides: 12 }),
    round('darkWood', [0.29, 0.29, 0.06], [0, 0.94, 0], { sides: 12 }),
  ],
});

/** Een paal op elke hoek van de overkapping en één halverwege. Het dak is een dikke, donkere plaat. */
const shelter: YardThing = {
  name: 'overkapping', x: (carport.minX + carport.maxX) / 2, z: (carport.minZ + carport.maxZ) / 2,
  parts: [
    block('roof', [carport.maxX - carport.minX - 0.04, 0.12, carport.maxZ - carport.minZ - 0.04], [0, carport.height, 0]),
    ...twice.map((side) => block('trim', [carport.maxX - carport.minX, 0.16, 0.05], [0, carport.height - 0.02, side * ((carport.maxZ - carport.minZ) / 2 - 0.025)])),
    block('trim', [0.05, 0.16, carport.maxZ - carport.minZ], [(carport.maxX - carport.minX) / 2 - 0.025, carport.height - 0.02, 0]),
    ...[-1.6, 0.1].map((z) => block('wood', [0.12, carport.height, 0.12], [1.2, 0, z])),
    block('wood', [0.12, carport.height, 0.12], [-1.2, 0, -1.6]),
  ],
};

/** Stapel haardhout onder de overkapping: drie rijen, tegen de schutting. */
const woodpile: YardThing = {
  name: 'houtstapel', x: -8.68, z: -1.2, shadow: [0.9, 2.3],
  parts: [
    block('darkWood', [0.56, 0.78, 1.76], [0, 0, 0]),
    ...Array.from({ length: 36 }, (_, i): YardPart => {
      const row = Math.floor(i / 9);
      return block(i % 4 ? 'bark' : 'plank', [0.62, 0.17, 0.17], [0, 0.02 + row * 0.2, (i % 9 - 4) * 0.2], { tilt: [i % 2 ? 0.1 : -0.12, 0] });
    }),
  ],
};

const crate = (x: number, z: number, turn = 0, size = 1): YardThing => ({
  name: 'krat', x, z, turn, size, shadow: [0.75, 0.75],
  parts: [
    block('darkWood', [0.42, 0.36, 0.42], [0, 0.01, 0]),
    ...[0.02, 0.15, 0.28].map((y) => block('plank', [0.46, 0.09, 0.46], [0, y, 0])),
  ],
});

const compost: YardThing = {
  name: 'compostbak', x: -8.3, z: -6.3, shadow: [1.5, 1.5],
  parts: [
    block('soil', [0.98, 0.72, 0.98], [0, 0, 0]),
    ...[0.04, 0.24, 0.44, 0.64].map((y) => block('wood', [1.04, 0.13, 1.04], [0, y, 0])),
    ...twice.flatMap((a) => twice.map((b) => block('wood', [0.09, 0.8, 0.09], [a * 0.52, 0, b * 0.52]))),
  ],
};

const pallets: YardThing = {
  name: 'stapel pallets', x: 5.1, z: -6.5, whole: true, shadow: [1.6, 1.1],
  parts: [0, 1, 2].flatMap((level): YardPart[] => [
    ...twice.map((side) => block('darkWood', [0.1, 0.08, 0.78], [side * 0.5, level * 0.13, 0])),
    block('darkWood', [0.1, 0.08, 0.78], [0, level * 0.13, 0]),
    ...[-0.32, -0.11, 0.11, 0.32].map((z) => block('plank', [1.15, 0.05, 0.14], [0, level * 0.13 + 0.08, z])),
  ]),
};

const pot = (x: number, z: number, size: number, flowers: 'flower' | 'lilac'): YardThing => ({
  name: 'bloempot', x, z, size, shadow: [1, 1],
  parts: [
    round('terracotta', [0.26, 0.19, 0.36], [0, 0, 0], { sides: 11 }),
    round('terracotta', [0.29, 0.29, 0.07], [0, 0.31, 0], { sides: 11 }),
    bush('leaf', 0.25, [0, 0.25, 0], { detail: 1, lump: 0.1 }),
    ...Array.from({ length: 6 }, (_, i) => bush(flowers, 0.05, [Math.sin(i * 2.4) * 0.17, 0.62 - (i % 3) * 0.06, Math.cos(i * 2.4) * 0.17], { loose: 'leaves' })),
  ],
});

const birdBath: YardThing = {
  name: 'vogelbad', x: 2.4, z: 0.1, shadow: [0.9, 0.9],
  parts: [
    round('stone', [0.13, 0.19, 0.1], [0, 0, 0], { sides: 8 }),
    round('stone', [0.08, 0.1, 0.44], [0, 0.1, 0], { sides: 8 }),
    round('stone', [0.32, 0.12, 0.13], [0, 0.52, 0], { sides: 10 }),
  ],
};

/** Een brik op een sokkel. Hoe het schip eruitziet staat in src/render/ship.ts; hier staat waar je tegenaan botst. */
const ship: YardThing = {
  name: 'brik', x: brig.x, z: brig.z, turn: brig.turn, shadow: [0.9, 1.5],
  parts: [
    block('stone', [0.56, 0.1, 1.06], [0, 0, 0]),
    block('stone', [0.42, brig.foot - 0.16, 0.9], [0, 0.1, 0]),
    block('light', [0.5, 0.06, 1], [0, brig.foot - 0.06, 0]),
    // Twee blokken waar de romp in rust.
    ...twice.map((end) => block('darkWood', [0.26, 0.08, 0.07], [0, brig.foot, end * 0.3])),
    block('plank', [0.36 * brig.size, 0.33 * brig.size, 1.22 * brig.size], [0, brig.foot, 0], { hidden: true }),
    // Masten, zeilen en boegspriet: daar vlieg je niet doorheen.
    block('plank', [0.54 * brig.size, 0.92 * brig.size, 1.48 * brig.size], [0, brig.foot + 0.33 * brig.size, 0.11 * brig.size], { hidden: true }),
  ],
};

const stoneBench: YardThing = {
  name: 'stenen bankje', x: -0.6, z: 6.78, whole: true, shadow: [1.8, 0.8],
  parts: [
    block('light', [1.5, 0.08, 0.38], [0, 0.34, 0]),
    ...twice.map((side) => block('stone', [0.2, 0.34, 0.32], [side * 0.5, 0, 0])),
  ],
};

const wateringCan: YardThing = {
  name: 'gieter', x: -1.85, z: -5.1, turn: 0.7, shadow: [0.6, 0.5],
  parts: [
    round('zinc', [0.11, 0.13, 0.24], [0, 0, 0], { sides: 9 }),
    round('zinc', [0.02, 0.03, 0.26], [0.2, 0.06, 0], { sides: 6, tilt: [0, -0.8] }),
    block('zinc', [0.03, 0.03, 0.2], [-0.02, 0.27, 0]),
  ],
};

/** Stenen in de vijver: van de ene naar de andere springen en je poten blijven droog. */
export const steppingStones = [
  { x: -1.3, z: 5, r: 0.24 }, { x: -0.45, z: 4.75, r: 0.22 }, { x: 0.4, z: 5.05, r: 0.25 },
] as const;

/** Alles wat los in de tuin staat. Zet er iets bij en het is meteen te zien én solide. */
export const yardThings: readonly YardThing[] = [
  ...treeThings,
  shrub(-5.3, -2.5, 0.5, 'lilac'),
  shrub(-4.75, -1.8, 0.42),
  shrub(-5.4, -1.5, 0.45),
  shrub(-5.3, 0.9, 0.5),
  shrub(-4.7, 1.45, 0.42, 'flower'),
  shrub(-5.4, 1.75, 0.45),
  shrub(7.6, -6.5, 0.45, 'flower'),
  shrub(3, -6.4, 0.5, 'lilac'),
  ...groundPlants.map(({ x, z }): YardThing => ({ name: 'plant', x, z, parts: [round('leaf', [0.1, 0.1, 0.34], [0, 0, 0], { hidden: true })] })),
  {
    name: 'heg', x: hedge.x, z: hedge.z, shadow: [hedge.width * 1.2, hedge.depth * 1.6],
    parts: [
      ...twice.map((side) => block('leaf', [hedgeEnd, hedge.height, hedge.depth], [side * (hedge.width - hedgeEnd) / 2, 0, 0], { hidden: true })),
      block('leaf', [hedge.hole.width, hedge.height - hedge.hole.height, hedge.depth], [0, hedge.hole.height, 0], { hidden: true }),
    ],
  },
  table,
  ...benches,
  lounger(4.9),
  lounger(6.2),
  wall,
  step,
  planter(8.7, 0.9, 0.5, 1.2, 'flower'),
  planter(8.7, 5.6, 0.5, 1.1, 'lilac'),
  barrel(8.6, 6.6),
  shelter,
  woodpile,
  crate(-8.7, 0.1, 0.1),
  crate(-7.35, -6.6, 0.2),
  compost,
  pallets,
  pot(3.05, 0, 1, 'flower'),
  pot(7.6, 0, 1, 'lilac'),
  pot(2.85, -0.45, 0.75, 'lilac'),
  birdBath,
  ship,
  stoneBench,
  wateringCan,
  ...steppingStones.map(({ x, z, r }): YardThing => ({ name: 'stapsteen', x, z, turn: x, parts: [round('stone', [r - 0.03, r, 0.12], [0, 0, 0], { sides: 8 })] })),
];
