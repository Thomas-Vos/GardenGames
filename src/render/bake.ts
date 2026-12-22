import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Voegt alles met hetzelfde materiaal samen tot één vorm. Een kamer vol losse blokjes is dan
 * in een paar keer tekenen klaar. Alleen voor dingen die nooit bewegen.
 */
export function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    const source = object.geometry as THREE.BufferGeometry;
    const geometry = (source.index ? source.toNonIndexed() : source.clone()).applyMatrix4(object.matrixWorld);
    byMaterial.set(object.material, [...(byMaterial.get(object.material) ?? []), geometry]);
  });
  const baked = new THREE.Group();
  baked.name = root.name;
  for (const [material, geometries] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.receiveShadow = true;
    baked.add(mesh);
  }
  return baked;
}
