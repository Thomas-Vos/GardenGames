import * as THREE from 'three';
import { CELLS, PLUMAGE_GRID, type Cell } from '../surfaces/plumage';
import { add, clamp, cross, dot, lerp, minus, spin, times, unit, type Flesh, type Skin, type V3 } from './flesh';
import { atOnce, pour, type Steps } from './steps';

/** Een kleur zoals de shader hem rekent. */
export type Rgb = V3;

const known = new Map<string, Rgb>();
/** Van een kleur uit een kleurkiezer naar een rekenkleur. */
export function ink(hex: string): Rgb {
  let color = known.get(hex);
  if (!color) {
    const { r, g, b } = new THREE.Color(hex);
    known.set(hex, (color = [r, g, b]));
  }
  return color;
}

/** Hoe een stukje vogel eruitziet. */
export interface Dab {
  base: Rgb;
  /** De tweede kleur, op de plek van het patroon in het plaatje. */
  accent?: Rgb;
  /** Glans die van kleur verschiet: boven nul groen en paars zoals een duivennek, onder nul groen zoals een zwarte kip. */
  sheen?: number;
  /** Hoeveel licht erdoorheen komt en erin blijft hangen. Standaard 0.3, zoals een veer. */
  soft?: number;
  /** Hoe donker het hier is door wat eromheen zit. 1 is open. */
  open?: number;
}

/** Welke gewrichten een punt meenemen, en hoe sterk. Hooguit vier. */
export type Pull = readonly (readonly [joint: number, weight: number])[];

/** Waar iets te zien is: `solid` ook in de schaduw en van ver, `far` alleen van ver, `near` alleen van dichtbij, `both` dichtbij en in de schaduw. */
export type Level = 'near' | 'far' | 'solid' | 'both';

/** Een punt op de middenlijn van een veer: waar, welke kant de veer op loopt en welke kant buiten is. */
export interface Spine { at: V3; along: V3; up: V3 }

export interface QuillShape {
  at: V3;
  along: V3;
  up: V3;
  length: number;
  /** Zoveel radialen buigt de veer over zijn lengte naar binnen. */
  bend?: number;
  /** En zoveel opzij, in zijn eigen vlak. */
  sweep?: number;
}

/** De middenlijn van een losse, gebogen veer. */
export function spineOf({ at, along, up, length, bend = 0, sweep = 0 }: QuillShape, rows: number): Spine[] {
  let [here, forward, out] = [at, unit(along), unit(up)];
  out = unit(add(out, forward, -dot(out, forward)));
  const line: Spine[] = [{ at: here, along: forward, up: out }];
  for (let i = 0; i < rows; i++) {
    const side = cross(forward, out);
    forward = spin(forward, side, -bend / rows);
    out = spin(out, side, -bend / rows);
    forward = spin(forward, out, sweep / rows);
    here = add(here, forward, length / rows);
    line.push({ at: here, along: forward, up: out });
  }
  return line;
}

export interface Vane {
  cell: Cell | (() => Cell);
  width: number;
  /** Hoe breed de punt is, als deel van de breedte. */
  taper?: number;
  /** Hoe bol de veer is: de randen liggen zoveel van de halve breedte lager. */
  camber?: number;
  columns?: number;
  /** Spiegelt het plaatje, voor de andere vleugel. */
  mirror?: boolean;
  /** Los in de lucht, zoals een slagpen: dan heeft de achterkant zijn eigen licht. */
  loose?: boolean;
  /** Zoveel van de normaal komt van het lijf in plaats van de veer, zodat veren samen één zachte vorm zijn. */
  blend?: number;
  dab: Dab | ((t: number) => Dab);
  pull: Pull | ((at: V3) => Pull);
  level: Level;
  /** De middenlijn als de vleugels open zijn. */
  open?: readonly Spine[];
  openWidth?: number;
}

export interface Sheet {
  /** Aantal vakjes in elke richting. */
  size: readonly [number, number];
  at: (u: number, v: number) => V3;
  open?: (u: number, v: number) => V3;
  cell: Cell;
  /** Welk stuk van het vakje, standaard helemaal. */
  uv?: (u: number, v: number) => readonly [number, number];
  dab: Dab | ((u: number, v: number) => Dab);
  pull: Pull | ((at: V3) => Pull);
  level: Level;
  /** Draait de vorm binnenstebuiten, als het licht aan de verkeerde kant zit. Een dichte vorm zoekt dat zelf uit. */
  flip?: boolean;
}

