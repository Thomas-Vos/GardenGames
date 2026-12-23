import { falconLayout } from './falconLayout';
import { block, bush, round, type Part, type Thing } from './thing';

/** Namen van de materialen. In src/render/falcon.ts staat hoe ze eruitzien. */
export type FalconLook =
  | 'wood' | 'darkWood' | 'plank' | 'bark' | 'white' | 'canvas' | 'stone' | 'metal' | 'terracotta' | 'zinc'
  | 'leaf' | 'soil' | 'flower' | 'lilac';

type FalconThing = Thing<FalconLook>;
type FalconPart = Part<FalconLook>;

const { trees, bench, log, parasol, house, statues } = falconLayout;
const twice = [-1, 1] as const;

const treeThings = trees.flatMap(({ x, z, size, bench: seat }): FalconThing[] => [
  {
    name: 'boom', x, z, size, turn: x,
    ...(seat ? {} : { shadow: [1.4, 1.4] as const }),
    // De kruin hangt zo hoog dat je er nooit bij komt; die staat in src/render/falcon.ts.
    parts: [round('bark', [0.16, 0.25, 3.1], [0, 0, 0], { sides: 7 })],
  },
  ...(seat ? [{
    name: 'bank rond de boom', x, z, shadow: [2, 2] as const,
    parts: [
      round('plank', [bench.radius, bench.radius, 0.07], [0, bench.height - 0.07, 0], { sides: 8 }),
      ...Array.from({ length: 8 }, (_, i): FalconPart => {
        const angle = ((i + 0.5) * Math.PI) / 4;
        return block('darkWood', [0.08, bench.height - 0.07, 0.08], [Math.sin(angle) * 0.6, 0, Math.cos(angle) * 0.6], { turn: angle });
      }),
    ],
  } satisfies FalconThing] : []),
]);

/** De bol zakt een stukje de grond in. */
const shrub = (x: number, z: number, r: number, flowers?: 'flower' | 'lilac'): FalconThing => ({
  name: 'struik', x, z, turn: x * 3 + z, shadow: [r * 2.8, r * 2.8],
  parts: [
    bush('leaf', r, [0, -r * 0.35, 0], { detail: 2, lump: 0.09 }),
    ...(flowers ? Array.from({ length: 13 }, (_, i): FalconPart => {
      const angle = i * 2.4;
      const up = 0.2 + (i % 5) * 0.18;
      return bush(flowers, 0.045, [Math.sin(angle) * r * Math.cos(up), r * 0.6 + Math.sin(up) * r, Math.cos(angle) * r * Math.cos(up)], { loose: 'leaves' });
    }) : []),
  ],
});

/** Hosta's en varens. Alleen het hart houdt je tegen; de bladeren tekent src/render/plants.ts. */
export const groundPlants = [
  { x: -0.72, z: -2 }, { x: -0.68, z: 0.7 }, { x: 1.55, z: -0.4 }, { x: 1.5, z: 0.85 },
  { x: -1.25, z: 3.3 }, { x: 2.5, z: 2.55 }, { x: -9.1, z: 0.6 }, { x: -9.1, z: -4.6 }, { x: -5.85, z: 0.6 },
  { x: -9, z: 3.1 }, { x: -5.85, z: -2 }, { x: 6.3, z: 7 }, { x: 2.8, z: 7 }, { x: -0.6, z: 7.1 }, { x: -6.2, z: 7 },
] as const;

/** Een houten bak vol bloemen langs een muur. */
const planter = (x: number, z: number, w: number, d: number, flowers: 'flower' | 'lilac'): FalconThing => ({
  name: 'plantenbak', x, z, shadow: [w * 1.7, d * 1.3],
  parts: [
    block('plank', [w, 0.4, d], [0, 0, 0]),
    block('soil', [w - 0.08, 0.02, d - 0.08], [0, 0.39, 0]),
    ...Array.from({ length: 12 }, (_, i): FalconPart =>
      bush(i % 3 ? 'leaf' : flowers, i % 3 ? 0.09 : 0.055, [((i % 2) - 0.5) * (w - 0.24), i % 3 ? 0.36 : 0.5, ((i % 6) / 5 - 0.5) * (d - 0.24)], { loose: 'leaves' })),
  ],
});

