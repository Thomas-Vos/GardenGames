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

/**
 * Hetzelfde voor een hele tuin. Wat schaduw geeft en waar je doorheen kunt blijft apart, en wat in `moving` zit
 * of al in één keer getekend wordt (InstancedMesh) blijft zoals het is.
 */
export function bakeGarden(root: THREE.Group, moving: readonly THREE.Object3D[]): void {
  root.updateMatrixWorld(true);
  const bins = new Map<string, { group: THREE.Group; castShadow: boolean; loose: unknown }>();
  const done: THREE.Mesh[] = [];
  const collect = (object: THREE.Object3D): void => {
    if (moving.includes(object)) return;
    object.children.forEach(collect);
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || Array.isArray(object.material)) return;
    const { castShadow, userData: { loose } } = object;
    const key = `${castShadow} ${String(loose)}`;
    const bin = bins.get(key) ?? { group: new THREE.Group(), castShadow, loose };
    bins.set(key, bin);
    const copy = new THREE.Mesh(object.geometry, object.material);
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(object.matrixWorld);
    bin.group.add(copy);
    done.push(object);
  };
  collect(root);
  for (const mesh of done) mesh.removeFromParent();
  for (const { group, castShadow, loose } of bins.values()) {
    const baked = bake(group);
    for (const mesh of baked.children) {
      mesh.castShadow = castShadow;
      if (loose !== undefined) mesh.userData.loose = loose;
    }
    root.add(baked);
  }
}
