import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { inMetres } from './metric';
import { quality } from './quality';

/** Vormen die niet uit een machine komen: brokken steen, stronken, een holle stam. */

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const ease = (t: number) => t * t * (3 - 2 * t);

/** Vloeiende ruis van -1 tot 1. */
export function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  const mix = THREE.MathUtils.lerp;
  const row = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w) * 2 - 1;
}

/** Maakt van losse vlakken één gladde huid. */
export function smoothed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', geometry.attributes.position!);
  if (geometry.index) bare.setIndex(geometry.index);
  const whole = mergeVertices(bare, 1e-5);
  whole.computeVertexNormals();
  return whole;
}

/** Een brok natuursteen van ongeveer deze maat, met afgesleten hoeken en een hobbelig vlak. Het midden ligt op nul. */
export function rubble(w: number, h: number, d: number, random: () => number, rough = 0.007): THREE.BufferGeometry {
  const fine = quality().tier !== 'laag';
  const block = smoothed(fine ? new THREE.BoxGeometry(2, 2, 2, 4, 2, 2) : new THREE.BoxGeometry(2, 2, 2, 2, 1, 1));
  const { position } = block.attributes;
  const at = random() * 90;
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    const round = (x ** 8 + y ** 8 + z ** 8) ** (-1 / 8);
    const bump = (axis: number) => rough * (noise(x * 1.3 + at, y * 1.3 + axis * 7, z * 1.3) + 0.5 * noise(x * 3.1 + axis * 5, y * 3.1 + at, z * 3.1));
    position!.setXYZ(i, x * round * (w / 2) + bump(0), y * round * (h / 2) + bump(1) * 0.5, z * round * (d / 2) + bump(2) * 1.4);
  }
  block.computeVertexNormals();
  return inMetres(block, 'flat', true);
}

export interface StumpShape {
  top: number;
  bottom: number;
  height: number;
  seed: number;
  sides?: number;
}

/**
 * Een stronk met zijn voet op nul: `bark` is de schors met groeven en een uitlopende voet, `cut` het zaagvlak met de
 * ringen in het midden en een paar droogscheuren.
 */
export function stump({ top, bottom, height, seed, sides: most = 56 }: StumpShape): { bark: THREE.BufferGeometry; cut: THREE.BufferGeometry } {
  const [rows, sides] = quality().tier === 'laag' ? [6, Math.round(most / 2)] : [14, most];
  const radius = (angle: number, t: number) => {
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    const foot = 0.035 * (1 - t) ** 3 * (1 + Math.sin(angle * 5 + seed));
    const ridge = 0.007 * noise(x * 6 + seed, t * 1.1, z * 6) + 0.004 * noise(x * 15, t * 2.5 + seed, z * 15);
    return THREE.MathUtils.lerp(bottom, top, ease(Math.min(1, t * 1.3))) * (1 + 0.035 * noise(x * 1.2 + seed, 0, z * 1.2)) + foot + ridge;
  };
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= rows; row++) {
    // Bovenaan buigt de schors een stukje naar binnen.
    const t = Math.min(1, row / (rows - 1));
    const inward = row === rows ? 0.012 : 0;
    for (let side = 0; side <= sides; side++) {
      const angle = ((side % sides) / sides) * Math.PI * 2;
      const r = radius(angle, t) - inward;
      const y = t * height + (row >= rows - 1 ? 0.004 * noise(Math.sin(angle) * 5, seed, Math.cos(angle) * 5) : 0) - (row === 0 ? 0.03 : 0);
      position.push(Math.sin(angle) * r, y, Math.cos(angle) * r);
      uv.push(y, (side / sides) * Math.PI * 2 * top);
      if (row === rows || side === sides) continue;
      const a = row * (sides + 1) + side;
      index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
    }
  }
  const bark = new THREE.BufferGeometry();
  bark.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  bark.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  bark.setIndex(index);
  bark.computeVertexNormals();
  const normal = bark.attributes.normal!;
  for (let row = 0; row <= rows; row++) {
    const [a, b] = [row * (sides + 1), row * (sides + 1) + sides];
    const both = new THREE.Vector3().fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, both.x, both.y, both.z);
    normal.setXYZ(b, both.x, both.y, both.z);
  }

  const rim = Array.from({ length: sides }, (_, side) => {
    const angle = (side / sides) * Math.PI * 2;
    const r = radius(angle, 1) - 0.01;
    return [Math.sin(angle) * r, Math.cos(angle) * r] as const;
  });
  const cut = new THREE.BufferGeometry();
  const flat = [0, height - 0.002, 0, ...rim.flatMap(([x, z]) => [x, height - 0.004, z])];
  cut.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  cut.setAttribute('normal', new THREE.Float32BufferAttribute(flat.map((_, i) => Number(i % 3 === 1)), 3));
  cut.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, ...rim.flat().map((n) => n * 0.9)], 2));
  cut.setIndex(rim.flatMap((_, side) => [0, side + 1, ((side + 1) % sides) + 1]));
  return { bark, cut };
}
