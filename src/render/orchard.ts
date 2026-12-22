import * as THREE from 'three';
import { orchard, orchardLayout } from '../maps/orchard';
import { box, lambert, lumpy } from './shapes';
import * as tex from './textures';
import { seededRandom } from './textures';
import { markLoose } from './things';

const FENCE_HEIGHT = 1.8;
/** Hoe ver de schuurdeuren opendraaien, en hoeveel seconden dat duurt. */
const DOOR_ANGLE = 1.9;
const DOOR_TIME = 0.8;

export interface OrchardView {
  root: THREE.Group;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** De grote tuin waar elke ronde gespeeld wordt. Plekken komen uit de map, zodat je botst op wat je ziet. */
export function buildOrchard(): OrchardView {
  const root = new THREE.Group();
  const layout = orchardLayout;
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const [width, depth] = [maxX - minX, maxZ - minZ];
  const { terrain } = orchard;
  const random = seededRandom(131);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const group = (x: number, z: number, turn = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    root.add(g);
    return g;
  };
  const tiled = (texture: THREE.Texture, x: number, y: number, color = '#ffffff') => {
    const copy = texture.clone();
    copy.repeat.set(x, y);
    copy.needsUpdate = true;
    return lambert(color, copy);
  };
  const drape = (shape: THREE.BufferGeometry, lift: number) => {
    const points = shape.attributes.position!;
    for (let i = 0; i < points.count; i++) points.setY(i, points.getY(i) + terrain(points.getX(i), points.getZ(i)) + lift);
    shape.computeVertexNormals();
    return shape;
  };
  const spotMaterial = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.55, depthWrite: false });
  const spot = (x: number, z: number, w: number, d = w) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), spotMaterial);
    mesh.position.set(x, 0.012, z);
    root.add(mesh);
  };

  const grass = tex.grass();
  const fenceTexture = tex.planks('fence');
  const leafTexture = tex.leaves();
  const leaf = lambert('#ffffff', leafTexture);
  const wood = lambert('#b9b2aa', fenceTexture);
  const darkWood = lambert('#77706a', fenceTexture);
  const plank = lambert('#ffffff', tex.planks('sign'));
  const metal = lambert('#3a3d40');
  const straw = lambert('#d8b866', tex.wicker());
  straw.color.set('#ffdf8e');
  const soil = lambert('#4b3a2b');

  // --- Grond ---
  const outside = add(new THREE.PlaneGeometry(110, 110).rotateX(-Math.PI / 2), tiled(grass, 44, 44), 0, -0.03, 0);
  const lawnShape = new THREE.PlaneGeometry(width, depth, width * 5, depth * 5).rotateX(-Math.PI / 2);
  const colors: number[] = [];
  const points = lawnShape.attributes.position!;
  for (let i = 0; i < points.count; i++) {
    const [x, z] = [points.getX(i), points.getZ(i)];
    const dry = 0.5 + 0.5 * Math.sin(x * 0.7 + Math.sin(z * 0.6) * 1.7) * Math.cos(z * 0.9 + x * 0.3);
    const light = 0.88 + random() * 0.08;
    colors.push(light * (0.9 + dry * 0.14), light, light * (0.95 - dry * 0.14));
  }
  lawnShape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const lawnMaterial = tiled(grass, 8, 6.4);
  lawnMaterial.vertexColors = true;
  const lawn = add(drape(lawnShape, 0), lawnMaterial, 0, 0, 0);
  outside.castShadow = lawn.castShadow = false;

  // Graspollen, niet door water, bedden en andere voorwerpen heen.
  const covered = (x: number, z: number) =>
    Math.hypot(x - layout.pond.x, z - layout.pond.z) < layout.pond.radius + 0.15 ||
    orchard.colliders.some((c) => c.base === undefined && (c.kind === 'circle'
      ? Math.hypot(x - c.x, z - c.z) < c.r + 0.1
      : Math.abs(x - c.x) < c.halfW + 0.1 && Math.abs(z - c.z) < c.halfD + 0.1));
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.009, 0.12, 3).translate(0, 0.05, 0), lambert('#ffffff'), 9000);
  const blades = ['#5f6e42', '#70804d', '#4f5f33', '#86875a'].map((color) => new THREE.Color(color));
  const place = new THREE.Object3D();
  for (let i = 0; i < tufts.count; i += 6) {
    const x = minX + 0.1 + random() * (width - 0.2);
    const z = minZ + 0.1 + random() * (depth - 0.2);
    const hidden = covered(x, z);
    for (let j = 0; j < 6; j++) {
      place.position.set(x + (random() - 0.5) * 0.08, 0, z + (random() - 0.5) * 0.08);
      place.position.y = hidden ? -1 : terrain(place.position.x, place.position.z);
      place.rotation.set((random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
      place.scale.setScalar(0.7 + random() * 0.9);
      place.updateMatrix();
      tufts.setMatrixAt(i + j, place.matrix);
      tufts.setColorAt(i + j, blades[Math.floor(random() * blades.length)]!);
    }
  }
  tufts.receiveShadow = true;
  root.add(markLoose(tufts, 'grass'));

  // --- Schutting rondom ---
  const { shed } = layout;
  const fence = (x: number, z: number, length: number, turn: number) => {
    const g = group(x, z, turn);
    add(box(length, FENCE_HEIGHT, 0.08), tiled(fenceTexture, length / 0.72, 1), 0, FENCE_HEIGHT / 2, -0.06, g);
    add(box(length + 0.1, 0.07, 0.16), wood, 0, FENCE_HEIGHT + 0.03, -0.06, g);
    const posts = Math.round(length / 2);
    for (let i = 0; i <= posts; i++) add(box(0.11, FENCE_HEIGHT + 0.14, 0.11), wood, -length / 2 + (i * length) / posts, (FENCE_HEIGHT + 0.14) / 2, -0.03, g);
  };
  fence(minX, 0, depth, Math.PI / 2);
  fence(maxX, 0, depth, -Math.PI / 2);
  fence(0, maxZ, width, Math.PI);
  const shedLeft = shed.minX - shed.wall;
  const shedRight = shed.maxX + shed.wall;
  fence((minX + shedLeft) / 2, minZ, shedLeft - minX, 0);
  fence((shedRight + maxX) / 2, minZ, maxX - shedRight, 0);

  // --- Schuur, met een binnenkant van hout ---
  const boards = tex.planks('gate');
  const red = tiled(boards, 1, 1, '#d98f78');
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const material = tiled(boards, Math.max(w, d) / 1.1, h / 2.3, '#d98f78');
    add(box(w, h, d), material, x, y, z);
  };
  const { door } = shed;
  const [left, right] = [door.x - door.width / 2, door.x + door.width / 2];
  const frontZ = minZ - shed.wall / 2;
  const tall = shed.height + 0.1;
  const middleX = (shed.minX + shed.maxX) / 2;
  const shedWidth = shedRight - shedLeft;
  const shedDepth = minZ - shed.minZ + shed.wall;
  const middleZ = minZ - shedDepth / 2;
  wall(left - shedLeft, tall, shed.wall, (left + shedLeft) / 2, tall / 2, frontZ);
  wall(shedRight - right, tall, shed.wall, (right + shedRight) / 2, tall / 2, frontZ);
  wall(door.width, tall - door.height, shed.wall, door.x, (tall + door.height) / 2, frontZ);
  wall(shedWidth, tall, shed.wall, middleX, tall / 2, shed.minZ - shed.wall / 2);
  for (const x of [shedLeft, shedRight]) wall(shed.wall, tall, shedDepth, x + (x === shedLeft ? 1 : -1) * shed.wall / 2, tall / 2, middleZ);
  add(box(shedWidth, 0.02, shedDepth), tiled(boards, 5, 2), middleX, -0.008, middleZ);
  add(box(shedWidth, 0.06, shedDepth), darkWood, middleX, shed.height + 0.03, middleZ);
  // Puntdak met de punt boven de deur
  const run = shedWidth / 2 + 0.35;
  const rise = 1.5;
  const roof = tiled(tex.roofTiles(), 2.5, 2.2);
  for (const side of [-1, 1]) {
    const slab = add(box(Math.hypot(run, rise), 0.12, shedDepth + 0.7), roof, middleX + (side * run) / 2, tall + rise / 2 - 0.12, middleZ);
    slab.rotation.z = -side * Math.atan2(rise, run);
  }
  const gable = new THREE.Shape([new THREE.Vector2(-shedWidth / 2, 0), new THREE.Vector2(shedWidth / 2, 0), new THREE.Vector2(0, rise - 0.22)]);
  add(new THREE.ExtrudeGeometry(gable, { depth: shed.wall, bevelEnabled: false }), tiled(boards, 0.9, 0.45, '#d98f78'), middleX, tall, minZ - shed.wall);
  const trim = lambert('#d2cec3');
  for (const x of [left - 0.05, right + 0.05]) add(box(0.1, door.height + 0.1, 0.05), trim, x, (door.height + 0.1) / 2, minZ + 0.02);
  add(box(door.width + 0.2, 0.1, 0.05), trim, door.x, door.height + 0.05, minZ + 0.02);
  // Twee deuren die naar buiten openslaan
  const hinges = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side < 0 ? left : right, 0, minZ - 0.04);
    root.add(hinge);
    const w = door.width / 2 - 0.01;
    add(box(w, door.height - 0.03, 0.06), red, (-side * w) / 2, door.height / 2, 0, hinge);
    for (const y of [0.25, door.height - 0.25]) add(box(w - 0.04, 0.09, 0.03), trim, (-side * w) / 2, y, 0.045, hinge);
    const brace = add(box(Math.hypot(w - 0.1, door.height - 0.6), 0.08, 0.025), trim, (-side * w) / 2, door.height / 2, 0.043, hinge);
    brace.rotation.z = -side * Math.atan2(door.height - 0.6, w - 0.1);
    add(box(0.03, 0.18, 0.04), metal, -side * (w - 0.07), 0.95, 0.07, hinge);
    return { hinge, side };
  });

  // --- Bomen ---
  const trunk = new THREE.CylinderGeometry(0.17, 0.25, 2.8, 7);
  const crown = lumpy(1.6, 4, 0.13);
  const crownLeaf = tiled(leafTexture, 5, 3);
  const apple = new THREE.IcosahedronGeometry(0.075, 1);
  const appleRed = lambert('#a8382b');
  for (const { x, z, size } of layout.trees) {
    const g = group(x, z, x * 2);
    g.scale.setScalar(size);
    spot(x, z, 1.3);
    add(trunk, darkWood, 0, 1.38, 0, g);
    markLoose(add(crown, crownLeaf, 0, 3.7, 0, g), 'leaves');
    markLoose(add(crown, crownLeaf, 0.9, 3.35, 0.4, g), 'leaves').scale.setScalar(0.6);
    for (let i = 0; i < 14; i++) {
      const angle = i * 2.4;
      const low = 0.35 + (i % 5) * 0.12;
      add(apple, appleRed, Math.sin(angle) * 1.6 * Math.cos(low), 3.7 - Math.sin(low) * 1.6, Math.cos(angle) * 1.6 * Math.cos(low), g);
    }
  }

  // --- Vijver ---
  const { pond } = layout;
  const mud = add(new THREE.CircleGeometry(pond.radius + 0.14, 30).rotateX(-Math.PI / 2), soil, pond.x, 0.01, pond.z);
  const water = add(
    new THREE.CircleGeometry(pond.radius, 30).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: '#41697a', specular: '#b8d2dd', shininess: 70, transparent: true, opacity: 0.86 }),
    pond.x, 0.035, pond.z,
  );
  mud.castShadow = water.castShadow = false;
  markLoose(water, 'water');
  const stone = lambert('#8f8c85');
  layout.stones.forEach(({ x, z, r }, i) => {
    const mesh = add(lumpy(r * 1.12, 1, 0.12), stone, x, r * 0.2, z);
    mesh.scale.y = 0.8;
    mesh.rotation.y = i;
  });
  const lily = lambert('#5d7d45');
  const flower = lambert('#d8a7b8');
  for (const [x, z, r] of [[-0.8, 0.5, 0.2], [-0.4, 0.9, 0.15], [0.7, -0.7, 0.22], [1, -0.2, 0.14]] as const) {
    markLoose(add(new THREE.CylinderGeometry(r, r, 0.012, 9, 1, false, 0.3, 5.7), lily, pond.x + x, 0.045, pond.z + z), 'leaves');
    if (r > 0.18) markLoose(add(new THREE.ConeGeometry(0.06, 0.07, 6).rotateX(Math.PI), flower, pond.x + x, 0.085, pond.z + z), 'leaves');
  }

  // --- Moestuin ---
  const cabbage = lumpy(layout.vegetable, 1, 0.12);
  const pumpkin = new THREE.IcosahedronGeometry(layout.vegetable, 1).scale(1, 0.75, 1);
  const orange = lambert('#c67a35');
  const cabbageGreen = lambert('#8aa764');
  const carrotTop = new THREE.ConeGeometry(0.05, 0.2, 4);
  const { bed } = layout;
  for (const { x, z } of layout.beds) {
    spot(x, z, bed.width * 1.25, bed.depth * 1.6);
    for (const side of [-1, 1]) {
      add(box(bed.width, bed.height, 0.05), plank, x, bed.height / 2, z + side * (bed.depth / 2 - 0.025));
      add(box(0.05, bed.height, bed.depth - 0.1), plank, x + side * (bed.width / 2 - 0.025), bed.height / 2, z);
    }
    add(box(bed.width - 0.1, 0.05, bed.depth - 0.1), soil, x, bed.height - 0.035, z);
  }
  layout.vegetables.forEach(({ x, z, kind }, i) => {
    if (kind === 'cabbage') add(cabbage, cabbageGreen, x, bed.height + 0.06, z).rotation.y = i;
    else if (kind === 'pumpkin') add(pumpkin, orange, x, bed.height + 0.07, z);
    else for (let j = 0; j < 3; j++) markLoose(add(carrotTop, leaf, x + j * 0.05 - 0.05, bed.height + 0.08, z), 'leaves').rotation.z = (j - 1) * 0.35;
  });

  // --- Vogelverschrikker ---
  const scare = group(layout.scarecrow.x, layout.scarecrow.z, layout.scarecrow.turn);
  spot(layout.scarecrow.x, layout.scarecrow.z, 0.6);
  add(box(0.07, 1.5, 0.07), wood, 0, 0.75, 0, scare);
  add(box(1.1, 0.06, 0.06), wood, 0, 1.12, 0, scare);
  const shirt = lambert('#7d8fa8');
  add(box(0.4, 0.5, 0.2), shirt, 0, 0.98, 0, scare);
  for (const side of [-1, 1]) {
    add(box(0.36, 0.15, 0.15), shirt, side * 0.36, 1.12, 0, scare);
    add(new THREE.ConeGeometry(0.07, 0.16, 5).rotateZ(side * -Math.PI / 2), straw, side * 0.58, 1.12, 0, scare);
  }
  add(new THREE.IcosahedronGeometry(0.15, 1), lambert('#d0b98c'), 0, 1.4, 0, scare);
  add(new THREE.CylinderGeometry(0.26, 0.28, 0.03, 9), straw, 0, 1.5, 0, scare);
  add(new THREE.CylinderGeometry(0.12, 0.15, 0.15, 9), straw, 0, 1.58, 0, scare);

  // --- Heggen ---
  for (const { x, z, width: w, depth: d } of layout.hedges) {
    spot(x, z, w * 1.3, d * 1.3);
    add(box(w - 0.06, layout.hedgeHeight - 0.05, d - 0.06), tiled(leafTexture, Math.max(w, d) * 1.4, 1.2), x, layout.hedgeHeight / 2 - 0.02, z);
    const bump = lumpy(0.17, 1, 0.12);
    for (let i = 0; i < 26; i++) {
      const bush = add(bump, leaf, x + (random() - 0.5) * (w - 0.28), layout.hedgeHeight - 0.12 - (i % 3) * 0.25, z + (random() - 0.5) * (d - 0.28));
      bush.rotation.set(random() * 3, random() * 3, 0);
      bush.position.y = i < 14 ? layout.hedgeHeight - 0.15 : bush.position.y;
    }
  }

  // --- Hooibalen, houtstapel en kruiwagen ---
  for (const { x, z, level } of layout.bales) {
    const { width: w, depth: d, height: h } = layout.bale;
    if (!level) spot(x, z, w * 1.4, d * 1.7);
    const y = (level + 0.5) * h;
    add(box(w, h, d), straw, x, y, z);
    for (const side of [-0.28, 0.28]) add(box(0.03, h + 0.01, d + 0.01), metal, x + side, y, z);
  }
  const { logs } = layout;
  spot(logs.x, logs.z, logs.width * 1.3, logs.depth * 1.6);
  const log = new THREE.CylinderGeometry(0.1, 0.1, logs.depth, 8).rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 9 - row % 2; i++) add(log, i % 3 ? darkWood : wood, logs.x - logs.width / 2 + 0.1 + i * 0.2 + (row % 2) * 0.1, 0.1 + row * 0.2, logs.z);
  }
  const barrow = group(layout.barrow.x, layout.barrow.z, layout.barrow.turn);
  spot(layout.barrow.x, layout.barrow.z, 1.1);
  const tub = add(new THREE.CylinderGeometry(0.42, 0.24, 0.26, 4).rotateY(Math.PI / 4), lambert('#5f7d6a'), 0, 0.4, 0, barrow);
  tub.scale.z = 0.75;
  add(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 10).rotateX(Math.PI / 2), metal, -0.34, 0.13, 0, barrow);
  for (const side of [-1, 1]) {
    add(box(0.9, 0.04, 0.04), wood, 0.08, 0.27, side * 0.16, barrow);
    add(box(0.04, 0.27, 0.04), wood, 0.24, 0.135, side * 0.16, barrow);
  }

  // --- Picknicktafel ---
  const { picnic } = layout;
  spot(picnic.x, picnic.z, picnic.width * 1.3, 2.4);
  for (let i = 0; i < 4; i++) add(box(picnic.width, 0.06, picnic.depth / 4 - 0.015), plank, picnic.x, picnic.top - 0.03, picnic.z - picnic.depth / 2 + (i + 0.5) * (picnic.depth / 4));
  for (const side of [-1, 1]) {
    add(box(picnic.width, 0.05, 0.26), plank, picnic.x, picnic.seat - 0.025, picnic.z + side * 0.78);
    add(box(0.09, picnic.top - 0.06, picnic.leg), wood, picnic.x + side * 0.6, (picnic.top - 0.06) / 2, picnic.z);
    for (const end of [-1, 1]) add(box(0.09, picnic.seat - 0.05, 0.2), wood, picnic.x + end * 0.6, (picnic.seat - 0.05) / 2, picnic.z + side * 0.78);
  }

  // --- Zonnebloemen langs de schutting, waar niemand kan komen ---
  const stem = new THREE.CylinderGeometry(0.018, 0.024, 1.5, 5);
  const petals = lambert('#d9a52f');
  const heart = lambert('#4c3220');
  for (let i = 0; i < 12; i++) {
    const z = -5.6 + i * 1.05;
    const h = 1.2 + random() * 0.5;
    markLoose(add(stem, leaf, maxX - 0.08, h / 2, z), 'leaves').scale.y = h / 1.5;
    markLoose(add(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 11).rotateZ(Math.PI / 2), petals, maxX - 0.1, h, z), 'leaves');
    markLoose(add(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 9).rotateZ(Math.PI / 2), heart, maxX - 0.11, h, z), 'leaves');
  }

  // --- Buiten de tuin ---
  const trees = [[-14, -9, 1.5], [-15, 2, 1.3], [-13, 10, 1.6], [-4, 13, 1.4], [5, 12, 1.7], [14, 8, 1.4], [14.5, -2, 1.6], [12, -12, 1.5], [6, -14, 1.3], [-8, -15, 1.7], [22, 14, 2], [-23, -14, 2.1], [20, -22, 2.2]] as const;
  for (const [x, z, s] of trees) {
    add(trunk, darkWood, x, 1.3 * s, z).scale.setScalar(s);
    add(crown, crownLeaf, x, 3.6 * s, z).scale.setScalar(s);
  }
  const barn = (x: number, z: number, turn: number, tone: 'red' | 'yellow') => {
    const g = group(x, z, turn);
    add(box(9, 5, 5), tiled(tex.facade(tone), 2, 1), 0, 2.5, 0, g);
    for (const side of [-1, 1]) {
      const slab = add(box(9.4, 0.14, 3.45), tiled(tex.roofTiles(), 5, 2), 0, 5.95, side * 1.3, g);
      slab.rotation.x = side * Math.atan2(2, 2.8);
    }
    const end = new THREE.Shape([new THREE.Vector2(-2.5, 0), new THREE.Vector2(2.5, 0), new THREE.Vector2(0, 1.8)]);
    add(new THREE.ExtrudeGeometry(end, { depth: 8.9, bevelEnabled: false }).rotateY(Math.PI / 2), lambert('#8a8378'), -4.45, 5, 0, g);
  };
  barn(-20, 20, 2.4, 'red');
  barn(16, -24, -0.3, 'yellow');
  barn(-18, -26, 0.4, 'red');

  let wanted = 0;
  let opened = 0;
  return {
    root,
    setDoor: (open) => (wanted = Number(open)),
    update: (dt) => {
      if (opened === wanted) return;
      opened = wanted > opened ? Math.min(1, opened + dt / DOOR_TIME) : Math.max(0, opened - dt / DOOR_TIME);
      const turn = (1 - Math.cos(opened * Math.PI)) / 2;
      for (const { hinge, side } of hinges) hinge.rotation.y = side * turn * DOOR_ANGLE;
    },
  };
}