const valueOf = <T, A extends unknown[]>(source: T | ((...args: A) => T), ...args: A): T => (typeof source === 'function' ? (source as (...args: A) => T)(...args) : source);

/** Een stuk dat in één keer geverfd wordt. */
interface Stroke {
  cell: Cell | (() => Cell);
  /** Van 0 tot 1: welk van de plaatjes van deze soort. */
  pick: number;
  loose: boolean;
  /** Eerste punt, en het punt na het laatste. */
  start: number;
  end: number;
  /** Zoveel punten achter elkaar krijgen dezelfde kleur. */
  every: number;
  dab: (step: number) => Dab;
}

/**
 * Verzamelt alles van een vogel in één vorm. De kleuren vragen we pas bij `build`. Zo kan dezelfde vorm nog eens in andere
 * kleuren: het duurt lang om uit te rekenen waar elke veer zit, en verven is zo gebeurd.
 */
export class Coat {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  /** Plek binnen het vakje van het plaatje, van 0 tot 1. */
  private readonly spot: number[] = [];
  private readonly strokes: Stroke[] = [];
  private readonly joints: number[] = [];
  private readonly weights: number[] = [];
  /** Verschil met de stand met open vleugels. */
  private readonly openPosition: number[] = [];
  private readonly openNormal: number[] = [];
  private readonly lists: Record<'solid' | 'far' | 'near', number[]> = { solid: [], far: [], near: [] };
  /** Punten langs de buitenkant, om te weten hoe de vogel blijft liggen als hij omvalt. */
  private readonly hull: number[] = [];
  private sewn: { box: THREE.Box3; outline: Float32Array; index: THREE.BufferAttribute; attributes: Record<string, THREE.BufferAttribute>; morphs: Record<'position' | 'normal', THREE.BufferAttribute[]> } | null = null;

  /** Zonder `rich` blijft het bij de eenvoudige vogel voor ver weg, zoals op een telefoon. */
  constructor(private readonly random: () => number, readonly rich: boolean) {}

  get count(): number {
    return this.position.length / 3;
  }

  private point(at: V3, normal: V3, u: number, v: number, pull: Pull, openAt = at, openNormal = normal): void {
    this.position.push(at[0], at[1], at[2]);
    this.normal.push(normal[0], normal[1], normal[2]);
    this.spot.push(u, v);
    let sum = 0;
    for (let i = 0; i < 4; i++) sum += pull[i]?.[1] ?? 0;
    for (let i = 0; i < 4; i++) {
      this.joints.push(pull[i]?.[0] ?? 0);
      this.weights.push((pull[i]?.[1] ?? 0) / sum);
    }
    this.openPosition.push(openAt[0] - at[0], openAt[1] - at[1], openAt[2] - at[2]);
    this.openNormal.push(openNormal[0] - normal[0], openNormal[1] - normal[1], openNormal[2] - normal[2]);
  }

  private faces(index: readonly number[], level: Level): void {
    const { solid, far, near } = this.lists;
    const push = (list: number[]) => {
      for (const i of index) list.push(i);
    };
    if (level === 'solid' || level === 'both') push(solid);
    if (level === 'far') push(far);
    if (this.rich && (level === 'near' || level === 'both')) push(near);
  }

