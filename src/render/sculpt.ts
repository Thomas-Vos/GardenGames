import * as THREE from 'three';

/**
 * Beeldhouwen met afstanden: je beschrijft een vorm als een functie die zegt hoe ver een punt van de huid af ligt
 * (negatief is binnenin), en `skinOf` maakt daar een gladde huid van driehoeken van. Zo lopen lijf, kop en poten in elkaar over.
 */
export type Field = (x: number, y: number, z: number) => number;

export interface Region { min: readonly [number, number, number]; max: readonly [number, number, number]; cell: number }

/** De som van twee vormen, met een ronde overgang van ongeveer `k` breed. */
export function blend(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Een kegel met ronde uiteinden: straal `ra` bij punt a, straal `rb` bij punt b. */
export function cone(x: number, y: number, z: number, a: readonly number[], b: readonly number[], ra: number, rb: number): number {
  const [ux, uy, uz] = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  const [px, py, pz] = [x - a[0]!, y - a[1]!, z - a[2]!];
  const t = Math.min(1, Math.max(0, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)));
  return Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - (ra + (rb - ra) * t);
}

export function ellipsoid(x: number, y: number, z: number, at: readonly number[], r: readonly number[]): number {
  const [px, py, pz] = [(x - at[0]!) / r[0]!, (y - at[1]!) / r[1]!, (z - at[2]!) / r[2]!];
  return (Math.hypot(px, py, pz) - 1) * Math.min(r[0]!, r[1]!, r[2]!);
}

const STEPS = 256;
/** Een vloeiende lijn door `[plek, ...waarden]`, vooraf uitgerekend: `at(y, k)` geeft waarde k. Buiten de lijn blijft hij gelijk. */
export function profile(rows: readonly (readonly number[])[]): (at: number, value: number) => number {
  const [low, high] = [rows[0]![0]!, rows.at(-1)![0]!];
  const width = rows[0]!.length - 1;
  const table = new Float32Array((STEPS + 1) * width);
  for (let i = 0; i <= STEPS; i++) {
    const at = low + ((high - low) * i) / STEPS;
    const k = Math.min(rows.length - 2, rows.findLastIndex((row) => row[0]! <= at));
    const [p0, p1, p2, p3] = [k - 1, k, k + 1, k + 2].map((n) => rows[Math.min(rows.length - 1, Math.max(0, n))]!) as [readonly number[], readonly number[], readonly number[], readonly number[]];
    const t = (at - p1[0]!) / (p2[0]! - p1[0]!);
    for (let v = 1; v <= width; v++) {
      const slope = (a: readonly number[], b: readonly number[]) => (b[0]! === a[0]! ? 0 : ((b[v]! - a[v]!) / (b[0]! - a[0]!)) * (p2[0]! - p1[0]!));
      const [m1, m2] = [slope(p0, p2), slope(p1, p3)];
      table[i * width + v - 1] = (2 * t ** 3 - 3 * t ** 2 + 1) * p1[v]! + (t ** 3 - 2 * t ** 2 + t) * m1 + (3 * t ** 2 - 2 * t ** 3) * p2[v]! + (t ** 3 - t ** 2) * m2;
    }
  }
  return (at, value) => {
    const f = Math.min(STEPS - 1e-3, Math.max(0, ((at - low) / (high - low)) * STEPS));
    const i = Math.floor(f);
    const a = table[i * width + value]!;
    return a + (table[(i + 1) * width + value]! - a) * (f - i);
  };
}

const BLOCK = 4;

