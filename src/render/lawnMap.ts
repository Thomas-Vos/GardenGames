import * as THREE from 'three';
import type { Terrain } from '../maps/terrain';
import type { Collider } from '../maps/types';
import { toLocal } from '../sim/shape';
import { seededRandom } from './textures';

/** Een stuk grond van bovenaf gezien. Een botsvorm uit de map past hier ook in. */
export type Area =
  | { kind: 'box'; x: number; z: number; halfW: number; halfD: number; turn?: number }
  | { kind: 'circle'; x: number; z: number; r: number }
  | { kind: 'line'; points: readonly { x: number; z: number }[]; width: number };

export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }

/** Een rechthoek tussen twee hoeken, met `margin` meter eromheen. */
export const areaOf = ({ minX, maxX, minZ, maxZ }: Rect, margin = 0): Area =>
  ({ kind: 'box', x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, halfW: (maxX - minX) / 2 + margin, halfD: (maxZ - minZ) / 2 + margin });

/** Of dit voorwerp op de grond staat. Onder iets wat zweeft, zoals een tafelblad, groeit het gras gewoon door. */
export const growsAround = ({ base }: Collider): boolean => base === undefined || base < 0.08;

/** Hoe het gras erbij staat. */
export interface LawnStyle {
  /** Gemiddelde lengte van een spriet in meters. Een gemaaid gazon is 0.036. */
  height?: number;
  /** 1 is een dicht gazon, 0 is kale grond. */
  density?: number;
  /** Van -1 (donker en sappig) via 0 naar 1 (hooi). */
  dryness?: number;
}

/** Een stuk met ander gras, zoals een ruige rand of een kale plek onder een boom. Over `soft` meter gaat het over in de rest. */
export type LawnPatch = LawnStyle & { area: Area; soft?: number };

export interface LawnPlan extends LawnStyle {
  bounds: Rect;
  terrain: Terrain;
  /** Hier groeit niets, en het gras ernaast is gewoon gemaaid: kleed, pad, tegels, zand. */
  bare?: readonly Area[];
  /** Hier groeit ook niets, maar de maaier kan er niet goed bij, dus ernaast staat het gras hoger: potten, palen, muren. */
  obstacles?: readonly (Area & { height?: number })[];
  patches?: readonly LawnPatch[];
  seed?: number;
}

/** Afstand tussen twee meetpunten. De afstand tot een rand verloopt vloeiend, dus de rand zelf is veel preciezer dan dit. */
const STEP = 0.05;
/** Verder dan dit van een voorwerp merkt het gras er niets van. */
const REACH = 0.6;
/** Zo ver van een voorwerp komt de maaier. */
const MOWER = 0.17;
const WILD_HEIGHT = 0.12;

/** Zo ver blijft de voet van elke spriet van een kale plek of een voorwerp. */
export const GAP = 0.006;

const { clamp, lerp, smoothstep, euclideanModulo } = THREE.MathUtils;

/** Meters tot de rand van een stuk grond. Erbinnen is dat negatief. */
export function awayFrom(area: Area, x: number, z: number): number {
  if (area.kind === 'circle') return Math.hypot(x - area.x, z - area.z) - area.r;
  if (area.kind === 'line') {
    let nearest = Infinity;
    for (let i = 1; i < area.points.length; i++) nearest = Math.min(nearest, toSegment(area.points[i - 1]!, area.points[i]!, x, z));
    return nearest - area.width / 2;
  }
  const { dx, dz } = toLocal({ ...area, height: 0 }, x, z);
  const [outX, outZ] = [Math.abs(dx) - area.halfW, Math.abs(dz) - area.halfD];
  return Math.hypot(Math.max(0, outX), Math.max(0, outZ)) + Math.min(0, Math.max(outX, outZ));
}

function toSegment(a: { x: number; z: number }, b: { x: number; z: number }, x: number, z: number): number {
  const [alongX, alongZ] = [b.x - a.x, b.z - a.z];
  const share = clamp(((x - a.x) * alongX + (z - a.z) * alongZ) / (alongX ** 2 + alongZ ** 2 || 1), 0, 1);
  return Math.hypot(x - a.x - share * alongX, z - a.z - share * alongZ);
}

