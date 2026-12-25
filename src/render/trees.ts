import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Weave, barkMaterial, clumpMaterial, leafMaterial, limb, scatter, sprig, standing, withShadow, type BarkName, type ClumpName, type Spot, type SprigShape } from './foliage';
import { markLoose } from './loose';
import { quality } from './quality';
import { plain } from './surface';
import { seededRandom } from './textures';

/**
 * Bomen groeien hier echt: takken zoeken het licht in de vorm van de kruin, worden dikker naar de stam toe en dragen
 * blaadjes aan het eind. Van elke soort zijn er een paar, en die komen vaker terug, steeds anders gedraaid.
 */
export type TreeKind = 'appel' | 'esdoorn' | 'linde' | 'berk' | 'spar' | 'den';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

interface Species {
  /** Midden en halve maten van de kruin, bij `size` 1. */
  middle: number;
  wide: number;
  tall: number;
  /** Hoogte waar de eerste takken beginnen. */
  fork: number;
  /** Bochtig (1) of recht (0). */
  gnarl: number;
  /** Hoe ver twijgen hangen: 0 is omhoog, 1 is naar beneden. */
  hang: number;
  sprig?: Omit<SprigShape, 'seed'>;
  sprigs: number;
  /** Een tak vol blad in één plaatje, voor het binnenste van de kruin en voor bomen verderop: hoeveel, en hoe lang in meters. */
  clump: ClumpName;
  clumps: number;
  reach: number;
  bark: BarkName;
  barkTint: string;
}

/** Straal van de stam op de grond en bij de eerste tak, zoals in de maps. */
const TRUNK = { bottom: 0.235, top: 0.165 };

const SPECIES: Record<TreeKind, Species> = {
  appel: {
    middle: 3.7, wide: 2.25, tall: 1.5, fork: 1.95, gnarl: 1, hang: 0.25,
    sprig: { leaf: 'appel', leaves: 9, twig: 0.24, leafLength: 0.095, leafWidth: 0.058, open: 1.2 }, sprigs: 1000,
    clump: 'beukentros', clumps: 230, reach: 0.72, bark: 'schors', barkTint: '#d8d2c8',
  },
  esdoorn: {
    middle: 4.5, wide: 2.5, tall: 2.25, fork: 2.15, gnarl: 0.4, hang: 0.3,
    sprig: { leaf: 'esdoorn', leaves: 8, twig: 0.26, leafLength: 0.125, leafWidth: 0.135, open: 1.3, paired: true, heel: 0.2, droop: 0.7 }, sprigs: 900,
    clump: 'esdoorntros', clumps: 300, reach: 0.82, bark: 'schors', barkTint: '#cfc8bd',
  },
  linde: {
    middle: 4.4, wide: 2.3, tall: 2.2, fork: 2.15, gnarl: 0.35, hang: 0.35,
    sprig: { leaf: 'beuk', leaves: 9, twig: 0.28, leafLength: 0.105, leafWidth: 0.068, open: 1.2 }, sprigs: 1000,
    clump: 'beukentros', clumps: 300, reach: 0.78, bark: 'schorsGlad', barkTint: '#ffffff',
  },
  berk: {
    middle: 4.9, wide: 1.75, tall: 2.7, fork: 2.2, gnarl: 0.5, hang: 0.85,
    sprig: { leaf: 'berk', leaves: 12, twig: 0.34, leafLength: 0.062, leafWidth: 0.046, open: 1.1 }, sprigs: 1000,
    clump: 'berkentros', clumps: 260, reach: 0.75, bark: 'berkenbast', barkTint: '#ffffff',
  },
  spar: {
    middle: 4.4, wide: 1.75, tall: 3.4, fork: 1, gnarl: 0, hang: 0.7,
    sprigs: 0, clump: 'sparrentak', clumps: 900, reach: 0.78, bark: 'schors', barkTint: '#a89a8c',
  },
  den: {
    middle: 5.2, wide: 2, tall: 1.9, fork: 3, gnarl: 0.8, hang: 0,
    sprigs: 0, clump: 'dennentak', clumps: 800, reach: 0.55, bark: 'schors', barkTint: '#d8a888',
  },
};

interface Bough { at: THREE.Vector3; parent: number; children: number[]; tips: number }

