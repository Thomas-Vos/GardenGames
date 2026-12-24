/**
 * Boetseren: een lijf is een stapel ballen en ledematen die vloeiend in elkaar overlopen. Daar leggen we een
 * glad net overheen. Zo zijn er geen naden tussen romp, nek en poten, en weet elk punt bij welk gewricht het hoort.
 */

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

// De drie functies hieronder draaien honderdduizenden keren. Daarom staan alle getallen er los in, zonder lijstjes.

function ballDistance(x: number, y: number, z: number, radii: Point): number {
  const rx = radii[0], ry = radii[1], rz = radii[2];
  const ax = x / rx, ay = y / ry, az = z / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  if (k0 < 1e-4) return -Math.min(rx, ry, rz);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  return (k0 * (k0 - 1)) / Math.sqrt(bx * bx + by * by + bz * bz);
}

/** Een kegel met aan elke kant een halve bol. */
function limbDistance(x: number, y: number, z: number, { a, b, r1, r2 }: Limb): number {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const along = px * bx + py * by + pz * bz;
  const past = along - l2;
  const cx = px * l2 - bx * along, cy = py * l2 - by * along, cz = pz * l2 - bz * along;
  const x2 = cx * cx + cy * cy + cz * cz;
  const y2 = along * along * l2;
  const z2 = past * past * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(past) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(along) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + along * rr) * il2 - r1;
}

