/**
 * Boetseren: een lijf is een stapel ballen en ledematen die vloeiend in elkaar overlopen. Daar leggen we een
 * glad net overheen. Zo zijn er geen naden tussen romp, nek en poten, en weet elk punt bij welk gewricht het hoort.
 */

import { atOnce, type Steps } from './steps';

export type Point = readonly [x: number, y: number, z: number];

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Loopt vloeiend van 0 bij `from` naar 1 bij `to`. Mag ook andersom. */
export const smooth = (from: number, to: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
export const apart = (x: number, y: number, z: number, [a, b, c]: Point) => Math.hypot(x - a, y - b, z - c);

/** Hoe ver een plek van een lijn door deze punten af ligt, en hoeveel hoger dan de lijn. */
export function toLine(x: number, y: number, z: number, line: readonly Point[]): { far: number; above: number } {
  let near = { far: Infinity, above: 0 };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
    const above = y - a[1] - dy * t;
    const far = Math.hypot(x - a[0] - dx * t, above, z - a[2] - dz * t);
    if (far < near.far) near = { far, above };
  }
  return near;
}

export interface ClayOptions {
  /** Over zoveel meter loopt dit stuk over in wat er al is. */
  blend?: number;
  /** Haalt weg in plaats van toe te voegen, zoals een oogkas of een mondhoek. */
  cut?: boolean;
  /** Hetzelfde nog eens in spiegelbeeld (links en rechts), vast aan dit andere gewricht. */
  twin?: number;
  /** Draaiing om x, y en z, in radialen. */
  turn?: Point;
  /** Platter maken: schaal langs x, y en z rond het midden. */
  squash?: Point;
}

interface Limb { a: Point; b: Point; r1: number; r2: number }

interface Piece {
  bone: number;
  blend: number;
  cut: boolean;
  /** Middelpunt en omgekeerde draaiing met schaal, als rijen van een matrix. */
  at: Point;
  frame: readonly number[] | null;
  shrink: number;
  /** Een bal (stralen) of een ledemaat (twee punten met elk een straal), gezien vanuit het midden. */
  radii?: Point;
  limb?: Limb;
  /** Verder dan dit van het midden is er zeker niets meer. */
  reach: number;
  /** Het stuk ligt altijd minstens `slope` keer de afstand tot zijn midden ver, min `room`. Voor een ronde vorm is `slope` 1. */
  slope: number;
  room: number;
}

/** De omgekeerde draaiing (eerst x, dan y, dan z) met daarna de omgekeerde schaal. */
function frameOf([rx, ry, rz]: Point, [sx, sy, sz]: Point): number[] {
  const [cx, nx, cy, ny, cz, nz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return [
    (cy * cz) / sx, (cy * nz) / sx, -ny / sx,
    (nx * ny * cz - cx * nz) / sy, (nx * ny * nz + cx * cz) / sy, (nx * cy) / sy,
    (cx * ny * cz + nx * nz) / sz, (cx * ny * nz - nx * cz) / sz, (cx * cy) / sz,
  ];
}

/** Zoveel getallen onthouden we per stuk, op een rij. Dat rekent veel sneller dan losse voorwerpen. */
const ROW = 32;
/** Waar in zo'n rij wat staat. Wat altijd nodig is staat vooraan bij elkaar. Vanaf `FORM` staan de maten van een bal of een ledemaat. */
const CUT = 0, BLEND = 1, AT = 2, ROOM = 5, STEEP = 6, SHRINK = 7, TURNED = 8, FRAME = 9, IS_LIMB = 18, FORM = 19;

function rowOf({ cut, blend, shrink, at, frame, radii, limb, slope, room }: Piece): number[] {
  const row = [cut ? 1 : 0, blend, ...at, room + 1e-7, 1 / slope, shrink, frame ? 1 : 0, ...(frame ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]), limb ? 1 : 0];
  if (!limb) return [...row, ...radii!];
  const { a, b, r1, r2 } = limb;
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  return [...row, ...a, bx, by, bz, l2, rr, l2 - rr * rr, 1 / l2, Math.sign(rr) * rr * rr, r1, r2];
}