const pot = (x: number, z: number, size: number, flowers: 'flower' | 'lilac'): FalconThing => ({
  name: 'bloempot', x, z, size, shadow: [1, 1],
  parts: [
    round('terracotta', [0.26, 0.19, 0.36], [0, 0, 0], { sides: 11 }),
    round('terracotta', [0.29, 0.29, 0.07], [0, 0.31, 0], { sides: 11 }),
    bush('leaf', 0.25, [0, 0.25, 0], { detail: 1, lump: 0.1 }),
    ...Array.from({ length: 6 }, (_, i) => bush(flowers, 0.05, [Math.sin(i * 2.4) * 0.17, 0.62 - (i % 3) * 0.06, Math.cos(i * 2.4) * 0.17], { loose: 'leaves' })),
  ],
});

/** Een rond wit tafeltje met een parasol. Onder het doek is het hoog genoeg voor wie op tafel springt. */
const table: FalconThing = {
  name: 'tafel met parasol', x: parasol.x, z: parasol.z, shadow: [1.7, 1.7],
  parts: [
    round('white', [0.3, 0.34, 0.06], [0, 0, 0], { sides: 12 }),
    round('white', [0.055, 0.07, 0.62], [0, 0.06, 0], { sides: 8 }),
    round('white', [0.56, 0.54, 0.05], [0, 0.67, 0], { sides: 14 }),
    round('plank', [0.028, 0.028, parasol.height - 0.4], [0, 0.72, 0], { sides: 6 }),
    round('canvas', [0.04, parasol.radius, 0.36], [0, parasol.height, 0], { sides: 8 }),
    round('canvas', [parasol.radius, parasol.radius - 0.02, 0.1], [0, parasol.height - 0.1, 0], { sides: 8, open: true }),
    round('plank', [0.03, 0.04, 0.09], [0, parasol.height + 0.35, 0], { sides: 6 }),
  ],
};

const stool = (x: number, z: number): FalconThing => ({
  name: 'krukje', x, z, turn: x, shadow: [0.7, 0.7],
  parts: [
    round('white', [0.17, 0.2, 0.36], [0, 0, 0], { sides: 9 }),
    round('plank', [0.21, 0.21, 0.05], [0, 0.36, 0], { sides: 9 }),
  ],
});

const gardenBench = (x: number, z: number, turn: number): FalconThing => ({
  name: 'tuinbank', x, z, turn, whole: true, shadow: [1.8, 0.8],
  parts: [
    ...[-0.12, 0.04].map((dz) => block('plank', [1.3, 0.05, 0.14], [0, 0.38, dz])),
    ...twice.map((side) => block('darkWood', [0.07, 0.38, 0.34], [side * 0.55, 0, -0.03])),
  ],
});

const steps: FalconThing = {
  name: 'stoep', x: house.doors.x, z: house.back.maxZ + 0.22,
  parts: [block('stone', [2.1, 0.14, 0.44], [0, 0, 0])],
};

/** Muurtje van losse stenen met een lichte dekplaat. Laag genoeg om overheen te springen. */
const wall = (x: number, z: number, length: number, turn = 0): FalconThing => {
  const count = Math.round(length / 0.45);
  const each = length / count;
  return {
    name: 'muurtje', x, z, turn, shadow: [length * 1.1, 0.7],
    parts: [
      block('stone', [length, 0.32, 0.24], [0, 0, 0]),
      ...Array.from({ length: count }, (_, i) => block('white', [each - 0.015, 0.05, 0.3], [(i - (count - 1) / 2) * each, 0.32, 0])),
      // Hier en daar steekt een steen een stukje uit.
      ...Array.from({ length: count * 2 }, (_, i) => block('stone', [0.17, 0.09, 0.27], [(i - count + 0.5) * (each / 2), 0.04 + (i % 3) * 0.1, 0])),
    ],
  };
};

/** De wand van de holle stam. De render tekent er een ronde stam omheen. */
const side = log.radius + 0.02 - log.hollow;
const hollowLog: FalconThing = {
  name: 'holle boomstam', x: log.x, z: log.z, turn: log.turn, shadow: [log.length * 1.2, 1.3],
  parts: [
    ...twice.map((hand) => block('bark', [log.length, 0.72, side], [0, 0, hand * (log.hollow + side / 2)], { hidden: true })),
    block('bark', [log.length, 0.13, log.hollow * 2], [0, 0.6, 0], { hidden: true }),
  ],
};

/** Waar je tegen de vogel zelf aan botst. Hoe hij eruitziet staat in src/render/statue.ts. */
const bird = (look: FalconLook, { foot, size }: { foot: number; size: number }): FalconPart =>
  round(look, [0.29 * size, 0.29 * size, size], [0, foot, 0], { hidden: true });

