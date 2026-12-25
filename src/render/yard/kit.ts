import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ivy, type IvyOptions } from '../climbers';
import { markLoose } from '../loose';
import { inMetres, slab, type Grain } from '../metric';
import { quality } from '../quality';
import { plain, surface } from '../surface';
import { seededRandom } from '../textures';

/** Gereedschap om de schuurtjestuin mee te bouwen, en de materialen die overal terugkomen. */

export type Random = () => number;
/** Een getal tussen twee grenzen. */
export const between = (random: Random, from: number, to: number) => from + random() * (to - from);
export { seededRandom as randomFrom };

/** Zet een vorm in de tuin die schaduw geeft en vangt. */
export function put(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Iets kleins of plats waar je de schaduw niet van mist. */
export function flat<T extends THREE.Object3D>(object: T): T {
  object.traverse((part) => { part.castShadow = false; });
  return object;
}

/**
 * Materialen zonder plaatje verschillen alleen in kleur. Die kleur gaat hier de hoekpunten in, zodat alle spijkers, bankschroeven
 * en potjes samen in een paar keer tekenen klaar zijn.
 */
export function dye(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const { material, geometry } = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const { color, roughness, metalness, side, map, vertexColors, transparent } = material;
    if (map || vertexColors || transparent || side !== THREE.FrontSide || material.defines?.HAS_GRIME !== undefined || material.customProgramCacheKey() !== plain('#ffffff').customProgramCacheKey()) return;
    object.geometry = toned(geometry.clone(), color);
    object.material = metalness > 0.25 ? plain('#ffffff', roughness > 0.4 ? 0.52 : 0.33, 0.85, { vertexColors: true, patches: 0.3 }) : plain('#ffffff', roughness > 0.7 ? 0.95 : roughness > 0.35 ? 0.55 : 0.22, 0, { vertexColors: true });
  });
}

const HEAVY = ['houtOud', 'hout', 'houtDonker', 'baksteenGeel', 'baksteenRood', 'tegel', 'schors', 'schorsGlad', 'berkenbast', 'struikgewas', 'bladeren', 'trossen', 'canvas', 'kei', 'schaduw'];
/**
 * Op een telefoon geven alleen de grote dingen schaduw. Kozijnen, buizen en spijkers mis je niet, maar wat in `moving` zit wel:
 * zonder schaduw schijnt de zon dwars door een dichte deur.
 */
export function lighten(root: THREE.Object3D, moving: readonly THREE.Object3D[]): void {
  if (isRich() || moving.includes(root)) return;
  if (root instanceof THREE.Mesh && !HEAVY.includes((root.material as THREE.Material).name)) root.castShadow = false;
  for (const part of root.children) lighten(part, moving);
}

/** Vanaf zoveel driehoeken gaat een vorm in stukken, als hij ook verder dan `apart` meter reikt. */
const SLICE = { apart: 4, triangles: { rich: 8000, plain: 3000 }, most: 6 };

/** Verdeelt plekken (steeds x en z) over buurten. De middelpunten schuiven vanzelf naar waar het druk is. */
function neighbourhoods(spots: Float32Array, count: number): Uint8Array {
  const total = spots.length / 2;
  const centres = Array.from({ length: count }, (_, k) => {
    const i = Math.floor(((k + 0.5) / count) * total);
    return { x: spots[i * 2]!, z: spots[i * 2 + 1]! };
  });
  const nearest = (i: number) => {
    let [best, least] = [0, Infinity];
    centres.forEach(({ x, z }, k) => {
      const away = (x - spots[i * 2]!) ** 2 + (z - spots[i * 2 + 1]!) ** 2;
      if (away < least) [best, least] = [k, away];
    });
    return best;
  };
  // Een steekproef is genoeg om de middelpunten te vinden.
  const step = Math.max(1, Math.floor(total / 1500));
  for (let round = 0; round < 8; round++) {
    const sums = centres.map(() => ({ x: 0, z: 0, n: 0 }));
    for (let i = 0; i < total; i += step) {
      const sum = sums[nearest(i)]!;
      sum.x += spots[i * 2]!;
      sum.z += spots[i * 2 + 1]!;
      sum.n++;
    }
    sums.forEach(({ x, z, n }, k) => { if (n) centres[k] = { x: x / n, z: z / n }; });
  }
  return Uint8Array.from({ length: total }, (_, i) => nearest(i));
}

