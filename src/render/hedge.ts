import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Weave, barkMaterial, clumpMaterial, coreMaterial, earthMaterial, leafMaterial, limb, scatter, sprayMaterial, sprig, withShadow, type ClumpName, type Spot, type SprayName, type SprigShape } from './foliage';
import { inMetres } from './metric';
import { quality } from './quality';
import { merge } from './shapes';
import { seededRandom } from './textures';

/** Alles wat het uiterlijk van de wilde heg bepaalt. Maten in meters. */
export interface HedgeStyle {
  /** Gemiddelde hoogte van het blad, en hoeveel de bovenkant op en neer gaat. */
  height: number;
  unevenness: number;
  /** Hoe diep de kuilen tussen de struiken zijn. */
  bulge: number;
  /** Hoogte waarop het blad begint. Daaronder zie je de stammetjes. */
  clearance: number;
  /** Aantal takken dat boven de heg uitsteekt. */
  shoots: number;
  /** Aantal bloemen, en hun kleuren. */
  blossoms: number;
  blossomColors: readonly string[];
  /** Bladkleuren van donker naar licht. */
  greens: readonly string[];
  /** Deel van het blad dat er staat, standaard 1. Minder blad is groter blad, dus de heg blijft dicht. */
  fullness?: number;
}

export const WILD_HEDGE: HedgeStyle = {
  height: 1.4,
  unevenness: 0.34,
  bulge: 0.26,
  clearance: 0.3,
  shoots: 52,
  blossoms: 250,
  blossomColors: ['#fff6f2', '#ffe3e6', '#f7b9c8', '#fffaf0'],
  greens: ['#4a5c38', '#5f7544', '#7d8f54', '#a3ad68'],
};

/** Zo ver steekt blad hooguit voor de heg uit. */
const OVERHANG = 0.05;
const BACK = 1;
/** Donkere achterwand onder het blad, achter de stammetjes. */
const UNDER_DEPTH = 0.62;
/** De kleur die het blad in de plaat al heeft. `greens` telt als verschil daarmee. */
const LEAF_GREEN = new THREE.Color('#7d8f54');

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

/** In een wilde heg groeien verschillende struiken door elkaar. */
const WILD_SPRIGS: readonly Omit<SprigShape, 'seed'>[] = [
  { leaf: 'liguster', leaves: 11, twig: 0.15, leafLength: 0.056, leafWidth: 0.027, paired: true, open: 1.1, soft: 0.3 },
  { leaf: 'roos', leaves: 9, twig: 0.13, leafLength: 0.05, leafWidth: 0.034, open: 1.25, soft: 0.3 },
  { leaf: 'beuk', leaves: 8, twig: 0.15, leafLength: 0.068, leafWidth: 0.044, open: 1.2, soft: 0.3 },
];

/** Vloeiende willekeur van 0 tot 1. Eén cel is één meter. */
function createNoise(random: () => number): (x: number, y: number) => number {
  const size = 32;
  const grid = Array.from({ length: size * size }, random);
  const at = (x: number, y: number) => grid[THREE.MathUtils.euclideanModulo(y, size) * size + THREE.MathUtils.euclideanModulo(x, size)]!;
  return (x, y) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [tx, ty] = [smoothstep(x - x0, 0, 1), smoothstep(y - y0, 0, 1)];
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), tx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
  };
}