/** Een valk van steen op een sokkel. */
const stoneFalcon: FalconThing = {
  name: 'stenen valk', x: statues.stone.x, z: statues.stone.z, turn: statues.stone.turn, shadow: [1.1, 1.1],
  parts: [
    block('stone', [0.54, 0.09, 0.54], [0, 0, 0]),
    block('stone', [0.4, statues.stone.foot - 0.16, 0.4], [0, 0.09, 0]),
    block('white', [0.48, 0.07, 0.48], [0, statues.stone.foot - 0.07, 0]),
    bird('stone', statues.stone),
  ],
};

/** Een valk van hout, op een stronk. */
const woodenFalcon: FalconThing = {
  name: 'houten valk', x: statues.wood.x, z: statues.wood.z, turn: statues.wood.turn, shadow: [1.2, 1.2],
  parts: [
    round('bark', [0.27, 0.33, statues.wood.foot - 0.02], [0, 0, 0], { sides: 9 }),
    round('plank', [0.255, 0.255, 0.02], [0, statues.wood.foot - 0.02, 0], { sides: 9 }),
    bird('wood', statues.wood),
  ],
};

/** Haardhout tegen het hek van de strook. */
const woodpile: FalconThing = {
  name: 'houtstapel', x: -9.17, z: -1.5, shadow: [0.9, 2.3],
  parts: [
    block('darkWood', [0.56, 0.78, 1.76], [0, 0, 0]),
    ...Array.from({ length: 36 }, (_, i): FalconPart => {
      const row = Math.floor(i / 9);
      return block(i % 4 ? 'bark' : 'plank', [0.62, 0.17, 0.17], [0, 0.02 + row * 0.2, (i % 9 - 4) * 0.2], { tilt: [i % 2 ? 0.1 : -0.12, 0] });
    }),
  ],
};

const choppingBlock: FalconThing = {
  name: 'hakblok', x: -8.2, z: -0.4, turn: 0.4, shadow: [0.95, 0.95],
  parts: [
    round('bark', [0.27, 0.31, 0.42], [0, 0, 0], { sides: 9 }),
    round('plank', [0.255, 0.255, 0.015], [0, 0.42, 0], { sides: 9 }),
  ],
};

const crate = (x: number, z: number, turn = 0, size = 1): FalconThing => ({
  name: 'krat', x, z, turn, size, shadow: [0.75, 0.75],
  parts: [
    block('darkWood', [0.42, 0.36, 0.42], [0, 0.01, 0]),
    ...[0.02, 0.15, 0.28].map((y) => block('plank', [0.46, 0.09, 0.46], [0, y, 0])),
  ],
});

const compost: FalconThing = {
  name: 'compostbak', x: -8.9, z: -6.9, shadow: [1.5, 1.5],
  parts: [
    block('soil', [0.98, 0.72, 0.98], [0, 0, 0]),
    ...[0.04, 0.24, 0.44, 0.64].map((y) => block('wood', [1.04, 0.13, 1.04], [0, y, 0])),
    ...twice.flatMap((a) => twice.map((b) => block('wood', [0.09, 0.8, 0.09], [a * 0.52, 0, b * 0.52]))),
  ],
};

/** Overgebleven dakpannen, in nette rijtjes tegen de muur. */
const roofTiles: FalconThing = {
  name: 'stapel dakpannen', x: -5.98, z: -0.7, shadow: [0.9, 1.6],
  parts: [
    block('darkWood', [0.5, 0.08, 1.1], [0, 0, 0]),
    ...[0, 1].flatMap((row) => Array.from({ length: 9 }, (_, i) =>
      block('terracotta', [0.44 - row * 0.04, 0.26, 0.09], [0, 0.08 + row * 0.26, (i - 4) * 0.12], { tilt: [0.1, 0] }))),
  ],
};

const barrel = (x: number, z: number): FalconThing => ({
  name: 'regenton', x, z, shadow: [0.9, 0.9],
  parts: [
    round('darkWood', [0.27, 0.27, 0.94], [0, 0, 0], { sides: 12 }),
    round('metal', [0.29, 0.29, 0.05], [0, 0.18, 0], { sides: 12 }),
    round('metal', [0.29, 0.29, 0.05], [0, 0.7, 0], { sides: 12 }),
    round('darkWood', [0.29, 0.29, 0.06], [0, 0.94, 0], { sides: 12 }),
  ],
});