  /** Eén veer langs een middenlijn. */
  vane(line: readonly Spine[], { cell, width, taper = 1, camber = 0.25, columns = 2, mirror = false, loose = false, blend = 0, dab, pull, level, open, openWidth = width }: Vane): void {
    const pick = this.random();
    const start = this.count;
    const rows = line.length - 1;
    const place = ({ at, along, up }: Spine, t: number, s: number, wide: number, body: V3) => {
      const side = cross(along, up);
      const half = (wide / 2) * lerp(1, taper, t);
      const point = add(add(at, side, s * half), up, -camber * half * s * s);
      const own = unit(add(up, side, s * camber * 2));
      return { point, normal: blend > 0 ? unit(add(times(own, 1 - blend), body, blend)) : own };
    };
    line.forEach((spine, i) => {
      const t = i / rows;
      const joints = valueOf(pull, spine.at);
      const share = lerp(1, taper, t);
      for (let c = 0; c <= columns; c++) {
        const s = (c / columns) * 2 - 1;
        const { point, normal } = place(spine, t, s, width, spine.up);
        const wide = open?.[i] && place(open[i]!, t, s, openWidth, open[i]!.up);
        // Een smalle punt toont ook alleen het midden van het plaatje.
        const across = 0.5 + s * 0.5 * share * (mirror ? -1 : 1);
        this.point(point, normal, lerp(0.01, 0.99, across), lerp(0.005, 0.995, t), joints, wide?.point, wide?.normal);
      }
    });
    this.strokes.push({ cell, pick, loose, start, end: this.count, every: columns + 1, dab: (i) => valueOf(dab, i / rows) });
    const index: number[] = [];
    for (let i = 0; i < rows; i++) for (let c = 0; c < columns; c++) {
      const a = start + i * (columns + 1) + c;
      const [b, d, e] = [a + 1, a + columns + 1, a + columns + 2];
      // Zo gedraaid dat `up` de voorkant is.
      index.push(a, b, d, b, e, d);
    }
    this.faces(index, level);
    if (level === 'solid' || level === 'both') this.hull.push(...line[rows]!.at);
  }

  /** Een glad vlak dat door een formule beschreven wordt: een poot, een snavel, een oog. */
  sheet(sheet: Sheet): void {
    atOnce(this.weave(sheet));
  }

