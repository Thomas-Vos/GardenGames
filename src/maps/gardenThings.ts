import { layout } from './layout';
import { block, bush, round, shell, type Part, type Thing } from './thing';

/** Namen van de materialen. In src/render/garden.ts staat hoe ze eruitzien. */
export type GardenLook =
  | 'wood' | 'darkWood' | 'signWood' | 'metal' | 'frame' | 'glass' | 'glow' | 'leaf' | 'terracotta'
  | 'planter' | 'wicker' | 'cushion' | 'seeds' | 'steel' | 'sage' | 'mustard' | 'red' | 'purple' | 'pink' | 'orange' | 'roof' | 'sand';

type GardenPart = Part<GardenLook>;

const { bounds, table, tableLantern } = layout;
const twice = [-1, 1] as const;

/** Vorm van het doek. `along` loopt van -1 tot 1 over de lengte, `across` over de breedte. */
export const cloth = {
  length: 2.5,
  halfWidth: (along: number) => 0.425 * (1 - along ** 4 * 0.75),
  height: (along: number) => 0.62 + along ** 2 * 0.55,
  /** Hoeveel de randen hoger zijn dan het midden. */
  rim: (along: number) => 0.12 * (1 - along ** 4 * 0.75),
};

/** Grenzen tussen de platte stukken van het doek: naar de punten toe smaller, omdat het daar steiler is. */
const CLOTH_EDGES = [0.2, 0.44, 0.6, 0.73, 0.84, 0.93, 1];

const clothParts = CLOTH_EDGES.flatMap((to, i): GardenPart[] => {
  const from = i ? CLOTH_EDGES[i - 1]! : -to;
  const middle = (from + to) / 2;
  const w = ((to - from) * cloth.length) / 2;
  const top = cloth.height(middle);
  return (i ? twice : [1]).map((side) =>
    block('wood', [w, 0.04, cloth.halfWidth(middle) * 2], [(side * middle * cloth.length) / 2, top - 0.04, 0], { cloth: true, hidden: true }));
});

const hammock: Thing<GardenLook> = {
  name: 'hangmat',
  ...layout.hammock,
  parts: [
    ...twice.map((side) => round('wood', [0.055, 0.075, 1.5], [(side * layout.hammock.length) / 2, -0.02, 0], { sides: 6, tilt: [0, -side * 0.12] })),
    ...twice.map((side) => round('frame', [0.012, 0.012, 0.42], [side * 1.43, 1.03, 0], { sides: 4, tilt: [0, -side * 1.15], loose: 'cords' })),
    ...clothParts,
  ],
};

/** De bak van een plant: straal van de rand, straal onderaan en hoogte. */
export const tub = { top: 0.32, bottom: 0.24, height: 0.42 };

const plants = layout.plants.map(({ x, z }): Thing<GardenLook> => ({
  name: 'plant',
  x,
  z,
  turn: x,
  shadow: [1, 1],
  parts: [
    // Bak en bladeren worden getekend in src/render/plants.ts.
    round('planter', [tub.top, tub.bottom, tub.height], [0, 0, 0], { hidden: true }),
    // Alleen het hart van de plant houdt je tegen, niet de losse bladeren eromheen.
    round('leaf', [0.12, 0.12, 0.6], [0, tub.height, 0], { hidden: true }),
  ],
}));

const chair: Thing<GardenLook> = {
  name: 'rieten stoel',
  ...layout.chair,
  turn: 0.9,
  shadow: [1.5, 1.5],
  parts: [
    round('wicker', [0.46, 0.38, 0.4], [0, 0, 0], { sides: 8 }),
    round('cushion', [0.4, 0.4, 0.1], [0, 0.4, 0.02], { sides: 12 }),
    shell('wicker', [0.52, 0.45, 0.72], [0, 0.38, 0], Math.PI * 0.62, Math.PI * 0.76),
  ],
};

const standingTable: Thing<GardenLook> = {
  name: 'statafel',
  x: table.x,
  z: table.z,
  shadow: [0.95, 0.95],
  parts: [
    round('metal', [0.27, 0.3, 0.05], [0, 0, 0], { sides: 8 }),
    round('metal', [0.045, 0.045, 1.05], [0, 0.025, 0], { sides: 6 }),
    round('wood', [table.radius, table.radius, 0.06], [0, table.top - 0.06, 0]),
  ],
};

