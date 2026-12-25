import type * as THREE from 'three';
import type { Cell } from '../surfaces/plumage';
import { seededRandom } from '../textures';
import { tube } from './bareParts';
import { Coat, ink, spineOf } from './coat';
import { atOnce } from './steps';

export interface LooseFeather {
  cell: Cell;
  base: string;
  accent?: string;
  sheen?: number;
  length?: number;
  width?: number;
}

/**
 * Een veer die een vogel verloor. Hij ligt plat langs de z-as, licht gebogen en met een kale pen die uitsteekt.
 * Hoort bij `plumageMaterial()`.
 */
export function looseFeather({ cell, base, accent = base, sheen = 0, length = 0.1, width = 0.03 }: LooseFeather): THREE.BufferGeometry {
  const coat = new Coat(seededRandom(cell.length * 31 + base.charCodeAt(1)), true);
  const line = spineOf({ at: [0, 0.004, -length / 2], along: [-0.1, 0.16, 1], up: [0, 1, 0], length, bend: 0.22, sweep: 0.3 }, 6);
  coat.vane(line, { cell, width, camber: 0.22, columns: 4, loose: true, dab: { base: ink(base), accent: ink(accent), sheen }, pull: [[0, 1]], level: 'solid' });
  const [root] = line;
  tube(coat, [[0.0025, 0.001, -length * 0.66], root!.at, line[1]!.at], [0.0008, 0.001, 0.0006], [0, 1, 0], 1, {
    cell: 'horn', dab: { base: ink('#b5aa92') }, pull: [[0, 1]], level: 'solid', size: [5, 4],
  });
  const { geometry } = atOnce(coat.build());
  // Een losse veer beweegt nergens aan mee.
  geometry.morphAttributes = {};
  for (const name of ['skinIndex', 'skinWeight']) geometry.deleteAttribute(name);
  geometry.computeBoundingSphere();
  return geometry;
}