/** Een deel van een groep losse kopieën. */
function sliceCopies(whole: THREE.InstancedMesh, count: number): THREE.Mesh[] {
  const [place, color] = [new THREE.Matrix4(), new THREE.Color()];
  const spots = new Float32Array(whole.count * 2);
  for (let i = 0; i < whole.count; i++) spots.set([whole.instanceMatrix.array[i * 16 + 12]!, whole.instanceMatrix.array[i * 16 + 14]!], i * 2);
  const owners = neighbourhoods(spots, count);
  return Array.from({ length: count }, (_, k) => {
    const own = Array.from(owners.keys()).filter((i) => owners[i] === k);
    const part = new THREE.InstancedMesh(whole.geometry, whole.material, own.length);
    own.forEach((i, n) => {
      whole.getMatrixAt(i, place);
      part.setMatrixAt(n, place);
      if (!whole.instanceColor) return;
      whole.getColorAt(i, color);
      part.setColorAt(n, color);
    });
    return part;
  });
}

/** Een deel van een gewone vorm: dezelfde hoekpunten, maar elk stuk tekent alleen zijn eigen driehoeken. */
function sliceShape(whole: THREE.Mesh<THREE.BufferGeometry>, count: number): THREE.Mesh[] {
  const { geometry } = whole;
  const position = geometry.attributes.position!;
  const corners = geometry.index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i);
  const spots = new Float32Array((corners.length / 3) * 2);
  for (let i = 0; i < corners.length; i += 3) spots.set([position.getX(corners[i]!), position.getZ(corners[i]!)], (i / 3) * 2);
  const owners = neighbourhoods(spots, count);
  const lists: number[][] = Array.from({ length: count }, () => []);
  owners.forEach((k, i) => lists[k]!.push(corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!));
  const at = new THREE.Vector3();
  return lists.map((list) => {
    const shape = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) shape.setAttribute(name, attribute);
    shape.setIndex(new THREE.BufferAttribute(Uint32Array.from(list), 1));
    const box = new THREE.Box3();
    for (const i of list) box.expandByPoint(at.fromBufferAttribute(position, i));
    shape.boundingBox = box;
    shape.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return new THREE.Mesh(shape, whole.material);
  });
}

/**
 * Na het samenvoegen loopt één vorm door de hele tuin, en die wordt dan altijd helemaal getekend. Hier gaan de grootste in
 * stukken per hoek van de tuin, zodat wat achter je rug staat niets kost.
 */
export function slice(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const all: THREE.Mesh<THREE.BufferGeometry>[] = [];
  root.traverse((part) => { if (part instanceof THREE.Mesh && !(part.geometry instanceof THREE.InstancedBufferGeometry) && !(part.parent instanceof THREE.LOD)) all.push(part); });
  const least = SLICE.triangles[isRich() ? 'rich' : 'plain'];
  for (const whole of all) {
    const { geometry } = whole;
    const isCopies = whole instanceof THREE.InstancedMesh;
    const triangles = ((geometry.index ?? geometry.attributes.position!).count / 3) * (isCopies ? whole.count : 1);
    if (triangles < least) continue;
    if (isCopies) whole.computeBoundingSphere();
    else geometry.computeBoundingSphere();
    if ((isCopies ? whole : geometry).boundingSphere!.radius < SLICE.apart) continue;
    const count = Math.min(SLICE.most, 1 + Math.ceil(triangles / least));
    for (const part of isCopies ? sliceCopies(whole, count) : sliceShape(whole, count)) {
      Object.assign(part, { name: whole.name, castShadow: whole.castShadow, receiveShadow: whole.receiveShadow, customDepthMaterial: whole.customDepthMaterial, userData: whole.userData });
      part.layers.mask = whole.layers.mask;
      part.applyMatrix4(whole.matrixWorld);
      root.add(part);
    }
    whole.removeFromParent();
  }
}

const unseen = new THREE.MeshBasicMaterial({ name: 'schaduw', colorWrite: false, depthWrite: false });
/** Geeft alleen schaduw, in de vorm van een ruige bol. Dat is veel goedkoper dan een schaduw voor elk blaadje van een plant. */
export function shade(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d = w): void {
  const ball = new THREE.IcosahedronGeometry(0.5, isRich() ? 3 : 1);
  const { position } = ball.attributes;
  const at = new THREE.Vector3();
  for (let i = 0; i < position!.count; i++) {
    at.fromBufferAttribute(position!, i);
    at.multiplyScalar(0.92 + 0.14 * Math.sin(at.x * 23 + x * 7) * Math.sin(at.y * 19) * Math.sin(at.z * 27 + z * 5));
    position!.setXYZ(i, at.x * w, at.y * h, at.z * d);
  }
  const mesh = markLoose(new THREE.Mesh(ball, unseen), 'leaves');
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
}