function pieceDistance(piece: Piece, x: number, y: number, z: number): number {
  const at = piece.at;
  const m = piece.frame;
  let px = x - at[0], py = y - at[1], pz = z - at[2];
  if (m) {
    const qx = m[0]! * px + m[1]! * py + m[2]! * pz, qy = m[3]! * px + m[4]! * py + m[5]! * pz;
    pz = m[6]! * px + m[7]! * py + m[8]! * pz;
    px = qx;
    py = qy;
  }
  return (piece.radii ? ballDistance(px, py, pz, piece.radii) : limbDistance(px, py, pz, piece.limb!)) * piece.shrink;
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

export class Clay {
  private readonly pieces: Piece[] = [];

  /** Een bal, met een eigen straal langs elke as. */
  ball(bone: number, at: Point, radii: Point | number, options: ClayOptions = {}): this {
    const r: Point = typeof radii === 'number' ? [radii, radii, radii] : radii;
    return this.add({ at, radii: r, reach: Math.max(...r) }, bone, options);
  }

  /** Een ledemaat van `from` naar `to`, met een eigen dikte aan elk eind. */
  limb(bone: number, from: Point, to: Point, r1: number, r2: number, options: ClayOptions = {}): this {
    const at: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    const local = (p: Point): Point => [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
    const [a, b] = [local(from), local(to)];
    return this.add({ at, limb: { a, b, r1, r2 }, reach: Math.max(Math.hypot(...a) + r1, Math.hypot(...b) + r2) }, bone, options);
  }

  private add(shape: Pick<Piece, 'at' | 'radii' | 'limb' | 'reach'>, bone: number, { blend = 0.01, cut = false, twin, turn = [0, 0, 0], squash = [1, 1, 1] }: ClayOptions): this {
    const isTurned = turn.some((a) => a !== 0) || squash.some((s) => s !== 1);
    const rest = { blend, cut, shrink: Math.min(...squash) };
    this.pieces.push({ ...shape, ...rest, bone, reach: shape.reach * Math.max(...squash), frame: isTurned ? frameOf(turn, squash) : null });
    if (twin !== undefined) {
      const flip = ([x, y, z]: Point): Point => [-x, y, z];
      const { limb } = shape;
      this.pieces.push({
        ...shape, ...rest, bone: twin, at: flip(shape.at), reach: shape.reach * Math.max(...squash),
        ...(limb && { limb: { ...limb, a: flip(limb.a), b: flip(limb.b) } }),
        frame: isTurned ? frameOf([turn[0], -turn[1], -turn[2]], squash) : null,
      });
    }
    return this;
  }

  /** Afstand tot de huid, negatief is binnen. */
  distance(x: number, y: number, z: number, pieces: readonly Piece[] = this.pieces): number {
    let d = 1;
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i]!;
      const other = pieceDistance(piece, x, y, z);
      const k = piece.blend;
      if (piece.cut) {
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
  normal(x: number, y: number, z: number, step: number, pieces: readonly Piece[] = this.pieces): [number, number, number] {
    // Vier metingen in de hoeken van een viervlak zijn genoeg.
    const a = this.distance(x + step, y - step, z - step, pieces);
    const b = this.distance(x - step, y - step, z + step, pieces);
    const c = this.distance(x - step, y + step, z - step, pieces);
    const d = this.distance(x + step, y + step, z + step, pieces);
    const [nx, ny, nz] = [a - b - c + d, -a - b + c + d, -a + b - c + d];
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

  /** Hoeveel elk gewricht aan dit punt trekt: de vier sterkste, samen 1. `soft` is over hoeveel meter dat verloopt. */
  private pull(x: number, y: number, z: number, soft: number): { bones: number[]; weights: number[] } {
    const solid = this.pieces.filter(({ cut }) => !cut);
    const distances = solid.map((piece) => pieceDistance(piece, x, y, z));
    const nearest = Math.min(...distances);
    const pulls = new Map<number, number>();
    solid.forEach(({ bone }, i) => {
      const share = Math.exp(-(distances[i]! - nearest) / soft);
      pulls.set(bone, Math.max(pulls.get(bone) ?? 0, share));
    });
    const strongest = [...pulls].filter(([, share]) => share > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = strongest.reduce((total, [, share]) => total + share, 0);
    while (strongest.length < 4) strongest.push([0, 0]);
    return { bones: strongest.map(([bone]) => bone), weights: strongest.map(([, share]) => share / sum) };
  }

  /** Een net dat klaar is om aan gewrichten te hangen. `soft` is over hoeveel meter het ene gewricht in het andere overloopt. */
  cast(options: NetOptions, soft: number): Cast {
    const net = this.net(options);
    const cast: Cast = { ...net, bones: [], weights: [] };
    for (let i = 0; i < net.positions.length; i += 3) {
      const { bones, weights } = this.pull(net.positions[i]!, net.positions[i + 1]!, net.positions[i + 2]!, soft);
      cast.bones.push(...bones);
      cast.weights.push(...weights);
    }
    return cast;
  }

  /** Legt een net van driehoeken over de huid. Elk punt ligt precies op de vorm, met een gladde normaal. */
  net({ cell, within, box }: NetOptions): Net {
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
    const busy: { from: Point; pieces: Piece[] }[] = [];
    const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    const reach = (Math.sqrt(3) / 2) * BLOCK * cell;

    for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
      const [cx, cy, cz] = [ox + (i + 0.5) * BLOCK * cell, oy + (j + 0.5) * BLOCK * cell, oz + (k + 0.5) * BLOCK * cell];
      // Buiten het gevraagde deel blijft het leeg, met één blok over voor de rand.
      if (within && within(cx, cy, cz) < -reach * 1.7) continue;
      const middle = this.distance(cx, cy, cz);
      const isFar = Math.abs(middle) > reach * 1.4;
      let pieces: Piece[] = [];
      if (!isFar) {
        // Wat hier te ver weg is om mee te doen, slaan we voor het hele blok over.
        pieces = this.pieces.filter((piece) => pieceDistance(piece, cx, cy, cz) < Math.max(0, middle) + 2.4 * reach + piece.blend);
        busy.push({ from: [i * BLOCK, j * BLOCK, k * BLOCK], pieces });
      }
      for (let c = k * BLOCK; c < (k + 1) * BLOCK; c++) for (let b = j * BLOCK; b < (j + 1) * BLOCK; b++) for (let a = i * BLOCK; a < (i + 1) * BLOCK; a++) {
        values[at(a, b, c)] = isFar ? middle : this.distance(ox + a * cell, oy + b * cell, oz + c * cell, pieces);
      }
    }

    /** Loopt alle plekken in die blokken langs, behalve de buitenste rand van het geheel. */
    const visit = (first: number, each: (i: number, j: number, k: number, pieces: Piece[]) => void) => {
      for (const { from: [a, b, c], pieces } of busy) {
        for (let k = Math.max(first, c); k < Math.min(nz - 1, c + BLOCK); k++) for (let j = Math.max(first, b); j < Math.min(ny - 1, b + BLOCK); j++) for (let i = Math.max(first, a); i < Math.min(nx - 1, a + BLOCK); i++) each(i, j, k, pieces);
      }
    };

    const positions: number[] = [];
    const normals: number[] = [];
    const corners = new Int32Array(nx * ny * nz).fill(-1);
    const about = Math.max(0.0007, cell * 0.3);
    const corner = new Float64Array(8);
    visit(0, (i, j, k, pieces) => {
      let inside = 0;
      let known = true;
      for (let c = 0; c < 8; c++) {
        const value = values[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!;
        if (Number.isNaN(value)) known = false;
        corner[c] = value;
        if (value < 0) inside++;
      }
      if (!known || inside === 0 || inside === 8) return;
      // Het gemiddelde van alle plekken waar een ribbe door de huid gaat.
      let [x, y, z, count] = [0, 0, 0, 0];
      for (let axis = 0; axis < 3; axis++) {
        const bit = 1 << axis;
        for (let c = 0; c < 8; c++) {
          if (c & bit) continue;
          const [from, to] = [corner[c]!, corner[c | bit]!];
          if (from < 0 === to < 0) continue;
          const share = from / (from - to);
          x += (c & 1) + (axis === 0 ? share : 0);
          y += ((c >> 1) & 1) + (axis === 1 ? share : 0);
          z += (c >> 2) + (axis === 2 ? share : 0);
          count++;
        }
      }
      let [px, py, pz] = [ox + (i + x / count) * cell, oy + (j + y / count) * cell, oz + (k + z / count) * cell];
      let normal = this.normal(px, py, pz, about, pieces);
      for (let step = 0; step < 2; step++) {
        const d = Math.max(-cell, Math.min(cell, this.distance(px, py, pz, pieces)));
        [px, py, pz] = [px - normal[0] * d, py - normal[1] * d, pz - normal[2] * d];
        normal = this.normal(px, py, pz, about, pieces);
      }
      corners[at(i, j, k)] = positions.length / 3;
      positions.push(px, py, pz);
      normals.push(...normal);
    });

    const index: number[] = [];
    const apart = (a: number, b: number) =>
      (positions[a * 3]! - positions[b * 3]!) ** 2 + (positions[a * 3 + 1]! - positions[b * 3 + 1]!) ** 2 + (positions[a * 3 + 2]! - positions[b * 3 + 2]!) ** 2;
    const steps = [1, nx, nx * ny];
    visit(1, (i, j, k) => {
      const here = at(i, j, k);
      const from = values[here]!;
      for (let axis = 0; axis < 3; axis++) {
        const to = values[here + steps[axis]!]!;
        if (Number.isNaN(from) || Number.isNaN(to) || from < 0 === to < 0) continue;
        const [u, v] = [steps[(axis + 1) % 3]!, steps[(axis + 2) % 3]!];
        const ring = [corners[here - u - v]!, corners[here - v]!, corners[here]!, corners[here - u]!];
        if (ring.includes(-1)) continue;
        if (within) {
          const [x, y, z] = [0, 1, 2].map((c) => ring.reduce((sum, p) => sum + positions[p * 3 + c]!, 0) / 4) as [number, number, number];
          // Een kleine overlap, zodat er tussen twee netten geen kier zit.
          if (within(x, y, z) < -cell * 0.6) continue;
        }
        const [a, b, c, d] = (from < 0 ? ring : [...ring].reverse()) as [number, number, number, number];
        if (apart(a, c) <= apart(b, d)) index.push(a, b, c, a, c, d);
        else index.push(a, b, d, b, c, d);
      }
    });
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
