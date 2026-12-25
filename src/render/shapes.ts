import type * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Voegt vormen samen tot één geheel. Dat scheelt veel tekenwerk. */
export function merge(...geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(geometries);
}