/** Vloeiende willekeur van 0 tot 1. Eén cel is één meter. */
function createNoise(random: () => number): (x: number, z: number) => number {
  const size = 64;
  const grid = Float32Array.from({ length: size * size }, random);
  const at = (x: number, z: number) => grid[euclideanModulo(z, size) * size + euclideanModulo(x, size)]!;
  return (x, z) => {
    const [x0, z0] = [Math.floor(x), Math.floor(z)];
    const [tx, tz] = [smoothstep(x - x0, 0, 1), smoothstep(z - z0, 0, 1)];
    return lerp(lerp(at(x0, z0), at(x0 + 1, z0), tx), lerp(at(x0, z0 + 1), at(x0 + 1, z0 + 1), tx), tz);
  };
}

/**
 * Waar het gras staat en hoe. Wordt één keer uitgerekend en gaat als twee kleine plaatjes naar de videokaart:
 * - `ground`: hoogte van de grond, meters tot de dichtstbijzijnde kale plek, lengte van het gras, dichtheid;
 * - `look`: helling in x en z, hoe droog het is, en hoeveel hemel het gras ziet.
 */
export class LawnMap {
  readonly columns: number;
  readonly rows: number;
  readonly bounds: Rect;
  readonly ground: THREE.DataTexture;
  readonly look: THREE.DataTexture;
  /** Van een plek in de wereld naar een plek in de plaatjes: `uv = plek * scale + offset`. */
  readonly toMap: THREE.Vector4;
  private readonly floor: Float32Array;
  private readonly free: Float32Array;
  private readonly tall: Float32Array;
  private readonly dense: Float32Array;

