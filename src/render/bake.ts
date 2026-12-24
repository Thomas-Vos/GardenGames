import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DEFAULTS: Record<string, readonly number[]> = { color: [1, 1, 1], uv: [0, 0], normal: [0, 1, 0] };

function flip(geometry: THREE.BufferGeometry): void {
  const count = geometry.index?.count ?? geometry.attributes.position!.count;
  const order = Array.from({ length: count }, (_, i) => geometry.index?.getX(i) ?? i);
  for (let i = 0; i < count; i += 3) [order[i + 1], order[i + 2]] = [order[i + 2]!, order[i + 1]!];
  geometry.setIndex(order);
}

/** Samenvoegen lukt alleen als alle vormen dezelfde gegevens hebben. Wat ergens ontbreekt, vullen we aan. */
function alike(geometries: readonly THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  const names = new Map<string, number>();
  for (const { attributes } of geometries) for (const [name, { itemSize }] of Object.entries(attributes)) names.set(name, itemSize);
  const indexed = geometries.some(({ index }) => index);
  for (const geometry of geometries) {
    const { count } = geometry.attributes.position!;
    for (const [name, size] of names) {
      const own = geometry.attributes[name];
      if (own instanceof THREE.BufferAttribute && own.array instanceof Float32Array) continue;
      const filled = new Float32Array(count * size);
      for (let i = 0; i < count; i++) for (let j = 0; j < size; j++) filled[i * size + j] = own ? own.getComponent(i, j) : (DEFAULTS[name]?.[j] ?? 0);
      geometry.setAttribute(name, new THREE.BufferAttribute(filled, size));
    }
    if (indexed && !geometry.index) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
  }
  return [...geometries];
}

/**
 * Voegt alles met hetzelfde materiaal samen tot één vorm. Een kamer vol losse blokjes is dan
 * in een paar keer tekenen klaar. Alleen voor dingen die nooit bewegen.
 */
export function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    const geometry = (object.geometry as THREE.BufferGeometry).clone().applyMatrix4(object.matrixWorld);
    // Een gespiegelde vorm staat binnenstebuiten.
    if (object.matrixWorld.determinant() < 0) flip(geometry);
    byMaterial.set(object.material, [...(byMaterial.get(object.material) ?? []), geometry]);
  });
  const baked = new THREE.Group();
  baked.name = root.name;
  for (const [material, geometries] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(alike(geometries)), material);
    mesh.receiveShadow = true;
    baked.add(mesh);
  }
  return baked;
}

const isInstanced = (mesh: THREE.Mesh): boolean => mesh instanceof THREE.InstancedMesh || mesh.geometry instanceof THREE.InstancedBufferGeometry;

/**
 * Hetzelfde voor een hele tuin. Wat schaduw geeft en waar je doorheen kunt blijft apart, en wat in `moving` zit
 * of al in één keer getekend wordt (InstancedMesh, grassprieten) blijft zoals het is, net als een groep met `userData.apart`.
 */
export function bakeGarden(root: THREE.Group, moving: readonly THREE.Object3D[]): void {
  root.updateMatrixWorld(true);
  const bins = new Map<string, { group: THREE.Group; castShadow: boolean; loose: unknown }>();
  const done: THREE.Mesh[] = [];
  const collect = (object: THREE.Object3D): void => {
    if (moving.includes(object) || object.userData.apart) return;
    object.children.forEach(collect);
    if (!(object instanceof THREE.Mesh) || isInstanced(object) || Array.isArray(object.material)) return;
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