/** Willekeurige bulten in de kruin, van ongeveer -1 tot 1. */
const lumps = (p: THREE.Vector3, seed: number) =>
  Math.sin(p.x * 2.3 + seed) * Math.cos(p.z * 2.1 - seed * 1.7) + 0.6 * Math.sin(p.y * 3.1 + p.x * 1.7 + seed * 0.6) * Math.cos(p.z * 3.3 + seed);

/** 0 in het hart van de kruin, 1 op de rand. */
function reach({ middle, wide, tall }: Species, p: THREE.Vector3, seed: number): number {
  const y = (p.y - middle) / tall;
  // Onderaan platter dan bovenaan.
  const share = Math.hypot(p.x / wide, y < 0 ? y * 1.12 : y, p.z / wide);
  return share / (1 + 0.13 * lumps(p, seed));
}

/** Laat takken groeien naar de plekken waar licht is. Zo krijgt een boom vanzelf een natuurlijke vorm. */
function grow(species: Species, seed: number, random: () => number): Bough[] {
  const { middle, wide, tall, fork, gnarl } = species;
  const boughs: Bough[] = [];
  const add = (at: THREE.Vector3, parent: number) => {
    boughs.push({ at, parent, children: [], tips: 0 });
    boughs[parent]?.children.push(boughs.length - 1);
    return boughs.length - 1;
  };
  const lean = [(random() - 0.5) * 0.14, (random() - 0.5) * 0.14] as const;
  let last = add(new THREE.Vector3(lean[0] * 0.3, fork - 0.12, lean[1] * 0.3), -1);
  for (let i = 1; i <= 3; i++) last = add(new THREE.Vector3(lean[0] * (0.3 + i * 0.3), fork - 0.12 + i * 0.16, lean[1] * (0.3 + i * 0.3)), last);

  const light: { at: THREE.Vector3; near: number; distance: number }[] = [];
  const wanted = 420;
  for (let guard = 0; light.length < wanted && guard < wanted * 30; guard++) {
    const at = new THREE.Vector3((random() * 2 - 1) * wide * 1.2, middle + (random() * 2 - 1) * tall * 1.2, (random() * 2 - 1) * wide * 1.2);
    const share = reach(species, at, seed);
    // Meer aan de buitenkant, en met gaten ertussen waar je doorheen kijkt.
    if (share > 1 || random() > 0.25 + share * 0.75 || lumps(at.clone().multiplyScalar(2.3), seed + 4) < -0.75) continue;
    light.push({ at, near: -1, distance: Infinity });
  }
  const step = 0.17;
  let fresh = boughs.map((_, i) => i);
  const [pull, toward] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let round = 0; round < 60 && light.length && fresh.length; round++) {
    for (const spot of light) {
      for (const i of fresh) {
        const distance = boughs[i]!.at.distanceToSquared(spot.at);
        if (distance < spot.distance) Object.assign(spot, { near: i, distance });
      }
    }
    const pulls = new Map<number, THREE.Vector3>();
    for (let i = light.length - 1; i >= 0; i--) {
      const spot = light[i]!;
      if (spot.distance < 0.27 ** 2) { light.splice(i, 1); continue; }
      const sum = pulls.get(spot.near) ?? new THREE.Vector3();
      pulls.set(spot.near, sum.add(toward.copy(spot.at).sub(boughs[spot.near]!.at).normalize()));
    }
    fresh = [];
    for (const [i, sum] of pulls) {
      const { at, parent, children } = boughs[i]!;
      if (children.length > 3) continue;
      pull.copy(sum).normalize();
      if (parent >= 0) pull.addScaledVector(toward.copy(at).sub(boughs[parent]!.at).normalize(), 0.7 - 0.35 * gnarl);
      pull.add(toward.set(random() - 0.5, random() - 0.4, random() - 0.5).multiplyScalar(0.35 + 0.6 * gnarl)).normalize();
      fresh.push(add(at.clone().addScaledVector(pull, step), i));
    }
  }
  for (let i = boughs.length - 1; i >= 0; i--) {
    const bough = boughs[i]!;
    bough.tips = Math.max(1, bough.children.reduce((sum, child) => sum + boughs[child]!.tips, 0));
  }
  return boughs;
}