/** Losse driehoeken, met een uv in meters. */
function sheet(points: THREE.Vector3[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  geometry.computeVertexNormals();
  return inMetres(geometry);
}

let blossom: THREE.BufferGeometry | null = null;
/** Een open bloem met vijf blaadjes, die naar +y kijkt. */
const blossomShape = () => (blossom ??= new Weave().disc('wilderoos', { at: new THREE.Vector3(), up: UP, radius: 0.024, cup: 0.35, loose: 0.003 }).build());

const cards = new Map<string, THREE.BufferGeometry>();
/** Eén gebogen velletje met een tak of takje erop, naar +y en met de bovenkant naar +z. Van één meter groot. */
function card(name: ClumpName | SprayName, isClump: boolean): THREE.BufferGeometry {
  let geometry = cards.get(name);
  if (!geometry) {
    const isRich = quality().detail > 0.5;
    const shape = { at: new THREE.Vector3(), along: UP, up: new THREE.Vector3(0, 0, 1), length: 1, width: 1, rows: isRich ? 2 : 1, fold: isRich ? 0.35 : 0, droop: 0.5, outward: new THREE.Vector3(0, 0.1, 0.3), loose: 0.015 };
    geometry = (isClump ? new Weave().clump(name as ClumpName, shape) : new Weave().card(name as SprayName, shape)).build();
    cards.set(name, geometry);
  }
  return geometry;
}

/** De wilde heg langs de voorkant van de tuin. `z` is de voorkant; de heg groeit van de tuin af. Blad is een InstancedMesh, de rest is vast. */
export function buildHedge(minX: number, maxX: number, z: number, style = WILD_HEDGE): THREE.Group {
  const root = new THREE.Group();
  root.position.z = z;
  const random = seededRandom(4127);
  const between = (from: number, to: number) => lerp(from, to, random());
  const noise = createNoise(random);
  // Met minder blad zijn de blaadjes groter, dan blijft de heg even dicht.
  const spread = (quality().detail * (style.fullness ?? 1)) ** -0.5;

  /** Bovenkant en onderkant van het blad, en hoe ver de struik op die plek naar achteren ligt. */
  const top = (x: number) => style.height + ((noise(x * 0.8, 3.5) - 0.5) * 1.5 + (noise(x * 2.3, 9.5) - 0.5) * 0.7) * style.unevenness;
  const bottom = (x: number) => Math.max(0.03, style.clearance * (0.65 + noise(x * 1.7, 15.5) * 0.75));
  const depth = (x: number, y: number) => {
    const share = clamp((y - bottom(x)) / (top(x) - bottom(x)), 0, 1);
    const hollow = noise(x * 1.35 + 40, y * 1.7) * 0.7 + noise(x * 3.1, y * 3.4 + 20) * 0.3;
    const rounding = 0.2 * smoothstep(share, 0.72, 1) + 0.1 * (1 - smoothstep(share, 0, 0.3));
    return 0.02 + style.bulge * smoothstep(hollow, 0.25, 0.8) + rounding;
  };

  const greens = style.greens.map((color) => {
    const { r, g, b } = new THREE.Color(color);
    return new THREE.Color(r / LEAF_GREEN.r, g / LEAF_GREEN.g, b / LEAF_GREEN.b);
  });
  /** Kleur uit de reeks: 0 is het donkerste blad, 1 het lichtste. */
  const green = (light: number) => {
    const spot = clamp(light, 0, 0.999) * (greens.length - 1);
    const index = Math.floor(spot);
    return greens[index]!.clone().lerp(greens[index + 1]!, spot - index).lerp(WHITE, 0.35);
  };
  /** Welke struik er op deze plek groeit. */
  const kind = (x: number, y: number) => {
    const spot = noise(x * 0.42 + 23, y * 0.5 + 7) + between(-0.09, 0.09);
    return spot < 0.42 ? 0 : spot < 0.6 ? 1 : 2;
  };
  const leaves: Spot[][] = WILD_SPRIGS.map(() => []);

  addCore();
  addFront();
  addTop();
  addStems();
  addBlossoms();
  addSoil();
  WILD_SPRIGS.forEach((shape, i) => {
    for (const half of [0, 1]) {
      const spots = leaves[i]!.filter((_, n) => n % 2 === half);
      if (spots.length) root.add(scatter(sprig({ ...shape, seed: half + 1 }), leafMaterial(), spots, false));
    }
  });
  return root;

  /** Dichte, donkere kern. Daardoor kijk je nergens door de heg heen. */
  function addCore(): void {
    const columns = Math.ceil((maxX - minX) * 6);
    const rows = 7;
    const profile = (x: number) => {
      const [low, high] = [bottom(x), top(x) - 0.09];
      const line: [y: number, z: number][] = [[-0.03, UNDER_DEPTH], [low + 0.12, UNDER_DEPTH]];
      for (let r = 0; r <= rows; r++) {
        const y = lerp(low + 0.04, high, r / rows);
        line.push([y, depth(x, y) + 0.15]);
      }
      line.push([high, 0.7], [high - 0.12, BACK], [-0.03, BACK]);
      return line.map(([y, zz]) => new THREE.Vector3(x, y, zz));
    };
    const points: THREE.Vector3[] = [];
    let left = profile(minX);
    for (let c = 1; c <= columns; c++) {
      const right = profile(lerp(minX, maxX, c / columns));
      for (let r = 0; r < left.length - 1; r++) points.push(left[r]!, left[r + 1]!, right[r]!, right[r]!, left[r + 1]!, right[r + 1]!);
      left = right;
    }
    // Zijkanten, anders kijk je in de hoeken onder het blad door naar buiten.
    for (const [x, inward] of [[minX, 1], [maxX, -1]] as const) {
      const high = top(x) - 0.25;
      const [a, b, c, d] = [[-0.03, 0.02], [high, 0.02], [-0.03, BACK], [high, BACK]].map(([y, zz]) => new THREE.Vector3(x, y, zz)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      points.push(...(inward > 0 ? [a, c, b, b, c, d] : [a, b, c, c, b, d]));
    }
    root.add(withShadow(new THREE.Mesh(sheet(points), coreMaterial())));
  }

  function addFront(): void {
    // Takken vol blad vlak voor de kern: daar kijk je tussen het voorste blad door tegenaan.
    const inner: Spot[] = [];
    const wide = 0.165 * spread;
    for (let x = minX + 0.05; x < maxX; x += wide) {
      const [low, high] = [bottom(x), top(x)];
      for (let y = low - 0.05; y < high - 0.1; y += wide) {
        const [px, py] = [clamp(x + between(-0.08, 0.08), minX + 0.1, maxX - 0.1), y + between(-0.07, 0.07)];
        const open = 1 - clamp((depth(px, py) - 0.02) / (style.bulge + 0.12), 0, 1);
        inner.push({
          at: new THREE.Vector3(px, py, depth(px, py) + 0.14),
          grow: new THREE.Vector3(between(-0.8, 0.8), between(0.2, 1), -0.45).normalize(),
          face: new THREE.Vector3(between(-0.4, 0.4), between(0, 0.6), -1), size: between(0.32, 0.46) * spread ** 0.6,
          tint: green(0.3 + 0.3 * open).multiplyScalar(lerp(0.5, 0.82, open)),
        });
      }
    }
    root.add(scatter(card('beukentros', true), clumpMaterial(), inner, false));

    const step = 0.092 * spread;
    for (let x = minX + 0.05; x < maxX - 0.05; x += step) {
      const [low, high] = [bottom(x), top(x)];
      for (let y = low; y < high; y += step) {
        const px = clamp(x + between(-0.07, 0.07), minX + 0.05, maxX - 0.05);
        const py = y + between(-0.06, 0.06);
        const back = depth(px, py);
        const layer = random() * 0.09;
        // Blad in een kuil of laag bij de grond vangt weinig licht.
        const open = 1 - clamp((back - 0.02) / (style.bulge + 0.12), 0, 1);
        const share = (py - low) / (high - low);
        const patch = noise(px * 0.55 + 70, py * 0.6 + 50);
        const light = 0.42 * open + 0.3 * share + 0.4 * (patch - 0.4) + between(-0.18, 0.18) - layer * 1.5;
        const size = between(0.75, 1.3) * spread ** 0.5;
        leaves[kind(px, py)]!.push({
          at: new THREE.Vector3(px, py, Math.max(0.13 * size - OVERHANG, back + layer + 0.05)),
          grow: new THREE.Vector3(between(-0.7, 0.7), between(-0.1, 1), -0.75).normalize(),
          spin: random() * 6.28, size,
          tint: green(light).multiplyScalar(lerp(0.6, 1.2, clamp(open * 0.65 + share * 0.45, 0, 1))),
        });
      }
    }
  }

  function addTop(): void {
    const inner: Spot[] = [];
    for (let x = minX + 0.1; x < maxX - 0.05; x += 0.2 * spread) {
      for (let zz = 0.25; zz < BACK; zz += 0.2) {
        inner.push({
          at: new THREE.Vector3(x, top(x) - 0.2 - 0.12 * smoothstep(zz, 0.7, 1), zz), grow: new THREE.Vector3(between(-0.8, 0.8), 0.8, between(-0.9, 0.6)).normalize(),
          spin: random() * 6.28, size: between(0.32, 0.44), tint: green(0.6 + between(-0.2, 0.2)).multiplyScalar(0.8),
        });
      }
      const zz = between(0.2, 0.5);
      leaves[kind(x, top(x))]!.push({
        at: new THREE.Vector3(x, top(x) - 0.08, zz), grow: new THREE.Vector3(between(-0.5, 0.5), 1, between(-0.8, 0.2)).normalize(),
        spin: random() * 6.28, size: between(0.9, 1.4), tint: green(0.6 + between(-0.2, 0.35)),
      });
    }
    // Tussen de stammen door zie je schemerig blad en geen gladde wand.
    for (let x = minX + 0.08; x < maxX - 0.05; x += 0.15 * spread) {
      for (const y of [0.1, 0.3]) {
        inner.push({
          at: new THREE.Vector3(x + between(-0.06, 0.06), y + between(-0.08, 0.08), UNDER_DEPTH - between(0.05, 0.12)), grow: new THREE.Vector3(between(-1, 1), between(-0.5, 0.9), -0.15).normalize(),
          face: new THREE.Vector3(between(-0.4, 0.4), between(0, 0.5), -1).normalize(), size: between(0.3, 0.42), tint: green(0.1 + between(-0.1, 0.2)).multiplyScalar(between(0.5, 0.75)),
        });
      }
    }
    root.add(scatter(card('beukentros', true), clumpMaterial(), inner));
    // Lange loten van dit jaar steken boven de rest uit, met jong en licht blad.
    const shoots = Array.from({ length: style.shoots }, (_, i): Spot => {
      const x = lerp(minX + 0.2, maxX - 0.2, (i + between(0.1, 0.9)) / style.shoots);
      return {
        at: new THREE.Vector3(x, top(x) - 0.12, between(0.15, 0.55)), grow: new THREE.Vector3(between(-0.35, 0.35), 1, between(-0.4, 0.15)).normalize(),
        spin: random() * 6.28, size: between(0.65, 1.15), tint: green(0.9).multiplyScalar(1.12),
      };
    });
    root.add(scatter(sprig({ leaf: 'liguster', leaves: 19, twig: 0.36, leafLength: 0.05, leafWidth: 0.023, open: 0.95, paired: true, soft: 0.2, seed: 5 }), leafMaterial(), shoots));
  }

  /** Kale aarde die rafelig in het gras overgaat, met dood blad en wat gras erop. */
  function addSoil(): void {
    const points: THREE.Vector3[] = [];
    const columns = Math.ceil((maxX - minX) * 8);
    const edge = (c: number) => {
      const x = lerp(minX, maxX, c / columns);
      return new THREE.Vector3(x, 0.012, -0.02 - 0.2 * noise(x * 2.7, 60) * noise(x * 0.9, 64));
    };
    const back = (point: THREE.Vector3) => new THREE.Vector3(point.x, 0.012, UNDER_DEPTH + 0.1);
    for (let c = 0; c < columns; c++) {
      const [left, right] = [edge(c), edge(c + 1)];
      points.push(left, back(left), right, right, back(left), back(right));
    }
    root.add(withShadow(new THREE.Mesh(sheet(points), earthMaterial()), false));

    const flat = (count: number, low: number, high: number, spot: (at: THREE.Vector3) => Spot) =>
      Array.from({ length: count }, () => spot(new THREE.Vector3(between(minX + 0.1, maxX - 0.1), between(0.014, 0.02), lerp(low, high, random() ** 0.8))));
    const long = maxX - minX;
    root.add(scatter(card('strooisel', false), sprayMaterial(), flat(Math.round(long * 5), -0.1, 0.45, (at) => ({
      at, grow: new THREE.Vector3(between(-1, 1), 0.02, between(-1, 1)).normalize(), face: UP, size: between(0.16, 0.26), tint: new THREE.Color(1, 1, 1).multiplyScalar(between(0.6, 1)),
    })), false));
    root.add(scatter(card('graspol', false), sprayMaterial(), flat(Math.round(long * 6), -0.16, 0.2, (at) => ({
      at: at.setY(0), grow: new THREE.Vector3(between(-0.3, 0.3), 1, between(-0.5, 0.1)).normalize(), spin: random() * 6.28, size: between(0.09, 0.2), tint: green(between(0.3, 0.8)).multiplyScalar(0.9),
    })), false));
  }

  function addStems(): void {
    const wood = barkMaterial('schorsGlad', '#c9bfae');
    const parts: THREE.BufferGeometry[] = [];
    const twigs: Spot[] = [];
    for (let x = minX + 0.2; x < maxX - 0.1; x += between(0.16, 0.38)) {
      const foot = new THREE.Vector3(x, -0.02, between(0.2, 0.44));
      const fork = foot.clone().add(new THREE.Vector3(between(-0.07, 0.07), between(0.12, 0.26), between(-0.03, 0.05)));
      const thick = between(0.014, 0.034);
      const bend = between(-0.02, 0.02);
      parts.push(limb([foot, foot.clone().lerp(fork, 0.5).add(new THREE.Vector3(bend, 0, bend)), fork], (i) => thick * (1.3 - 0.15 * i), 7, wood));
      for (const side of [-1, 1]) {
        // Begint iets onder de vork, zodat er geen naad te zien is.
        const start = fork.clone().lerp(foot, 0.2);
        const end = fork.clone().add(new THREE.Vector3(side * between(0.05, 0.18), between(0.2, 0.36), between(0.05, 0.14)));
        parts.push(limb([start, start.clone().lerp(end, 0.5).add(new THREE.Vector3(side * 0.02, 0, 0)), end], (i) => thick * (0.8 - 0.18 * i), 5, wood));
      }
      twigs.push({ at: fork.clone().setY(between(0.02, 0.12)), grow: new THREE.Vector3(between(-0.6, 0.6), 1, between(-0.25, 0.1)).normalize(), face: new THREE.Vector3(between(-0.4, 0.4), 0, -1), size: between(0.3, 0.5), tint: new THREE.Color().setScalar(between(0.5, 0.9)) });
    }
    root.add(withShadow(new THREE.Mesh(mergeGeometries(parts), wood)), scatter(card('kaletwijg', false), sprayMaterial(), twigs, false));
  }

  function addBlossoms(): void {
    const colors = style.blossomColors.map((c) => new THREE.Color(c));
    const spots: Spot[] = [];
    const bloom = (x: number, y: number, zz: number, up: number, size: number) => spots.push({
      at: new THREE.Vector3(x, y, zz), grow: new THREE.Vector3(between(-0.5, 0.5), up + between(-0.3, 0.3), up > 1 ? 0 : -1).normalize(),
      spin: random() * 6.28, size, tint: colors[Math.floor(random() * colors.length)]!,
    });
    // Bloemen groeien in trosjes, en op sommige struiken veel meer dan op andere.
    while (spots.length < style.blossoms) {
      const x = between(minX + 0.15, maxX - 0.15);
      const y = lerp(bottom(x) + 0.15, top(x) - 0.02, Math.sqrt(random()));
      if (noise(x * 0.7 + 11, y * 0.8 + 90) < between(0.34, 0.72)) continue;
      const count = 2 + Math.floor(random() * 4);
      for (let i = 0; i < count; i++) {
        const [px, py] = [x + between(-0.07, 0.07), y + between(-0.06, 0.06)];
        bloom(px, py, Math.max(-OVERHANG - 0.01, depth(px, py) - between(0.04, 0.08)), 0.35, between(0.75, 1.3));
      }
    }
    // Een paar afgevallen blaadjes op de grond.
    for (let i = 0; i < style.blossoms / 6; i++) bloom(between(minX + 0.2, maxX - 0.2), 0.022, between(-0.22, 0.35), 8, between(0.4, 0.7));
    root.add(scatter(blossomShape(), leafMaterial(), spots, false));
  }
}

const WHITE = new THREE.Color(1, 1, 1);

export interface HedgeBlock {
  width: number;
  height: number;
  depth: number;
  /** Een doorgang in het midden, tot op de grond. */
  hole?: { width: number; height: number };
  /** `liguster` heeft klein, glad blad, `beuk` groter blad en `buxus` heel fijn blad. */
  kind?: 'liguster' | 'beuk' | 'buxus';
  /** Hoeveel blad er groeit, van 0 tot 1. Met minder is het blad groter, dus de heg blijft dicht. Voor een tuin met al veel groen. */
  leaves?: number;
  seed?: number;
}

/** Bij een geknipte heg groeien korte loten dicht op elkaar. `every` is de afstand daartussen. */
const CLIPPED: Record<NonNullable<HedgeBlock['kind']>, { sprig: Omit<SprigShape, 'seed'>; every: number; inner: number }> = {
  liguster: { sprig: { leaf: 'liguster', leaves: 9, twig: 0.075, leafLength: 0.044, leafWidth: 0.021, paired: true, open: 1.15, soft: 0.4, droop: 0.4 }, every: 0.062, inner: 0.34 },
  beuk: { sprig: { leaf: 'beuk', leaves: 7, twig: 0.09, leafLength: 0.06, leafWidth: 0.04, open: 1.2, soft: 0.4, droop: 0.4 }, every: 0.075, inner: 0.42 },
  buxus: { sprig: { leaf: 'buxus', leaves: 11, twig: 0.052, leafLength: 0.024, leafWidth: 0.014, paired: true, open: 1.1, soft: 0.45, droop: 0.2 }, every: 0.05, inner: 0.16 },
};

/**
 * Een geknipte heg met het midden van de voet op nul. De donkere kern valt binnen `width`, `height` en `depth` en is
 * vast; het blad steekt er een paar centimeter buiten en is een InstancedMesh: markeer dat als los blad.
 */
export function hedgeBlock({ width, height, depth, hole, kind = 'liguster', leaves = 1, seed = 1 }: HedgeBlock): THREE.Group {
  const root = new THREE.Group();
  root.name = 'heg';
  const random = seededRandom(seed * 613 + 5);
  const between = (from: number, to: number) => lerp(from, to, random());
  const noise = createNoise(random);
  const { sprig: shape, every, inner } = CLIPPED[kind];
  const spread = (quality().detail * leaves) ** -0.5;
  const [w, d] = [width / 2, depth / 2];

  const inset = 0.08;
  const core = (x0: number, x1: number, y0: number, y1: number) =>
    new THREE.BoxGeometry(x1 - x0, y1 - y0, depth - inset * 2).translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  const cores = hole
    ? [core(-w + inset, -hole.width / 2 - inset, 0, height - inset), core(hole.width / 2 + inset, w - inset, 0, height - inset), core(-hole.width / 2 - inset, hole.width / 2 + inset, hole.height + inset, height - inset)]
    : [core(-w + inset, w - inset, 0, height - inset)];
  root.add(withShadow(new THREE.Mesh(inMetres(merge(...cores)), coreMaterial())));

  const inHole = (x: number, y: number, room = 0) => !!hole && Math.abs(x) < hole.width / 2 + room && y < hole.height + room;
  /** Schuift een takje van `size` zo dat het binnen de heg blijft. Op de zijkant zelf blijft het staan. */
  const fit = (x: number, half: number, size: number) => (Math.abs(x) > half - 0.045 ? x : clamp(x, Math.min(0, size * 0.45 - half), Math.max(0, half - size * 0.45)));
  const short: Spot[][] = [[], []];
  const full: Spot[] = [];
  /** Vult één kant. `place` maakt van een plek op dat vlak een plek op de heg. */
  const side = (across: number, up: number, out: THREE.Vector3, place: (a: number, b: number) => THREE.Vector3) => {
    const lay = (step: number, add: (at: THREE.Vector3, light: number) => void) => {
      for (let a = step / 2; a < across; a += step) {
        for (let b = step / 2; b < up; b += step) {
          const at = place(clamp(a + between(-0.5, 0.5) * step, 0.02, across - 0.02), clamp(b + between(-0.5, 0.5) * step, 0.02, up - 0.02));
          if (out.y < 0.5 && Math.abs(out.z) > 0.5 && inHole(at.x, at.y)) continue;
          // De snoeischaar volgt de vorm nooit helemaal, en onderin is het blad donker en dun.
          const wave = (noise(at.x * 2.1 + at.z * 3, at.y * 2.3 + 5) - 0.5) * 0.05;
          const corner = Math.max(0, Math.abs(at.x) - w + 0.06) + Math.max(0, Math.abs(at.z) - d + 0.06) + Math.max(0, at.y - height + 0.06);
          at.addScaledVector(out, wave - 0.3 * Math.max(0, corner - 0.06));
          add(at, lerp(0.5, 1, smoothstep(at.y, 0, 0.4)) * (0.86 + 0.3 * noise(at.x * 1.3 + 50, at.y * 1.6 + at.z)));
        }
      }
    };
    lay(inner * 0.36 * spread, (at, light) => {
      // Takjes vlak achter het voorste blad. Ze liggen plat tegen de kern en steken nergens uit.
      const size = inner * between(0.85, 1.15) * spread ** 0.5;
      const grow = new THREE.Vector3(between(-1, 1), between(-0.3, 1), between(-1, 1)).projectOnPlane(out).normalize();
      const middle = new THREE.Vector3(fit(at.x, w, size), out.y ? at.y : clamp(at.y, size * 0.45, height - size * 0.45), fit(at.z, d, size));
      // Voor een opening hangt niets. De wanden van de doorgang zelf horen er wel bij.
      if (Math.abs(out.z) > 0.5 && inHole(middle.x, middle.y, size * 0.35)) return;
      full.push({
        at: middle.addScaledVector(out, -0.03 - random() * 0.03).addScaledVector(grow, -size / 2), grow,
        face: out.clone().add(new THREE.Vector3(between(-0.3, 0.3), between(-0.2, 0.3), between(-0.3, 0.3))), size, tint: new THREE.Color(0.95, 1, 0.9).multiplyScalar(light * 0.62),
      });
    });
    lay(every * spread, (at, light) => {
      const [warm, bright] = [between(-0.1, 0.12), light * between(0.8, 1.12)];
      short[random() < 0.5 ? 0 : 1]!.push({
        at: at.clone().addScaledVector(out, -0.045 - random() * 0.03),
        grow: out.clone().multiplyScalar(1).add(new THREE.Vector3(between(-0.6, 0.6), between(0, 0.8), between(-0.6, 0.6))).normalize(),
        spin: random() * 6.28, size: between(0.8, 1.25) * spread ** 0.5, tint: new THREE.Color(bright * (1 + warm), bright, bright * (0.95 - warm)),
      });
    });
  };
  side(width, height, new THREE.Vector3(0, 0, 1), (a, b) => new THREE.Vector3(a - w, b, d));
  side(width, height, new THREE.Vector3(0, 0, -1), (a, b) => new THREE.Vector3(a - w, b, -d));
  side(depth, height, new THREE.Vector3(1, 0, 0), (a, b) => new THREE.Vector3(w, b, a - d));
  side(depth, height, new THREE.Vector3(-1, 0, 0), (a, b) => new THREE.Vector3(-w, b, a - d));
  side(width, depth, UP, (a, b) => new THREE.Vector3(a - w, height, b - d));
  if (hole) {
    // Binnenin de doorgang groeit minder blad, en het steekt nauwelijks uit.
    const [half, high] = [hole.width / 2 + 0.03, hole.height + 0.03];
    side(depth, high, new THREE.Vector3(-1, 0, 0), (a, b) => new THREE.Vector3(half, b, a - d));
    side(depth, high, new THREE.Vector3(1, 0, 0), (a, b) => new THREE.Vector3(-half, b, a - d));
    side(hole.width, depth, new THREE.Vector3(0, -1, 0), (a, b) => new THREE.Vector3(a - hole.width / 2, high, b - d));
  }
  root.add(scatter(card(kind === 'beuk' ? 'beukentros' : 'ligustertwijg', kind === 'beuk'), kind === 'beuk' ? clumpMaterial() : sprayMaterial(), full, false));
  short.forEach((spots, i) => root.add(scatter(sprig({ ...shape, seed: i + 1 }), leafMaterial(), spots, i === 0)));
  return root;
}