/** De huid van een vorm binnen een kader. Elk punt wordt daarna precies op de huid getrokken, dus `cell` mag vrij groot zijn. */
export function skinOf(field: Field, regions: readonly Region[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (const { min, max, cell } of regions) {
    const size = [0, 1, 2].map((axis) => Math.ceil((max[axis]! - min[axis]!) / cell / BLOCK) * BLOCK) as [number, number, number];
    const [nx, ny, nz] = size.map((n) => n + 1) as [number, number, number];
    const values = new Float32Array(nx * ny * nz).fill(1);
    const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    const place = (i: number, axis: 0 | 1 | 2) => min[axis] + i * cell;
    // Eerst grof kijken: ver van de huid hoeven we niets uit te rekenen.
    const far = BLOCK * cell * 1.6;
    const active: [number, number, number][] = [];
    for (let k = 0; k < size[2]; k += BLOCK) for (let j = 0; j < size[1]; j += BLOCK) for (let i = 0; i < size[0]; i += BLOCK) {
      if (Math.abs(field(place(i + BLOCK / 2, 0), place(j + BLOCK / 2, 1), place(k + BLOCK / 2, 2))) > far) continue;
      active.push([i, j, k]);
      for (let c = k; c <= k + BLOCK; c++) for (let b = j; b <= j + BLOCK; b++) for (let a = i; a <= i + BLOCK; a++) {
        const slot = at(a, b, c);
        if (values[slot] === 1) values[slot] = field(place(a, 0), place(b, 1), place(c, 2));
      }
    }
    // In elk hokje waar de huid doorheen loopt komt één punt.
    const points = new Int32Array(nx * ny * nz).fill(-1);
    const corners = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
    const cells: [number, number, number][] = [];
    for (const [i0, j0, k0] of active) for (let k = k0; k < k0 + BLOCK; k++) for (let j = j0; j < j0 + BLOCK; j++) for (let i = i0; i < i0 + BLOCK; i++) {
      const base = at(i, j, k);
      let [x, y, z, count] = [0, 0, 0, 0];
      for (const [p, q] of edges) {
        const [a, b] = [values[base + corners[p]!]!, values[base + corners[q]!]!];
        if (a < 0 === b < 0) continue;
        const t = a / (a - b);
        x += (p & 1) + ((q & 1) - (p & 1)) * t;
        y += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
        z += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
        count++;
      }
      if (!count) continue;
      points[base] = position.length / 3;
      cells.push([i, j, k]);
      const p = [place(i, 0) + (x / count) * cell, place(j, 1) + (y / count) * cell, place(k, 2) + (z / count) * cell] as [number, number, number];
      const slope = [0, 0, 0];
      for (let step = 0; step < 3; step++) {
        const e = cell * 0.16;
        slope[0] = field(p[0] + e, p[1], p[2]) - field(p[0] - e, p[1], p[2]);
        slope[1] = field(p[0], p[1] + e, p[2]) - field(p[0], p[1] - e, p[2]);
        slope[2] = field(p[0], p[1], p[2] + e) - field(p[0], p[1], p[2] - e);
        const steep = Math.hypot(slope[0]!, slope[1]!, slope[2]!) || 1;
        for (let axis = 0; axis < 3; axis++) slope[axis]! /= steep;
        if (step === 2) break;
        const off = THREE.MathUtils.clamp(field(...p) / (steep / (2 * e)), -cell * 0.6, cell * 0.6);
        for (let axis = 0; axis < 3; axis++) p[axis]! -= slope[axis]! * off;
      }
      position.push(...p);
      normal.push(...slope);
    }
    // Vier hokjes rond een lijntje dat door de huid prikt, vormen samen een vlakje.
    const stride = [1, nx, nx * ny] as const;
    for (const cellAt of cells) {
      const base = at(...cellAt);
      const inside = values[base]! < 0;
      for (let axis = 0; axis < 3; axis++) {
        const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
        if (inside === values[base + stride[axis]!]! < 0 || cellAt[u] === 0 || cellAt[v] === 0) continue;
        const quad = [base, base - stride[u]!, base - stride[u]! - stride[v]!, base - stride[v]!].map((slot) => points[slot]!);
        if (quad.some((point) => point < 0)) continue;
        const [a, b, c, d] = (inside ? quad : [...quad].reverse()) as [number, number, number, number];
        index.push(a, b, c, a, c, d);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}