/** De stam: met wortels die uitlopen in de grond, tot helemaal boven in de kruin. */
function trunkShape(line: readonly THREE.Vector3[], radii: readonly number[], material: THREE.Material, seed: number): THREE.BufferGeometry {
  const [fork] = line as [THREE.Vector3];
  const steps = 9;
  const path = Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) ** 1.6;
    return new THREE.Vector3(fork.x * t, lerp(-0.08, fork.y, t), fork.z * t);
  });
  return limb([...path, ...line], (i, angle) => {
    if (i >= steps + 2) return radii[i - steps]!;
    const y = i < steps ? path[i]!.y : fork.y;
    const root = Math.exp(-Math.max(0, y) / 0.13);
    const ridges = 0.5 + 0.5 * Math.sin(angle * 5 + seed + Math.sin(angle * 2 + seed) * 1.3);
    const bumps = 1 + (0.035 * Math.sin(angle * 3 + y * 2.1 + seed) + 0.02 * Math.sin(angle * 7 - y * 5 + seed)) * (1 - y / fork.y);
    return lerp(TRUNK.bottom - 0.012, radii[0]!, clamp(y / fork.y, 0, 1) ** 0.8) * bumps + root * (0.018 + 0.075 * ridges);
  }, quality().detail > 0.5 ? 18 : 10, material);
}

/** Een tak: de dikke zijn vloeiend gebogen en rond, de dunne grof. */
function branch(line: readonly THREE.Vector3[], radii: readonly number[], material: THREE.Material): THREE.BufferGeometry {
  const [thick] = radii as [number];
  if (thick < 0.022 || line.length < 3) return limb(line, (i) => radii[i]!, 3, material);
  const curve = new THREE.CatmullRomCurve3([...line]);
  const steps = (line.length - 1) * 2;
  const at = (i: number) => {
    const spot = i / 2;
    const low = Math.floor(spot);
    return lerp(radii[low]!, radii[Math.min(radii.length - 1, low + 1)]!, spot - low);
  };
  return limb(Array.from({ length: steps + 1 }, (_, i) => curve.getPoint(i / steps)), at, thick > 0.05 ? 9 : 6, material);
}

interface Grown {
  species: Species;
  /** De stam, en de takken los daarvan. */
  trunk: THREE.BufferGeometry;
  wood: THREE.BufferGeometry;
  /** Stam en grote takken voor in de verte. */
  far: THREE.BufferGeometry;
  /** Geeft een plek voor een twijgje: `index` telt rond over alle dunne takken. */
  twigAt(index: number, spread: number, random: () => number): Spot;
  /** Dunne takken waar een appel aan kan hangen. */
  fruit: THREE.Vector3[];
}
const grown = new Map<string, Grown>();

/** Verschil in kleur tussen twijgjes: geler, blauwer, lichter en donkerder. */
function shade(light: number, random: () => number): THREE.Color {
  const warm = (random() - 0.45) * 0.2;
  return new THREE.Color(light * (1 + warm), light * (1 + warm * 0.35), light * (1 - warm));
}

/** Stam, takken en plekken voor blad. Twee keer dezelfde boom vragen kost niets. */
function growTree(kind: TreeKind, variant: number): Grown {
  const key = `${kind} ${variant}`;
  let result = grown.get(key);
  if (!result) {
    result = kind === 'spar' ? growSpruce(variant) : growBroad(kind, variant);
    grown.set(key, result);
  }
  return result;
}

