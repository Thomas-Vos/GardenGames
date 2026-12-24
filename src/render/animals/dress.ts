import type { Cell } from '../surfaces/plumage';
import type { Coat, Dab, Level, Pull, Rgb, Spine } from './coat';
import { add, clamp, cross, dot, lerp, minus, spin, times, unit, type Flesh, type Skin, type V3 } from './flesh';

/** Een plek op de huid waar een veer in zit. */
export interface Pore { at: V3; normal: V3 }

/** Verdeelt veren over de huid. `gap` geeft hoe ver ze daar uit elkaar staan, of 0 waar er geen horen. */
export function scatter(flesh: Flesh, { positions, index }: { positions: readonly number[]; index: readonly number[] }, gap: (at: V3) => number, random: () => number): Pore[] {
  const pores: Pore[] = [];
  const grid = new Map<number, V3[]>();
  const cellOf = ([x, y, z]: V3): V3 => [Math.floor(x / 0.01), Math.floor(y / 0.01), Math.floor(z / 0.01)];
  const key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
  const corner = (i: number): V3 => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
  // Per hoekpunt van de huid één keer opzoeken hoe dicht de veren er staan.
  const spaces = Array.from({ length: positions.length / 3 }, (_, i) => gap(corner(i)));
  const triangles: { a: V3; b: V3; c: V3; space: number; tries: number }[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [corner(index[i]!), corner(index[i + 1]!), corner(index[i + 2]!)];
    const space = Math.max(spaces[index[i]!]!, spaces[index[i + 1]!]!, spaces[index[i + 2]!]!);
    if (space > 0) triangles.push({ a, b, c, space, tries: Math.hypot(...cross(minus(b, a), minus(c, a))) / 2 / space ** 2 });
  }
  for (let round = 0; round < 7; round++) for (const { a, b, c, space, tries } of triangles) {
    for (let left = tries + random(); left >= 1; left--) {
      let [u, v] = [random(), random()];
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const at = add(add(a, minus(b, a), u), minus(c, a), v);
      let free = true;
      // Alleen de vakjes doorzoeken waar een veer kan zitten die te dichtbij staat.
      const [low, high] = [cellOf(add(at, [-space, -space, -space])), cellOf(add(at, [space, space, space]))];
      for (let x = low[0]; x <= high[0] && free; x++) for (let y = low[1]; y <= high[1] && free; y++) for (let z = low[2]; z <= high[2] && free; z++) {
        for (const other of grid.get(key(x, y, z)) ?? []) {
          if ((at[0] - other[0]) ** 2 + (at[1] - other[1]) ** 2 + (at[2] - other[2]) ** 2 < space * space) {
            free = false;
            break;
          }
        }
      }
      if (!free) continue;
      const here = key(...cellOf(at));
      const list = grid.get(here);
      if (list) list.push(at);
      else grid.set(here, [at]);
      pores.push({ at, normal: flesh.normal(at) });
    }
  }
  return pores;
}

export interface Contour {
  cell: Cell;
  length: number;
  width: number;
  dab: Dab | ((t: number) => Dab);
  /** Hoe ver de punt van het lijf af staat, en hoe ver het begin. */
  lift: number;
  base?: number;
  /** Eigen richting. Anders die van het lijf. */
  flow?: V3;
  /** Hoe slordig de richting is, in radialen. */
  loose?: number;
  rows?: number;
  columns?: number;
  taper?: number;
}

/** De middenlijn van een veer die het lijf volgt. */
export function hug(flesh: Flesh, { at, normal }: Pore, { length, lift, base = -0.0015, flow, loose = 0.42 }: Pick<Contour, 'length' | 'lift' | 'base' | 'flow' | 'loose'>, rows: number, random: () => number): Spine[] {
  flesh.distance(...at);
  let along = flow ?? flesh.flow();
  along = unit(add(along, normal, -dot(along, normal)));
  // Geen veer ligt precies recht.
  along = spin(along, normal, (random() - 0.5) * loose);
  const rise = base + (lift - base) * (0.6 + random() * 0.8);
  const line: Spine[] = [];
  let [here, up] = [at, normal];
  const height = (t: number) => lerp(base, rise, t ** 1.3);
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    if (i > 0) {
      here = add(here, along, length / rows);
      up = flesh.normal(here);
      here = add(here, up, height(t) - flesh.distance(...here));
      const from = line[i - 1]!.at;
      along = unit(minus(here, from));
      up = unit(add(up, along, -dot(up, along)));
    } else here = add(here, normal, height(0));
    line.push({ at: here, along, up });
  }
  return line;
}