  /** Hetzelfde in stukjes, voor een formule die veel rekenwerk kost. */
  *weave({ size: [nu, nv], at, open, cell, uv = (u, v) => [u, v], dab, pull, level, flip = false }: Sheet): Steps<void> {
    const pick = this.random();
    const start = this.count;
    const e = 0.004;
    const normalOf = (shape: (u: number, v: number) => V3, u: number, v: number) => {
      // Aan een spits einde draait de vorm in één punt samen: meet dan een stukje verderop.
      const v0 = clamp(v, e * 3, 1 - e * 3);
      return unit(cross(minus(shape(u + e, v0), shape(u - e, v0)), minus(shape(u, v0 + e), shape(u, v0 - e))));
    };
    let sign = flip ? -1 : 1;
    if (!flip) {
      // Bij een dichte vorm wijzen de normalen van het midden af.
      let outward = 0;
      for (let i = 0; i < 8; i++) {
        const v = 0.5;
        outward += dot(normalOf(at, i / 8, v), minus(at(i / 8, v), at(i / 8 + 0.5, v)));
      }
      if (outward < 0) sign = -1;
    }
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      if (i === 0) yield;
      const [u, v] = [i / nu, j / nv];
      const place = at(u, v);
      const [s, t] = uv(u, v);
      this.point(place, times(normalOf(at, u, v), sign), lerp(0.04, 0.96, s), lerp(0.02, 0.98, t), valueOf(pull, place), open?.(u, v), open && times(normalOf(open, u, v), sign));
      if ((level === 'solid' || level === 'both') && i % 2 === 0) this.hull.push(...place);
    }
    const isPlain = typeof dab !== 'function';
    this.strokes.push({ cell, pick, loose: false, start, end: this.count, every: isPlain ? this.count - start : 1, dab: (k) => (isPlain ? dab : dab((k % (nu + 1)) / nu, Math.floor(k / (nu + 1)) / nv)) });
    const index: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = start + j * (nu + 1) + i;
      const [b, c, d] = [a + 1, a + nu + 1, a + nu + 2];
      if (sign > 0) index.push(a, b, c, b, d, c);
      else index.push(a, c, b, b, c, d);
    }
    this.faces(index, level);
  }

  /** De huid onder de veren. `dab` geeft per punt hoe je later aan de kleur komt. */
  *skin(flesh: Flesh, box: readonly [V3, V3], size: number, sink: number, cell: Cell, dab: (at: V3, normal: V3) => () => Dab, pull: (at: V3) => Pull, level: Level): Steps<Skin> {
    const skin = yield* flesh.mesh(...box, size);
    const { positions, index } = skin;
    const pick = this.random();
    const start = this.count;
    const dabs: (() => Dab)[] = [];
    for (let i = 0; i < positions.length; i += 3) {
      const at: V3 = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
      const normal = flesh.normal(at);
      const joints = pull(at);
      dabs.push(dab(at, normal));
      // Het plaatje ligt één keer over het lijf, met de naad onder de buik.
      const u = 0.5 + Math.abs(Math.atan2(normal[0], normal[1])) / Math.PI / 2;
      const v = clamp(0.5 - at[2] + (at[1] - 0.2) * 0.6);
      this.point(add(at, normal, -sink), normal, lerp(0.04, 0.96, u), lerp(0.02, 0.98, v), joints);
      if (level === 'solid' && i % 6 === 0) this.hull.push(...at);
      if (i % 48 === 0) yield;
    }
    this.strokes.push({ cell, pick, loose: false, start, end: this.count, every: 1, dab: (k) => dabs[k]!() });
    this.faces(index.map((i) => i + start), level);
    return skin;
  }

  /** Alles wat voor elke kleur hetzelfde is. */
  private *sew(): Steps<NonNullable<Coat['sewn']>> {
    if (this.sewn) return this.sewn;
    const { solid, far, near } = this.lists;
    // Alles achter elkaar: eerst wat ook een schaduw geeft, dan de rest voor ver weg, dan alles voor dichtbij.
    const index = yield* pour(new Uint32Array(solid.length + far.length + near.length), solid, far, near);
    const floats = function* (values: readonly number[], size: number): Steps<THREE.BufferAttribute> {
      return new THREE.BufferAttribute(yield* pour(new Float32Array(values.length), values), size);
    };
    const attributes = {
      position: yield* floats(this.position, 3),
      normal: yield* floats(this.normal, 3),
      skinIndex: new THREE.BufferAttribute(yield* pour(new Uint16Array(this.joints.length), this.joints), 4),
      skinWeight: yield* floats(this.weights, 4),
    };
    const morphs = { position: [yield* floats(this.openPosition, 3)], normal: [yield* floats(this.openNormal, 3)] };
    const outline = new Float32Array(this.hull);
    return (this.sewn = { box: new THREE.Box3().setFromArray(this.hull), outline, index: new THREE.BufferAttribute(index, 1), attributes, morphs });
  }

  /** De vogel, in de kleuren van nu. Alle vogels uit één jas delen hun punten, ook op de videokaart. */
  *build(): Steps<BirdShape> {
    const { box, outline, index, attributes, morphs } = yield* this.sew();
    const { count, spot, lists: { solid, far, near } } = this;
    const [uv, color, accents, look] = [2, 3, 3, 4].map((size) => new Float32Array(count * size)) as [Float32Array, Float32Array, Float32Array, Float32Array];
    for (const [i, { cell, pick, loose, start, end, every, dab }] of this.strokes.entries()) {
      const options: readonly number[] = CELLS[valueOf(cell)];
      const id = options[Math.floor(pick * options.length)]!;
      const [col, row] = [id % PLUMAGE_GRID[0], Math.floor(id / PLUMAGE_GRID[0])];
      for (let from = start; from < end; from += every) {
        const { base, accent = base, sheen = 0, soft = 0.3, open = 1 } = dab((from - start) / every);
        for (let k = from; k < from + every; k++) {
          uv[k * 2] = (col + spot[k * 2]!) / PLUMAGE_GRID[0];
          uv[k * 2 + 1] = (row + spot[k * 2 + 1]!) / PLUMAGE_GRID[1];
          color.set(base, k * 3);
          accents.set(accent, k * 3);
          look[k * 4] = sheen;
          look[k * 4 + 1] = soft;
          look[k * 4 + 2] = loose ? 1 : 0;
          look[k * 4 + 3] = open;
        }
      }
      if (i % 32 === 0) yield;
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, values, size] of [['uv', uv, 2], ['color', color, 3], ['accent', accents, 3], ['look', look, 4]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
    geometry.morphAttributes = { ...morphs };
    geometry.morphTargetsRelative = true;
    geometry.setIndex(index);
    geometry.userData.outline = outline;
    return {
      geometry, box,
      ranges: {
        shadow: [0, solid.length],
        far: [0, solid.length + far.length],
        near: near.length > 0 ? [solid.length + far.length, near.length] : [0, solid.length + far.length],
      },
    };
  }
}

export interface BirdShape {
  geometry: THREE.BufferGeometry;
  /** De vogel zoals hij staat, met dichte vleugels. */
  box: THREE.Box3;
  /** Welk deel van de driehoeken wanneer getekend wordt: begin en aantal. */
  ranges: Readonly<Record<'shadow' | 'far' | 'near', readonly [number, number]>>;
}