function growBroad(kind: TreeKind, variant: number): Grown {
  const species = SPECIES[kind];
  const seed = variant * 37 + kind.length * 11 + 3;
  const bark = barkMaterial(species.bark, species.barkTint);
  const boughs = grow(species, seed, seededRandom(seed * 101 + 7));

  // Een tak is zo dik als alle twijgen die eraan hangen samen nodig hebben.
  const thin = 0.0055;
  const power = Math.log(boughs[0]!.tips) / Math.log(TRUNK.top / thin);
  const radius = (bough: Bough) => thin * bough.tips ** (1 / power);
  const wood: THREE.BufferGeometry[] = [];
  const far: THREE.BufferGeometry[] = [];
  let trunk = new THREE.BufferGeometry();
  const starts = [0];
  while (starts.length) {
    const path: number[] = [];
    let at = starts.pop()!;
    const { parent } = boughs[at]!;
    if (parent >= 0) path.push(parent);
    for (;;) {
      path.push(at);
      const { children } = boughs[at]!;
      if (!children.length) break;
      const [thickest, ...others] = [...children].sort((a, b) => boughs[b]!.tips - boughs[a]!.tips);
      starts.push(...others);
      at = thickest!;
    }
    // Een zijtak begint binnen in de tak waar hij aan vastzit, niet dikker dan hij zelf is.
    const radii = path.map((i, n) => radius(boughs[parent >= 0 && n === 0 ? path[1]! : i]!) * (n === path.length - 1 ? 0.5 : 1));
    if (quality().detail < 0.5 && radii[0]! < 0.012) continue;
    // Van dik naar dun gaat geleidelijk, ook waar een grote tak eraf gaat.
    for (let i = 1; i < radii.length - 1; i++) radii[i] = Math.max(radii[i]!, radii[i - 1]! * 0.88);
    if (parent >= 0) radii[0]! *= 0.9;
    const line = path.map((i) => boughs[i]!.at);
    if (parent < 0) {
      trunk = trunkShape(line, radii, bark, seed);
      far.push(limb([new THREE.Vector3(0, -0.05, 0), ...line.filter((_, i) => i % 3 === 0 && radii[i]! > 0.022)], (i) => (i ? radii[(i - 1) * 3]! : TRUNK.bottom), 5, bark));
    } else {
      wood.push(branch(line, radii, bark));
      // In de verte telt alleen het dikke stuk, anders steken er kale takken uit de kruin.
      const visible = line.filter((_, i) => i % 3 === 0 && radii[i]! > 0.022);
      if (visible.length > 1) far.push(limb(visible, (i) => radii[i * 3]!, 3, bark));
    }
  }

  const thinnest = boughs.filter(({ tips, parent }) => tips <= 3 && parent >= 0);
  const heart = new THREE.Vector3(0, species.middle - species.tall * 0.35, 0);
  const light = (at: THREE.Vector3) => lerp(0.6, 1.08, smoothstep(reach(species, at, seed), 0.35, 1))
    * lerp(0.82, 1.08, clamp((at.y - species.middle) / species.tall * 0.5 + 0.5, 0, 1));
  return {
    species, trunk, wood: mergeGeometries(wood), far: mergeGeometries(far),
    twigAt: (index, spread, random) => {
      const bough = thinnest[index % thinnest.length]!;
      const before = boughs[bough.parent]!.at;
      const at = bough.at.clone().lerp(before, random());
      const grow = bough.at.clone().sub(before).normalize().multiplyScalar(0.6)
        .addScaledVector(at.clone().sub(heart).normalize(), 0.7)
        .add(new THREE.Vector3(random() - 0.5, random() - 0.35 - species.hang * 1.5, random() - 0.5).multiplyScalar(spread)).normalize();
      return { at, grow, spin: random() * 6.28, size: 0.8 + random() * 0.45, tint: shade(light(at) * (0.9 + random() * 0.2), random) };
    },
    fruit: thinnest.filter(({ at }) => at.y < species.middle + 0.25 && reach(species, at, seed) > 0.62).map(({ at }) => at),
  };
}

