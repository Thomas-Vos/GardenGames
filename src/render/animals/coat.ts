import * as THREE from 'three';
import { CELLS, PLUMAGE_GRID, type Cell } from '../surfaces/plumage';
import { add, clamp, cross, dot, lerp, minus, spin, times, unit, type Flesh, type Skin, type V3 } from './flesh';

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
  cell: Cell;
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
  dab: Dab | ((u: number, v: number, at: V3) => Dab);
  pull: Pull | ((at: V3) => Pull);
  level: Level;
  /** Draait de vorm binnenstebuiten, als het licht aan de verkeerde kant zit. Een dichte vorm zoekt dat zelf uit. */
  flip?: boolean;
}

const valueOf = <T, A extends unknown[]>(source: T | ((...args: A) => T), ...args: A): T => (typeof source === 'function' ? (source as (...args: A) => T)(...args) : source);

/** Verzamelt alles van een vogel in één vorm. */
export class Coat {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly accent: number[] = [];
  private readonly look: number[] = [];
  private readonly joints: number[] = [];
  private readonly weights: number[] = [];
  /** Verschil met de stand met open vleugels. */
  private readonly openPosition: number[] = [];
  private readonly openNormal: number[] = [];
  private readonly lists: Record<'solid' | 'far' | 'near', number[]> = { solid: [], far: [], near: [] };
  /** Punten langs de buitenkant, om te weten hoe de vogel blijft liggen als hij omvalt. */
  private readonly hull: number[] = [];

  /** Zonder `rich` blijft het bij de eenvoudige vogel voor ver weg, zoals op een telefoon. */
  constructor(private readonly random: () => number, readonly rich: boolean) {}

  get count(): number {
    return this.position.length / 3;
  }

  private point(at: V3, normal: V3, u: number, v: number, { base, accent = base, sheen = 0, soft = 0.3, open = 1 }: Dab, loose: boolean, pull: Pull, openAt = at, openNormal = normal): void {
    this.position.push(...at);
    this.normal.push(...normal);
    this.uv.push(u, v);
    this.color.push(...base);
    this.accent.push(...accent);
    this.look.push(sheen, soft, loose ? 1 : 0, open);
    let sum = 0;
    for (let i = 0; i < 4; i++) sum += pull[i]?.[1] ?? 0;
    for (let i = 0; i < 4; i++) {
      this.joints.push(pull[i]?.[0] ?? 0);
      this.weights.push((pull[i]?.[1] ?? 0) / sum);
    }
    this.openPosition.push(...minus(openAt, at));
    this.openNormal.push(...minus(openNormal, normal));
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

  /** Het hoekpunt van een vakje in het plaatje, een klein stukje van de rand af. */
  private corner(cell: Cell): readonly [number, number] {
    const options: readonly number[] = CELLS[cell];
    const id = options[Math.floor(this.random() * options.length)]!;
    return [id % PLUMAGE_GRID[0], Math.floor(id / PLUMAGE_GRID[0])];
  }

  /** Eén veer langs een middenlijn. */
  vane(line: readonly Spine[], { cell, width, taper = 1, camber = 0.25, columns = 2, mirror = false, loose = false, blend = 0, dab, pull, level, open, openWidth = width }: Vane): void {
    const [col, row] = this.corner(cell);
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
      const look = valueOf(dab, t);
      const joints = valueOf(pull, spine.at);
      const share = lerp(1, taper, t);
      for (let c = 0; c <= columns; c++) {
        const s = (c / columns) * 2 - 1;
        const { point, normal } = place(spine, t, s, width, spine.up);
        const wide = open?.[i] && place(open[i]!, t, s, openWidth, open[i]!.up);
        // Een smalle punt toont ook alleen het midden van het plaatje.
        const across = 0.5 + s * 0.5 * share * (mirror ? -1 : 1);
        this.point(point, normal, (col + lerp(0.01, 0.99, across)) / PLUMAGE_GRID[0], (row + lerp(0.005, 0.995, t)) / PLUMAGE_GRID[1], look, loose, joints, wide?.point, wide?.normal);
      }
    });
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
  sheet({ size: [nu, nv], at, open, cell, uv = (u, v) => [u, v], dab, pull, level, flip = false }: Sheet): void {
    const [col, row] = this.corner(cell);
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
      const [u, v] = [i / nu, j / nv];
      const place = at(u, v);
      const [s, t] = uv(u, v);
      const look = valueOf(dab, u, v, place);
      const joints = valueOf(pull, place);
      this.point(place, times(normalOf(at, u, v), sign), (col + lerp(0.04, 0.96, s)) / PLUMAGE_GRID[0], (row + lerp(0.02, 0.98, t)) / PLUMAGE_GRID[1], look, false, joints,
        open?.(u, v), open && times(normalOf(open, u, v), sign));
      if ((level === 'solid' || level === 'both') && i % 2 === 0) this.hull.push(...place);
    }
    const index: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = start + j * (nu + 1) + i;
      const [b, c, d] = [a + 1, a + nu + 1, a + nu + 2];
      if (sign > 0) index.push(a, b, c, b, d, c);
      else index.push(a, c, b, b, c, d);
    }
    this.faces(index, level);
  }

  /** De huid onder de veren. */
  skin(flesh: Flesh, box: readonly [V3, V3], size: number, sink: number, cell: Cell, dab: (at: V3, normal: V3) => Dab, pull: (at: V3) => Pull, level: Level): Skin {
    const skin = flesh.mesh(...box, size);
    const { positions, index } = skin;
    const start = this.count;
    const [col, row] = this.corner(cell);
    for (let i = 0; i < positions.length; i += 3) {
      const at: V3 = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
      const normal = flesh.normal(at);
      const joints = pull(at);
      const look = dab(at, normal);
      // Het plaatje ligt één keer over het lijf, met de naad onder de buik.
      const u = 0.5 + Math.abs(Math.atan2(normal[0], normal[1])) / Math.PI / 2;
      const v = clamp(0.5 - at[2] + (at[1] - 0.2) * 0.6);
      this.point(add(at, normal, -sink), normal, (col + lerp(0.04, 0.96, u)) / PLUMAGE_GRID[0], (row + lerp(0.02, 0.98, v)) / PLUMAGE_GRID[1], look, false, joints);
      if (level === 'solid' && i % 6 === 0) this.hull.push(...at);
    }
    this.faces(index.map((i) => i + start), level);
    return skin;
  }

  build(): BirdShape {
    const { solid, far, near } = this.lists;
    const geometry = new THREE.BufferGeometry();
    const set = (name: string, values: readonly number[], size: number) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
    set('position', this.position, 3);
    set('normal', this.normal, 3);
    set('uv', this.uv, 2);
    set('color', this.color, 3);
    set('accent', this.accent, 3);
    set('look', this.look, 4);
    set('skinWeight', this.weights, 4);
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joints, 4));
    geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(this.openPosition, 3)];
    geometry.morphAttributes.normal = [new THREE.Float32BufferAttribute(this.openNormal, 3)];
    geometry.morphTargetsRelative = true;
    // Alles achter elkaar: eerst wat ook een schaduw geeft, dan de rest voor ver weg, dan alles voor dichtbij.
    const index = new Uint32Array(solid.length + far.length + near.length);
    index.set(solid, 0);
    index.set(far, solid.length);
    index.set(near, solid.length + far.length);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.userData.outline = new Float32Array(this.hull);
    const box = new THREE.Box3().setFromArray(this.hull);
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