const lantern = (x: number, z: number, more: Partial<Thing<GardenLook>>): Thing<GardenLook> => ({
  name: 'lantaarn',
  x,
  z,
  turn: x,
  whole: true,
  parts: [
    block('metal', [0.28, 0.04, 0.28], [0, 0, 0]),
    ...twice.flatMap((a) => twice.map((b) => block('metal', [0.025, 0.34, 0.025], [a * 0.12, 0.03, b * 0.12]))),
    round('frame', [0.05, 0.05, 0.17], [0, 0.035, 0], { sides: 6 }),
    bush('glow', 0.03, [0, 0.22, 0]),
    round('metal', [0, 0.23, 0.135], [0, 0.365, 0], { sides: 4, turn: Math.PI / 4 }),
  ],
  ...more,
});

const flowerPot: Thing<GardenLook> = {
  name: 'bloempot',
  ...layout.flowerPot,
  shadow: [1.1, 1.1],
  parts: [
    round('terracotta', [0.36, 0.26, 0.48], [0, 0, 0], { sides: 12 }),
    round('terracotta', [0.4, 0.4, 0.09], [0, 0.415, 0], { sides: 12 }),
    bush('leaf', 0.34, [0, 0.32, 0], { detail: 2, lump: 0.1 }),
  ],
};

const bench: Thing<GardenLook> = {
  name: 'bankje',
  ...layout.bench,
  whole: true,
  shadow: [0.8, 2.2],
  parts: [
    ...[-0.17, 0, 0.17].map((x) => block('signWood', [0.14, 0.05, 1.7], [x, 0.475, 0])),
    ...[-0.65, 0.65].map((z) => block('darkWood', [0.44, 0.48, 0.08], [0, 0, z])),
  ],
};

/** Zo dik ligt het zand. Laag genoeg om er vanaf het gras zo op te stappen. */
export const SAND_HEIGHT = 0.018;
/** De rand van de zandbak. Aan de open voorkant ligt alleen een plank, gelijk met het zand. */
const RIM = { height: 0.1, thickness: 0.05 };

const { width: sandWidth, depth: sandDepth, ...sandPlace } = layout.sandbox;
const [rimX, rimZ] = [(sandWidth + RIM.thickness) / 2, (sandDepth + RIM.thickness) / 2];

const sandbox: Thing<GardenLook> = {
  name: 'zandbak',
  ...sandPlace,
  parts: [
    block('sand', [sandWidth, SAND_HEIGHT, sandDepth], [0, 0, 0]),
    block('wood', [sandWidth, RIM.height, RIM.thickness], [0, 0, -rimZ]),
    ...twice.map((side) => block('wood', [RIM.thickness, RIM.height, sandDepth], [side * rimX, 0, 0])),
    block('wood', [sandWidth, SAND_HEIGHT, RIM.thickness], [0, 0, rimZ]),
    ...twice.flatMap((a) => twice.map((b) => block('darkWood', [0.085, RIM.height + 0.025, 0.085], [a * rimX, 0, b * rimZ]))),
  ],
};

/** Van voor naar achter: tekst, bord, palen. Ze raken elkaar, maar zitten niet in elkaar. */
export const bowlBoard = { front: -0.305, depth: 0.035 };

type Spot = Pick<Thing, 'x' | 'z' | 'turn' | 'size'>;

const bowl = (at: Spot, color: GardenLook): Thing<GardenLook> => ({
  name: 'voerbak',
  ...at,
  shadow: [0.95, 0.95],
  parts: [
    round(color, [0.3, 0.23, 0.11], [0, 0, 0], { sides: 16, open: true }),
    round('seeds', [0.27, 0.24, 0.07], [0, 0.005, 0], { sides: 16 }),
  ],
});

