import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inMetres, slab, type Grain } from './metric';
import { gardenGlass } from './panes';
import { quality } from './quality';
import type { Daylight } from './rooms';
import { grainOf, plain, surface } from './surface';
import { seededRandom, wallShadow } from './textures';

/**
 * Bouwdelen voor binnen: stoffen, planken, deuren, laden, kussens en doek. Bijna alles deelt een paar materialen en krijgt
 * zijn kleur per hoekpunt. Dan past een heel huis vol spullen in een paar keer tekenen.
 */

type Color = THREE.ColorRepresentation;
type Triple = readonly [number, number, number];

/** De materialen voor binnen. Alles is wit of licht van zichzelf, en wordt gekleurd door de vorm. */
export const STUFF = {
  stuc: () => surface('stucwerk', { vertexColors: true, patches: 0.05 }),
  verf: () => surface('lakwerk', { vertexColors: true, patches: 0.06 }),
  eiken: () => surface('houtLicht', { vertexColors: true, rough: 0.8 }),
  noten: () => surface('houtDonker', { vertexColors: true, rough: 0.7 }),
  tegel: () => surface('wandtegel', { vertexColors: true, patches: 0.05 }),
  emaille: () => surface('emaille', { vertexColors: true, patches: 0.04 }),
  staal: () => surface('metaalGeborsteld', { vertexColors: true, patches: 0.05 }),
  /** Glad en glimmend: chroom, messing. */
  chroom: () => plain('#ffffff', 0.2, 1, { vertexColors: true, patches: 0 }),
  /** Glad en geverfd, van plastic of van aardewerk. */
  glad: () => plain('#ffffff', 0.32, 0, { vertexColors: true, patches: 0.05 }),
  mat: () => plain('#ffffff', 0.85, 0, { vertexColors: true, patches: 0.12 }),
  gietijzer: () => surface('gietijzer'),
  linnen: () => surface('linnen', { vertexColors: true, side: THREE.DoubleSide }),
  wol: () => surface('wol', { vertexColors: true, side: THREE.DoubleSide }),
  badstof: () => surface('badstof', { vertexColors: true, side: THREE.DoubleSide }),
  riet: () => surface('riet', { vertexColors: true, side: THREE.DoubleSide }),
} as const;

/** Vloeiende ruis van -1 tot 1, voor kreukels en ongelijke randen. */
export function wobble(x: number, y: number, z: number): number {
  return (Math.sin(x * 2.1 + y * 1.3 + Math.sin(z * 1.7 + x)) + Math.sin(y * 2.7 - z * 1.9 + Math.sin(x * 1.1 - y * 2.3)) + Math.sin(z * 2.3 + x * 1.7 + Math.sin(y * 1.9 + z))) / 3;
}

/** Hoe fijn doek en kussens zijn. Op een telefoon is de helft genoeg. */
export const fine = (count: number) => Math.max(2, Math.round(count * (quality().tier === 'laag' ? 0.45 : 1)));

/** Voegt vormen samen tot één stuk, ook als de ene een index heeft en de andere niet. */
export const join = (parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));

