import type * as THREE from 'three';
import type { Loose } from '../maps/loose';

/** Voor beeld waar je bewust doorheen kunt. De reden staat in src/maps/loose.ts. */
export function markLoose<T extends THREE.Object3D>(object: T, why: Loose): T {
  object.userData.loose = why;
  return object;
}