// De functies hieronder draaien honderdduizenden keren. Daarom staan alle getallen er los in, zonder lijstjes.

function ballDistance(x: number, y: number, z: number, data: Float64Array, o: number): number {
  const rx = data[o]!, ry = data[o + 1]!, rz = data[o + 2]!;
  const ax = x / rx, ay = y / ry, az = z / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  if (k0 < 1e-4) return -Math.min(rx, ry, rz);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  return (k0 * (k0 - 1)) / Math.sqrt(bx * bx + by * by + bz * bz);
}

/** Een kegel met aan elke kant een halve bol. */
function limbDistance(x: number, y: number, z: number, data: Float64Array, o: number): number {
  const bx = data[o + 3]!, by = data[o + 4]!, bz = data[o + 5]!;
  const px = x - data[o]!, py = y - data[o + 1]!, pz = z - data[o + 2]!;
  const l2 = data[o + 6]!, rr = data[o + 7]!, a2 = data[o + 8]!, il2 = data[o + 9]!;
  const along = px * bx + py * by + pz * bz;
  const past = along - l2;
  const cx = px * l2 - bx * along, cy = py * l2 - by * along, cz = pz * l2 - bz * along;
  const x2 = cx * cx + cy * cy + cz * cz;
  const y2 = along * along * l2;
  const z2 = past * past * l2;
  const k = data[o + 10]! * x2;
  if (Math.sign(past) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - data[o + 12]!;
  if (Math.sign(along) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - data[o + 11]!;
  return (Math.sqrt(x2 * a2 * il2) + along * rr) * il2 - data[o + 11]!;
}

/** Of dit stuk zeker verder weg is dan `least`. Veel goedkoper dan de echte afstand, en de meeste stukken vallen zo al af. */
function isBeyond(data: Float64Array, o: number, x: number, y: number, z: number, least: number): boolean {
  const px = x - data[o + AT]!, py = y - data[o + AT + 1]!, pz = z - data[o + AT + 2]!;
  const from = ((least > 0 ? least : 0) + data[o + ROOM]!) * data[o + STEEP]!;
  return px * px + py * py + pz * pz > from * from;
}

/** Afstand tot het stuk waarvan de rij op `o` begint. */
function pieceDistance(data: Float64Array, o: number, x: number, y: number, z: number): number {
  let px = x - data[o + AT]!, py = y - data[o + AT + 1]!, pz = z - data[o + AT + 2]!;
  if (data[o + TURNED] === 1) {
    const m = o + FRAME;
    const qx = data[m]! * px + data[m + 1]! * py + data[m + 2]! * pz, qy = data[m + 3]! * px + data[m + 4]! * py + data[m + 5]! * pz;
    pz = data[m + 6]! * px + data[m + 7]! * py + data[m + 8]! * pz;
    px = qx;
    py = qy;
  }
  return (data[o + IS_LIMB] === 1 ? limbDistance(px, py, pz, data, o + FORM) : ballDistance(px, py, pz, data, o + FORM)) * data[o + SHRINK]!;
}

export interface Net {
  positions: number[];
  normals: number[];
  /** Drie hoeken per driehoek. */
  index: number[];
}

/** Een net met bij elk punt de vier gewrichten die eraan trekken. */
export interface Cast extends Net {
  bones: number[];
  weights: number[];
}

export interface NetOptions {
  /** Zo groot zijn de mazen, in meters. */
  cell: number;
  /** Boven nul hoort een plek bij dit net. Zo krijgt een snuit fijnere mazen dan een rug. In meters, ongeveer. */
  within?: (x: number, y: number, z: number) => number;
  /** Hierbinnen ligt alles. Scheelt veel rekenwerk bij fijne mazen op een klein stukje. */
  box?: readonly [low: Point, high: Point];
}

/** Zoveel mazen langs de zijde van een blok dat we in één keer overslaan als er geen huid doorheen loopt. */
const BLOCK = 6;
/** Binnen zo'n blok kijken we nog eens per kleiner blokje. */
const SMALL = 3;
/** Van het midden van een vakje tot de hoek, bij een zijde van 1. */
const HALF = Math.sqrt(3) / 2;

export class Clay {
  private readonly pieces: Piece[] = [];
  private data = new Float64Array(0);
  /** De rijen van alle stukken, in volgorde. */
  private all: number[] = [];

  /** Een bal, met een eigen straal langs elke as. */
  ball(bone: number, at: Point, radii: Point | number, options: ClayOptions = {}): this {
    const r: Point = typeof radii === 'number' ? [radii, radii, radii] : radii;
    return this.add({ at, radii: r, reach: Math.max(...r), slope: Math.min(...r) / Math.max(...r), room: Math.min(...r) }, bone, options);
  }

  /** Een ledemaat van `from` naar `to`, met een eigen dikte aan elk eind. */
  limb(bone: number, from: Point, to: Point, r1: number, r2: number, options: ClayOptions = {}): this {
    const at: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    const local = (p: Point): Point => [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
    const [a, b] = [local(from), local(to)];
    const reach = Math.max(Math.hypot(...a) + r1, Math.hypot(...b) + r2);
    return this.add({ at, limb: { a, b, r1, r2 }, reach, slope: 1, room: reach }, bone, options);
  }

  private add(shape: Pick<Piece, 'at' | 'radii' | 'limb' | 'reach' | 'slope' | 'room'>, bone: number, { blend = 0.01, cut = false, twin, turn = [0, 0, 0], squash = [1, 1, 1] }: ClayOptions): this {
    const isTurned = turn.some((a) => a !== 0) || squash.some((s) => s !== 1);
    const [shrink, most] = [Math.min(...squash), Math.max(...squash)];
    const rest = { blend, cut, shrink, reach: shape.reach * most, slope: (shape.slope * shrink) / most, room: shape.room * shrink };
    this.pieces.push({ ...shape, ...rest, bone, frame: isTurned ? frameOf(turn, squash) : null });
    if (twin !== undefined) {
      const flip = ([x, y, z]: Point): Point => [-x, y, z];
      const { limb } = shape;
      this.pieces.push({
        ...shape, ...rest, bone: twin, at: flip(shape.at),
        ...(limb && { limb: { ...limb, a: flip(limb.a), b: flip(limb.b) } }),
        frame: isTurned ? frameOf([turn[0], -turn[1], -turn[2]], squash) : null,
      });
    }
    // Pas bij het meten zetten we alles op een rij.
    this.all = [];
    return this;
  }

  /** De rijen van alle stukken. */
  private rows(): readonly number[] {
    if (this.all.length !== this.pieces.length) {
      this.data = new Float64Array(this.pieces.length * ROW);
      this.pieces.forEach((piece, i) => this.data.set(rowOf(piece), i * ROW));
      this.all = this.pieces.map((_, i) => i * ROW);
    }
    return this.all;
  }

  /** Afstand tot de huid, negatief is binnen. `rows` zijn de stukken die hier meedoen. */
  distance(x: number, y: number, z: number, rows = this.rows()): number {
    const { data } = this;
    let d = 1;
    for (let i = 0; i < rows.length; i++) {
      const o = rows[i]!;
      const k = data[o + BLEND]!;
      const isCut = data[o + CUT] === 1;
      if (isBeyond(data, o, x, y, z, isCut ? k - d : k + d)) continue;
      const other = pieceDistance(data, o, x, y, z);
      if (isCut) {
        const h = Math.max(k - Math.abs(d + other), 0) / k;
        d = Math.max(d, -other) + h * h * k * 0.25;
      } else {
        const h = Math.max(k - Math.abs(d - other), 0) / k;
        d = Math.min(d, other) - h * h * k * 0.25;
      }
    }
    return d;
  }

  /** De kant op die van de huid af wijst. `step` is over hoeveel meter we meten: groter is gladder. */
  normal(x: number, y: number, z: number, step: number, rows = this.rows()): [number, number, number] {
    // Vier metingen in de hoeken van een viervlak zijn genoeg.
    const a = this.distance(x + step, y - step, z - step, rows);
    const b = this.distance(x - step, y - step, z + step, rows);
    const c = this.distance(x - step, y + step, z - step, rows);
    const d = this.distance(x + step, y + step, z + step, rows);
    const nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d;
    const length = Math.hypot(nx, ny, nz) || 1;
    return [nx / length, ny / length, nz / length];
  }

  /** Waar je op de huid komt als je van buiten recht naar binnen gaat. */
  land(from: Point, toward: Point): Point {
    const [dx, dy, dz] = toward.map((c) => c / Math.hypot(...toward)) as [number, number, number];
    let [x, y, z] = from;
    for (let i = 0; i < 24; i++) {
      const d = this.distance(x, y, z);
      if (d < 1e-4) break;
      [x, y, z] = [x + dx * d, y + dy * d, z + dz * d];
    }
    return [x, y, z];
  }

  /** Een net dat klaar is om aan gewrichten te hangen. `soft` is over hoeveel meter het ene gewricht in het andere overloopt. */
  cast(options: NetOptions, soft: number): Cast {
    return atOnce(this.castSteps(options, soft));
  }

  *castSteps(options: NetOptions, soft: number): Steps<Cast> {
    const net = yield* this.netSteps(options);
    const cast: Cast = { ...net, bones: [], weights: [] };
    const solid = this.rows().filter((o) => this.data[o + CUT] === 0);
    const owners = solid.map((o) => this.pieces[o / ROW]!.bone);
    const bones = [...new Set(owners)];
    const [far, shares] = [new Float64Array(solid.length), new Float64Array(Math.max(...bones) + 1)];
    // Hoeveel elk gewricht aan een punt trekt: de vier sterkste, samen 1.
    for (let i = 0; i < net.positions.length; i += 3) {
      const x = net.positions[i]!, y = net.positions[i + 1]!, z = net.positions[i + 2]!;
      let nearest = Infinity;
      for (let j = 0; j < solid.length; j++) {
        // Zo ver weg trekt een stuk minder dan 0.02, en dat telt niet mee.
        far[j] = isBeyond(this.data, solid[j]!, x, y, z, nearest + 4 * soft) ? Infinity : pieceDistance(this.data, solid[j]!, x, y, z);
        if (far[j]! < nearest) nearest = far[j]!;
      }
      shares.fill(0);
      for (let j = 0; j < solid.length; j++) {
        const steps = (far[j]! - nearest) / soft;
        if (steps < 4) shares[owners[j]!] = Math.max(shares[owners[j]!]!, Math.exp(-steps));
      }
      const strongest = bones.filter((bone) => shares[bone]! > 0.02).sort((a, b) => shares[b]! - shares[a]!).slice(0, 4);
      let sum = 0;
      for (const bone of strongest) sum += shares[bone]!;
      for (let j = 0; j < 4; j++) {
        const bone = strongest[j];
        cast.bones.push(bone ?? 0);
        cast.weights.push(bone === undefined ? 0 : shares[bone]! / sum);
      }
      if (i % 96 === 0) yield;
    }
    return cast;
  }

  /** Legt een net van driehoeken over de huid. Elk punt ligt precies op de vorm, met een gladde normaal. */
  net(options: NetOptions): Net {
    return atOnce(this.netSteps(options));
  }

  *netSteps({ cell, within, box }: NetOptions): Steps<Net> {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const { at, reach, cut } of this.pieces) {
      if (cut) continue;
      at.forEach((c, i) => {
        low[i] = Math.min(low[i]!, c - reach - cell * 2);
        high[i] = Math.max(high[i]!, c + reach + cell * 2);
      });
    }
    if (box) for (let i = 0; i < 3; i++) [low[i], high[i]] = [Math.max(low[i]!, box[0][i]!), Math.min(high[i]!, box[1][i]!)];
    const [bx, by, bz] = high.map((h, i) => Math.ceil((h - low[i]!) / cell / BLOCK)) as [number, number, number];
    const [nx, ny, nz] = [bx * BLOCK, by * BLOCK, bz * BLOCK];
    // Precies rond het midden, dan is een gelijke linker- en rechterkant ook in het net gelijk.
    const [ox, oy, oz] = [nx, ny, nz].map((n, i) => (low[i]! + high[i]! - (n - 1) * cell) / 2) as [number, number, number];
    const values = new Float32Array(nx * ny * nz).fill(NaN);
    /** De blokken waar huid doorheen kan lopen, met de stukken die daar meedoen. */
    const busy: { from: Point; rows: readonly number[] }[] = [];

    /** Meet alle mazen van een klein blokje. Ver van de huid is alleen van belang of je binnen of buiten bent, dus dan is één meting genoeg. */
    const measure = (a: number, b: number, c: number, rows: readonly number[]) => {
      const middle = this.distance(ox + (a + SMALL / 2) * cell, oy + (b + SMALL / 2) * cell, oz + (c + SMALL / 2) * cell, rows);
      // Ruim genomen: bij een platte bal loopt de geschatte afstand sneller op dan de echte.
      const isFar = Math.abs(middle) > (HALF * SMALL + 2.1) * 1.5 * cell;
      for (let k = c; k < c + SMALL; k++) for (let j = b; j < b + SMALL; j++) for (let i = a; i < a + SMALL; i++) {
        values[i + nx * (j + ny * k)] = isFar ? middle : this.distance(ox + i * cell, oy + j * cell, oz + k * cell, rows);
      }
    };
    const reach = HALF * BLOCK * cell;
    for (let c = 0; c < nz; c += BLOCK) for (let b = 0; b < ny; b += BLOCK) for (let a = 0; a < nx; a += BLOCK) {
      const [x, y, z] = [ox + (a + BLOCK / 2) * cell, oy + (b + BLOCK / 2) * cell, oz + (c + BLOCK / 2) * cell];
      // Buiten het gevraagde deel blijft het leeg, met één blok over voor de rand.
      if (within && within(x, y, z) < -reach * 1.7) continue;
      const middle = this.distance(x, y, z);
      if (Math.abs(middle) > reach * 1.4) {
        for (let k = c; k < c + BLOCK; k++) for (let j = b; j < b + BLOCK; j++) values.fill(middle, a + nx * (j + ny * k), a + BLOCK + nx * (j + ny * k));
        continue;
      }
      // Wat hier te ver weg is om mee te doen, slaan we voor het hele blok over.
      const rows = this.rows().filter((o) => pieceDistance(this.data, o, x, y, z) < Math.max(0, middle) + 2.4 * reach + this.data[o + BLEND]!);
      busy.push({ from: [a, b, c], rows });
      for (let k = 0; k < BLOCK; k += SMALL) {
        for (let j = 0; j < BLOCK; j += SMALL) for (let i = 0; i < BLOCK; i += SMALL) measure(a + i, b + j, c + k, rows);
        yield;
      }
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const corners = new Int32Array(nx * ny * nz).fill(-1);
    const about = Math.max(0.0007, cell * 0.3);
    const corner = new Float64Array(8);
    /** Zet een punt in deze maas, als de huid erdoorheen loopt. */
    const pin = (i: number, j: number, k: number, rows: readonly number[]) => {
      let inside = 0;
      for (let c = 0; c < 8; c++) {
        const value = values[i + (c & 1) + nx * (j + ((c >> 1) & 1) + ny * (k + (c >> 2)))]!;
        if (Number.isNaN(value)) return;
        corner[c] = value;
        if (value < 0) inside++;
      }
      if (inside === 0 || inside === 8) return;
      // Het gemiddelde van alle plekken waar een ribbe door de huid gaat.
      let x = 0, y = 0, z = 0, count = 0;
      for (let axis = 0; axis < 3; axis++) {
        const bit = 1 << axis;
        for (let c = 0; c < 8; c++) {
          if (c & bit) continue;
          const from = corner[c]!, to = corner[c | bit]!;
          if (from < 0 === to < 0) continue;
          const share = from / (from - to);
          x += (c & 1) + (axis === 0 ? share : 0);
          y += ((c >> 1) & 1) + (axis === 1 ? share : 0);
          z += (c >> 2) + (axis === 2 ? share : 0);
          count++;
        }
      }
      let px = ox + (i + x / count) * cell, py = oy + (j + y / count) * cell, pz = oz + (k + z / count) * cell;
      let normal = this.normal(px, py, pz, about, rows);
      for (let step = 0; step < 2; step++) {
        const d = Math.max(-cell, Math.min(cell, this.distance(px, py, pz, rows)));
        px -= normal[0] * d;
        py -= normal[1] * d;
        pz -= normal[2] * d;
        normal = this.normal(px, py, pz, about, rows);
      }
      corners[i + nx * (j + ny * k)] = positions.length / 3;
      positions.push(px, py, pz);
      normals.push(normal[0], normal[1], normal[2]);
    };
    for (const { from: [a, b, c], rows } of busy) {
      for (let k = c; k < Math.min(nz - 1, c + BLOCK); k++) {
        for (let j = b; j < Math.min(ny - 1, b + BLOCK); j++) for (let i = a; i < Math.min(nx - 1, a + BLOCK); i++) pin(i, j, k, rows);
        yield;
      }
    }

    const index: number[] = [];
    const apart = (a: number, b: number) =>
      (positions[a * 3]! - positions[b * 3]!) ** 2 + (positions[a * 3 + 1]! - positions[b * 3 + 1]!) ** 2 + (positions[a * 3 + 2]! - positions[b * 3 + 2]!) ** 2;
    const middle = (axis: number, a: number, b: number, c: number, d: number) => (positions[a * 3 + axis]! + positions[b * 3 + axis]! + positions[c * 3 + axis]! + positions[d * 3 + axis]!) / 4;
    const steps = [1, nx, nx * ny];
    /** Een vierkantje om elke ribbe van deze maas die door de huid gaat. */
    const close = (here: number) => {
      const from = values[here]!;
      if (Number.isNaN(from)) return;
      for (let axis = 0; axis < 3; axis++) {
        const to = values[here + steps[axis]!]!;
        if (Number.isNaN(to) || from < 0 === to < 0) continue;
        const u = steps[(axis + 1) % 3]!, v = steps[(axis + 2) % 3]!;
        let a = corners[here - u - v]!, b = corners[here - v]!, c = corners[here]!, d = corners[here - u]!;
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        // Een kleine overlap, zodat er tussen twee netten geen kier zit.
        if (within && within(middle(0, a, b, c, d), middle(1, a, b, c, d), middle(2, a, b, c, d)) < -cell * 0.6) continue;
        if (from >= 0) [a, b, c, d] = [d, c, b, a];
        if (apart(a, c) <= apart(b, d)) index.push(a, b, c, a, c, d);
        else index.push(a, b, d, b, c, d);
      }
    };
    for (const { from: [a, b, c] } of busy) {
      for (let k = Math.max(1, c); k < Math.min(nz - 1, c + BLOCK); k++) for (let j = Math.max(1, b); j < Math.min(ny - 1, b + BLOCK); j++) for (let i = Math.max(1, a); i < Math.min(nx - 1, a + BLOCK); i++) close(i + nx * (j + ny * k));
      yield;
    }
    return compact({ positions, normals, index });
  }
}

/** Gooit punten weg die in geen enkele driehoek zitten. */
function compact({ positions, normals, index }: Net): Net {
  const moved = new Int32Array(positions.length / 3).fill(-1);
  const kept: Net = { positions: [], normals: [], index: [] };
  for (const point of index) {
    if (moved[point] === -1) {
      moved[point] = kept.positions.length / 3;
      kept.positions.push(positions[point * 3]!, positions[point * 3 + 1]!, positions[point * 3 + 2]!);
      kept.normals.push(normals[point * 3]!, normals[point * 3 + 1]!, normals[point * 3 + 2]!);
    }
    kept.index.push(moved[point]!);
  }
  return kept;
}