const paint = new THREE.Color();
/** Kleurt een vorm, in één kleur of per hoekpunt. */
function tinted(geometry: THREE.BufferGeometry, color: Color | ((point: THREE.Vector3) => Color)): THREE.BufferGeometry {
  const { position } = geometry.attributes;
  const colors = new Float32Array(position!.count * 3);
  const point = new THREE.Vector3();
  if (typeof color !== 'function') paint.set(color);
  for (let i = 0; i < position!.count; i++) {
    if (typeof color === 'function') paint.set(color(point.fromBufferAttribute(position!, i)));
    paint.toArray(colors, i * 3);
  }
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Maakt de overgang tussen alle driehoeken rond, ook op naden waar hoekpunten dubbel zijn. */
export function smooth(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.computeVertexNormals();
  const { position, normal } = geometry.attributes;
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${Math.round(position!.getX(i) * 5000)} ${Math.round(position!.getY(i) * 5000)} ${Math.round(position!.getZ(i) * 5000)}`;
  const own = new THREE.Vector3();
  for (let i = 0; i < position!.count; i++) {
    const at = key(i);
    const sum = sums.get(at) ?? new THREE.Vector3();
    sums.set(at, sum.add(own.fromBufferAttribute(normal!, i)));
  }
  for (let i = 0; i < position!.count; i++) {
    own.copy(sums.get(key(i))!).normalize();
    normal!.setXYZ(i, own.x, own.y, own.z);
  }
  return geometry;
}

interface SoftOptions {
  /** Straal van de ronde randen. */
  round?: number;
  /** Zo ver bolt elke kant in het midden op. */
  bulge?: number;
  /** Diepte van de kreukels. */
  wrinkles?: number;
  /** Maat van de vakjes waaruit de vorm bestaat. */
  step?: number;
  seed?: number;
  /** Laatste aanpassing per punt, bijvoorbeeld om iets door te laten zakken. */
  shape?: (point: THREE.Vector3) => void;
}

/** Een blok dat zacht is: een kussen, een matras of een stapel handdoeken. De maat is van de rand; bollen komt erbij. */
export function soft(w: number, h: number, d: number, { round = 0.04, bulge = 0.015, wrinkles = 0, step = 0.05, seed = 1, shape }: SoftOptions = {}): THREE.BufferGeometry {
  const parts = [w, h, d].map((size) => fine(Math.min(28, Math.max(4, Math.ceil(size / step))))) as [number, number, number];
  const geometry = new THREE.BoxGeometry(w, h, d, ...parts);
  const { position } = geometry.attributes;
  const half = new THREE.Vector3(w / 2, h / 2, d / 2);
  const r = Math.min(round, half.x * 0.98, half.y * 0.98, half.z * 0.98);
  const [p, core, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const inner = half.clone().subScalar(r);
  for (let i = 0; i < position!.count; i++) {
    p.fromBufferAttribute(position!, i);
    core.copy(p).clamp(inner.clone().negate(), inner);
    out.copy(p).sub(core).normalize();
    const [u, v, t] = [p.x / half.x, p.y / half.y, p.z / half.z];
    const middle = Math.max(0, Math.abs(out.y) * (1 - u * u) * (1 - t * t) + Math.abs(out.x) * (1 - v * v) * (1 - t * t) + Math.abs(out.z) * (1 - u * u) * (1 - v * v));
    const fold = wrinkles ? wrinkles * wobble(p.x * 17 + seed * 3, p.y * 17, p.z * 17 - seed) : 0;
    p.copy(core).addScaledVector(out, r + bulge * Math.sqrt(middle) + fold);
    shape?.(p);
    position!.setXYZ(i, p.x, p.y, p.z);
  }
  return inMetres(smooth(geometry), 'flat', false);
}

/** Een vlak dat overal heen kan buigen: doek, papier, een blad. `at` krijgt u en v van 0 tot 1; `size` is de maat in meters voor het weefsel. */
export function sheet(across: number, along: number, size: readonly [number, number], at: (u: number, v: number) => Triple): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, across, along);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [u, v] = [position!.getX(i) + 0.5, position!.getY(i) + 0.5];
    position!.setXYZ(i, ...at(u, v));
    uv!.setXY(i, u * size[0], v * size[1]);
  }
  geometry.computeVertexNormals();
  return geometry;
}

interface DrapeOptions {
  folds: number;
  /** Zo ver steken de plooien naar voren en naar achteren. */
  depth: number;
  seed?: number;
  /** Zo fijn is het doek van boven naar beneden verdeeld. Nodig voor een bies. */
  rows?: number;
}

/** Doek dat in plooien hangt. Loopt over x, van y = 0 omlaag tot -`height`. De plooien zijn boven smal en vallen onderaan ruimer. */
export function drape(width: number, height: number, { folds, depth, seed = 1, rows = 16 }: DrapeOptions): THREE.BufferGeometry {
  const steps = fine(folds * 10);
  return sheet(steps, fine(rows), [width * 1.6, height], (u, v) => {
    const down = 1 - v;
    const phase = 2 * Math.PI * folds * (u + 0.012 * wobble(u * 9, seed, 0)) + 0.5 * wobble(u * 5 + seed, down * 1.6, 2) * down;
    const size = depth * (0.62 + 0.38 * down) * (0.82 + 0.18 * wobble(u * folds * 0.9, seed, 5));
    // Een plooi is rond aan de voorkant en steil opzij.
    const lean = 0.28 * Math.sin(2 * phase);
    const [x, z] = [(u - 0.5) * width - (width / folds) * 0.12 * Math.sin(2 * phase) * down, size * Math.sin(phase + lean)];
    return [x, -down * height + 0.006 * wobble(u * 7, seed, 1) * down, z];
  });
}

/** Een gedraaide vorm met de uv in meters. De punten zijn [straal, hoogte], van onder naar boven. */
export function turned(points: readonly (readonly [number, number])[], sides = 24): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), fine(sides));
  const { uv } = geometry.attributes;
  const most = Math.max(...points.map(([r]) => r));
  let length = 0;
  points.forEach((point, i) => i && (length += Math.hypot(point[0] - points[i - 1]![0], point[1] - points[i - 1]![1])));
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * most * Math.PI * 2, uv!.getY(i) * length);
  geometry.userData.upright = true;
  return geometry;
}

/** Een buis langs punten, zoals een kraan of een handvat. */
export function tube(points: readonly Triple[], radius: number, sides = 10, steps = points.length * 5): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  const geometry = new THREE.TubeGeometry(curve, fine(steps), radius, fine(sides));
  const { uv } = geometry.attributes;
  const length = curve.getLength();
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * length, uv!.getY(i) * radius * Math.PI * 2);
  return geometry;
}

/** Een lijst met een vast profiel over de lengte x. Het profiel loopt over [z, y], en de voorkant kijkt naar +z. */
function moulding(profile: readonly (readonly [number, number])[], length: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  let run = 0;
  for (let i = 0; i + 1 < profile.length; i++) {
    const [[z0, y0], [z1, y1]] = [profile[i]!, profile[i + 1]!];
    const next = run + Math.hypot(z1 - z0, y1 - y0);
    const [a, b] = [-length / 2, length / 2];
    for (const [x, z, y, v] of [[a, z0, y0, run], [b, z0, y0, run], [b, z1, y1, next], [a, z0, y0, run], [b, z1, y1, next], [a, z1, y1, next]] as const) {
      positions.push(x, y, z);
      uvs.push(x, v);
    }
    run = next;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

const SKIRTING = [[0.017, 0], [0.017, 0.086], [0.0145, 0.092], [0.0145, 0.098], [0.009, 0.106], [0.006, 0.117], [0, 0.12]] as const;
const CORNICE = [[0, -0.085], [0.01, -0.082], [0.012, -0.07], [0.03, -0.042], [0.052, -0.022], [0.066, -0.016], [0.068, -0.004], [0.075, 0]] as const;

interface PutOptions {
  color?: Color | ((point: THREE.Vector3) => Color);
  turn?: Triple;
  /** Staat dit in de zon? Alleen dan heeft het een schaduw nodig. */
  casts?: boolean;
  bevel?: number;
  grain?: Grain;
  /** Naam van het ding, als dat een ander is dan de naam van de groep. */
  name?: string;
}

/** Een voorwerp dat je uit losse stukken opbouwt. Alles hangt direct aan de groep, die de naam van het voorwerp draagt. */
export class Piece {
  readonly root = new THREE.Group();

  constructor({ name, x = 0, z = 0, turn = 0, raise = 0 }: { name: string; x?: number; z?: number; turn?: number; raise?: number }, private readonly casts = false) {
    this.root.name = name;
    this.root.position.set(x, raise, z);
    this.root.rotation.y = turn;
  }

  put(geometry: THREE.BufferGeometry, material: THREE.Material, [x, y, z]: Triple, { color, turn, casts = this.casts, name }: PutOptions = {}): THREE.Mesh {
    if (material.vertexColors) tinted(geometry, color ?? '#ffffff');
    if (geometry.userData.upright && grainOf(material) === 'long') {
      // Bij gedraaid hout loopt de nerf met de as mee.
      const { uv } = geometry.attributes;
      for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getY(i), uv!.getX(i));
    }
    const mesh = new THREE.Mesh(geometry, material);
    if (name) mesh.name = name;
    mesh.position.set(x, y, z);
    if (turn) mesh.rotation.set(...turn);
    mesh.receiveShadow = true;
    mesh.castShadow = casts;
    this.root.add(mesh);
    return mesh;
  }

  /** Een plank of blok. `at` is het midden van de onderkant, zoals in de map. */
  block(material: THREE.Material, [w, h, d]: Triple, [x, y, z]: Triple, options: PutOptions = {}): THREE.Mesh {
    return this.put(slab(w, h, d, options.grain ?? grainOf(material), options.bevel ?? 0.004), material, [x, y + h / 2, z], options);
  }

  /** Neemt een kant-en-klaar voorwerp op, zoals een lamp. */
  take(object: THREE.Object3D, [x, y, z]: Triple, turn = 0): void {
    object.position.set(x, y, z);
    object.rotation.y = turn;
    object.name = this.root.name;
    object.traverse((part) => {
      if (part instanceof THREE.Mesh) part.name = this.root.name;
      if (!this.casts) part.castShadow = false;
    });
    this.root.add(object);
  }
}

/** Een rechthoekig gat in een muur, langs de muur gemeten. */
export interface Hole { from: number; to: number; bottom: number; top: number }

/** De vier kanten van een kamer. `inward` wijst de kamer in. */
export interface Side { axis: 'x' | 'z'; at: number; from: number; to: number; inward: 1 | -1 }

/** Zet iets wat langs x gebouwd is en naar +z kijkt tegen een muur. `along` is de plek langs de muur. */
export function against(side: Side, along: number, y: number, away = 0): { at: Triple; turn: Triple } {
  const out = side.at + side.inward * away;
  return side.axis === 'z'
    ? { at: [along, y, out], turn: [0, side.inward > 0 ? 0 : Math.PI, 0] }
    : { at: [out, y, along], turn: [0, (side.inward * Math.PI) / 2, 0] };
}

/** Een stuk muur met gaten, precies op de rand van de kamer. De uv loopt door over de hele muur. */
export function wallFace(side: Side, bottom: number, top: number, holes: readonly Hole[]): THREE.BufferGeometry {
  // Een gat tot op de vloer is een hap uit de rand.
  const floor = holes.filter((hole) => hole.bottom <= bottom && hole.top > bottom).sort((a, b) => a.from - b.from);
  const outline: [number, number][] = [
    [side.from, bottom],
    ...floor.flatMap(({ from, to, top: high }): [number, number][] => [[from, bottom], [from, Math.min(high, top)], [to, Math.min(high, top)], [to, bottom]]),
    [side.to, bottom], [side.to, top], [side.from, top],
  ];
  const shape = new THREE.Shape(outline.map(([along, y]) => new THREE.Vector2(along, y)));
  for (const { from, to, bottom: low, top: high } of holes) {
    if (low <= bottom || high >= top + 0.001) continue;
    shape.holes.push(new THREE.Path([[from, low], [from, high], [to, high], [to, low]].map(([along, y]) => new THREE.Vector2(along, y))));
  }
  const geometry = new THREE.ShapeGeometry(shape);
  // De tekening ligt in x en y en kijkt naar +z.
  const { position, uv, normal } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [along, y] = [position!.getX(i), position!.getY(i)];
    uv!.setXY(i, along * (side.axis === 'x' ? -side.inward : side.inward), y);
    if (side.axis === 'z') position!.setXYZ(i, along, y, side.at);
    else position!.setXYZ(i, side.at, y, along);
    normal!.setXYZ(i, side.axis === 'x' ? side.inward : 0, 0, side.axis === 'z' ? side.inward : 0);
  }
  if ((side.axis === 'z') !== (side.inward > 0)) {
    const { index } = geometry;
    for (let i = 0; i < index!.count; i += 3) {
      const [a, b] = [index!.getX(i + 1), index!.getX(i + 2)];
      index!.setX(i + 1, b);
      index!.setX(i + 2, a);
    }
  }
  return geometry.toNonIndexed();
}

/** Stukken van een muur waar geen deur zit. */
export function between(side: Side, holes: readonly Hole[], room = 0): [number, number][] {
  const parts: [number, number][] = [];
  let start = side.from;
  for (const { from, to, bottom } of [...holes].sort((a, b) => a.from - b.from)) {
    if (bottom > 0.02) continue;
    if (from - room > start) parts.push([start, from - room]);
    start = to + room;
  }
  if (side.to > start) parts.push([start, side.to]);
  return parts;
}

/** Plinten langs een muur, en een lijst onder het plafond. */
export function trim(piece: Piece, side: Side, holes: readonly Hole[], { height, skirt = '#e4dfd2', casing = 0.07 }: { height: number; skirt?: Color | null; casing?: number }): void {
  if (skirt !== null) {
    for (const [from, to] of between(side, holes, casing)) {
      const { at, turn } = against(side, (from + to) / 2, 0);
      piece.put(moulding(SKIRTING, to - from), STUFF.verf(), at, { turn, color: skirt });
    }
  }
  const { at, turn } = against(side, (side.from + side.to) / 2, height);
  piece.put(moulding(CORNICE, side.to - side.from), STUFF.stuc(), at, { turn, color: '#ebe6da' });
}

/** De lijst om een deuropening, met een blokje onderaan waar de plint tegenaan loopt. */
export function architrave(piece: Piece, side: Side, { from, to, top }: Hole, color: Color): void {
  const wide = 0.07;
  const profile = [[0, 0], [0.013, 0.001], [0.016, 0.006], [0.012, 0.012], [0.012, 0.046], [0.02, 0.052], [0.022, 0.064], [0.018, wide], [0, wide]] as const;
  const middle = (from + to) / 2;
  const up = against(side, middle, top);
  piece.put(moulding(profile, to - from + wide * 2), STUFF.verf(), up.at, { turn: up.turn, color });
  for (const [along, flip] of [[from, -1], [to, 1]] as const) {
    const { at, turn } = against(side, along, top / 2);
    // Op zijn kant gezet, met het dikke eind van de opening af.
    const isRight = flip * (side.axis === 'z' ? side.inward : -side.inward) > 0;
    const post = moulding(profile, top).rotateZ(isRight ? -Math.PI / 2 : Math.PI / 2);
    piece.put(post, STUFF.verf(), at, { turn, color });
    piece.put(slab(wide + 0.008, 0.15, 0.024, 'long', 0.003), STUFF.verf(), against(side, along + (flip * wide) / 2, 0.075, 0.012).at, { turn, color });
  }
}

interface DoorOptions { panels?: readonly (readonly [bottom: number, top: number])[]; columns?: number; thick?: number; stile?: number }

/** Een paneeldeur. Staat op de vloer met het midden op x = 0 en kijkt naar +z, met de achterkant op z = 0. */
export function panelled(w: number, h: number, { panels = [[0.2, 0.86], [1.02, h - 0.12]], columns = 2, thick = 0.035, stile = 0.105 }: DoorOptions = {}): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bar = (wide: number, tall: number, deep: number, x: number, y: number, z: number, grain: Grain = 'long', bevel = 0.003) => parts.push(slab(wide, tall, deep, grain, bevel).translate(x, y, z));
  const inner = (w - stile * 2 - (columns - 1) * stile * 0.8) / columns;
  for (const side of [-1, 1]) bar(stile, h, thick, (side * (w - stile)) / 2, h / 2, thick / 2);
  let low = 0;
  for (const [bottom, top] of [...panels, [h, h] as const]) {
    bar(w - stile * 2, bottom === h ? h - low : bottom - low, thick, 0, (low + bottom) / 2, thick / 2);
    low = top;
    if (bottom === h) break;
    for (let c = 0; c < columns; c++) {
      const x = -w / 2 + stile + inner / 2 + c * (inner + stile * 0.8);
      const tall = top - bottom;
      if (c) bar(stile * 0.8, tall, thick, x - inner / 2 - stile * 0.4, (bottom + top) / 2, thick / 2);
      // Het paneel ligt dieper, met een schuine rand en een verhoogd midden.
      bar(inner, tall, 0.008, x, (bottom + top) / 2, thick - 0.016, 'long', 0.001);
      bar(inner - 0.09, tall - 0.09, 0.01, x, (bottom + top) / 2, thick - 0.0085, 'long', 0.007);
      for (const s of [-1, 1]) {
        bar(0.011, tall, 0.011, x + (s * (inner - 0.011)) / 2, (bottom + top) / 2, thick - 0.009, 'long', 0.005);
        bar(inner, 0.011, 0.011, x, (bottom + top) / 2 + (s * (tall - 0.011)) / 2, thick - 0.009, 'long', 0.005);
      }
    }
  }
  return join(parts);
}

/** Voorkant van een kastje of la: een raamwerk met een plat paneel erin. Midden op de oorsprong, kijkt naar +z. */
export function shaker(w: number, h: number, rail = 0.055): THREE.BufferGeometry {
  const thick = 0.02;
  const parts = [slab(w - rail * 1.9, h - rail * 1.9, 0.008, 'long', 0.001).translate(0, 0, -0.004)];
  for (const side of [-1, 1]) {
    parts.push(slab(rail, h, thick, 'long', 0.0025).translate((side * (w - rail)) / 2, 0, 0));
    parts.push(slab(w - rail * 2, rail, thick, 'long', 0.0025).translate(0, (side * (h - rail)) / 2, 0));
  }
  return join(parts);
}

/** Een ronde knop die naar +z uitsteekt. */
export const knob = (r = 0.014) => turned([[r * 0.5, 0], [r * 0.42, r * 0.5], [r * 0.5, r * 0.8], [r * 0.95, r * 1.15], [r, r * 1.5], [r * 0.8, r * 1.85], [r * 0.35, r * 2], [0, r * 2.02]], 16).rotateX(Math.PI / 2);

/** Een komgreep zoals op oude laden: een halve schelp die naar beneden open is. */
export function cupPull(w = 0.085): THREE.BufferGeometry {
  const n = fine(12);
  return sheet(n, fine(6), [w, 0.04], (u, v) => {
    const a = u * Math.PI;
    const b = (v * Math.PI) / 2;
    return [(-Math.cos(a) * w) / 2, 0.02 * Math.sin(a) ** 0.6 * Math.sin(b) - 0.004, 0.026 * Math.sin(a) ** 0.7 * Math.cos(b)];
  });
}

/** Een staaf met twee pootjes, langs x. */
export const barHandle = (length: number, out = 0.032, r = 0.006) => join([
  tube([[-length / 2, 0, out], [0, 0, out], [length / 2, 0, out]], r, 10, 4),
  ...[-1, 1].map((side) => tube([[side * (length / 2 - 0.025), 0, 0], [side * (length / 2 - 0.025), 0, out]], r * 0.8, 8, 2)),
]);

/** Een rij boeken met de ruggen naar +z, van links naar rechts over x. De hoogte en dikte verschillen, en hier en daar leunt er een. */
export function books(piece: Piece, material: THREE.Material, width: number, tallest: number, [x, y, z]: Triple, seed: number, colors: readonly string[], options: PutOptions = {}): void {
  const random = seededRandom(seed * 977 + 13);
  let at = -width / 2;
  while (at < width / 2 - 0.012) {
    const thick = Math.min(width / 2 - at, 0.014 + random() * 0.03);
    const tall = tallest * (0.72 + random() * 0.28);
    const deep = 0.12 + random() * 0.05;
    const color = colors[Math.floor(random() * colors.length)]!;
    const place = (geometry: THREE.BufferGeometry, up: number, out: number, tint: Color) => piece.put(geometry, material, [x + at + thick / 2, y + up, z + out], { ...options, color: tint });
    place(soft(thick - 0.001, tall, deep, { round: Math.min(0.006, thick * 0.35), bulge: 0.0006, step: 0.12 }), tall / 2, -deep / 2, color);
    // Een titel op de rug, als een lichter vlakje en twee lijntjes.
    if (thick > 0.018 && random() > 0.25) {
      const light = new THREE.Color(color).lerp(new THREE.Color('#e8d9b0'), 0.75);
      place(slab(thick * 0.66, tall * (0.12 + random() * 0.2), 0.0016, 'flat', 0.0004), tall * (0.6 + random() * 0.1), 0.0004, light);
      for (const up of [0.1, 0.13, 0.9]) place(slab(thick * 0.8, 0.0022, 0.0016, 'flat', 0.0004), tall * up, 0.0004, light);
    }
    at += thick + (random() > 0.9 ? 0.012 : 0.0006);
  }
}

const WINDOW_AT = 0.13;
/** Een raam in een dikke muur: dagkanten, een kozijn met roeden, glas en een vensterbank. */
export function windowNiche(piece: Piece, side: Side, { from, to, bottom, top, sunny }: Daylight, { columns = 2, bars = [2, 3], color = '#e8e3d6', sill = '#e8e3d6', depth = WINDOW_AT }: { columns?: number; bars?: readonly [number, number]; color?: Color; sill?: Color | null; depth?: number } = {}): void {
  const [width, height] = [to - from, top - bottom];
  const middle = (from + to) / 2;
  const casts = sunny !== undefined;
  /** In het vlak van het raam: x opzij, y omhoog vanaf het midden, `away` de kamer in. */
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, away: number, tint: Color, shades = casts) => {
    const { at, turn } = against(side, middle, bottom + height / 2, away);
    const [sin, cos] = [Math.sin(turn[1]), Math.cos(turn[1])];
    return piece.put(geometry, material, [at[0] + cos * x, at[1] + y, at[2] - sin * x], { turn, color: tint, casts: shades });
  };
  if (depth > 0.03) {
    // De dagkanten, van de muur tot het kozijn. Net iets naar binnen, anders vechten ze met de rand van het gat.
    for (const s of [-1, 1]) {
      put(new THREE.PlaneGeometry(depth, height).rotateY((-s * Math.PI) / 2), STUFF.stuc(), s * (width / 2 - 0.003), 0, -depth / 2, '#ebe6da', false);
      put(new THREE.PlaneGeometry(width, depth).rotateX((s * Math.PI) / 2), STUFF.stuc(), 0, s * (height / 2 - 0.003), -depth / 2, '#ebe6da', false);
    }
  }
  const beam = (w: number, h: number, d: number, x: number, y: number, out: number, bevel = 0.004) => put(slab(w, h, d, 'long', bevel), STUFF.verf(), x, y, out - depth, color);
  const [frame, sash, bar] = [0.05, 0.042, 0.018];
  for (const s of [-1, 1]) {
    beam(frame, height, 0.07, (s * (width - frame)) / 2, 0, 0.02);
    beam(width - frame * 2, frame, 0.07, 0, (s * (height - frame)) / 2, 0.02);
  }
  const each = (width - frame * 2 - (columns - 1) * frame) / columns;
  const tall = height - frame * 2;
  for (let c = 0; c < columns; c++) {
    const x = -width / 2 + frame + each / 2 + c * (each + frame);
    if (c) beam(frame, tall, 0.07, x - each / 2 - frame / 2, 0, 0.02);
    for (const s of [-1, 1]) {
      beam(sash, tall - 0.004, 0.04, x + (s * (each - sash - 0.004)) / 2, 0, 0.012);
      beam(each - sash * 2, sash, 0.04, x, (s * (tall - sash - 0.004)) / 2, 0.012);
    }
    for (let i = 1; i < bars[0]; i++) beam(bar, tall - sash * 2, 0.03, x + (i / bars[0] - 0.5) * (each - sash * 2), 0, 0.01, 0.005);
    for (let i = 1; i < bars[1]; i++) beam(each - sash * 2, bar, 0.03, x, (i / bars[1] - 0.5) * (tall - sash * 2), 0.009, 0.005);
    // Een raamhendel.
    if (columns > 1) put(tube([[0, 0, 0], [0, 0, 0.022], [0, -0.03, 0.026], [0, -0.085, 0.024]], 0.0055, 8, 10), STUFF.chroom(), x + (c === 0 ? 1 : -1) * (each / 2 - sash / 2), -0.05, 0.032 - depth, '#b89a5c', false);
  }
  put(new THREE.PlaneGeometry(width - frame, height - frame), gardenGlass(), 0, 0, -depth, '#ffffff', false);
  if (sill !== null) put(slab(width + 0.12, 0.03, depth + 0.06, 'long', 0.008), STUFF.verf(), 0, -height / 2 - 0.004, -depth / 2 + 0.03, sill, false);
}

let edge: THREE.Material | null = null;

/** Zachte donkere randen langs de muren, alleen als er geen omgevingsschaduw is om dat te doen. */
export function floorShade(piece: Piece, { minX, maxX, minZ, maxZ }: { minX: number; maxX: number; minZ: number; maxZ: number }): void {
  if (quality().post) return;
  edge ??= new THREE.MeshBasicMaterial({ map: wallShadow(), transparent: true, opacity: 0.4, depthWrite: false });
  const [x, z, w, d] = [(minX + maxX) / 2, (minZ + maxZ) / 2, maxX - minX, maxZ - minZ];
  for (const [atX, atZ, length, turn] of [[x, minZ, w, 0], [x, maxZ, w, Math.PI], [minX, z, d, Math.PI / 2], [maxX, z, d, -Math.PI / 2]] as const) {
    piece.put(new THREE.PlaneGeometry(length, 0.4).rotateX(-Math.PI / 2).translate(0, 0, 0.2), edge, [atX, 0.012, atZ], { turn: [0, turn, 0] });
  }
}
