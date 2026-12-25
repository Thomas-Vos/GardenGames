import type { Cell } from '../surfaces/plumage';
import type { Coat, Dab, Level, Pull, Rgb, Spine } from './coat';
import { add, clamp, cross, dot, lerp, minus, spin, times, unit, type Flesh, type Skin, type V3 } from './flesh';
import type { Steps } from './steps';

/** Een plek op de huid waar een veer in zit. */
export interface Pore { at: V3; normal: V3 }

/** Zijde van de vakjes waarin we poriën terugzoeken, in meters. */
const BIN = 0.01;

/** Verdeelt veren over de huid. `gap` geeft hoe ver ze daar uit elkaar staan, of 0 waar er geen horen. */
export function* scatter(flesh: Flesh, { positions, index }: Skin, gap: (at: V3) => number, random: () => number): Steps<Pore[]> {
  const pores: Pore[] = [];
  const corner = (i: number): V3 => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
  // Per hoekpunt van de huid één keer opzoeken hoe dicht de veren er staan.
  const spaces = new Float64Array(positions.length / 3);
  for (let i = 0; i < spaces.length; i++) {
    spaces[i] = gap(corner(i));
    if (i % 256 === 0) yield;
  }
  const triangles: { a: V3; b: V3; c: V3; space: number; tries: number }[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const space = Math.max(spaces[index[i]!]!, spaces[index[i + 1]!]!, spaces[index[i + 2]!]!);
    if (space > 0) {
      const [a, b, c] = [corner(index[i]!), corner(index[i + 1]!), corner(index[i + 2]!)];
      triangles.push({ a, b, c, space, tries: Math.hypot(...cross(minus(b, a), minus(c, a))) / 2 / space ** 2 });
    }
    if (i % 1536 === 0) yield;
  }

  // Alle vakjes rond de vogel. Elk vakje weet zijn laatste porie, en elke porie de vorige in hetzelfde vakje.
  const [low, high] = [[0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < positions.length; i++) {
    const bin = Math.floor(positions[i]! / BIN);
    low[i % 3] = Math.min(low[i % 3]!, bin);
    high[i % 3] = Math.max(high[i % 3]!, bin);
  }
  const [lowX, lowY, lowZ] = low as [number, number, number];
  const [wide, tall, deep] = high.map((bin, k) => bin - low[k]! + 1) as [number, number, number];
  const latest = new Int32Array(wide * tall * deep).fill(-1);
  const earlier: number[] = [];
  const isFree = (x: number, y: number, z: number, space: number) => {
    // Alleen de vakjes doorzoeken waar een veer kan zitten die te dichtbij staat.
    const toX = Math.min(wide - 1, Math.floor((x + space) / BIN) - lowX);
    const toY = Math.min(tall - 1, Math.floor((y + space) / BIN) - lowY);
    const toZ = Math.min(deep - 1, Math.floor((z + space) / BIN) - lowZ);
    for (let k = Math.max(0, Math.floor((z - space) / BIN) - lowZ); k <= toZ; k++) for (let j = Math.max(0, Math.floor((y - space) / BIN) - lowY); j <= toY; j++) for (let i = Math.max(0, Math.floor((x - space) / BIN) - lowX); i <= toX; i++) {
      for (let other = latest[i + wide * (j + tall * k)]!; other >= 0; other = earlier[other]!) {
        const { at } = pores[other]!;
        const dx = x - at[0], dy = y - at[1], dz = z - at[2];
        if (dx * dx + dy * dy + dz * dz < space * space) return false;
      }
    }
    return true;
  };
  for (let round = 0; round < 7; round++) for (const [i, { a, b, c, space, tries }] of triangles.entries()) {
    for (let left = tries + random(); left >= 1; left--) {
      let u = random(), v = random();
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v;
      const y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
      const z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v;
      if (!isFree(x, y, z, space)) continue;
      const bin = Math.floor(x / BIN) - lowX + wide * (Math.floor(y / BIN) - lowY + tall * (Math.floor(z / BIN) - lowZ));
      earlier.push(latest[bin]!);
      latest[bin] = pores.length;
      const at: V3 = [x, y, z];
      pores.push({ at, normal: flesh.normal(at) });
    }
    if (i % 256 === 0) yield;
  }
  return pores;
}

export interface Contour {
  cell: Cell | (() => Cell);
  length: number;
  width: number;
  /** De kleuren, als bekend is hoe open het daar is. Zie `Coat`: die vraagt dit pas bij het verven. */
  dab: (open: number) => Dab;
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
export function* dress(coat: Coat, flesh: Flesh, skin: Skin, style: Style, pull: (at: V3) => Pull, level: Level, coarse: number, random: () => number): Steps<void> {
  const cover = 0.49 * coarse;
  const gap = (at: V3) => (style(at, [0, 1, 0])?.width ?? 0) * cover;
  for (const [i, pore] of (yield* scatter(flesh, skin, gap, random)).entries()) {
    if (i % 16 === 0) yield;
    const contour = style(pore.at, pore.normal);
    if (!contour) continue;
    const size = (0.86 + random() * 0.3) * coarse;
    const rows = coarse > 1 ? 1 : (contour.rows ?? 2);
    const shaped = { ...contour, length: contour.length * (coarse > 1 ? 1 + (coarse - 1) * 0.6 : 1) * (0.88 + random() * 0.26) };
    // Elke veer is een tikje lichter of donkerder dan zijn buren.
    const tone = 0.93 + random() * 0.14;
    const open = flesh.openness(pore.at, pore.normal);
    coat.vane(hug(flesh, pore, shaped, rows, random), {
      cell: contour.cell, width: contour.width * size, taper: contour.taper, camber: 0.14, columns: coarse > 1 ? 1 : contour.columns, blend: 0.82, pull, level,
      dab: () => {
        const dab = contour.dab(open);
        return { ...dab, open: (dab.open ?? 1) * tone };
      },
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
export function* wingRow(coat: Coat, row: WingRow, wings: readonly [number, number], body: number, random: () => number): Steps<void> {
  const { count, camber = 0.22, taper, columns, blend = 0.3, still = 0, loose = true, level } = row;
  for (let i = 0; i < count; i++) {
    if (i % 4 === 0) yield;
    const a = count > 1 ? i / (count - 1) : 0;
    const length = row.length(a) * (0.97 + random() * 0.06);
    const place = clamp(a + (random() - 0.5) * (row.messy ?? 0) / count);
    const [fold, open] = [row.fold(place, length, i), row.open(place, length, i)];
    for (const [k, joint] of wings.entries()) {
      const turned = (line: readonly Spine[]) => (k === 1 ? line : line.map(({ at, along, up }) => ({ at: flipX(at), along: flipX(along), up: flipX(up) })));
      const tone = 0.9 + random() * 0.2;
      coat.vane(turned(fold), {
        cell: () => (typeof row.cell === 'function' ? row.cell(a) : row.cell), width: row.width(a), camber, taper, columns, blend, loose, mirror: k === 0, level, open: turned(open),
        dab: (t) => {
          const dab = row.dab(a, t);
          return { ...dab, open: (dab.open ?? 1) * tone };
        },
        pull: still > 0 ? [[joint, 1 - still], [body, still]] : [[joint, 1]],
      });
    }
  }
}
