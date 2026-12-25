import * as THREE from 'three';

/**
 * Een volle tuin heeft tientallen soorten blad, die elk apart getekend worden en altijd allemaal in beeld zijn. `patchwork`
 * maakt er per plek en per materiaal één vorm van. Dat scheelt tekenopdrachten, en wat achter je ligt wordt overgeslagen.
 */

type Cell = (x: number, z: number) => string | number;

interface Batch { material: THREE.Material; depth: THREE.Material | undefined; castShadow: boolean; loose: unknown; pieces: { mesh: THREE.InstancedMesh; which: number[] }[] }

const SIZES = { position: 3, normal: 3, uv: 2, color: 3, leaf: 4 } as const;

/** Voegt alle InstancedMeshes onder `root` samen. `cell` geeft een naam aan de plek waar een plant staat. */
export function patchwork(root: THREE.Object3D, cell: Cell): THREE.Group {
  root.updateMatrixWorld(true);
  const batches = new Map<string, Batch>();
  const meshes: THREE.InstancedMesh[] = [];
  root.traverse((object) => object instanceof THREE.InstancedMesh && meshes.push(object));
  const [matrix, home] = [new THREE.Matrix4(), root.matrixWorld.clone().invert()];
  for (const mesh of meshes) {
    const material = mesh.material as THREE.Material;
    const cells = new Map<string | number, number[]>();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const { elements } = matrix.premultiply(mesh.matrixWorld);
      const name = cell(elements[12], elements[14]);
      const which = cells.get(name);
      if (which) which.push(i);
      else cells.set(name, [i]);
    }
    for (const [name, which] of cells) {
      const key = `${name} ${material.uuid} ${mesh.castShadow} ${String(mesh.userData.loose)}`;
      const batch: Batch = batches.get(key) ?? { material, depth: mesh.customDepthMaterial, castShadow: mesh.castShadow, loose: mesh.userData.loose, pieces: [] };
      batch.pieces.push({ mesh, which });
      batches.set(key, batch);
    }
    mesh.removeFromParent();
  }
  const whole = new THREE.Group();
  // Anders voegt `bakeGarden` alle plekken weer samen.
  whole.userData.apart = true;
  for (const { material, depth, castShadow, loose, pieces } of batches.values()) {
    const mesh = new THREE.Mesh(join(pieces, home), material);
    Object.assign(mesh, { castShadow, receiveShadow: true, customDepthMaterial: depth });
    if (loose !== undefined) mesh.userData.loose = loose;
    whole.add(mesh);
  }
  root.add(whole);
  return whole;
}

/** `home` brengt een plek in de wereld terug naar de groep waar het resultaat in komt. */
function join(pieces: Batch['pieces'], home: THREE.Matrix4): THREE.BufferGeometry {
  let [points, corners] = [0, 0];
  for (const { mesh: { geometry }, which } of pieces) {
    points += geometry.attributes.position!.count * which.length;
    corners += (geometry.index?.count ?? geometry.attributes.position!.count) * which.length;
  }
  const hasLeaf = pieces.some(({ mesh }) => mesh.geometry.attributes.leaf);
  const out = Object.fromEntries(Object.entries(SIZES).map(([name, size]) => [name, new Float32Array(name === 'leaf' && !hasLeaf ? 0 : points * size)])) as Record<keyof typeof SIZES, Float32Array>;
  const index = new Uint32Array(corners);
  const [matrix, tint] = [new THREE.Matrix4(), new THREE.Color()];
  let [point, corner] = [0, 0];
  for (const { mesh, which } of pieces) {
    const { attributes, index: order } = mesh.geometry as THREE.BufferGeometry;
    const [position, normal, uv, color, leaf] = (['position', 'normal', 'uv', 'color', 'leaf'] as const).map((name) => attributes[name]?.array);
    const { count } = attributes.position!;
    for (const i of which) {
      mesh.getMatrixAt(i, matrix);
      const e = matrix.premultiply(mesh.matrixWorld).premultiply(home).elements;
      // Alles is in elke richting even groot, dus normalen draaien gewoon mee.
      const size = Math.hypot(e[4], e[5], e[6]);
      if (mesh.instanceColor) mesh.getColorAt(i, tint);
      else tint.setRGB(1, 1, 1);
      for (let p = 0; p < count; p++) {
        const [a, b, c] = [p * 3, p * 3 + 1, p * 3 + 2];
        const [to, toUv, toLeaf] = [(point + p) * 3, (point + p) * 2, (point + p) * 4];
        const [x, y, z] = [position![a]!, position![b]!, position![c]!];
        const [nx, ny, nz] = [normal![a]!, normal![b]!, normal![c]!];
        for (let k = 0; k < 3; k++) {
          out.position[to + k] = e[k]! * x + e[4 + k]! * y + e[8 + k]! * z + e[12 + k]!;
          out.normal[to + k] = (e[k]! * nx + e[4 + k]! * ny + e[8 + k]! * nz) / size;
        }
        out.uv[toUv] = uv![p * 2]!;
        out.uv[toUv + 1] = uv![p * 2 + 1]!;
        out.color[to] = (color ? color[a]! : 1) * tint.r;
        out.color[to + 1] = (color ? color[b]! : 1) * tint.g;
        out.color[to + 2] = (color ? color[c]! : 1) * tint.b;
        if (!hasLeaf) continue;
        // De kant waar het blad heen kijkt draait mee. Hoe ver het fladdert staat in meters en blijft gelijk.
        const [ox, oy, oz, loose] = leaf ? [leaf[p * 4]!, leaf[p * 4 + 1]!, leaf[p * 4 + 2]!, leaf[p * 4 + 3]!] : [0, 0, 0, 1];
        for (let k = 0; k < 3; k++) out.leaf[toLeaf + k] = (e[k]! * ox! + e[4 + k]! * oy! + e[8 + k]! * oz!) / size;
        out.leaf[toLeaf + 3] = loose!;
      }
      const own = order?.count ?? count;
      for (let k = 0; k < own; k++) index[corner + k] = point + (order ? order.getX(k) : k);
      point += count;
      corner += own;
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of Object.entries(SIZES) as [keyof typeof SIZES, number][]) if (out[name].length) geometry.setAttribute(name, new THREE.BufferAttribute(out[name], size));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}
