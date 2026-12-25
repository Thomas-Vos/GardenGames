import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { familyOf, together } from './surface';
import { unstick } from './unstick';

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
 * in een paar keer tekenen klaar. Materialen die alleen in kleur of glans verschillen gaan ook bij elkaar.
 * Alleen voor dingen die nooit bewegen.
 */
export function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
  const members = new Map<string, Set<THREE.Material>>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    meshes.push(object);
    const family = familyOf(object.material);
    if (family) members.set(family, (members.get(family) ?? new Set()).add(object.material));
  });
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const object of meshes) {
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    // Een gespiegelde vorm staat binnenstebuiten.
    if (object.matrixWorld.determinant() < 0) flip(geometry);
    const family = familyOf(object.material);
    const isAlone = !family || members.get(family)!.size === 1;
    const material = isAlone ? object.material : together(object.material as THREE.MeshStandardMaterial, geometry);
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), geometry]);
  }
  const baked = new THREE.Group();
  baked.name = root.name;
  for (const [material, geometries] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(alike(geometries)), material);
    mesh.receiveShadow = true;
    // Blad geeft schaduw met gaten erin en heeft daar een eigen materiaal voor.
    mesh.customDepthMaterial = (material.userData as { depth?: THREE.Material }).depth;
    baked.add(mesh);
  }
  return baked;
}

const isInstanced = (mesh: THREE.Mesh): boolean => mesh instanceof THREE.InstancedMesh || mesh.geometry instanceof THREE.InstancedBufferGeometry;

/** Een grotere groep blijft op zichzelf: die hoeft dan niet getekend te worden als hij uit beeld is. */
const FEW = 400;

/** Voegt kleine groepjes van dezelfde vorm samen, zoals het blad van alle struiken in een tuin. */
function gather(meshes: readonly THREE.InstancedMesh[]): THREE.InstancedMesh[] {
  const bins = new Map<string, THREE.InstancedMesh[]>();
  for (const mesh of meshes) {
    const { geometry, material, castShadow, userData: { loose } } = mesh;
    const key = `${geometry.uuid} ${(material as THREE.Material).uuid} ${castShadow} ${String(loose)} ${mesh.instanceColor !== null}`;
    bins.set(key, [...(bins.get(key) ?? []), mesh]);
  }
  const [matrix, color] = [new THREE.Matrix4(), new THREE.Color()];
  return [...bins.values()].filter((bin) => bin.length > 1).map((bin) => {
    const [first] = bin as [THREE.InstancedMesh];
    const whole = new THREE.InstancedMesh(first.geometry, first.material, bin.reduce((sum, { count }) => sum + count, 0));
    whole.castShadow = first.castShadow;
    whole.receiveShadow = first.receiveShadow;
    whole.customDepthMaterial = first.customDepthMaterial;
    whole.userData = first.userData;
    let at = 0;
    for (const mesh of bin) {
      for (let i = 0; i < mesh.count; i++, at++) {
        mesh.getMatrixAt(i, matrix);
        whole.setMatrixAt(at, matrix.premultiply(mesh.matrixWorld));
        if (!mesh.instanceColor) continue;
        mesh.getColorAt(i, color);
        whole.setColorAt(at, color);
      }
      mesh.removeFromParent();
    }
    return whole;
  });
}

/** Een groepje dat samen hooguit zoveel driehoeken heeft, is sneller getekend als deel van een grote vorm dan apart. */
const SMALL_GROUP = 6000;

/** Schrijft een klein groepje uit: elke kopie wordt een eigen stuk vorm, met zijn kleur in de hoekpunten. */
function spread(mesh: THREE.InstancedMesh): THREE.BufferGeometry {
  const [matrix, turn, tint, color, way] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Color(), new THREE.Color(), new THREE.Vector3()];
  const [at, size] = [new THREE.Vector3(), new THREE.Vector3()];
  return mergeGeometries(Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    const copy = (mesh.geometry as THREE.BufferGeometry).clone().applyMatrix4(matrix);
    if (mesh.instanceColor) mesh.getColorAt(i, tint);
    else tint.setRGB(1, 1, 1);
    const { position, color: own, leaf } = copy.attributes as Record<string, THREE.BufferAttribute | undefined>;
    const colors = new Float32Array(position!.count * 3);
    for (let n = 0; n < position!.count; n++) (own ? color.fromBufferAttribute(own, n) : color.setRGB(1, 1, 1)).multiply(tint).toArray(colors, n * 3);
    copy.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (leaf) {
      // Waar het licht op een blaadje vandaan komt, draait met de plant mee.
      matrix.decompose(at, turn, size);
      for (let n = 0; n < leaf.count; n++) {
        way.fromBufferAttribute(leaf, n).applyQuaternion(turn);
        leaf.setXYZ(n, way.x, way.y, way.z);
      }
    }
    return copy;
  }));
}

/** Kan dit groepje opgaan in een grote vorm? Zonder kleur per hoekpunt in het materiaal raakt het zijn tinten kwijt. */
const isSmallGroup = (mesh: THREE.InstancedMesh): boolean => {
  const { index, attributes } = mesh.geometry as THREE.BufferGeometry;
  return !Array.isArray(mesh.material) && mesh.material.vertexColors && ((index ?? attributes.position!).count / 3) * mesh.count <= SMALL_GROUP;
};

/**
 * Hetzelfde voor een hele tuin. Wat schaduw geeft en waar je doorheen kunt blijft apart, en wat in `moving` zit
 * of al in één keer getekend wordt (een grote InstancedMesh, grassprieten) blijft zoals het is, net als een groep met `userData.apart`.
 */
export function bakeGarden(root: THREE.Group, moving: readonly THREE.Object3D[]): void {
  root.updateMatrixWorld(true);
  const bins = new Map<string, { group: THREE.Group; castShadow: boolean; loose: unknown }>();
  const done: THREE.Mesh[] = [];
  const groups: THREE.InstancedMesh[] = [];
  const collect = (object: THREE.Object3D): void => {
    if (moving.includes(object) || object.userData.apart) return;
    object.children.forEach(collect);
    const isSmall = object instanceof THREE.InstancedMesh && isSmallGroup(object);
    if (object instanceof THREE.InstancedMesh && !isSmall && object.count < FEW && !Array.isArray(object.material)) groups.push(object);
    if (!(object instanceof THREE.Mesh) || (isInstanced(object) && !isSmall) || Array.isArray(object.material)) return;
    const { castShadow, userData: { loose } } = object;
    const key = `${castShadow} ${String(loose)}`;
    const bin = bins.get(key) ?? { group: new THREE.Group(), castShadow, loose };
    bins.set(key, bin);
    const copy = new THREE.Mesh(isSmall ? spread(object as THREE.InstancedMesh) : object.geometry, object.material);
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(object.matrixWorld);
    bin.group.add(copy);
    done.push(object);
  };
  collect(root);
  unstick([...bins.values()].flatMap(({ group }) => group.children as THREE.Mesh[]));
  for (const mesh of done) mesh.removeFromParent();
  for (const whole of gather(groups)) root.add(whole);
  for (const { group, castShadow, loose } of bins.values()) {
    const baked = bake(group);
    for (const mesh of baked.children) {
      mesh.castShadow = castShadow;
      if (loose !== undefined) mesh.userData.loose = loose;
    }
    root.add(baked);
  }
}