/** Mengt kleuren naar hoe zwaar ze meetellen. */
export function blendOf(colors: readonly (readonly [Rgb, number])[]): Rgb {
  let sum: V3 = [0, 0, 0];
  let total = 0;
  for (const [color, weight] of colors) {
    sum = add(sum, color, weight);
    total += weight;
  }
  return times(sum, 1 / total);
}

/** Wat er op een plek van het lijf groeit, of null waar het kaal is of iets anders zit. */
export type Style = (at: V3, normal: V3) => Contour | null;

/**
 * Bekleedt het lijf met veren. `coarse` boven 1 geeft minder, maar grotere veren, voor ver weg. Elke veer volgt de ronding
 * van het lijf en ligt met zijn punt over het begin van de volgende.
 */
export function dress(coat: Coat, flesh: Flesh, skin: Skin, style: Style, pull: (at: V3) => Pull, level: Level, coarse: number, random: () => number): void {
  const cover = 0.49 * coarse;
  const gap = (at: V3) => (style(at, [0, 1, 0])?.width ?? 0) * cover;
  for (const pore of scatter(flesh, skin, gap, random)) {
    flesh.distance(...pore.at);
    const contour = style(pore.at, pore.normal);
    if (!contour) continue;
    const size = (0.86 + random() * 0.3) * coarse;
    const rows = coarse > 1 ? 1 : (contour.rows ?? 2);
    const shaped = { ...contour, length: contour.length * (coarse > 1 ? 1 + (coarse - 1) * 0.6 : 1) * (0.88 + random() * 0.26) };
    // Elke veer is een tikje lichter of donkerder dan zijn buren.
    const tone = 0.93 + random() * 0.14;
    const shade = (dab: Dab): Dab => ({ ...dab, open: (dab.open ?? 1) * tone });
    const { dab } = contour;
    coat.vane(hug(flesh, pore, shaped, rows, random), {
      cell: contour.cell, width: contour.width * size, taper: contour.taper, camber: 0.14, columns: coarse > 1 ? 1 : contour.columns, blend: 0.82,
      dab: typeof dab === 'function' ? (t) => shade(dab(t)) : shade(dab), pull, level,
    });
  }
}

/** Eén rij veren van een vleugel, van de binnenste (a is 0) naar de buitenste (a is 1). Beschreven voor de kant met x boven nul. */
export interface WingRow {
  count: number;
  cell: Cell | ((a: number) => Cell);
  length: (a: number) => number;
  width: (a: number) => number;
  /** Middenlijn als de vleugel dicht is, en als hij open is. */
  fold: (a: number, length: number, i: number) => readonly Spine[];
  open: (a: number, length: number, i: number) => readonly Spine[];
  dab: (a: number, t: number) => Dab;
  camber?: number;
  taper?: number;
  columns?: number;
  blend?: number;
  /** Deel dat aan het lijf vastzit in plaats van aan de vleugel. */
  still?: number;
  loose?: boolean;
  /** Hoe onregelmatig de veren naast elkaar staan. */
  messy?: number;
  level: Level;
}

/** Een veer die op een vaste plek netjes langs het lijf ligt, zoals in een dichte vleugel. */
export function lay(flesh: Flesh, near: V3, flow: V3, length: number, rows: number, base: number, lift: number): Spine[] {
  const at = flesh.settle(near);
  return hug(flesh, { at, normal: flesh.normal(at) }, { length, lift, base, flow, loose: 0 }, rows, () => 0.5);
}

const flipX = ([x, y, z]: V3): V3 => [-x, y, z];

/** Zet een rij veren op allebei de vleugels. */
export function wingRow(coat: Coat, row: WingRow, wings: readonly [number, number], body: number, random: () => number): void {
  const { count, camber = 0.22, taper, columns, blend = 0.3, still = 0, loose = true, level } = row;
  for (let i = 0; i < count; i++) {
    const a = count > 1 ? i / (count - 1) : 0;
    const length = row.length(a) * (0.97 + random() * 0.06);
    const place = clamp(a + (random() - 0.5) * (row.messy ?? 0) / count);
    const [fold, open] = [row.fold(place, length, i), row.open(place, length, i)];
    const cell = typeof row.cell === 'function' ? row.cell(a) : row.cell;
    for (const [k, joint] of wings.entries()) {
      const turned = (line: readonly Spine[]) => (k === 1 ? line : line.map(({ at, along, up }) => ({ at: flipX(at), along: flipX(along), up: flipX(up) })));
      const tone = 0.95 + random() * 0.1;
      coat.vane(turned(fold), {
        cell, width: row.width(a), camber, taper, columns, blend, loose, mirror: k === 0, level, open: turned(open),
        dab: (t) => ({ ...row.dab(a, t), open: (row.dab(a, t).open ?? 1) * tone }), pull: still > 0 ? [[joint, 1 - still], [body, still]] : [[joint, 1]],
      });
    }
  }
}