const birdBath: FalconThing = {
  name: 'vogelbad', x: -4.3, z: 3.5, shadow: [0.9, 0.9],
  parts: [
    round('stone', [0.13, 0.19, 0.1], [0, 0, 0], { sides: 8 }),
    round('stone', [0.08, 0.1, 0.44], [0, 0.1, 0], { sides: 8 }),
    round('stone', [0.32, 0.12, 0.13], [0, 0.52, 0], { sides: 10 }),
  ],
};

const wateringCan: FalconThing = {
  name: 'gieter', x: 0.45, z: -1.85, turn: 2.4, shadow: [0.6, 0.5],
  parts: [
    round('zinc', [0.11, 0.13, 0.24], [0, 0, 0], { sides: 9 }),
    round('zinc', [0.02, 0.03, 0.26], [0.2, 0.06, 0], { sides: 6, tilt: [0, -0.8] }),
    block('zinc', [0.03, 0.03, 0.2], [-0.02, 0.27, 0]),
  ],
};

/** Zwerfkeien bij de bosrand. */
const boulder = (x: number, z: number, r: number): FalconThing => ({
  name: 'kei', x, z, turn: x * 5, shadow: [r * 3, r * 3],
  parts: [bush('stone', r, [0, -r * 0.7, 0], { detail: 1, lump: 0.08 })],
});

/** Alles wat los in de tuin staat. Zet er iets bij en het is meteen te zien én solide. */
export const falconThings: readonly FalconThing[] = [
  ...treeThings,
  stoneFalcon,
  woodenFalcon,
  // De patio: twee dichte borders, met rechts erlangs een sluipweggetje.
  shrub(-1.42, -1.85, 0.42, 'lilac'),
  shrub(-1.44, -1.02, 0.43),
  shrub(-1.42, -0.12, 0.45, 'flower'),
  shrub(-1.44, 0.72, 0.43),
  shrub(-1.45, 1.45, 0.42, 'lilac'),
  shrub(2.3, -0.62, 0.4, 'flower'),
  shrub(2.32, 0.22, 0.47),
  shrub(2.35, 1.1, 0.42, 'lilac'),
  table,
  stool(1.02, -2.45),
  stool(2.35, -1.75),
  stool(2.62, -3.42),
  gardenBench(2.95, -4.12, 0),
  steps,
  planter(3.42, -1.9, 0.5, 1.2, 'flower'),
  pot(-0.55, -4.1, 1, 'flower'),
  pot(-1.6, -4.17, 0.72, 'lilac'),
  pot(-1.62, -2.47, 0.72, 'flower'),
  wateringCan,
  wall(-1.2, 1.95, 1.3),
  wall(1.85, 1.95, 1.7),
  // Het grasveld.
  shrub(3.9, 2.55, 0.45),
  shrub(9.02, 7, 0.52, 'lilac'),
  shrub(8.15, 7.12, 0.42),
  shrub(9.12, 6.1, 0.42),
  shrub(-5.1, 6.95, 0.45),
  shrub(-4.35, 7.05, 0.4, 'flower'),
  hollowLog,
  gardenBench(9, 3.6, -Math.PI / 2),
  pot(5.35, 1.6, 1, 'lilac'),
  pot(7.95, 1.6, 1, 'flower'),
  crate(9.1, 1.7, 0.15),
  crate(8.65, 1.65, -0.1, 0.8),
  pot(-2.4, 3.2, 1, 'flower'),
  birdBath,
  wall(-6.4, 5.7, 1.9, Math.PI / 2 - 0.12),
  // De strook.
  woodpile,
  choppingBlock,
  compost,
  roofTiles,
  crate(-6, -4.35, 0.08),
  crate(-6.02, -4.95, -0.14, 1.15),
  barrel(-6, 2.45),
  shrub(-9, -3.6, 0.45),
  shrub(-6.2, -6.9, 0.5),
  shrub(-9, 4.6, 0.5, 'lilac'),
  boulder(-8.9, 1.75, 0.42),
  boulder(-8.5, 2.3, 0.27),
  boulder(-7.3, 7, 0.36),
  boulder(6, 6.6, 0.3),
  ...groundPlants.map(({ x, z }): FalconThing => ({ name: 'plant', x, z, parts: [round('leaf', [0.1, 0.1, 0.34], [0, 0, 0], { hidden: true })] })),
];