/** Een spar heeft één rechte stam met kransen van takken die naar beneden hangen. */
function growSpruce(variant: number): Grown {
  const species = SPECIES.spar;
  const { middle, tall, wide, fork } = species;
  const random = seededRandom(variant * 53 + 19);
  const bark = barkMaterial(species.bark, species.barkTint);
  const top = middle + tall;
  const line = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(0, lerp(fork, top - 0.15, i / 7), 0));
  const radii = line.map((_, i) => lerp(0.15, 0.012, i / 7));
  const boughs: { from: THREE.Vector3; way: THREE.Vector3; length: number }[] = [];
  const wood: THREE.BufferGeometry[] = [];
  let angle = random() * 6;
  for (let y = fork; y < top - 0.25; y += 0.2 + 0.14 * random()) {
    const share = (y - fork) / (top - fork);
    for (let i = 0; i < 4; i++) {
      angle += 1.57 + (random() - 0.5) * 0.7;
      const length = wide * Math.min(1, 0.7 + share * 4) * (1 - share) ** 0.85 * (0.8 + random() * 0.35) + 0.1;
      const way = new THREE.Vector3(Math.sin(angle), lerp(-0.34, 0.55, share), Math.cos(angle)).normalize();
      const from = new THREE.Vector3(0, y, 0);
      boughs.push({ from, way, length });
      wood.push(limb([from, from.clone().addScaledVector(way, length * 0.8)], (n) => (n ? 0.004 : 0.008 + length * 0.012), 3, bark));
    }
    angle += 0.5;
  }
  const weight = boughs.reduce((sum, { length }) => sum + length + 0.3, 0);
  return {
    species, trunk: trunkShape(line, radii, bark, variant), wood: mergeGeometries(wood),
    far: limb([new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, top - 0.3, 0)], (i) => (i ? 0.02 : TRUNK.bottom), 5, bark),
    twigAt: (index, spread, next) => {
      // De top groeit recht omhoog.
      if (index % 40 === 0) return { at: new THREE.Vector3(0, top - 0.55 * next(), 0), grow: new THREE.Vector3(next() - 0.5, 3, next() - 0.5).normalize(), spin: next() * 6.28, size: 0.55 + 0.3 * next(), tint: shade(1, next) };
      // Lange takken krijgen meer twijgen, elke tak van binnen naar buiten.
      let left = ((index * 0.618034) % 1) * weight;
      const bough = boughs.find(({ length }) => (left -= length + 0.3) < 0) ?? boughs[0]!;
      const out = 0.15 + 0.85 * Math.sqrt(next());
      const at = bough.from.clone().addScaledVector(bough.way, bough.length * out);
      const side = new THREE.Vector3(bough.way.z, 0, -bough.way.x).multiplyScalar((next() - 0.5) * 1.7 * spread * (1.15 - out * 0.6));
      const grow = bough.way.clone().add(side).add(new THREE.Vector3(0, -0.22 * next(), 0)).normalize();
      const face = new THREE.Vector3(next() - 0.5, 2.2, next() - 0.5);
      return { at, grow, face, size: (0.75 + next() * 0.5) * lerp(1, 0.6, at.y / top), tint: shade(lerp(0.4, 1.05, out) * lerp(0.85, 1.05, at.y / top) * (0.9 + next() * 0.2), next) };
    },
    fruit: [],
  };
}

/** Naaldbomen hebben smalle takken. */
const NARROW: readonly ClumpName[] = ['sparrentak', 'dennentak'];

const bunches = new Map<string, THREE.BufferGeometry>();
/** Een gebogen velletje met een tak vol blad erop, naar +y en met de bovenkant naar +z. */
function bunch(name: ClumpName, length: number): THREE.BufferGeometry {
  const key = `${name} ${length}`;
  let geometry = bunches.get(key);
  if (!geometry) {
    const isRich = quality().detail > 0.5;
    geometry = new Weave().clump(name, {
      at: new THREE.Vector3(), along: UP, up: new THREE.Vector3(0, 0, 1), length, width: NARROW.includes(name) ? length / 2 : length,
      rows: isRich ? 3 : 1, fold: isRich ? 0.45 : 0, droop: 0.8, outward: new THREE.Vector3(0, 0.5, 0), loose: length * 0.02,
    }).build();
    bunches.set(key, geometry);
  }
  return geometry;
}

let appleShape: THREE.BufferGeometry | null = null;
/** Een appel met een kuiltje boven en onder, een steel, en een blos aan de zonkant. Hij hangt met zijn steel op nul. */
function apple(): THREE.BufferGeometry {
  if (appleShape) return appleShape;
  const r = 0.05;
  const outline = Array.from({ length: 11 }, (_, i) => {
    const t = (i / 10) * Math.PI;
    const wide = Math.sin(t) * (1 + 0.08 * Math.cos(t)) + 0.001;
    // Boven een diep kuiltje, onder een klein kuiltje.
    const dip = 0.42 * Math.exp(-((t / 0.42) ** 2)) - 0.2 * Math.exp(-(((Math.PI - t) / 0.3) ** 2));
    return new THREE.Vector2(wide * r, (Math.cos(t) * 0.92 - dip) * r);
  }).reverse();
  const body = new THREE.LatheGeometry(outline, quality().detail > 0.5 ? 14 : 8).toNonIndexed();
  const stalk = new THREE.CylinderGeometry(0.0022, 0.0016, 0.034, 4, 1, true).translate(0, r * 0.62, 0).toNonIndexed();
  const [yellow, green, red, dark, brown, mixed] = ['#d9b64a', '#a9b046', '#b3261c', '#7d1216', '#4a3722', '#000000'].map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color];
  const paint = (shape: THREE.BufferGeometry, color: (x: number, y: number, z: number) => THREE.Color) => {
    const { position } = shape.attributes;
    const colors: number[] = [];
    for (let i = 0; i < position!.count; i++) color(position!.getX(i) / r, position!.getY(i) / r, position!.getZ(i) / r).toArray(colors, i * 3);
    shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return shape;
  };
  appleShape = mergeGeometries([
    paint(body, (x, y, z) => {
      const angle = Math.atan2(x, z);
      const streak = 0.12 * Math.sin(angle * 23) + 0.1 * Math.sin(angle * 9 + 2);
      const blush = smoothstep(0.55 * Math.sin(angle) + 0.25 * y + streak + 0.35, -0.25, 0.75);
      mixed.copy(yellow).lerp(green, smoothstep(Math.abs(y), 0.35, 0.9));
      return mixed.lerp(red, blush).lerp(dark, blush * smoothstep(streak, 0.05, 0.2) * 0.5).lerp(brown, smoothstep(Math.hypot(x, z), 0.2, 0.02) * 0.7);
    }),
    paint(stalk, () => brown),
  ]).translate(0, -r * 1.25, 0);
  return appleShape;
}
const appleSkin = () => plain('#ffffff', 0.3, 0, { vertexColors: true, patches: 0 });
/** Losse appels, bijvoorbeeld in het gras of op tafel. Hier is `at` het midden van de appel, en bij `size` 1 is hij 5 cm in straal. */
export const apples = (spots: readonly Spot[]): THREE.InstancedMesh =>
  scatter(apple(), appleSkin(), spots.map((spot) => ({ ...spot, at: spot.at.clone().addScaledVector(spot.grow ?? UP, 0.0625 * (spot.size ?? 1)) })), false);