/** Klimop tegen een muur, waarvan het midden van de voet op `x`, `y` ligt. */
export function creeper(wall: THREE.Object3D, x: number, y: number, z: number, options: IvyOptions): THREE.Group {
  const vine = flat(ivy(options));
  vine.position.set(x, y, z);
  // Op een telefoon blijven de ranken weg: die zitten toch bijna helemaal onder het blad.
  if (!isRich()) vine.children.filter((part) => !(part instanceof THREE.InstancedMesh)).forEach((stems) => stems.removeFromParent());
  wall.add(vine);
  return vine;
}

/** Een lege groep met een naam, om een voorwerp in zijn eigen maten te tekenen. */
export function group(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0, turn = 0): THREE.Group {
  const root = new THREE.Group();
  root.name = name;
  root.position.set(x, y, z);
  root.rotation.y = turn;
  parent.add(root);
  return root;
}

export const isRich = () => quality().detail > 0.5;
/** Een telefoon krijgt minder van al het kleine spul. */
export const some = (count: number) => Math.max(1, Math.round(count * quality().detail));

/** Een balk of plank. Op een telefoon zonder afgeronde randen, dat scheelt driehoeken. */
export const timber = (w: number, h: number, d: number, grain: Grain = 'long', bevel = 0.004) =>
  (isRich() ? slab(w, h, d, grain, bevel) : inMetres(new THREE.BoxGeometry(w, h, d), grain));

type Tone = number | THREE.Color;
/** Kleurt een vorm: overal hetzelfde, of afhankelijk van de plek op de vorm. */
export function toned(geometry: THREE.BufferGeometry, tone: Tone | ((at: THREE.Vector3) => Tone)): THREE.BufferGeometry {
  const position = geometry.attributes.position!;
  const colors = new Float32Array(position.count * 3);
  const at = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const own = typeof tone === 'function' ? tone(at.fromBufferAttribute(position, i)) : tone;
    if (typeof own === 'number') colors.fill(own, i * 3, i * 3 + 3);
    else own.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Een blok tussen twee hoeken. De uv volgt de plek in de tuin, dus metselwerk loopt door van het ene blok op het andere. */
export function block(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  return inMetres(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
}

/** Een gat in een wand, bijvoorbeeld voor een raam. */
export interface Hole { left: number; right: number; low: number; high: number }

/** Wat er van een lijn overblijft als je de gaten eruit haalt. */
function rest(from: number, to: number, gaps: readonly (readonly [number, number])[]): [number, number][] {
  let parts: [number, number][] = [[from, to]];
  for (const [a, b] of gaps) parts = parts.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q] as [number, number]] : ([[p, a], [b, q]] as [number, number][]).filter(([m, n]) => n - m > 0.004)));
  return parts;
}

/** Verdeelt een muur om gaten heen in blokken: `left`, `right`, `low` en `high`. */
export function around(width: number, height: number, holes: readonly Hole[]): Hole[] {
  const edges = [...new Set([0, width, ...holes.flatMap(({ left, right }) => [left, right])])].sort((a, b) => a - b);
  return edges.slice(1).flatMap((right, i) => {
    const left = edges[i]!;
    const gaps = holes.filter((hole) => hole.left < right - 1e-6 && hole.right > left + 1e-6).map(({ low, high }) => [low, high] as const);
    return rest(0, height, gaps).map(([low, high]) => ({ left, right, low, high }));
  });
}

export interface Cladding {
  width: number;
  height: number;
  /** Staande planken (`up`) of liggende (`along`). */
  way: 'up' | 'along';
  /** Breedte van een plank, ongeveer. */
  each: number;
  thick?: number;
  gap?: number;
  /** Zoveel hangt elke liggende plank over de plank eronder. Dan liggen ze schuin. */
  lap?: number;
  holes?: readonly Hole[];
  seed?: number;
  /** Donkerste en lichtste plank. */
  tones?: readonly [number, number];
  /** Hoeveel donkerder en groener de onderkant is, van 0 tot 1. */
  damp?: number;
  /** Langste plank. Daarna begint een nieuwe. */
  longest?: number;
}

