import type { Steps } from './steps';

/**
 * Een lijf zonder veren: dikke lijnen die vloeiend in elkaar overlopen, zoals klei. Eén formule zegt overal hoe ver je van
 * de huid af bent. Daaruit volgen de huid zelf, welke kant hij op wijst en waar er een veer in past.
 */
export type V3 = readonly [number, number, number];

export interface Limb {
  from: V3;
  to: V3;
  /** Straal bij `from` en bij `to`. */
  thick: readonly [number, number];
  /** Platter of breder langs x, y en z. */
  stretch?: V3;
  /** Deze kant op liggen de veren hier. */
  flow: V3;
}

export interface Skin {
  positions: number[];
  index: number[];
}

export const add = (a: V3, b: V3, t = 1): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
export const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: V3, t: number): V3 => [a[0] * t, a[1] * t, a[2] * t];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (t: number, low = 0, high = 1): number => Math.min(high, Math.max(low, t));
/** Vloeiend van 0 (bij a) naar 1 (bij b). */
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Draait `v` om de as `axis` (lengte 1). */
export function spin(v: V3, axis: V3, angle: number): V3 {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return add(add(times(v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c));
}

/** Eén getal tussen `b` en `c`, met `a` en `d` als buren. `f` is hoe ver, `cube` de derde macht daarvan. */
const between = (a: number, b: number, c: number, d: number, f: number, cube: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * cube);

/** Een vast punt op een vloeiende lijn door alle punten, t van 0 tot 1. */
export function curve(points: readonly V3[], t: number): V3 {
  const last = points.length - 1;
  const at = clamp(t) * last;
  const i = Math.min(last - 1, Math.floor(at));
  const f = at - i;
  const cube = f ** 3;
  const a = points[Math.max(0, i - 1)]!, b = points[i]!, c = points[i + 1]!, d = points[Math.min(last, i + 2)]!;
  return [between(a[0], b[0], c[0], d[0], f, cube), between(a[1], b[1], c[1], d[1], f, cube), between(a[2], b[2], c[2], d[2], f, cube)];
}

/** Getallen op een vloeiende lijn. */
export function curveOf(values: readonly number[], t: number): number {
  const last = values.length - 1;
  const at = clamp(t) * last;
  const i = Math.min(last - 1, Math.floor(at));
  const f = at - i;
  return between(values[Math.max(0, i - 1)]!, values[i]!, values[i + 1]!, values[Math.min(last, i + 2)]!, f, f ** 3);
}

/** Zoveel getallen onthouden we per lijn. */
const NUMBERS = 13;
/** Zoveel mazen langs de zijde van een blok dat we in één keer overslaan als er geen huid doorheen loopt. */
const BLOCK = 3;

export class Flesh {
  private readonly data: Float64Array;
  private readonly weights: Float64Array;
  private total = 1;

  /** `tight`: hoe hoger, hoe scherper de overgang tussen twee lijnen. De overgang is ongeveer 1 / tight meter breed. */
  constructor(readonly limbs: readonly Limb[], private readonly tight: number) {
    this.weights = new Float64Array(limbs.length);
    this.data = new Float64Array(limbs.length * NUMBERS);
    limbs.forEach(({ from, to, thick, stretch = [1, 1, 1] }, i) => {
      const a = from.map((v, k) => v / stretch[k]!);
      const b = to.map((v, k) => v / stretch[k]! - a[k]!);
      const length = b[0]! ** 2 + b[1]! ** 2 + b[2]! ** 2;
      const isRound = stretch.every((v) => v === 1);
      this.data.set([...a, ...b, length > 0 ? 1 / length : 0, thick[0], thick[1] - thick[0], ...stretch.map((v) => 1 / v), isRound ? 1 : 0], i * NUMBERS);
    });
  }

  /** Hoe zwaar elke lijn meetelt op de laatst gemeten plek. Samen 1. */
  get share(): Float64Array {
    const { weights, total } = this;
    if (total !== 1) for (let i = 0; i < weights.length; i++) weights[i]! /= total;
    this.total = 1;
    return weights;
  }

  /** Afstand tot de huid, negatief is binnenin. Dit draait honderdduizenden keren, dus alle getallen staan er los in. */
  distance(x: number, y: number, z: number): number {
    const { data, weights, tight } = this;
    let sum = 0;
    for (let i = 0, o = 0; i < weights.length; i++, o += NUMBERS) {
      const ix = data[o + 9]!, iy = data[o + 10]!, iz = data[o + 11]!;
      const bx = data[o + 3]!, by = data[o + 4]!, bz = data[o + 5]!;
      const px = x * ix - data[o]!, py = y * iy - data[o + 1]!, pz = z * iz - data[o + 2]!;
      let h = (px * bx + py * by + pz * bz) * data[o + 6]!;
      h = h < 0 ? 0 : h > 1 ? 1 : h;
      const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h;
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const length = far + 1e-9;
      const ex = dx * ix, ey = dy * iy, ez = dz * iz;
      const steep = (data[o + 12] === 1 ? far : Math.sqrt(ex * ex + ey * ey + ez * ez)) / length;
      const weight = Math.exp((-tight * (length - data[o + 7]! - data[o + 8]! * h)) / (steep + 1e-9));
      weights[i] = weight;
      sum += weight;
    }
    this.total = sum;
    return -Math.log(sum) / tight;
  }

  /** Recht van de huid af. */
  normal(at: V3): V3 {
    const e = 0.0015;
    const x = at[0], y = at[1], z = at[2];
    // Vier metingen in een viervlak in plaats van zes.
    const a = this.distance(x + e, y - e, z - e);
    const b = this.distance(x - e, y - e, z + e);
    const c = this.distance(x - e, y + e, z - e);
    const d = this.distance(x + e, y + e, z + e);
    return unit([a - b - c + d, -a - b + c + d, -a + b - c + d]);
  }

  /** De dichtstbijzijnde plek op `height` boven de huid. */
  settle(p: V3, height = 0): V3 {
    let at = p;
    for (let i = 0; i < 2; i++) at = add(at, this.normal(at), height - this.distance(at[0], at[1], at[2]));
    return at;
  }

  /** Welke kant de veren op liggen op de laatst gemeten plek. */
  flow(): V3 {
    const { limbs, share } = this;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < limbs.length; i++) {
      const { flow } = limbs[i]!;
      x += flow[0] * share[i]!;
      y += flow[1] * share[i]!;
      z += flow[2] * share[i]!;
    }
    return [x, y, z];
  }

  /** Hoeveel licht hier komt: dicht bij een ander lichaamsdeel is het donkerder. */
  openness(p: V3, normal: V3): number {
    let shut = 0;
    for (const [reach, weight] of [[0.012, 0.3], [0.03, 0.35], [0.07, 0.35]] as const) {
      const q = add(p, normal, reach);
      shut += clamp(1 - this.distance(q[0], q[1], q[2]) / reach) * weight;
    }
    return 1 - shut;
  }

  /** Meet alle mazen van één blok. Ver van de huid is alleen van belang of je binnen of buiten bent, dus dan is één meting genoeg. */
  private measure(values: Float32Array, [nx, ny, nz]: V3, min: V3, cell: number, bx: number, by: number, bz: number): void {
    const middle = this.distance(min[0] + (bx + BLOCK / 2) * cell, min[1] + (by + BLOCK / 2) * cell, min[2] + (bz + BLOCK / 2) * cell);
    const isFar = Math.abs(middle) > BLOCK * cell * 1.1;
    for (let z = bz; z < Math.min(nz, bz + BLOCK); z++) for (let y = by; y < Math.min(ny, by + BLOCK); y++) for (let x = bx; x < Math.min(nx, bx + BLOCK); x++) {
      values[x + y * nx + z * nx * ny] = isFar ? middle : this.distance(min[0] + x * cell, min[1] + y * cell, min[2] + z * cell);
    }
  }

  /** De huid als driehoekjes van ongeveer `cell` groot. */
  *mesh(min: V3, max: V3, cell: number): Steps<Skin> {
    const size = [0, 1, 2].map((k) => Math.ceil((max[k]! - min[k]!) / cell) + 1) as unknown as V3;
    const [nx, ny, nz] = size;
    const values = new Float32Array(nx * ny * nz);
    for (let bz = 0; bz < nz; bz += BLOCK) for (let by = 0; by < ny; by += BLOCK) {
      for (let bx = 0; bx < nx; bx += BLOCK) this.measure(values, size, min, cell, bx, by, bz);
      yield;
    }

    // In elk blokje waar de huid doorheen loopt komt één punt, en om elke doorsneden ribbe een vierkantje.
    const steps = [1, nx, nx * ny] as const;
    const point = new Int32Array(values.length).fill(-1);
    const positions: number[] = [];
    const index: number[] = [];
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) {
      const before = positions.length;
      for (let x = 0; x < nx - 1; x++) {
        const at = x + y * nx + z * nx * ny;
        let inside = 0;
        for (let c = 0; c < 8; c++) if (values[at + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny]! < 0) inside++;
        if (inside === 0 || inside === 8) continue;
        const near = this.settle([min[0] + (x + 0.5) * cell, min[1] + (y + 0.5) * cell, min[2] + (z + 0.5) * cell]);
        point[at] = positions.length / 3;
        positions.push(near[0], near[1], near[2]);
      }
      if (positions.length > before) yield;
    }
    for (let z = 1; z < nz - 1; z++) {
      for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
        const at = x + y * nx + z * nx * ny;
        for (let k = 0; k < 3; k++) {
          const here = values[at]! < 0;
          if (here === values[at + steps[k]!]! < 0) continue;
          const u = steps[(k + 1) % 3]!, v = steps[(k + 2) % 3]!;
          const a = point[at - u - v]!, b = point[at - v]!, c = point[at]!, d = point[at - u]!;
          if (here) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }
      yield;
    }
    return { positions, index };
  }
}
