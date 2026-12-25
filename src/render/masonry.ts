import * as THREE from 'three';
import { inMetres } from './metric';
import { quality } from './quality';
import { surface } from './surface';

/** Gereedschap om steen voor steen te bouwen: losse stenen en tegels met ronde randen, elk met een eigen kleur. */

type Tone = THREE.ColorRepresentation | ((x: number, y: number, z: number) => THREE.Color);

/** Geeft een vorm een kleur per hoekpunt, zodat dingen van hetzelfde materiaal toch verschillen. */
export function toned<G extends THREE.BufferGeometry>(geometry: G, tone: Tone): G {
  const { position } = geometry.attributes;
  const colors = new Float32Array(position!.count * 3);
  const fixed = typeof tone === 'function' ? null : new THREE.Color(tone);
  for (let i = 0; i < position!.count; i++) {
    const { r, g, b } = fixed ?? (tone as (x: number, y: number, z: number) => THREE.Color)(position!.getX(i), position!.getY(i), position!.getZ(i));
    colors.set([r, g, b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export type Outline = readonly (readonly [x: number, z: number])[];

/**
 * Een tegel of steen die in de grond ligt: alleen de bovenkant en de afgeronde rand, want de rest zie je niet. De bovenkant
 * ligt op y = 0. De omtrek loopt tegen de klok in, van boven gezien met z naar beneden. Met `closed` komt er ook een
 * onderkant aan, voor iets dat vrij staat en schaduw maakt.
 */
export function flagstone(outline: Outline, deep: number, bevel: number, closed = false): THREE.BufferGeometry {
  const [cx, cz] = [0, 1].map((axis) => outline.reduce((sum, point) => sum + point[axis]!, 0) / outline.length) as [number, number];
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (const [x, z] of outline) {
    const far = Math.hypot(x - cx, z - cz);
    const [ox, oz] = [(x - cx) / far, (z - cz) / far];
    const inner = Math.max(0, far - bevel * 1.3);
    position.push(cx + ox * inner, 0, cz + oz * inner, x, -bevel, z, x, -deep, z);
    normal.push(0, 1, 0, ox * 0.86, 0.5, oz * 0.86, ox, 0, oz);
  }
  const count = outline.length;
  for (let i = 0; i < count; i++) {
    const [a, b] = [i * 3, ((i + 1) % count) * 3];
    // De zijkant van een steen in de grond zie je alleen van heel dichtbij.
    for (const row of closed || quality().tier !== 'laag' ? [0, 1] : [0]) index.push(a + row, a + row + 1, b + row, b + row, a + row + 1, b + row + 1);
    if (i > 0 && i < count - 1) index.push(0, a, b);
  }
  if (closed) {
    outline.forEach(([x, z]) => {
      position.push(x, -deep, z);
      normal.push(0, -1, 0);
    });
    for (let i = 1; i < count - 1; i++) index.push(count * 3, count * 3 + i + 1, count * 3 + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

/** De omtrek van een rechthoek met `cuts` extra punten per zijde die een paar millimeter verspringen, en met afgebroken hoekjes. */
export function wornRect(w: number, d: number, random: () => number, cuts = 0, wear = 0.002): Outline {
  const corners = [[-w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2]] as const;
  const off = (size: number) => (random() - 0.5) * 2 * size;
  return corners.flatMap(([x, z], i) => {
    const [nextX, nextZ] = corners[(i + 1) % 4]!;
    const chip = cuts ? wear * (1 + 5 * random() ** 3) : 0;
    const first = [x - Math.sign(x) * chip + off(wear * 0.4), z - Math.sign(z) * chip + off(wear * 0.4)] as const;
    return [first, ...Array.from({ length: cuts }, (_, k) => {
      const t = (k + 0.7 + random() * 0.6) / (cuts + 1);
      const dent = Math.abs(off(wear));
      return [x + (nextX - x) * t - Math.sign(x) * (x === nextX ? dent : 0), z + (nextZ - z) * t - Math.sign(z) * (z === nextZ ? dent : 0)] as const;
    })];
  });
}

/** Stenen uit de oven: dezelfde vier kleuren als `baksteenRood`, maar dan als tint van `gebakkenKlei`. */
const FIRED = ['#7c5a50', '#9c6a57', '#ab7a65', '#b38a76', '#6a504b'].map((c) => new THREE.Color(c));
export const firedTone = (random: () => number): THREE.Color => FIRED[Math.floor(random() * FIRED.length)]!.clone().multiplyScalar(0.8 + 0.3 * random());

export const clay = () => surface('gebakkenKlei', { vertexColors: true });

/** Een rij rechtopstaande stenen boven een raam of deur. Begint op (0, 0) en loopt naar +x; de voorkant ligt net voor z = 0. */
export function soldierCourse(width: number, random: () => number, tall = 0.205): THREE.BufferGeometry[] {
  const count = Math.round(width / 0.0635);
  const each = width / count;
  return Array.from({ length: count }, (_, i) => {
    const brick = flagstone(wornRect(each - 0.0105, tall - random() * 0.004, random), 0.02, 0.004);
    const geometry = inMetres(brick.rotateY((random() - 0.5) * 0.02).rotateX(Math.PI / 2), 'flat', true);
    return toned(geometry.translate((i + 0.5) * each, tall / 2 + (random() - 0.5) * 0.003, 0.004 + random() * 0.003), firedTone(random));
  });
}