  constructor({ bounds, terrain, bare = [], obstacles = [], patches = [], height = 0.036, density = 1, dryness = 0, seed = 5 }: LawnPlan) {
    this.bounds = bounds;
    const { minX, maxX, minZ, maxZ } = bounds;
    const columns = (this.columns = Math.ceil((maxX - minX) / STEP) + 1);
    const rows = (this.rows = Math.ceil((maxZ - minZ) / STEP) + 1);
    const count = columns * rows;
    const [floor, free, tall, dense] = [new Float32Array(count), new Float32Array(count), new Float32Array(count).fill(height), new Float32Array(count).fill(density)];
    [this.floor, this.free, this.tall, this.dense] = [floor, free, tall, dense];
    const [dry, wild, open] = [new Float32Array(count).fill(dryness), new Float32Array(count), new Float32Array(count).fill(1)];
    this.toMap = new THREE.Vector4(0.5 / columns - minX / STEP / columns, 0.5 / rows - minZ / STEP / rows, 1 / STEP / columns, 1 / STEP / rows);

    /** Doet iets op elk meetpunt binnen `reach` van een stuk grond. */
    const near = (area: Area, reach: number, visit: (i: number, away: number) => void) => {
      if (area.kind === 'line') return area.points.slice(1).forEach((b, k) => {
        const a = area.points[k]!;
        const wide = reach + area.width / 2;
        range(Math.min(a.x, b.x) - wide, Math.max(a.x, b.x) + wide, Math.min(a.z, b.z) - wide, Math.max(a.z, b.z) + wide, (i, x, z) => visit(i, toSegment(a, b, x, z) - area.width / 2));
      });
      const size = (area.kind === 'circle' ? area.r : area.turn ? Math.hypot(area.halfW, area.halfD) : null);
      const [w, d] = area.kind === 'box' && size === null ? [area.halfW, area.halfD] : [size!, size!];
      range(area.x - w - reach, area.x + w + reach, area.z - d - reach, area.z + d + reach, (i, x, z) => visit(i, awayFrom(area, x, z)));
    };
    const range = (x0: number, x1: number, z0: number, z1: number, visit: (i: number, x: number, z: number) => void) => {
      const [first, last] = [Math.max(0, Math.floor((x0 - minX) / STEP)), Math.min(columns - 1, Math.ceil((x1 - minX) / STEP))];
      const [top, bottom] = [Math.max(0, Math.floor((z0 - minZ) / STEP)), Math.min(rows - 1, Math.ceil((z1 - minZ) / STEP))];
      for (let row = top; row <= bottom; row++) for (let column = first; column <= last; column++) visit(row * columns + column, minX + column * STEP, minZ + row * STEP);
    };
    /** Naast een muur of paal: hoger gras en minder licht. */
    const shelter = (i: number, away: number, size: number) => {
      wild[i] = Math.max(wild[i]!, (1 - smoothstep(away, 0.02, MOWER)) * size);
      open[i] = Math.min(open[i]!, lerp(1, 0.5 + 0.5 * smoothstep(away, -0.1, REACH), size));
    };

    // Buiten de rand staan muren, schuttingen en heggen.
    range(minX, maxX, minZ, maxZ, (i, x, z) => {
      const inside = Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
      floor[i] = terrain(x, z);
      free[i] = Math.min(REACH, inside + 0.02);
      if (inside < REACH) shelter(i, inside, 1);
    });
    for (const { area, soft = 0.25, ...style } of patches) {
      near(area, soft / 2, (i, away) => {
        const share = 1 - smoothstep(away, -soft / 2, soft / 2);
        if (style.height !== undefined) tall[i] = lerp(tall[i]!, style.height, share);
        if (style.density !== undefined) dense[i] = lerp(dense[i]!, style.density, share);
        if (style.dryness !== undefined) dry[i] = lerp(dry[i]!, style.dryness, share);
      });
    }
    for (const area of bare) near(area, REACH, (i, away) => (free[i] = Math.min(free[i]!, away)));
    for (const thing of obstacles) {
      const size = clamp(0.35 + (thing.height ?? 1) * 0.8, 0.4, 1);
      near(thing, REACH, (i, away) => {
        free[i] = Math.min(free[i]!, away);
        shelter(i, away, size);
      });
    }

    const noise = createNoise(seededRandom(seed));
    const ground = new Uint16Array(count * 4);
    const look = new Uint16Array(count * 4);
    const half = THREE.DataUtils.toHalfFloat;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const i = row * columns + column;
        const [x, z] = [column * STEP, row * STEP];
        const [broad, middle, small] = [noise(x * 0.34, z * 0.34), noise(x * 1.1 + 20, z * 1.1), noise(x * 3.7, z * 3.7 + 40)];
        const uneven = 0.78 + 0.26 * middle + 0.2 * small;
        tall[i] = lerp(tall[i]! * uneven, Math.max(tall[i]!, WILD_HEIGHT) * (0.38 + 0.4 * small + 0.3 * middle), wild[i]!);
        // Hier en daar een dunne plek.
        dense[i] = dense[i]! * (1 - 0.35 * smoothstep(middle * 0.6 + noise(x * 2.3 + 9, z * 2.3) * 0.4, 0.68, 0.9));
        dry[i] = clamp(dry[i]! + (broad - 0.5) * 0.9 + (middle - 0.5) * 0.55 + (small - 0.5) * 0.35, -1, 1);
        const [left, right] = [column ? i - 1 : i, column < columns - 1 ? i + 1 : i];
        const [up, down] = [row ? i - columns : i, row < rows - 1 ? i + columns : i];
        ground.set([half(floor[i]!), half(free[i]!), half(tall[i]!), half(dense[i]!)], i * 4);
        look.set([half((floor[right]! - floor[left]!) / (2 * STEP)), half((floor[down]! - floor[up]!) / (2 * STEP)), half(dry[i]!), half(open[i]!)], i * 4);
      }
    }
    [this.ground, this.look] = [ground, look].map((data) => {
      const texture = new THREE.DataTexture(data, columns, rows, THREE.RGBAFormat, THREE.HalfFloatType);
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      return texture;
    }) as [THREE.DataTexture, THREE.DataTexture];
  }

  /** Hetzelfde als de videokaart leest: vloeiend tussen vier meetpunten. */
  private read(values: Float32Array, x: number, z: number): number {
    const { columns, rows, bounds } = this;
    const [u, v] = [clamp((x - bounds.minX) / STEP, 0, columns - 1.001), clamp((z - bounds.minZ) / STEP, 0, rows - 1.001)];
    const [column, row] = [Math.floor(u), Math.floor(v)];
    const at = row * columns + column;
    return lerp(lerp(values[at]!, values[at + 1]!, u - column), lerp(values[at + columns]!, values[at + columns + 1]!, u - column), v - row);
  }

  floorAt(x: number, z: number): number {
    return this.read(this.floor, x, z);
  }

  /** Hoe dicht het gras hier staat, van 0 (er staat niets) tot 1. */
  densityAt(x: number, z: number): number {
    const { minX, maxX, minZ, maxZ } = this.bounds;
    if (x < minX || x > maxX || z < minZ || z > maxZ) return 0;
    return this.read(this.free, x, z) > GAP ? this.read(this.dense, x, z) : 0;
  }

  /** Gemiddelde lengte van het gras op deze plek, in meters. */
  heightAt(x: number, z: number): number {
    return this.densityAt(x, z) > 0 ? this.read(this.tall, x, z) : 0;
  }
}