const bowlSign = (at: Spot, color: GardenLook): Thing<GardenLook> => ({
  name: 'bordje achter een voerbak',
  ...at,
  whole: true,
  parts: [
    block(color, [0.68, 0.4, bowlBoard.depth], [0, 0.3, bowlBoard.front - bowlBoard.depth / 2]),
    ...twice.map((side) => block('wood', [0.04, 0.74, 0.04], [side * 0.24, 0, bowlBoard.front - bowlBoard.depth - 0.02])),
  ],
});

const bowls = ([['petryk', 'purple'], ['impostor', 'steel'], ['animal', 'sage'], ['settings', 'mustard'], ['start', 'red'], ['hide', 'sage'], ['ffa', 'pink'], ['tag', 'orange']] as const).flatMap(([id, color]) => {
  const { reach: _reach, ...at }: Spot & { reach: number } = layout.bowls[id];
  return [bowl(at, color), bowlSign(at, color)];
});

/** Een paal van de schutting staat op elke vijfde van de lengte. */
const fencePosts = Array.from({ length: 6 }, (_, i): Thing<GardenLook> => ({
  name: 'paal van de schutting',
  x: bounds.minX + 0.02,
  z: bounds.minZ + (i * (bounds.maxZ - bounds.minZ)) / 5,
  parts: [block('wood', [0.12, 2.05, 0.12], [0, 0, 0])],
}));

export const signBoard = { thickness: 0.05, middle: 0.68 };

const sign: Thing<GardenLook> = {
  name: 'bord met de kamercode',
  x: layout.sign.x + signBoard.thickness / 2,
  z: layout.sign.z,
  parts: [block('signWood', [signBoard.thickness, 0.8, 1.26], [0, signBoard.middle - 0.4, 0])],
};

const shedWindow: Thing<GardenLook> = {
  name: 'raam van de schuur',
  x: -1,
  z: bounds.minZ,
  parts: [
    block('frame', [1.9, 1.05, 0.08], [0, 0.925, 0.01]),
    ...twice.map((side) => block('glass', [0.86, 0.88, 0.06], [side * 0.45, 1.01, 0.04])),
  ],
};

const wallShelf: Thing<GardenLook> = {
  name: 'rek aan de muur',
  x: 2.6,
  z: bounds.minZ + 0.12,
  parts: ([[1.15, [1]], [1.6, [0, 1, 2]]] as const).flatMap(([y, planted]) => [
    block('wood', [1.1, 0.05, 0.22], [0, y - 0.025, 0]),
    ...[0, 1, 2].map((i) => round('terracotta', [0.08, 0.06, 0.13], [-0.35 + i * 0.35, y + 0.025, 0.01], { sides: 8 })),
    ...planted.map((i) => bush('leaf', 0.09, [-0.35 + i * 0.35, y + 0.11, 0.01])),
  ]),
};

/** De rand van het dak steekt over de tuin; vanaf het rek kan je kop ertegenaan. */
const shedRoof: Thing<GardenLook> = {
  name: 'dak van de schuur',
  x: (bounds.minX + bounds.maxX - 2.2) / 2,
  z: bounds.minZ - 1.15,
  parts: [block('roof', [bounds.maxX - bounds.minX - 1.9, 0.14, 2.8], [0, 2.5, 0])],
};

/** De poort zit in de achterwand; alleen de klink steekt echt uit. */
const gateHandle: Thing<GardenLook> = {
  name: 'klink van de poort',
  x: bounds.maxX - 1.85,
  z: bounds.minZ + 0.05,
  parts: [block('metal', [0.05, 0.16, 0.07], [0, 0.97, 0])],
};

/**
 * Alles wat in de tuin staat. Zet hier een voorwerp bij en het is meteen solide. Hoe het eruitziet, teken je in
 * src/render/garden.ts.
 */
export const gardenThings: readonly Thing<GardenLook>[] = [
  hammock,
  ...plants,
  chair,
  standingTable,
  lantern(tableLantern.x, tableLantern.z, { name: 'lantaarn op de tafel', raise: table.top, size: tableLantern.size }),
  ...layout.lanterns.map(({ x, z }) => lantern(x, z, { shadow: [0.55, 0.55] })),
  flowerPot,
  bench,
  sandbox,
  ...bowls,
  ...fencePosts,
  sign,
  shedWindow,
  shedRoof,
  wallShelf,
  gateHandle,
];