export interface TreeOptions {
  kind: TreeKind;
  /** Bepaalt welke boom van deze soort het is en hoe hij gedraaid staat. */
  seed?: number;
  /** Zoals `size` in de map: bij 1 is de stam op de grond 24 cm in straal en begint de kruin op ruim 2 meter. */
  size?: number;
  /** Aantal vruchten, alleen voor een appelboom. */
  fruit?: number;
  /** Hoeveel blad er groeit, van 0 tot 1. Met minder zijn de twijgen groter, dus de kruin blijft dicht. */
  leaves?: number;
}

/**
 * Een boom van dichtbij, met de voet op de grond. De stam past in de botsvorm uit de map; takken en blad hangen hoger
 * dan je kunt springen. Zet hem met `position` op zijn plek.
 */
export function tree({ kind, seed = 0, size = 1, fruit = 48, leaves = 1 }: TreeOptions): THREE.Group {
  const { species, trunk, wood, twigAt, fruit: hooks } = growTree(kind, seed % 2);
  const detail = quality().detail * leaves;
  const bark = barkMaterial(species.bark, species.barkTint);
  const random = seededRandom(seed * 311 + 29);
  const root = new THREE.Group();
  root.name = 'boom';
  root.add(withShadow(new THREE.Mesh(trunk, bark)), markLoose(withShadow(new THREE.Mesh(wood, bark)), 'leaves'));
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, spots: readonly Spot[], casts = true) => root.add(markLoose(scatter(geometry, material, spots, casts), 'leaves'));

  if (species.sprig) {
    // Met minder twijgjes zijn ze groter, dan blijft de kruin even dicht.
    const larger = detail ** -0.3;
    const count = Math.round((species.sprigs * detail) / 2);
    for (const half of [0, 1]) {
      add(sprig({ ...species.sprig, seed: half + 1 }), leafMaterial(), Array.from({ length: count }, (_, i) => {
        const spot = twigAt(i * 2 + half, 1, random);
        spot.size! *= larger;
        return spot;
      }));
    }
  }
  // Takken in één plaatje vullen de kruin van binnen. Die zie je alleen tussen de rest door. Bij een loofboom geeft maar
  // een klein deel schaduw, anders vallen er geen zonnevlekken op het gras.
  const inner = Array.from({ length: Math.round(species.clumps * detail ** 0.6) }, (_, i) => {
    const spot = twigAt(i * 3 + 1, 1.3, random);
    spot.at.addScaledVector(spot.grow!, (species.sprig ? -0.62 : -0.35) * species.reach);
    return spot;
  });
  const casting = Math.round(inner.length * (species.sprig ? 0.12 : 1));
  add(bunch(species.clump, species.reach), clumpMaterial(), inner.slice(0, casting));
  if (casting < inner.length) add(bunch(species.clump, species.reach), clumpMaterial(), inner.slice(casting), false);
  if (kind === 'appel' && hooks.length) {
    add(apple(), appleSkin(), Array.from({ length: fruit }, (_, i): Spot => ({
      // Aan de buitenkant en onder het blad, daar zie je ze hangen.
      at: hooks[Math.floor((i * 0.618034 % 1) * hooks.length)]!.clone().multiply(new THREE.Vector3(1.06, 1, 1.06)).add(new THREE.Vector3((random() - 0.5) * 0.16, -0.08 - random() * 0.09, (random() - 0.5) * 0.16)),
      grow: new THREE.Vector3((random() - 0.5) * 0.7, 1, (random() - 0.5) * 0.7).normalize(),
      spin: random() * 6.28, size: 0.85 + random() * 0.35, tint: new THREE.Color().setScalar(0.85 + random() * 0.2),
    })), false);
  }
  root.scale.setScalar(size);
  root.rotation.y = seed * 2.4;
  return root;
}