/** Een wand van losse planken. De achterkant ligt op z = 0, linksonder is de oorsprong. Heeft een kleur per hoekpunt. */
export function cladding({ width, height, way, each, thick = 0.02, gap = 0.004, lap = 0, holes = [], seed = 1, tones = [0.8, 1.08], damp = 0.6, longest = 9 }: Cladding): THREE.BufferGeometry {
  const random = seededRandom(seed * 131 + 17);
  const [across, long] = way === 'up' ? [width, height] : [height, width];
  const count = Math.max(1, Math.round(across / each));
  const step = across / count;
  const parts: THREE.BufferGeometry[] = [];
  const tone = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [from, to] = [i * step, (i + 1) * step];
    const near = holes.map(({ left, right, low, high }) => (way === 'up' ? [left, right, low, high] : [low, high, left, right]) as [number, number, number, number]).filter(([a, b]) => a < to - 1e-6 && b > from + 1e-6);
    // Waar een gat halverwege een plank begint, wordt de plank in de lengte doorgezaagd.
    const cuts = [...new Set([from, to, ...near.flatMap(([a, b]) => [a, b]).filter((cut) => cut > from + 0.004 && cut < to - 0.004)])].sort((a, b) => a - b);
    const lift = between(random, 0, 0.003);
    const own = between(random, ...tones);
    const warm = between(random, -0.05, 0.05);
    const butt = longest < long ? between(random, 0.25, 0.75) * long : null;
    for (let c = 1; c < cuts.length; c++) {
      const [a, b] = [cuts[c - 1]!, cuts[c]!];
      const gaps = near.filter(([p, q]) => p < b - 1e-6 && q > a + 1e-6).map(([, , p, q]) => [p, q] as const);
      for (const [start, end] of rest(0, long, butt === null ? gaps : [...gaps, [butt, butt + 0.0045]])) {
        const [wide, length] = [b - a - gap + (c === cuts.length - 1 ? lap : 0), end - start];
        const shape = way === 'up' ? timber(wide, length, thick, 'up', 0.003) : timber(length, wide, thick, 'long', 0.003);
        if (lap) shape.rotateX(-Math.asin(Math.min(0.5, (thick * 0.9) / step)));
        shape.rotateZ(between(random, -1, 1) * 0.0012);
        const [middle, half] = [(a + b + (c === cuts.length - 1 ? lap : 0)) / 2, (start + end) / 2];
        shape.translate(way === 'up' ? middle : half, way === 'up' ? half : middle, thick / 2 + lift + (lap ? thick * 0.45 : 0));
        toned(shape, (at) => {
          const low = damp * Math.max(0, 1 - at.y / 0.55) ** 1.4;
          return tone.setRGB(own * (1 + warm) * (1 - 0.42 * low), own * (1 - 0.32 * low), own * (1 - warm) * (1 - 0.44 * low));
        });
        parts.push(shape);
      }
    }
  }
  return mergeGeometries(parts);
}

/** Spijkers en schroeven: één vorm voor alle kopjes. Elk kopje kijkt langs z. */
export function heads(spots: readonly (readonly [x: number, y: number, z: number])[], r = 0.0042): THREE.BufferGeometry {
  return mergeGeometries(spots.map(([x, y, z]) => new THREE.CircleGeometry(r, 6).translate(x, y, z)));
}

// --- Materialen. Wie hetzelfde vraagt krijgt hetzelfde, dus alles van één soort wordt in één keer getekend. ---

/** Verweerd grenen: krat, plantenbak, palen. */
export const wood = () => surface('hout', { vertexColors: true });
/** Zilvergrijs hout dat jaren buiten staat. */
export const oldWood = () => surface('houtOud', { vertexColors: true });
/** Donker gebeitst hout. */
export const darkWood = () => surface('houtDonker', { vertexColors: true });
export const paint = (tint: THREE.ColorRepresentation) => surface('geverfdHout', { tint });
export const CREAM = '#e4e0d4';
export const GREEN = '#41594b';
/** Mos in de zon is snel te fel naast oude steen. */
export const moss = () => surface('mos', { relief: 0.5, tint: '#a3a68c' });
export const iron = () => plain('#2b2c2d', 0.5, 0.75);
export const nailHead = () => plain('#4a403a', 0.55, 0.6);
export const zinc = () => surface('zink');
export const redBrick = () => surface('baksteenRood', { vertexColors: true, grime: 0.6 });
export const yellowBrick = () => surface('baksteenGeel', { vertexColors: true, grime: 0.6 });
export const bluestone = () => surface('hardsteen');
/** Betontegels en banden; de kleur zit per tegel in de hoekpunten. */
export const concrete = () => surface('tegel', { vertexColors: true });
