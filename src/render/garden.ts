import * as THREE from 'three';
import { layout } from '../maps/garden';
import * as tex from './textures';
import { TextBoard, seededRandom } from './textures';

const FENCE_HEIGHT = 1.9;
const SHED_HEIGHT = 2.5;
const HOUSE_HEIGHT = 5;

export interface GardenView {
  root: THREE.Group;
  sign: TextBoard;
  modeBowl: TextBoard;
  settingsBowl: TextBoard;
  startBowl: TextBoard;
}

const lambert = (color: string, map?: THREE.Texture) =>
  new THREE.MeshLambertMaterial({ color, map: map ?? null, flatShading: true });

/** Zelfde texture, maar met een eigen herhaling per vlak. */
function tiled(texture: THREE.Texture, x: number, y: number): THREE.MeshLambertMaterial {
  const copy = texture.clone();
  copy.repeat.set(x, y);
  copy.needsUpdate = true;
  return lambert('#ffffff', copy);
}

export function buildGarden(): GardenView {
  const root = new THREE.Group();
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const random = seededRandom(97);

  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    x: number, y: number, z: number,
    parent: THREE.Object3D = root,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const group = (x: number, z: number, rotation = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotation;
    root.add(g);
    return g;
  };

  const grassTexture = tex.grass();
  const fenceTexture = tex.planks('fence');
  const gateTexture = tex.planks('gate');
  const signWood = lambert('#ffffff', tex.planks('sign'));
  const shedTexture = tex.bricks('shed');
  const houseTexture = tex.bricks('house');
  const leafTexture = tex.leaves();
  const leaf = lambert('#ffffff', leafTexture);
  const wood = lambert('#8a5a36');
  const darkWood = lambert('#5e3c25');
  const metal = lambert('#33373d');
  const frame = lambert('#e9e6dd');
  const glass = lambert('#26333f');
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe7a3' });

  // --- Grond ---
  const outside = add(new THREE.PlaneGeometry(80, 80), tiled(grassTexture, 50, 50), 0, -0.02, 0);
  outside.rotation.x = -Math.PI / 2;
  const lawn = add(new THREE.PlaneGeometry(width, depth), tiled(grassTexture, 9, 7.5), 0, 0, 0);
  lawn.rotation.x = -Math.PI / 2;
  outside.castShadow = lawn.castShadow = false;

  // Graspollen, laag genoeg om eroverheen te kijken.
  const blade = new THREE.ConeGeometry(0.014, 0.1, 3);
  blade.translate(0, 0.045, 0);
  const tufts = new THREE.InstancedMesh(blade, lambert('#6fa644'), 900);
  const place = new THREE.Object3D();
  for (let i = 0; i < tufts.count; i += 3) {
    const x = minX + 0.1 + random() * (width - 0.2);
    const z = minZ + 0.1 + random() * (depth - 0.2);
    const { rug } = layout;
    const onRug = Math.abs(x - rug.x) < rug.width / 2 + 0.1 && Math.abs(z - rug.z) < rug.depth / 2 + 0.1;
    for (let j = 0; j < 3; j++) {
      place.position.set(x + (random() - 0.5) * 0.07, onRug ? -1 : 0, z + (random() - 0.5) * 0.07);
      place.rotation.set((random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
      place.scale.setScalar(0.7 + random() * 0.8);
      place.updateMatrix();
      tufts.setMatrixAt(i + j, place.matrix);
    }
  }
  tufts.receiveShadow = true;
  root.add(tufts);

  // --- Schutting links, met lampjes ---
  const fence = tiled(fenceTexture, depth / 0.72, 1);
  add(box(0.1, FENCE_HEIGHT, depth), fence, minX - 0.05, FENCE_HEIGHT / 2, 0);
  add(box(0.18, 0.07, depth + 0.1), wood, minX - 0.05, FENCE_HEIGHT + 0.03, 0);
  for (let i = 0; i <= 5; i++) {
    add(box(0.12, FENCE_HEIGHT + 0.15, 0.12), wood, minX + 0.02, (FENCE_HEIGHT + 0.15) / 2, minZ + (i * depth) / 5);
  }
  const bulb = new THREE.IcosahedronGeometry(0.04, 0);
  const cord: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 8;
    const sag = Math.sin((t % 1) * Math.PI) * 0.26;
    const point = new THREE.Vector3(minX + 0.1, FENCE_HEIGHT - 0.05 - sag, minZ + (i * depth) / 40);
    cord.push(point);
    if (i % 2) add(bulb, glow, point.x, point.y - 0.05, point.z).castShadow = false;
  }
  root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cord), new THREE.LineBasicMaterial({ color: '#2d2a26' })));

  // --- Schuur en poort achteraan ---
  const gateWidth = 2.2;
  const shedWidth = width - gateWidth;
  const shedX = minX + shedWidth / 2;
  add(box(shedWidth, SHED_HEIGHT, 2.4), tiled(shedTexture, 11, 3.6), shedX, SHED_HEIGHT / 2, minZ - 1.2);
  add(box(shedWidth + 0.3, 0.14, 2.8), lambert('#4a525b'), shedX, SHED_HEIGHT + 0.07, minZ - 1.15);
  add(box(1.9, 1.05, 0.08), frame, -1, 1.45, minZ + 0.01);
  add(box(0.86, 0.88, 0.06), glass, -1.45, 1.45, minZ + 0.04);
  add(box(0.86, 0.88, 0.06), glass, -0.55, 1.45, minZ + 0.04);
  // Rek aan de muur
  for (const y of [1.15, 1.6]) {
    add(box(1.1, 0.05, 0.22), wood, 2.6, y, minZ + 0.12);
    for (let i = 0; i < 3; i++) {
      const pot = add(new THREE.CylinderGeometry(0.08, 0.06, 0.13, 6), lambert('#b8623f'), 2.25 + i * 0.35, y + 0.09, minZ + 0.13);
      if ((i + y * 10) % 2 < 1.2) add(new THREE.IcosahedronGeometry(0.09, 0), leaf, pot.position.x, y + 0.2, pot.position.z);
    }
  }
  const gateX = maxX - gateWidth / 2;
  add(box(gateWidth - 0.24, 2, 0.09), tiled(gateTexture, 3, 1), gateX, 1.02, minZ - 0.05);
  for (const side of [-1, 1]) add(box(0.14, 2.25, 0.14), darkWood, gateX + side * (gateWidth / 2 - 0.07), 1.12, minZ - 0.03);
  for (const y of [0.4, 1.65]) add(box(gateWidth - 0.3, 0.12, 0.05), darkWood, gateX, y, minZ + 0.02);
  add(box(0.05, 0.16, 0.07), metal, gateX - 0.75, 1.05, minZ + 0.05);

  // --- Huis rechts ---
  add(box(2, HOUSE_HEIGHT, depth + 5), tiled(houseTexture, 15, 7), maxX + 1, HOUSE_HEIGHT / 2, 0);
  add(box(0.1, 1.5, 2.5), frame, maxX, 1.75, -0.6);
  for (const z of [-1.2, 0]) add(box(0.06, 1.3, 1.1), glass, maxX - 0.04, 1.75, z);
  add(box(0.26, 0.07, 2.7), frame, maxX - 0.08, 0.98, -0.6);

  // --- Heg aan de voorkant ---
  add(box(width + 0.4, 1.35, 0.9), tiled(leafTexture, 14, 1.6), 0, 0.67, maxZ + 0.5);
  const bump = new THREE.IcosahedronGeometry(0.34, 0);
  for (let i = 0; i < 84; i++) {
    const row = i % 3;
    const x = minX + 0.1 + (Math.floor(i / 3) + row * 0.33) * (width / 28);
    const y = [0.3, 0.82, 1.32][row]! + (random() - 0.5) * 0.16;
    const bush = add(bump, leaf, x, y, maxZ + (row === 2 ? 0.45 : 0.2));
    bush.scale.setScalar(0.85 + random() * 0.4);
    bush.rotation.set(random() * 3, random() * 3, 0);
  }

  // --- Buiten de tuin ---
  add(box(5, 5.4, 4), lambert('#7fa886'), -8.6, 2.7, -11);
  const roof = add(new THREE.ConeGeometry(4.2, 2.2, 4), lambert('#9a5442'), -8.6, 6.5, -11);
  roof.rotation.y = Math.PI / 4;
  for (const x of [-9.7, -7.5]) add(box(0.9, 1.1, 0.1), frame, x, 3.7, -8.98);
  const trunk = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6);
  const crown = new THREE.IcosahedronGeometry(1.7, 1);
  for (const [x, z, s] of [[-9.5, -3, 1], [-10, 4, 1.25], [3.4, -10, 1.15], [7, -12, 1.4], [-3, 11, 1.2], [4, 10.5, 1]] as const) {
    add(trunk, darkWood, x, 1.3 * s, z).scale.setScalar(s);
    const top = add(crown, leaf, x, 3.7 * s, z);
    top.scale.setScalar(s);
    top.rotation.y = x * 2;
  }

  // --- Hangmat ---
  const { hammock } = layout;
  for (const side of [-1, 1]) {
    const post = add(new THREE.CylinderGeometry(0.055, 0.075, 1.5, 6), wood, hammock.x + (side * hammock.length) / 2, 0.73, hammock.z);
    post.rotation.z = -side * 0.12;
  }
  const cloth = new THREE.PlaneGeometry(2.5, 0.85, 12, 4);
  const points = cloth.attributes.position!;
  for (let i = 0; i < points.count; i++) {
    const along = points.getX(i) / 1.25;
    const across = points.getY(i) / 0.425;
    const pinch = 1 - along ** 4 * 0.75;
    points.setXYZ(i, points.getX(i), 0.62 + along ** 2 * 0.55 + across ** 2 * 0.12 * pinch, across * 0.425 * pinch);
  }
  cloth.computeVertexNormals();
  const clothTexture = tex.stripes();
  add(cloth, new THREE.MeshLambertMaterial({ map: clothTexture, side: THREE.DoubleSide, flatShading: true }), hammock.x, 0, hammock.z);
  for (const side of [-1, 1]) {
    const rope = add(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 4), frame, hammock.x + side * 1.43, 1.24, hammock.z);
    rope.rotation.z = -side * 1.15;
  }

  // --- Planten ---
  for (const { x, z } of layout.plants) {
    const plant = group(x, z, x);
    add(new THREE.CylinderGeometry(0.32, 0.24, 0.42, 7), lambert('#77808a'), 0, 0.21, 0, plant);
    for (let i = 0; i < 9; i++) {
      const stem = add(new THREE.ConeGeometry(0.09, 0.95, 4), leaf, 0, 0.75, 0, plant);
      stem.rotation.set(Math.sin(i * 2.4) * 0.6, i, Math.cos(i * 2.4) * 0.6);
      stem.position.set(-Math.sin(stem.rotation.z) * 0.32, 0.75, Math.sin(stem.rotation.x) * 0.32);
    }
  }

  // --- Rieten stoel ---
  const wicker = lambert('#ffffff', tex.wicker());
  const chair = group(layout.chair.x, layout.chair.z, 0.9);
  add(new THREE.CylinderGeometry(0.46, 0.38, 0.4, 8), wicker, 0, 0.2, 0, chair);
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 8), lambert('#f0e8d6'), 0, 0.45, 0.02, chair);
  const back = add(new THREE.CylinderGeometry(0.52, 0.45, 0.72, 8, 1, true, Math.PI * 0.62, Math.PI * 0.76), wicker, 0, 0.74, 0, chair);
  back.material = new THREE.MeshLambertMaterial({ map: tex.wicker(), side: THREE.DoubleSide, flatShading: true });

  // --- Statafel met lantaarns ---
  const table = group(layout.table.x, layout.table.z);
  add(new THREE.CylinderGeometry(0.27, 0.3, 0.05, 8), metal, 0, 0.025, 0, table);
  add(new THREE.CylinderGeometry(0.045, 0.045, 1.05, 6), metal, 0, 0.55, 0, table);
  add(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 10), wood, 0, 1.1, 0, table);
  const lantern = (x: number, y: number, z: number, size: number) => {
    const g = group(x, z, x);
    g.position.y = y;
    g.scale.setScalar(size);
    add(box(0.28, 0.04, 0.28), metal, 0, 0.02, 0, g);
    for (const a of [-1, 1]) for (const b of [-1, 1]) add(box(0.025, 0.34, 0.025), metal, a * 0.12, 0.2, b * 0.12, g);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 6), frame, 0, 0.12, 0, g);
    add(new THREE.OctahedronGeometry(0.03), glow, 0, 0.25, 0, g).castShadow = false;
    const cap = add(new THREE.ConeGeometry(0.22, 0.13, 4), metal, 0, 0.43, 0, g);
    cap.rotation.y = Math.PI / 4;
  };
  for (const { x, z } of layout.lanterns) lantern(x, 0, z, 1);
  lantern(layout.table.x + 0.1, 1.13, layout.table.z, 0.75);

  // --- Bloempot ---
  const pot = group(layout.flowerPot.x, layout.flowerPot.z);
  add(new THREE.CylinderGeometry(0.36, 0.26, 0.48, 8), lambert('#b8623f'), 0, 0.24, 0, pot);
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.09, 8), lambert('#c26e49'), 0, 0.46, 0, pot);
  add(new THREE.IcosahedronGeometry(0.34, 1), leaf, 0, 0.66, 0, pot);
  const petal = new THREE.IcosahedronGeometry(0.075, 0);
  const pinks = [lambert('#f08bb0'), lambert('#e8689a'), lambert('#f7b2cb')];
  for (let i = 0; i < 22; i++) {
    const up = 0.1 + random() * 0.9;
    const angle = i * 2.4;
    const r = Math.sqrt(1 - up * up) * 0.37;
    add(petal, pinks[i % 3]!, Math.sin(angle) * r, 0.66 + up * 0.36, Math.cos(angle) * r, pot);
  }

  // --- Bankje ---
  const bench = group(layout.bench.x, layout.bench.z);
  for (const x of [-0.17, 0, 0.17]) add(box(0.14, 0.05, 1.7), signWood, x, 0.5, 0, bench);
  for (const z of [-0.65, 0.65]) add(box(0.44, 0.48, 0.08), darkWood, 0, 0.24, z, bench);

  // --- Kleed ---
  const { rug } = layout;
  const rugTexture = tex.rug();
  rugTexture.repeat.set(rug.width / 0.9, rug.depth / 0.9);
  add(box(rug.width, 0.012, rug.depth), lambert('#ffffff', rugTexture), rug.x, 0.006, rug.z).castShadow = false;
  const fringe = box(0.02, 0.008, 0.09);
  for (let i = 0; i <= 20; i++) {
    for (const side of [-1, 1]) {
      add(fringe, frame, rug.x - rug.width / 2 + (i * rug.width) / 20, 0.005, rug.z + side * (rug.depth / 2 + 0.04)).castShadow = false;
    }
  }

  // --- Bordje met de kamercode ---
  const sign = new TextBoard(512, 320, '#d8ae78', '#4a2c16');
  add(box(0.05, 0.8, 1.26), signWood, layout.sign.x + 0.02, 0.68, layout.sign.z);
  const board = add(new THREE.PlaneGeometry(1.18, 0.7375), new THREE.MeshLambertMaterial({ map: sign.texture }), layout.sign.x + 0.05, 0.68, layout.sign.z);
  board.rotation.y = Math.PI / 2;
  board.castShadow = false;

  // --- Voerbakken met een bordje erachter ---
  const seedMaterial = lambert('#ffffff', tex.seeds());
  const bowl = (at: { x: number; z: number }, color: string) => {
    const text = new TextBoard(384, 224, '#fbf3df', '#3a2a1c');
    const g = group(at.x, at.z);
    const rim = new THREE.CylinderGeometry(0.3, 0.23, 0.11, 10, 1, true);
    add(rim, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }), 0, 0.055, 0, g);
    add(new THREE.CylinderGeometry(0.27, 0.24, 0.07, 10), seedMaterial, 0, 0.04, 0, g);
    for (const x of [-0.24, 0.24]) add(box(0.035, 0.5, 0.035), wood, x, 0.25, -0.31, g);
    add(box(0.68, 0.4, 0.035), lambert(color), 0, 0.5, -0.31, g);
    const face = add(new THREE.PlaneGeometry(0.62, 0.3617), new THREE.MeshLambertMaterial({ map: text.texture }), 0, 0.5, -0.29, g);
    face.castShadow = false;
    return text;
  };
  const modeBowl = bowl(layout.bowls.mode, '#3f8f8b');
  const settingsBowl = bowl(layout.bowls.settings, '#e0993a');
  const startBowl = bowl(layout.bowls.start, '#d9553f');

  sign.write([{ text: 'KAMERCODE', size: 0.13 }, { text: '…', size: 0.36 }]);
  modeBowl.write([{ text: 'Gamemode', size: 0.24 }, { text: 'komt later', size: 0.16 }]);
  settingsBowl.write([{ text: 'Instellingen', size: 0.24 }]);
  startBowl.write([{ text: 'Start', size: 0.3 }]);

  return { root, sign, modeBowl, settingsBowl, startBowl };
}