export interface FarTree { kind: TreeKind; x: number; z: number; y?: number; size?: number }

const GREY = new THREE.Color(0.9, 0.9, 0.9);
const SHADED = new THREE.Color(0.6, 0.7, 0.68);
const farShapes = new Map<string, THREE.BufferGeometry>();
/** Een hele kruin van `cards` takken als één vorm. */
function farCrown(kind: TreeKind, variant: number, cards: number): THREE.BufferGeometry {
  const key = `${kind} ${variant} ${cards}`;
  let geometry = farShapes.get(key);
  if (!geometry) {
    const { species: { clump, reach, middle, tall }, twigAt } = growTree(kind, variant);
    const random = seededRandom(variant * 71 + cards);
    const weave = new Weave();
    // Minder takken zijn ook grotere takken, dan blijft de kruin even vol.
    const size = reach * (200 / cards) ** 0.4;
    const [turn, face] = [new THREE.Quaternion(), new THREE.Vector3()];
    for (let i = 0; i < cards; i++) {
      const spot = twigAt(i * 7 + (i >> 3), 1.1, random);
      standing(spot, turn);
      const length = size * spot.size!;
      weave.clump(clump, {
        // Een groot takje begint verder naar binnen, anders groeit de kruin uit zijn vorm.
        at: spot.at.addScaledVector(spot.grow!, -0.55 * length), along: spot.grow!, up: face.set(0, 0, 1).applyQuaternion(turn),
        length, width: NARROW.includes(clump) ? length / 2 : length, fold: 0.4, droop: 0.5, // Een grote tak vangt als geheel zon, terwijl echte blaadjes elkaar ook schaduw geven.
        tint: spot.tint!.lerp(GREY, 0.5).multiply(NARROW.includes(clump) ? GREY : SHADED), outward: spot.at.clone().setY(spot.at.y - middle + tall * 0.4).normalize().multiplyScalar(0.8), loose: length * 0.02,
      });
    }
    geometry = weave.build();
    farShapes.set(key, geometry);
  }
  return geometry;
}

/**
 * Bomen verderop: buiten de tuin of in een bos. Alle bomen van een soort zijn samen twee tekenopdrachten.
 * `cards` is het aantal takken per boom: 130 voor een bos, 300 voor een boom vlak achter de schutting.
 */
export function farTrees(spots: readonly FarTree[], cards = 130, casts = true): THREE.Group {
  const root = new THREE.Group();
  root.name = 'bomen verderop';
  const bins = new Map<string, FarTree[]>();
  spots.forEach((spot, i) => {
    const key = `${spot.kind} ${i % 2}`;
    bins.set(key, [...(bins.get(key) ?? []), spot]);
  });
  for (const [key, group] of bins) {
    const { kind } = group[0]!;
    const variant = Number(key.slice(-1));
    const { species: { bark, barkTint, clump }, far } = growTree(kind, variant);
    const places = group.map(({ x, y = 0, z, size = 1 }): Spot => ({
      at: new THREE.Vector3(x, y, z), size, spin: x * 3.7 + z * 2.3, tint: new THREE.Color().setScalar(0.86 + 0.24 * Math.abs(Math.sin(x * 5.1 + z * 3.3))),
    }));
    root.add(scatter(far, barkMaterial(bark, barkTint), places, casts));
    root.add(markLoose(scatter(farCrown(kind, variant, Math.round(cards * lerp(0.4, 1, quality().detail) * (NARROW.includes(clump) ? 2.2 : 1))), clumpMaterial(), places, casts), 'leaves'));
  }
  return root;
}
