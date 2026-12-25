import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { yard } from '../../maps/yard';
import { yardLayout } from '../../maps/yardLayout';
import { Weave, leafMaterial, scatter, type Spot } from '../foliage';
import { Lawn } from '../lawn';
import { areaOf, growsAround, type Area, type LawnPatch, type Rect } from '../lawnMap';
import { markLoose } from '../loose';
import { inMetres, slab } from '../metric';
import { plants } from '../plants';
import { plain, surface } from '../surface';
import type { SurfaceName } from '../surfaces';
import { concrete, between, flat, group, isRich, moss, put, randomFrom, some, toned } from './kit';

const { terrain } = yard;
const layout = yardLayout;
type Point = { x: number; z: number };

/** Rustige golven van -1 tot 1, voor randen die nergens recht zijn. */
const waves = (t: number, seed: number) => 0.5 * Math.sin(t * 2.1 + seed) + 0.3 * Math.sin(t * 5.3 + seed * 2.7) + 0.2 * Math.sin(t * 11.9 + seed * 5.1);

const ragged = new Map<SurfaceName, THREE.MeshStandardMaterial>();
/** Losse grond waarvan de rand in kruimels uiteenvalt. `inside` is het aantal meters tot de rand. */
function loose(name: SurfaceName): THREE.MeshStandardMaterial {
  let material = ragged.get(name);
  if (!material) {
    material = surface(name, {
      vertexColors: true, patches: 0.2, key: 'rafelrand',
      extend: (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float inside;\nvarying float vInside;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInside = inside;');
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', 'varying float vInside;\nvoid main() {')
          .replace('#include <alphatest_fragment>', `
            if ( vInside < 0.12 ) {
              float crumb = placeNoise( vPlace * 13.0 ) * 0.4 + placeNoise( vPlace * 47.0 ) * 0.35 + placeNoise( vPlace * 150.0 ) * 0.25;
              if ( vInside < 0.12 * crumb ) discard;
            }`);
      },
    });
    ragged.set(name, material);
  }
  return material;
}

interface Ribbon {
  points: readonly Point[];
  /** Halve breedte op zoveel meter vanaf het begin, aan de linker- of de rechterkant. */
  half: (along: number, side: -1 | 1) => number;
  look: SurfaceName;
  /** Zoveel hoger dan het gras ligt het midden. */
  lift: number;
  /** Kleiner dan 1 maakt de korrels groter. */
  grain?: number;
  tone: (inside: number, x: number, z: number) => number | THREE.Color;
  /** Buiten dit stuk grond komt niets. */
  within?: Rect;
}

/** Een strook losse grond die de heuvels volgt. Geeft ook terug waar er geen gras meer groeit. */
function ribbon(parent: THREE.Object3D, name: string, { points, half, look, lift, grain = 1, tone, within }: Ribbon): Area[] {
  const [columns, spill] = [isRich() ? 10 : 6, 0.06];
  const [positions, uvs, insides, colors, index]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  const areas: Area[] = [];
  const color = new THREE.Color();
  const { minX, maxX, minZ, maxZ } = within ?? layout.bounds;
  let along = 0;
  points.forEach((p, i) => {
    const [before, after] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const [ax, az] = [(after.x - before.x) / length, (after.z - before.z) / length];
    if (i) along += Math.hypot(p.x - points[i - 1]!.x, p.z - points[i - 1]!.z);
    const [left, right] = [half(along, -1), half(along, 1)];
    // Bij het begin en het einde loopt de strook dood.
    const ends = Math.min(i, points.length - 1 - i) * (length / 2);
    for (let c = 0; c <= columns; c++) {
      const share = (c / columns) * 2 - 1;
      const wide = (share < 0 ? left : right) + spill;
      const reach = share * wide;
      const [x, z] = [THREE.MathUtils.clamp(p.x - az * reach, minX, maxX), THREE.MathUtils.clamp(p.z + ax * reach, minZ, maxZ)];
      const inside = Math.min(wide - Math.abs(reach), within ? 9 : ends + 0.02);
      positions.push(x, terrain(x, z) + lift * THREE.MathUtils.smoothstep(inside, 0, 0.12) - 0.002, z);
      uvs.push(x * grain, z * grain);
      insides.push(inside);
      color.set(0xffffff);
      const own = tone(inside, x, z);
      (typeof own === 'number' ? color.setScalar(own) : color.copy(own)).toArray(colors, colors.length);
      if (i && c) {
        const [d, b] = [i * (columns + 1) + c, (i - 1) * (columns + 1) + c];
        index.push(b - 1, b, d - 1, b, d, d - 1);
      }
    }
    if (!i) return;
    // Het gras begint net binnen de rand, zodat het over de kruimels heen hangt.
    const width = Math.max(0.05, left + right - 0.05);
    const off = (right - left) / 2;
    const [bx, bz] = [points[i - 1]!.x, points[i - 1]!.z];
    areas.push({ kind: 'line', points: [{ x: bx - az * off, z: bz + ax * off }, { x: p.x - az * off, z: p.z + ax * off }], width });
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shape.setAttribute('inside', new THREE.Float32BufferAttribute(insides, 1));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  flat(put(parent, shape, loose(look))).name = name;
  return areas;
}

/** Punten om de zoveel meter tussen twee plekken. */
function stretch(from: Point, to: Point, every = 0.14): Point[] {
  const count = Math.max(3, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / every));
  return Array.from({ length: count + 1 }, (_, i) => ({ x: THREE.MathUtils.lerp(from.x, to.x, i / count), z: THREE.MathUtils.lerp(from.z, to.z, i / count) }));
}

/** Middellijn van het lichte pad: van de deur van de kleine schuur naar de rand van het terras. */
export function pathLine(): Point[] {
  const { points } = layout.path;
  const [first] = points;
  const curve = new THREE.CatmullRomCurve3([[first[0], layout.smallShed.maxZ - 0.02] as const, ...points].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  let line = curve.getSpacedPoints(110);
  // Een paar punten in de map maken een scherpe bocht. Steeds het gemiddelde van de buren nemen maakt die rond.
  for (let round = 0; round < 45; round++) line = line.map((p, i) => (line[i - 1] && line[i + 1] ? p.clone().add(line[i - 1]!).add(line[i + 1]!).divideScalar(3) : p));
  return line.filter(({ x }) => x < layout.terrace.minX + 0.3).map(({ x, z }) => ({ x, z }));
}

/** Plekken waar aarde ligt in plaats van gras: van, tot, halve breedte en hoe ongelijk die is. */
const { terrace, dark, start, carport, hedge, outbuilding, smallShed, bounds, house } = layout;
const BEDS: readonly (readonly [from: Point, to: Point, half: number, uneven: number])[] = [
  // Langs de schutting achterin en links.
  [{ x: smallShed.maxX + 0.02, z: bounds.minZ }, { x: 4.4, z: bounds.minZ }, 0.62, 0.12],
  [{ x: 5.8, z: bounds.minZ }, { x: bounds.maxX, z: bounds.minZ }, 0.5, 0.08],
  [{ x: bounds.minX, z: -5.75 }, { x: bounds.minX, z: carport.minZ - 0.1 }, 0.46, 0.1],
  // Onder de compostbak en de krat.
  [{ x: -9, z: -6.45 }, { x: -6.1, z: -6.55 }, 0.72, 0.14],
  // Langs de lange schuur en het bijgebouw.
  [{ x: start.minX, z: start.minZ - 0.3 }, { x: start.minX, z: -0.52 }, 0.46, 0.09],
  [{ x: outbuilding.maxX, z: 2.15 }, { x: outbuilding.maxX, z: 7 }, 0.42, 0.09],
  // Aan de voet van de grote heg.
  [{ x: outbuilding.maxX, z: bounds.maxZ }, { x: dark.minX - 0.04, z: bounds.maxZ }, 0.52, 0.1],
  // Onder de struiken en de geknipte heg.
  [{ x: -5.35, z: -3.1 }, { x: -5.15, z: -1.1 }, 0.56, 0.12],
  [{ x: -5.45, z: 0.45 }, { x: -5.15, z: 2.15 }, 0.52, 0.12],
  [{ x: hedge.x - hedge.width / 2 - 0.12, z: hedge.z }, { x: hedge.x + hedge.width / 2 + 0.12, z: hedge.z }, 0.3, 0.06],
];

/** Grond, paden en tegels, met alles wat daar los op ligt en het gras eromheen. */
export function buildGround(root: THREE.Group): void {
  const random = randomFrom(277);
  const soil = new THREE.Color();
  /** Vochtig in het midden, droog en licht aan de rand. */
  const earth = (inside: number, x: number, z: number) => {
    const light = 0.72 + 0.4 * THREE.MathUtils.smoothstep(0.2 - inside, 0, 0.2) + 0.12 * waves(x * 1.9 + z * 1.3, 4);
    return soil.setRGB(light, light * 0.99, light * 0.96);
  };

  // --- Het lichte pad ---
  const line = pathLine();
  const reach = (along: number, side: number) => layout.path.width / 2 + 0.055 * waves(along * 1.4, side * 3 + 1) + 0.02 * Math.sin(along * 23 + side);
  const gravel = new THREE.Color();
  const path = ribbon(root, 'pad', {
    points: line, half: reach, look: 'grind', lift: 0.013, grain: 2.3,
    tone: (inside, x, z) => {
      // In het midden is het platgelopen en stoffig, langs de rand ligt het los en is het donkerder.
      const light = 1.05 + 0.42 * THREE.MathUtils.smoothstep(inside, 0.02, 0.3) + 0.08 * waves(x * 2.7 - z * 1.7, 2);
      return gravel.setRGB(light, light * 1.01, light * 0.86);
    },
    within: { ...bounds, maxX: terrace.minX - 0.05 },
  });

  // --- Aarde in de borders ---
  const beds = BEDS.flatMap(([from, to, half, uneven], i) => ribbon(root, 'aarde', {
    points: stretch(from, to), half: (along, side) => half + uneven * waves(along * 1.7, i * 2.3 + side), look: 'aarde', lift: 0.02, tone: earth,
    // Binnen in de lange schuur ligt een houten vloer, daar hoort geen aarde doorheen te komen.
    within: from.x === start.minX ? { ...bounds, maxX: start.minX + 0.01 } : bounds,
  }));
  // Onder de overkapping en in het gangetje komt geen regen: daar groeit haast niets.
  const roofed = ribbon(root, 'aarde', {
    points: stretch({ x: -7.75, z: carport.minZ - 0.15 }, { x: -7.75, z: carport.maxZ }), half: (along, side) => (side > 0 ? 1.3 : 1.18) + 0.12 * waves(along * 1.9, side), look: 'aarde', lift: 0.008,
    tone: (inside, x, z) => soil.copy(earth(inside, x, z)).multiplyScalar(1.45), within: bounds,
  });
  const alley: Rect = { minX: start.maxX, maxX: house.front, minZ: start.minZ - 0.35, maxZ: terrace.minZ };
  const passage = ribbon(root, 'aarde', {
    points: stretch({ x: 8.6, z: alley.minZ }, { x: 8.6, z: alley.maxZ }), half: () => 0.45, look: 'aarde', lift: 0.004, tone: (inside, x, z) => soil.copy(earth(inside, x, z)).multiplyScalar(1.2), within: { ...alley, maxX: bounds.maxX },
  });
  // Rond de boom met de bank is het gras weggelopen.
  const { x: treeX, z: treeZ } = layout.trees[0];
  const underTree = ribbon(root, 'aarde', {
    points: stretch({ x: treeX - 0.55, z: treeZ }, { x: treeX + 0.55, z: treeZ }, 0.1), half: (along) => 0.18 + 0.62 * Math.sqrt(Math.max(0, 1 - ((along - 0.55) / 0.62) ** 2)) + 0.05 * waves(along * 6, 8), look: 'aarde', lift: 0.01, tone: (inside, x, z) => soil.copy(earth(inside, x, z)).multiplyScalar(1.25),
  });

  paveTerrace(root);
  strew(root, line, reach);

  const thin = (area: Area, density: number, soft: number, height = 0.032): LawnPatch => ({ area, density, soft, height, dryness: 0.2 });
  root.add(new Lawn({
    bounds,
    terrain,
    bare: [areaOf(terrace, 0.03), areaOf(dark, 0.03), areaOf(start), ...path, ...beds, ...roofed, ...passage, ...underTree],
    obstacles: yard.colliders.filter(growsAround),
    patches: [
      // In de schaduw onder de bomen en langs de heg groeit het gras ijler, en waar iedereen loopt is het dun.
      ...layout.trees.map(({ x, z }) => thin({ kind: 'circle', x, z, r: 1.1 }, 0.72, 1)),
      thin({ kind: 'line', points: line, width: layout.path.width + 0.12 }, 0.6, 0.16),
      thin({ kind: 'circle', x: hedge.x, z: hedge.z, r: 0.75 }, 0.5, 0.7),
      thin({ kind: 'circle', x: -7.7, z: carport.minZ - 0.3, r: 1.2 }, 0.6, 0.9),
      // Het hoekje bij de compostbak wordt zelden gemaaid.
      { area: areaOf({ minX: -9, maxX: -6.2, minZ: -7, maxZ: -4.4 }), soft: 1.2, height: 0.062, dryness: 0.25 },
      { area: areaOf({ minX: -2.2, maxX: 3, minZ: -7, maxZ: -5.9 }), soft: 0.9, height: 0.05 },
    ],
    flora: { trees: layout.trees, leaves: 0.55, clover: 0.06, daisies: 0.035 },
    seed: 23,
  }));

  /** Kiezels die van het pad af gerold zijn, afgevallen blad op kale plekken, en onkruid tussen de tegels. */
  function strew(parent: THREE.Object3D, along: readonly Point[], wide: (along: number, side: -1 | 1) => number): void {
    const place = new THREE.Object3D();
    const color = new THREE.Color();
    const pebble = toned(new THREE.OctahedronGeometry(1, 0), 1);
    pebble.computeVertexNormals();
    pebble.setAttribute('normal', pebble.attributes.position!.clone());
    const stones = new THREE.InstancedMesh(pebble, plain('#ffffff', 0.75, 0, { patches: 0.05 }), some(700));
    for (let i = 0; i < stones.count; i++) {
      const at = Math.floor(random() * (along.length - 1));
      const [p, q] = [along[at]!, along[at + 1]!];
      const side = random() < 0.5 ? -1 : 1;
      const [ax, az] = [q.x - p.x, q.z - p.z];
      const length = Math.hypot(ax, az);
      // De meeste liggen vlak langs de rand, een enkele ligt in het gras.
      const off = side * (wide(at * length, side) + (random() < 0.75 ? -0.16 * random() ** 0.7 : 0.16 * random() ** 2));
      const [x, z] = [Math.min(terrace.minX - 0.06, p.x - (az / length) * off + random() * ax), p.z + (ax / length) * off + random() * az];
      const size = 0.0035 + 0.0065 * random() ** 2.5;
      place.position.set(x, terrain(x, z) + 0.012 - size * 0.1, z);
      place.rotation.set(random() * 0.6, random() * 6.3, random() * 0.6);
      place.scale.set(size * between(random, 1, 1.6), size * between(random, 0.55, 0.9), size);
      place.updateMatrix();
      stones.setMatrixAt(i, place.matrix);
      stones.setColorAt(i, color.setHSL(between(random, 0.05, 0.12), between(random, 0.05, 0.28), between(random, 0.28, 0.72)));
    }
    stones.receiveShadow = true;
    stones.name = 'kiezels';
    parent.add(stones);

    // Blad waait in hoeken en onder de overkapping, en blijft daar liggen.
    const drifts: readonly (readonly [Rect, number])[] = [
      [{ minX: -3.1, maxX: 3.5, minZ: 6.2, maxZ: 6.95 }, 70], [{ minX: 3.7, maxX: 8.9, minZ: 6.1, maxZ: 6.95 }, 42], [{ minX: 8.3, maxX: 8.95, minZ: -4.6, maxZ: 0.6 }, 34],
      [{ minX: -8.4, maxX: -6.3, minZ: -3, maxZ: 0.35 }, 62], [{ minX: -8.9, maxX: -6.4, minZ: -6.9, maxZ: -5.9 }, 34], [{ minX: -2, maxX: 4.3, minZ: -6.95, maxZ: -6.4 }, 46],
      [{ minX: -3.2, maxX: -1.6, minZ: -3, maxZ: -1.4 }, 44], [{ minX: -3.1, maxX: 8.8, minZ: 3.3, maxZ: 6.9 }, 40], [{ minX: 3.7, maxX: 8.9, minZ: -0.3, maxZ: 3.3 }, 22], [{ minX: -6.3, maxX: -3.3, minZ: 6.3, maxZ: 6.95 }, 36],
    ];
    const { pond } = layout;
    const fallen = drifts.flatMap(([rect, count]) => Array.from({ length: some(count) }, (): Spot | null => {
      const [x, z] = [between(random, rect.minX, rect.maxX), between(random, rect.minZ, rect.maxZ)];
      if (x > pond.minX - 0.05 && x < pond.maxX + 0.05 && z > pond.minZ - 0.05 && z < pond.maxZ + 0.05) return null;
      const heading = random() * 6.283;
      const light = between(random, 0.7, 1.25);
      return {
        at: new THREE.Vector3(x, terrain(x, z) + 0.021, z), grow: new THREE.Vector3(Math.sin(heading), between(random, -0.05, 0.22), Math.cos(heading)).normalize(),
        face: new THREE.Vector3(between(random, -0.35, 0.35), 1, between(random, -0.35, 0.35)), size: between(random, 0.7, 1.25),
        tint: new THREE.Color(light * between(random, 1.7, 2.5), light * between(random, 0.85, 1.25), light * 0.75),
      };
    }).filter((spot) => spot !== null));
    (['beuk', 'esdoorn'] as const).forEach((kind, which) => {
      const leaf = new Weave().leaf(kind, { at: new THREE.Vector3(), along: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, 1), length: which ? 0.075 : 0.058, width: which ? 0.075 : 0.036, rows: 3, fold: 0.35, droop: -0.5, loose: 0 }).build();
      const mesh = scatter(leaf, leafMaterial(), fallen.filter((_, i) => (i % 3 === 0) === (which === 1)), false);
      mesh.name = 'afgevallen blad';
      parent.add(markLoose(mesh, 'leaves'));
    });

    // Sprieten langs de voet van muren en in de voegen, waar niemand loopt.
    const tufts: Spot[] = [];
    const tuft = (x: number, z: number, size: number) => tufts.push({ at: new THREE.Vector3(x, terrain(x, z) + 0.004, z), spin: random() * 6.3, size, tint: new THREE.Color().setScalar(between(random, 0.75, 1.1)) });
    const edge = (count: number, x0: number, x1: number, z0: number, z1: number, size: number) => { for (let i = 0; i < some(count); i++) tuft(between(random, x0, x1), between(random, z0, z1), size * between(random, 0.6, 1.3)); };
    edge(9, 3.3, 8.1, -0.385, -0.36, 0.3);
    edge(11, 8.93, 8.96, -0.3, 6.9, 0.3);
    edge(13, -3.1, 8.9, 6.9, 6.98, 0.42);
    edge(9, dark.minX + 0.01, dark.minX + 0.03, 3.3, 6.9, 0.4);
    edge(9, dark.minX, 3.55, dark.minZ + 0.01, dark.minZ + 0.03, 0.34);
    edge(9, terrace.minX + 0.01, terrace.minX + 0.03, -0.3, 3.1, 0.34);
    edge(10, bounds.minX + 0.05, bounds.minX + 0.14, -5.8, 0.2, 0.7);
    edge(13, -2, 4.4, bounds.minZ + 0.04, bounds.minZ + 0.16, 0.8);
    edge(7, 5.9, 8.8, bounds.minZ + 0.04, bounds.minZ + 0.2, 0.8);
    edge(8, start.minX - 0.12, start.minX - 0.03, start.minZ, -0.5, 0.6);
    edge(7, outbuilding.maxX + 0.03, outbuilding.maxX + 0.1, 2.3, 6.8, 0.6);
    for (let i = 0; i < some(18); i++) {
      // In een kruispunt van voegen.
      const [column, row] = [1 + Math.floor(random() * 8), 1 + Math.floor(random() * 11)];
      tuft(terrace.minX + column * 0.6, terrace.minZ + (row * (terrace.maxZ - terrace.minZ)) / 12, between(random, 0.12, 0.26));
    }
    parent.add(flat(plants('grasrand', tufts)));
  }
}

interface Paving { area: Rect; w: number; d: number; color: string; seed: number; gap?: Rect; missing?: number; spread?: number }

/** Tegels die elk op zich liggen: net niet recht, net niet even hoog, en elk met een eigen kleur. */
function paving(parent: THREE.Object3D, { area, w, d, color, seed, gap, missing = 0, spread = 0.13 }: Paving): void {
  const random = randomFrom(seed);
  const [columns, lines] = [Math.round((area.maxX - area.minX) / w), Math.round((area.maxZ - area.minZ) / d)];
  const [stepX, stepZ] = [(area.maxX - area.minX) / columns, (area.maxZ - area.minZ) / lines];
  const base = new THREE.Color(color);
  const [own, dirt] = [new THREE.Color(), new THREE.Color(0.72, 0.8, 0.58)];
  const tiles: THREE.BufferGeometry[] = [];
  const cracked = new Set(Array.from({ length: Math.round(columns * lines * 0.03) }, () => Math.floor(random() * columns * lines)));
  for (let i = 0; i < columns * lines; i++) {
    const [x, z] = [area.minX + ((i % columns) + 0.5) * stepX, area.minZ + (Math.floor(i / columns) + 0.5) * stepZ];
    if (gap && x > gap.minX && x < gap.maxX && z > gap.minZ && z < gap.maxZ) continue;
    if (random() < missing) continue;
    const [wide, deep, thick] = [stepX - 0.007 - random() * 0.004, stepZ - 0.007 - random() * 0.004, 0.036];
    const shapes = cracked.has(i) ? crackedTile(wide, deep, thick, random) : [isRich() ? slab(wide, thick, deep, 'flat', 0.005) : new THREE.BoxGeometry(wide, thick, deep).toNonIndexed()];
    const tone = between(random, 1 - spread, 1 + spread * 0.6);
    // Tegen de heg, het huis en de schutting aan blijft het vochtig: daar zit groene aanslag.
    const shade = Math.max(0, 1 - (layout.bounds.maxZ - z) / 1.5, 1 - (layout.house.front - x) / 1.1) * between(random, 0.4, 1);
    own.copy(base).multiplyScalar(tone).lerp(dirt.clone().multiply(base), shade * 0.75);
    for (const shape of shapes) {
      // Elke tegel laat een ander stukje van het plaatje zien.
      const tile = inMetres(shape, 'flat', true);
      // De rand is donker van het vuil in de voeg.
      toned(tile, ({ x: px, y, z: pz }) => own.clone().multiplyScalar(y < thick / 2 - 0.001 || Math.max(Math.abs(px) - wide / 2, Math.abs(pz) - deep / 2) > -0.003 ? 0.55 : 1));
      tiles.push(tile.rotateX(between(random, -1, 1) * 0.0045).rotateZ(between(random, -1, 1) * 0.0045).rotateY(between(random, -1, 1) * 0.0055)
        .translate(x + between(random, -1, 1) * 0.0015, 0.017 - thick / 2 + between(random, -1, 1) * 0.0022, z + between(random, -1, 1) * 0.0015));
    }
  }
  const floor = flat(put(parent, mergeGeometries(tiles), concrete()));
  floor.name = 'tegels';
  // Op zichzelf, want vanaf het gras kijk je er vaak met je rug naartoe.
  floor.userData.apart = tiles.length > 80;
}

/** Een tegel die onder een stoelpoot gebroken is: twee stukken met een kiertje ertussen. */
function crackedTile(w: number, d: number, thick: number, random: () => number): THREE.BufferGeometry[] {
  const steps = 7;
  const [from, to] = [between(random, -0.3, 0.3) * d, between(random, -0.3, 0.3) * d];
  const crack = Array.from({ length: steps + 1 }, (_, i) => new THREE.Vector2((i / steps - 0.5) * w, THREE.MathUtils.lerp(from, to, i / steps) + (i % steps ? between(random, -0.03, 0.03) : 0)));
  const half = [w / 2, d / 2] as const;
  const pieces = [
    [...crack.map((p) => p.clone().add(new THREE.Vector2(0, 0.0016))), new THREE.Vector2(half[0], half[1]), new THREE.Vector2(-half[0], half[1])],
    [...crack.map((p) => p.clone().add(new THREE.Vector2(0, -0.0016))).reverse(), new THREE.Vector2(-half[0], -half[1]), new THREE.Vector2(half[0], -half[1])],
  ];
  return pieces.map((outline, i) => new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, thick / 2 + (i ? -0.0015 : 0.001), 0));
}

/** Het terras, de donkere tegels om de vijver en het gangetje, met zand en mos in de voegen. */
function paveTerrace(root: THREE.Group): void {
  const { pond } = layout;
  const parent = group(root, 'terras');
  paving(parent, { area: terrace, w: 0.6, d: 0.6, color: '#b5ab9a', seed: 51 });
  paving(parent, { area: dark, w: 0.4, d: 0.38, color: '#64676a', seed: 52, gap: pond });
  paving(parent, { area: { minX: start.maxX + 0.02, maxX: 8.9, minZ: -4.9, maxZ: terrace.minZ - 0.01 }, w: 0.3, d: 0.3, color: '#938c80', seed: 53, missing: 0.14, spread: 0.2 });
  // Een paar oude tegels voor de deur van het bijgebouw.
  paving(parent, { area: { minX: outbuilding.maxX + 0.02, maxX: outbuilding.maxX + 0.62, minZ: 1.1, maxZ: 2 }, w: 0.3, d: 0.3, color: '#938c80', seed: 54, spread: 0.2 });

  const random = randomFrom(911);
  const sand = new THREE.Color();
  // Zand in de voegen: licht waar het droog is, donker en groen in de schaduw.
  const joints = (area: Rect, light: number, rows: number) => {
    const shape = new THREE.PlaneGeometry(area.maxX - area.minX, area.maxZ - area.minZ, rows, rows).rotateX(-Math.PI / 2).translate((area.minX + area.maxX) / 2, 0.006, (area.minZ + area.maxZ) / 2);
    const { position, uv } = shape.attributes;
    for (let i = 0; i < position!.count; i++) uv!.setXY(i, position!.getX(i), position!.getZ(i));
    toned(shape, ({ x, z }) => {
      const damp = THREE.MathUtils.clamp(0.4 + 0.6 * waves(x * 0.9 + z * 1.6, 3), 0, 1);
      return sand.setRGB(light * (1.25 - 0.6 * damp), light * (1.2 - 0.45 * damp), light * (1.05 - 0.6 * damp));
    });
    flat(put(parent, shape, surface('aarde', { vertexColors: true }))).name = 'voegen';
  };
  joints(terrace, 1.35, 16);
  joints({ ...dark, maxZ: pond.minZ }, 0.95, 10);
  joints({ ...dark, minZ: pond.maxZ }, 0.95, 10);
  joints({ minX: dark.minX, maxX: pond.minX, minZ: pond.minZ, maxZ: pond.maxZ }, 0.95, 6);
  joints({ minX: pond.maxX, maxX: dark.maxX, minZ: pond.minZ, maxZ: pond.maxZ }, 0.95, 6);

  // Betonnen bandjes houden de tegels op hun plek.
  const kerbs: THREE.BufferGeometry[] = [];
  const kerb = (x0: number, z0: number, x1: number, z1: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const count = Math.round(long);
    for (let i = 0; i < count; i++) {
      const at = (i + 0.5) / count;
      kerbs.push(toned(slab(long / count - 0.005, 0.05, 0.05, 'long', 0.007), between(random, 0.6, 0.85)).rotateX(between(random, -1, 1) * 0.02).rotateY(-Math.atan2(z1 - z0, x1 - x0) + between(random, -1, 1) * 0.004)
        .translate(THREE.MathUtils.lerp(x0, x1, at), -0.004 + between(random, -1, 1) * 0.002, THREE.MathUtils.lerp(z0, z1, at)));
    }
  };
  kerb(terrace.minX - 0.027, terrace.minZ, terrace.minX - 0.027, dark.minZ - 0.05);
  kerb(dark.minX, dark.minZ - 0.027, dark.maxX, dark.minZ - 0.027);
  kerb(dark.minX - 0.027, dark.minZ, dark.minX - 0.027, dark.maxZ);
  flat(put(parent, mergeGeometries(kerbs), concrete())).name = 'opsluitband';

  // Mos in de voegen, het meest in de schaduw van de heg en het huis.
  const cushion = inMetres(new THREE.SphereGeometry(1, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2), 'flat', false);
  cushion.setAttribute('normal', cushion.attributes.position!.clone());
  const place = new THREE.Object3D();
  const cushions: THREE.Matrix4[] = [];
  const grow = (area: Rect, w: number, d: number, count: number, gap?: Rect) => {
    const [columns, lines] = [Math.round((area.maxX - area.minX) / w), Math.round((area.maxZ - area.minZ) / d)];
    const [stepX, stepZ] = [(area.maxX - area.minX) / columns, (area.maxZ - area.minZ) / lines];
    for (let i = 0; i < some(count); i++) {
      const alongX = random() < 0.5;
      let [x, z] = [area.minX + Math.round(random() * columns) * stepX, area.minZ + random() * (area.maxZ - area.minZ)];
      if (alongX) [x, z] = [area.minX + random() * (area.maxX - area.minX), area.minZ + Math.round(random() * lines) * stepZ];
      if (gap && x > gap.minX - 0.2 && x < gap.maxX + 0.2 && z > gap.minZ - 0.2 && z < gap.maxZ + 0.2) continue;
      const damp = Math.max(1 - (bounds.maxZ - z) / 2.2, 1 - (house.front - x) / 1.6, 1 - Math.abs(x - area.minX) / 0.7, 0.12);
      if (random() > damp) continue;
      for (let k = 0, n = 2 + Math.floor(random() * 5); k < n; k++) {
        const run = k * between(random, 0.018, 0.034);
        place.position.set(x + (alongX ? run : between(random, -0.004, 0.004)), 0.0115, z + (alongX ? between(random, -0.004, 0.004) : run));
        place.rotation.y = random() * 6.3;
        const size = between(random, 0.007, 0.021);
        place.scale.set(size * 1.2, between(random, 0.006, 0.0115), size);
        place.updateMatrix();
        cushions.push(place.matrix.clone());
      }
    }
  };
  grow(terrace, 0.6, 0.6, 320);
  grow(dark, 0.4, 0.38, 420, pond);
  if (!cushions.length) return;
  const mounds = new THREE.InstancedMesh(cushion, moss(), cushions.length);
  cushions.forEach((matrix, i) => mounds.setMatrixAt(i, matrix));
  mounds.receiveShadow = true;
  mounds.name = 'mos';
  root.add(mounds);
}
