import * as THREE from 'three';
import { garden, layout } from '../maps/garden';
import { buildHouse } from './house';
import { lumpy } from './shapes';
import * as tex from './textures';
import { TextBoard, seededRandom } from './textures';

const FENCE_HEIGHT = 1.9;
const SHED_HEIGHT = 2.5;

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
  /** Legt een vorm over de glooiingen van het gras. De vorm staat al op zijn plek in de tuin. */
  const drape = (shape: THREE.BufferGeometry, lift = 0) => {
    const points = shape.attributes.position!;
    for (let i = 0; i < points.count; i++) {
      points.setY(i, points.getY(i) + garden.terrain(points.getX(i), points.getZ(i)) + lift);
    }
    shape.computeVertexNormals();
    shape.computeBoundingSphere();
    return shape;
  };
  const group = (x: number, z: number, rotation = 0) => {
    const g = new THREE.Group();
    g.position.set(x, garden.terrain(x, z), z);
    g.rotation.y = rotation;
    root.add(g);
    return g;
  };

  const grassTexture = tex.grass();
  const fenceTexture = tex.planks('fence');
  const gateTexture = tex.planks('gate');
  const signWood = lambert('#ffffff', tex.planks('sign'));
  const shedTexture = tex.bricks('shed');
  const leafTexture = tex.leaves();
  const leaf = lambert('#ffffff', leafTexture);
  const crownLeaf = tiled(leafTexture, 5, 3);
  const wood = lambert('#b9b2aa', fenceTexture);
  const darkWood = lambert('#77706a', fenceTexture);
  const metal = lambert('#2f3236');
  const frame = lambert('#cfcbc0');
  const glass = new THREE.MeshPhongMaterial({ color: '#1d2830', specular: '#8fa6b8', shininess: 90 });
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe2a0' });
  const terracotta = lambert('#97604a');

  // Donkere randen waar iets de grond raakt; die geven voorwerpen gewicht.
  const spotMaterial = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.55, depthWrite: false });
  const spot = (x: number, z: number, w: number, d = w) => {
    const plane = new THREE.PlaneGeometry(w, d, 12, 12).rotateX(-Math.PI / 2).translate(x, 0, z);
    root.add(new THREE.Mesh(drape(plane, 0.007), spotMaterial));
  };
  const edgeMaterial = new THREE.MeshBasicMaterial({ map: tex.wallShadow(), transparent: true, opacity: 0.5, depthWrite: false });
  /** Rand langs een muur; `turn` draait hem van de achterwand naar een andere kant. */
  const edge = (x: number, z: number, length: number, turn: number, reach = 0.55) => {
    const plane = new THREE.PlaneGeometry(length, reach, Math.ceil(length * 8), 6)
      .rotateX(-Math.PI / 2).translate(0, 0, reach / 2).rotateY(turn).translate(x, 0, z);
    root.add(new THREE.Mesh(drape(plane, 0.006), edgeMaterial));
  };
  edge(0, minZ, width, 0);
  edge(minX, 0, depth, Math.PI / 2);
  edge(maxX, 0, depth, -Math.PI / 2);
  edge(0, maxZ, width, Math.PI, 0.8);

  // --- Grond ---
  const outside = add(new THREE.PlaneGeometry(80, 80), tiled(grassTexture, 32, 32), 0, -0.02, 0);
  outside.rotation.x = -Math.PI / 2;
  // Droge en donkere plekken, zodat de herhaling van de texture niet opvalt.
  const lawnShape = new THREE.PlaneGeometry(width, depth, width * 10, depth * 10).rotateX(-Math.PI / 2);
  // Grove vlekken licht en donker: de grond heeft veel meer punten dan er vlekken zijn.
  const patches = Array.from({ length: 31 }, () => Array.from({ length: 37 }, () => random()));
  const patch = (column: number, row: number) => {
    const [c, r] = [Math.min(35, Math.floor(column)), Math.min(29, Math.floor(row))];
    const across = (y: number) => THREE.MathUtils.lerp(patches[y]![c]!, patches[y]![c + 1]!, column - c);
    return THREE.MathUtils.lerp(across(r), across(r + 1), row - r);
  };
  const lawnColors: number[] = [];
  for (let i = 0; i < lawnShape.attributes.position!.count; i++) {
    const x = lawnShape.attributes.position!.getX(i);
    const z = lawnShape.attributes.position!.getZ(i);
    const y = -z;
    const dry = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(y * 0.7) * 1.7) * Math.cos(y * 1.1 - x * 0.4);
    const light = 0.86 + patch(((x - minX) / width) * 36, ((z - minZ) / depth) * 30) * 0.14;
    lawnColors.push(light * (0.88 + dry * 0.12), light, light * (0.95 - dry * 0.12));
  }
  lawnShape.setAttribute('color', new THREE.Float32BufferAttribute(lawnColors, 3));
  const lawnMaterial = tiled(grassTexture, 5, 4.2);
  lawnMaterial.vertexColors = true;
  const lawn = add(drape(lawnShape), lawnMaterial, 0, 0, 0);
  outside.castShadow = lawn.castShadow = false;

  // Graspollen, laag genoeg om eroverheen te kijken.
  const blade = new THREE.ConeGeometry(0.008, 0.1, 3);
  blade.translate(0, 0.045, 0);
  const tufts = new THREE.InstancedMesh(blade, lambert('#ffffff'), 4200);
  const bladeColors = ['#5f6e42', '#70804d', '#4f5f33', '#86875a'].map((color) => new THREE.Color(color));
  const place = new THREE.Object3D();
  /** Geen gras door het kleed, de voerbakken, potten en andere voorwerpen op de grond. */
  const isCovered = (x: number, z: number) => {
    const { rug } = layout;
    if (Math.abs(x - rug.x) < rug.width / 2 + 0.1 && Math.abs(z - rug.z) < rug.depth / 2 + 0.1) return true;
    const { front, door } = layout.house;
    if (x > front - door.mat.depth - 0.2 && Math.abs(z - door.z) < door.mat.width / 2 + 0.15) return true;
    // Ruimte voor de breedte van een pol, die ook nog schuin kan staan.
    const margin = 0.1;
    return garden.colliders.some((c) =>
      c.base === undefined && (c.kind === 'circle'
        ? Math.hypot(x - c.x, z - c.z) < c.r + margin
        : Math.abs(x - c.x) < c.halfW + margin && Math.abs(z - c.z) < c.halfD + margin),
    );
  };
  for (let i = 0; i < tufts.count; i += 6) {
    const x = minX + 0.1 + random() * (width - 0.2);
    const z = minZ + 0.1 + random() * (depth - 0.2);
    const hidden = isCovered(x, z);
    for (let j = 0; j < 6; j++) {
      place.position.set(x + (random() - 0.5) * 0.07, 0, z + (random() - 0.5) * 0.07);
      place.position.y = hidden ? -1 : garden.terrain(place.position.x, place.position.z);
      place.rotation.set((random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
      place.scale.setScalar(0.7 + random() * 0.8);
      place.updateMatrix();
      tufts.setMatrixAt(i + j, place.matrix);
      tufts.setColorAt(i + j, bladeColors[Math.floor(random() * bladeColors.length)]!);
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
  add(box(shedWidth, SHED_HEIGHT, 2.4), tiled(shedTexture, 6, 1.8), shedX, SHED_HEIGHT / 2, minZ - 1.2);
  add(box(shedWidth + 0.3, 0.14, 2.8), lambert('#3a4046'), shedX, SHED_HEIGHT + 0.07, minZ - 1.15);
  add(box(1.9, 1.05, 0.08), frame, -1, 1.45, minZ + 0.01);
  add(box(0.86, 0.88, 0.06), glass, -1.45, 1.45, minZ + 0.04);
  add(box(0.86, 0.88, 0.06), glass, -0.55, 1.45, minZ + 0.04);
  // Rek aan de muur
  for (const y of [1.15, 1.6]) {
    add(box(1.1, 0.05, 0.22), wood, 2.6, y, minZ + 0.12);
    for (let i = 0; i < 3; i++) {
      const pot = add(new THREE.CylinderGeometry(0.08, 0.06, 0.13, 8), terracotta, 2.25 + i * 0.35, y + 0.09, minZ + 0.13);
      if ((i + y * 10) % 2 < 1.2) add(new THREE.IcosahedronGeometry(0.09, 0), leaf, pot.position.x, y + 0.2, pot.position.z);
    }
  }
  const gateX = maxX - gateWidth / 2;
  add(box(gateWidth - 0.24, 2, 0.09), tiled(gateTexture, 3, 1), gateX, 1.02, minZ - 0.05);
  for (const side of [-1, 1]) add(box(0.14, 2.25, 0.14), darkWood, gateX + side * (gateWidth / 2 - 0.07), 1.12, minZ - 0.03);
  for (const y of [0.4, 1.65]) add(box(gateWidth - 0.3, 0.12, 0.05), darkWood, gateX, y, minZ + 0.02);
  add(box(0.05, 0.16, 0.07), metal, gateX - 0.75, 1.05, minZ + 0.05);

  // --- Huis rechts ---
  root.add(buildHouse());

  // --- Heg aan de voorkant ---
  add(box(width + 0.4, 1.35, 1.04), tiled(leafTexture, 12, 1.4), 0, 0.67, maxZ + 0.5);
  const bump = lumpy(0.34, 1, 0.12);
  for (let i = 0; i < 84; i++) {
    const row = i % 3;
    const x = minX + 0.1 + (Math.floor(i / 3) + row * 0.33) * (width / 28);
    const y = [0.3, 0.82, 1.32][row]! + (random() - 0.5) * 0.16;
    const bush = add(bump, leaf, x, y, maxZ + (row === 2 ? 0.45 : 0.2));
    bush.scale.setScalar(0.85 + random() * 0.4);
    bush.rotation.set(random() * 3, random() * 3, 0);
  }

  // --- Buiten de tuin ---
  const roofTexture = tex.roofTiles();
  const greenWood = tiled(fenceTexture, 6, 1);
  greenWood.color.set('#7fa793');
  const facades = { red: tex.facade('red'), yellow: tex.facade('yellow'), house: tex.facade('house') };
  /** Rijtjeshuis met een zadeldak. De nok loopt over de breedte. */
  const house = (x: number, z: number, w: number, h: number, turn: number, tone: keyof typeof facades | 'green') => {
    const d = 5;
    const g = group(x, z, turn);
    const wall = tone === 'green' ? greenWood : tiled(facades[tone], Math.round(w / 4.5), h / 5);
    add(box(w, h, d), wall, 0, h / 2, 0, g);
    const slope = Math.hypot(d / 2 + 0.3, 2);
    for (const side of [-1, 1]) {
      const roof = add(box(w + 0.4, 0.14, slope), tiled(roofTexture, w / 1.6, slope / 1.6), 0, h + 0.95, side * (d / 4 + 0.05), g);
      roof.rotation.x = side * Math.atan2(2, d / 2 + 0.3);
    }
    const gable = new THREE.CylinderGeometry(1, 1, w - 0.02, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
    gable.computeBoundingBox();
    const size = gable.boundingBox!.getSize(new THREE.Vector3());
    gable.translate(0, -gable.boundingBox!.min.y, 0).scale(1, 1.8 / size.y, d / size.z);
    add(gable, tone === 'green' ? wall : lambert('#8a8378'), 0, h, 0, g);
    add(box(0.6, 1.3, 0.6), lambert('#7a5a4c'), w * 0.3, h + 2, 0, g);
    if (tone !== 'green') return;
    for (const wx of [-1.1, 1.1]) {
      add(box(0.9, 1.1, 0.1), frame, wx, 3.7, d / 2 + 0.02, g);
      add(box(0.74, 0.94, 0.1), glass, wx, 3.7, d / 2 + 0.04, g);
    }
  };
  house(-8.6, -11.5, 5, 4.6, 0, 'green');
  house(0.5, -19, 9, 5.2, 0, 'red');
  house(11, -20, 9, 5.6, 0, 'yellow');
  house(-14, -21, 9, 5.4, 0, 'house');
  house(-19, -8, 9, 5.2, Math.PI / 2, 'yellow');
  house(-19, 3, 9, 5.6, Math.PI / 2, 'red');
  house(-18, 14, 9, 5.2, Math.PI / 2, 'house');
  house(-6, 20, 9, 5.4, Math.PI, 'red');
  house(5, 20, 9, 5.2, Math.PI, 'yellow');
  const trunk = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6);
  const crown = lumpy(1.7, 4, 0.13);
  for (const [x, z, s] of [[-9.5, -3, 1], [-10, 4, 1.25], [3.4, -10, 1.15], [7, -12, 1.4], [-3, 11, 1.2], [4, 10.5, 1]] as const) {
    add(trunk, darkWood, x, 1.3 * s, z).scale.setScalar(s);
    const top = add(crown, crownLeaf, x, 3.7 * s, z);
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
    spot(x, z, 1);
    add(new THREE.CylinderGeometry(0.32, 0.24, 0.42, 10), lambert('#6b7076'), 0, 0.21, 0, plant);
    for (let i = 0; i < 9; i++) {
      const stem = add(new THREE.ConeGeometry(0.09, 0.95, 4), leaf, 0, 0.75, 0, plant);
      stem.rotation.set(Math.sin(i * 2.4) * 0.6, i, Math.cos(i * 2.4) * 0.6);
      stem.position.set(-Math.sin(stem.rotation.z) * 0.32, 0.75, Math.sin(stem.rotation.x) * 0.32);
    }
  }

  // --- Rieten stoel ---
  const wicker = lambert('#ffffff', tex.wicker());
  const chair = group(layout.chair.x, layout.chair.z, 0.9);
  spot(layout.chair.x, layout.chair.z, 1.5);
  add(new THREE.CylinderGeometry(0.46, 0.38, 0.4, 8), wicker, 0, 0.2, 0, chair);
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 12), lambert('#bfb193'), 0, 0.45, 0.02, chair);
  const back = add(new THREE.CylinderGeometry(0.52, 0.45, 0.72, 8, 1, true, Math.PI * 0.62, Math.PI * 0.76), wicker, 0, 0.74, 0, chair);
  back.material = new THREE.MeshLambertMaterial({ map: tex.wicker(), side: THREE.DoubleSide, flatShading: true });

  // --- Statafel met lantaarns ---
  const table = group(layout.table.x, layout.table.z);
  spot(layout.table.x, layout.table.z, 0.95);
  add(new THREE.CylinderGeometry(0.27, 0.3, 0.05, 8), metal, 0, 0.025, 0, table);
  add(new THREE.CylinderGeometry(0.045, 0.045, 1.05, 6), metal, 0, 0.55, 0, table);
  const { radius, top } = layout.table;
  add(new THREE.CylinderGeometry(radius, radius, 0.06, 10), wood, 0, top - 0.03, 0, table);
  const lantern = (x: number, y: number, z: number, size: number) => {
    const g = group(x, z, x);
    g.position.y += y;
    g.scale.setScalar(size);
    add(box(0.28, 0.04, 0.28), metal, 0, 0.02, 0, g);
    for (const a of [-1, 1]) for (const b of [-1, 1]) add(box(0.025, 0.34, 0.025), metal, a * 0.12, 0.2, b * 0.12, g);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 6), frame, 0, 0.12, 0, g);
    add(new THREE.OctahedronGeometry(0.03), glow, 0, 0.25, 0, g).castShadow = false;
    const cap = add(new THREE.ConeGeometry(0.22, 0.13, 4), metal, 0, 0.43, 0, g);
    cap.rotation.y = Math.PI / 4;
  };
  for (const { x, z } of layout.lanterns) {
    lantern(x, 0, z, 1);
    spot(x, z, 0.55);
  }
  const { tableLantern } = layout;
  lantern(tableLantern.x, top, tableLantern.z, tableLantern.size);

  // --- Bloempot ---
  const pot = group(layout.flowerPot.x, layout.flowerPot.z);
  spot(layout.flowerPot.x, layout.flowerPot.z, 1.1);
  add(new THREE.CylinderGeometry(0.36, 0.26, 0.48, 12), terracotta, 0, 0.24, 0, pot);
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.09, 12), terracotta, 0, 0.46, 0, pot);
  add(lumpy(0.34, 2, 0.1), leaf, 0, 0.66, 0, pot);
  const petal = new THREE.IcosahedronGeometry(0.075, 0);
  const pinks = [lambert('#c77a97'), lambert('#b25c80'), lambert('#d3a0b3')];
  for (let i = 0; i < 22; i++) {
    const up = 0.1 + random() * 0.9;
    const angle = i * 2.4;
    const r = Math.sqrt(1 - up * up) * 0.37;
    add(petal, pinks[i % 3]!, Math.sin(angle) * r, 0.66 + up * 0.36, Math.cos(angle) * r, pot);
  }

  // --- Bankje ---
  const bench = group(layout.bench.x, layout.bench.z);
  spot(layout.bench.x, layout.bench.z, 0.8, 2.2);
  for (const x of [-0.17, 0, 0.17]) add(box(0.14, 0.05, 1.7), signWood, x, 0.5, 0, bench);
  for (const z of [-0.65, 0.65]) add(box(0.44, 0.48, 0.08), darkWood, 0, 0.24, z, bench);

  // --- Kleed ---
  const { rug } = layout;
  const rugTexture = tex.rug();
  rugTexture.repeat.set(rug.width / 0.9, rug.depth / 0.9);
  // Bijna gelijk met het gras, anders zakken poten erin weg.
  const rugShape = new THREE.BoxGeometry(rug.width, 0.012, rug.depth, 32, 1, 20).translate(rug.x, 0, rug.z);
  add(drape(rugShape, 0.001), lambert('#ffffff', rugTexture), 0, 0, 0).castShadow = false;
  for (let i = 0; i <= 20; i++) {
    for (const side of [-1, 1]) {
      const fringe = box(0.02, 0.008, 0.09).translate(rug.x - rug.width / 2 + (i * rug.width) / 20, 0, rug.z + side * (rug.depth / 2 + 0.04));
      add(drape(fringe, 0.003), frame, 0, 0, 0).castShadow = false;
    }
  }

  // --- Bordje met de kamercode ---
  const sign = new TextBoard(512, 320, '#d8ae78', '#4a2c16');
  const boardThickness = 0.05;
  const boardFront = layout.sign.x + boardThickness;
  add(box(boardThickness, 0.8, 1.26), signWood, layout.sign.x + boardThickness / 2, 0.68, layout.sign.z);
  const board = add(new THREE.PlaneGeometry(1.18, 0.7375), new THREE.MeshLambertMaterial({ map: sign.texture }), boardFront + 0.003, 0.68, layout.sign.z);
  board.rotation.y = Math.PI / 2;
  board.castShadow = false;
  // Vier schroeven, door het bord heen in de paal van de schutting.
  const screw = new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8).rotateX(Math.PI / 2);
  for (const y of [-0.31, 0.31]) {
    for (const z of [-0.035, 0.035]) add(screw, metal, boardFront + 0.005, 0.68 + y, layout.sign.z + z).rotation.y = Math.PI / 2;
  }

  // --- Voerbakken met een bordje erachter ---
  const seedMaterial = lambert('#ffffff', tex.seeds());
  const bowl = (at: { x: number; z: number }, color: string) => {
    const text = new TextBoard(384, 224, '#fbf3df', '#3a2a1c');
    const g = group(at.x, at.z);
    spot(at.x, at.z, 0.95);
    const rim = new THREE.CylinderGeometry(0.3, 0.23, 0.11, 16, 1, true);
    add(rim, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }), 0, 0.055, 0, g);
    add(new THREE.CylinderGeometry(0.27, 0.24, 0.07, 16), seedMaterial, 0, 0.04, 0, g);
    // Van voor naar achter: tekst, bord, palen. Ze raken elkaar, maar zitten niet in elkaar.
    const front = -0.305;
    const boardDepth = 0.035;
    const postDepth = 0.04;
    add(box(0.68, 0.4, boardDepth), lambert(color), 0, 0.5, front - boardDepth / 2, g);
    for (const x of [-0.24, 0.24]) {
      add(box(0.04, 0.74, postDepth), wood, x, 0.37, front - boardDepth - postDepth / 2, g);
      for (const y of [0.355, 0.645]) add(screw, metal, x, y, front + 0.005, g);
    }
    const face = add(new THREE.PlaneGeometry(0.62, 0.3617), new THREE.MeshLambertMaterial({ map: text.texture }), 0, 0.5, front + 0.003, g);
    face.castShadow = false;
    return text;
  };
  const modeBowl = bowl(layout.bowls.mode, '#40706d');
  const animalBowl = bowl(layout.bowls.animal, '#5f7a3c');
  const settingsBowl = bowl(layout.bowls.settings, '#a9783a');
  const startBowl = bowl(layout.bowls.start, '#9c4a3b');

  sign.write([{ text: 'KAMERCODE', size: 0.13 }, { text: '…', size: 0.36 }]);
  modeBowl.write([{ text: 'Gamemode', size: 0.24 }, { text: 'Impostor Finder', size: 0.16 }]);
  animalBowl.write([{ text: 'Dier', size: 0.3 }, { text: 'verander jezelf', size: 0.16 }]);
  settingsBowl.write([{ text: 'Instellingen', size: 0.24 }]);
  startBowl.write([{ text: 'Start', size: 0.3 }]);

  return { root, sign, modeBowl, settingsBowl, startBowl };
}
