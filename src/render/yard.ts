import * as THREE from 'three';
import { yard } from '../maps/yard';
import { yardLayout } from '../maps/yardLayout';
import { groundPlants, yardThings, type YardLook } from '../maps/yardThings';
import { isOver } from '../sim/shape';
import { buildHedge } from './hedge';
import { buildPlant } from './plants';
import { box, lambert, lumpy } from './shapes';
import { brigStatue } from './ship';
import * as tex from './textures';
import { seededRandom } from './textures';
import { buildThing, markLoose, type Looks } from './things';

const FENCE_HEIGHT = 1.8;
/** Hoe ver de schuurdeuren opendraaien, en hoeveel seconden dat duurt. */
const DOOR_ANGLE = 1.9;
const DOOR_TIME = 0.8;
/** Een plant uit een bak begint op deze hoogte. In de volle grond zakt hij zoveel. */
const TUB_SOIL = 0.36;

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
const isIn = (r: Rect, x: number, z: number, margin = 0) => x > r.minX - margin && x < r.maxX + margin && z > r.minZ - margin && z < r.maxZ + margin;

export interface YardView {
  root: THREE.Group;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** De schuurtjestuin. Plekken en maten komen uit de map, zodat je botst op wat je ziet. */
export function buildYard(): YardView {
  const root = new THREE.Group();
  const layout = yardLayout;
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const [width, depth] = [maxX - minX, maxZ - minZ];
  const { terrain } = yard;
  const random = seededRandom(277);
  const { start, outbuilding, smallShed, house, pond, terrace, dark, hedge } = layout;

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  /** Een blok tussen twee hoeken, dat is bij gebouwen makkelijker dan een midden. */
  const wall = (material: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    add(box(x1 - x0, y1 - y0, z1 - z0), material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const tiled = (texture: THREE.Texture, x: number, y: number, color = '#ffffff') => {
    const copy = texture.clone();
    copy.repeat.set(x, y);
    copy.needsUpdate = true;
    return lambert(color, copy);
  };
  const flat = (mesh: THREE.Mesh) => {
    mesh.castShadow = false;
    return mesh;
  };

  const grass = tex.grass();
  const fenceTexture = tex.planks('fence');
  const boards = tex.planks('gate');
  const leafTexture = tex.leaves();
  const grain = tex.fur();
  const looks: Looks<YardLook> = {
    wood: lambert('#b9b2aa', fenceTexture),
    darkWood: lambert('#77706a', fenceTexture),
    plank: lambert('#ffffff', tex.planks('sign')),
    bark: lambert('#8a7a6a', fenceTexture),
    light: lambert('#d8d2c2', grain),
    cushion: lambert('#77868c', grain),
    stone: lambert('#97938a', grain),
    metal: lambert('#3a3d40'),
    terracotta: lambert('#a8674c', grain),
    zinc: lambert('#8d979b', grain),
    leaf: lambert('#ffffff', leafTexture),
    soil: lambert('#4b3a2b', grain),
    roof: lambert('#45484b', grain),
    trim: lambert('#cfcabd', grain),
    flower: lambert('#d79aa8'),
    lilac: lambert('#a690c4'),
  };
  const { roof, trim, stone, leaf } = looks;
  const pane = lambert('#ffffff', tex.windowPane());

  // --- Voorwerpen uit de map, met een donkere vlek eronder ---
  const spotMaterial = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.5, depthWrite: false });
  for (const thing of yardThings) {
    root.add(buildThing(thing, looks, terrain(thing.x, thing.z)));
    if (!thing.shadow) continue;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...thing.shadow).rotateX(-Math.PI / 2), spotMaterial);
    mesh.position.set(thing.x, terrain(thing.x, thing.z) + 0.022, thing.z);
    mesh.rotation.y = thing.turn ?? 0;
    root.add(mesh);
  }

  // --- De brik op zijn sokkel ---
  const { brig } = layout;
  const bronze = new THREE.MeshStandardMaterial({ map: grain, vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const ship = add(brigStatue(), bronze, brig.x, terrain(brig.x, brig.z) + brig.foot + 0.03, brig.z);
  ship.name = 'brik';
  ship.rotation.y = brig.turn;
  ship.scale.setScalar(brig.size);

  // --- Gras ---
  flat(add(new THREE.PlaneGeometry(110, 110).rotateX(-Math.PI / 2), tiled(grass, 44, 44), 0, -0.03, 0));
  const lawn = new THREE.PlaneGeometry(width, depth, width * 5, depth * 5).rotateX(-Math.PI / 2);
  const points = lawn.attributes.position!;
  const colors: number[] = [];
  for (let i = 0; i < points.count; i++) {
    const [x, z] = [points.getX(i), points.getZ(i)];
    points.setY(i, terrain(x, z));
    const dry = 0.5 + 0.5 * Math.sin(x * 0.8 + Math.sin(z * 0.7) * 1.7) * Math.cos(z * 0.9 + x * 0.3);
    const light = 0.88 + random() * 0.08;
    colors.push(light * (0.88 + dry * 0.14), light, light * (0.95 - dry * 0.14));
  }
  lawn.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  lawn.computeVertexNormals();
  const lawnMaterial = tiled(grass, 7.2, 5.6);
  lawnMaterial.vertexColors = true;
  flat(add(lawn, lawnMaterial, 0, 0, 0));

  // --- Het lichte pad: een slingerend lint over de heuvels ---
  const curve = new THREE.CatmullRomCurve3(layout.path.points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const line = curve.getSpacedPoints(70);
  const strip: number[] = [];
  const tones: number[] = [];
  const grains: number[] = [];
  const rows = line.map((p, i) => {
    const ahead = line[Math.min(line.length - 1, i + 1)]!.clone().sub(line[Math.max(0, i - 1)]!).normalize();
    return [-1, -0.4, 0.4, 1].map((side) => {
      const reach = side * (layout.path.width / 2 + (Math.abs(side) === 1 ? (random() - 0.5) * 0.14 : 0));
      const [x, z] = [p.x - ahead.z * reach, p.z + ahead.x * reach];
      return [x, terrain(x, z) + 0.014, z] as const;
    });
  });
  for (let i = 0; i < rows.length - 1; i++) {
    for (let s = 0; s < 3; s++) {
      const [a, b, c, d] = [rows[i]![s]!, rows[i]![s + 1]!, rows[i + 1]![s]!, rows[i + 1]![s + 1]!];
      const tone = 0.86 + random() * 0.14;
      for (const corner of [a, c, b, b, c, d]) {
        strip.push(...corner);
        grains.push(corner[0] * 1.6, corner[2] * 1.6);
        tones.push(tone, tone, tone);
      }
    }
  }
  const pathShape = new THREE.BufferGeometry();
  pathShape.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3));
  pathShape.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  pathShape.setAttribute('uv', new THREE.Float32BufferAttribute(grains, 2));
  pathShape.computeVertexNormals();
  const gravel = new THREE.MeshStandardMaterial({ color: '#c2b89e', map: grain, vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  flat(add(pathShape, gravel, 0, 0, 0));
  const onPath = (x: number, z: number) => line.some((p) => Math.hypot(p.x - x, p.z - z) < layout.path.width / 2 + 0.02);

  // --- Tegels: licht op het terras, donker eronder ---
  const place = new THREE.Object3D();
  const tone = new THREE.Color();
  const joint = lambert('#4b4943', grain);
  const paving = (area: Rect, w: number, d: number, color: string, gap?: Rect) => {
    const [columns, lines] = [Math.round((area.maxX - area.minX) / w), Math.round((area.maxZ - area.minZ) / d)];
    const [stepX, stepZ] = [(area.maxX - area.minX) / columns, (area.maxZ - area.minZ) / lines];
    const spots = Array.from({ length: columns * lines }, (_, i) => ({ x: area.minX + ((i % columns) + 0.5) * stepX, z: area.minZ + (Math.floor(i / columns) + 0.5) * stepZ }))
      .filter(({ x, z }) => !gap || !isIn(gap, x, z, -0.05));
    const tiles = new THREE.InstancedMesh(box(stepX - 0.018, 0.03, stepZ - 0.018), lambert(color, grain), spots.length);
    spots.forEach(({ x, z }, i) => {
      place.position.set(x, 0.002, z);
      place.rotation.set(0, 0, 0);
      place.scale.setScalar(1);
      place.updateMatrix();
      tiles.setMatrixAt(i, place.matrix);
      tiles.setColorAt(i, tone.setScalar(0.84 + random() * 0.16));
    });
    tiles.receiveShadow = true;
    root.add(tiles);
    // Donkere voegen.
    flat(wall(joint, area.minX, area.maxX, -0.02, 0.006, area.minZ, area.maxZ));
  };
  paving(terrace, 0.6, 0.6, '#c3bba8');
  paving(dark, 0.4, 0.38, '#6c6e6d', pond);

  // --- Vijver ---
  const water = flat(wall(
    new THREE.MeshPhongMaterial({ color: '#3b5f6c', specular: '#b8d2dd', shininess: 70, transparent: true, opacity: 0.88 }),
    pond.minX, pond.maxX, 0.007, 0.02, pond.minZ, pond.maxZ,
  ));
  markLoose(water, 'water');
  for (const [x, z, r] of [[-0.95, 5.5, 0.17], [-1.5, 4.5, 0.13], [0.75, 4.5, 0.16], [0.1, 5.55, 0.12], [-0.05, 4.4, 0.14]] as const) {
    markLoose(flat(add(new THREE.CylinderGeometry(r, r, 0.012, 9, 1, false, x, 5.7), leaf, x, 0.03, z)), 'leaves');
    if (r > 0.15) markLoose(add(new THREE.ConeGeometry(0.06, 0.07, 6).rotateX(Math.PI), looks.flower, x, 0.07, z), 'leaves');
  }
  const reed = new THREE.ConeGeometry(0.014, 0.7, 4).translate(0, 0.35, 0);
  for (let i = 0; i < 26; i++) {
    const blade = markLoose(add(reed, leaf, pond.minX + 0.08 + random() * 0.35, 0, pond.maxZ - 0.08 - random() * 0.4), 'leaves');
    blade.rotation.set((random() - 0.5) * 0.4, random() * 3, (random() - 0.5) * 0.4);
    blade.scale.y = 0.6 + random() * 0.6;
  }

  // --- Graspollen, niet door pad, tegels en voorwerpen heen ---
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.009, 0.12, 3).translate(0, 0.05, 0), lambert('#ffffff'), 7800);
  const blades = ['#5f6e42', '#70804d', '#4f5f33', '#86875a'].map((color) => new THREE.Color(color));
  for (let i = 0; i < tufts.count; i += 6) {
    const [x, z] = [minX + 0.1 + random() * (width - 0.2), minZ + 0.1 + random() * (depth - 0.2)];
    const hidden = isIn(terrace, x, z, 0.05) || isIn(dark, x, z, 0.05) || isIn(start, x, z, 0.05) || onPath(x, z) || yard.colliders.some((c) => c.base === undefined && isOver(c, x, z, 0.08));
    for (let j = 0; j < 6; j++) {
      const [px, pz] = [x + (random() - 0.5) * 0.08, z + (random() - 0.5) * 0.08];
      place.position.set(px, hidden ? -1 : terrain(px, pz), pz);
      place.rotation.set((random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
      place.scale.setScalar(0.7 + random() * 0.9);
      place.updateMatrix();
      tufts.setMatrixAt(i + j, place.matrix);
      tufts.setColorAt(i + j, blades[Math.floor(random() * blades.length)]!);
    }
  }
  tufts.receiveShadow = true;
  root.add(markLoose(tufts, 'grass'));

  // --- Hosta's en varens in de volle grond ---
  const species = [buildPlant(0), buildPlant(1)].map(({ leaves }) => leaves);
  groundPlants.forEach(({ x, z }, i) => {
    const plant = markLoose(species[i % 2]!.clone(), 'leaves');
    plant.scale.setScalar(0.85 + (i % 3) * 0.12);
    plant.position.set(x, terrain(x, z) - TUB_SOIL * plant.scale.y, z);
    plant.rotation.y = i * 1.7;
    root.add(plant);
  });

  // --- Heg met een doorgang ---
  const hole = hedge.hole.width / 2;
  const [left, right] = [hedge.x - hedge.width / 2, hedge.x + hedge.width / 2];
  const [front, back] = [hedge.z + hedge.depth / 2 - 0.03, hedge.z - hedge.depth / 2 + 0.03];
  const green = (w: number, h: number) => tiled(leafTexture, w * 1.4, h * 1.4);
  wall(green(1.2, 0.8), left + 0.03, hedge.x - hole, 0, hedge.height - 0.04, back, front);
  wall(green(1.2, 0.8), hedge.x + hole, right - 0.03, 0, hedge.height - 0.04, back, front);
  wall(green(0.8, 0.3), hedge.x - hole, hedge.x + hole, hedge.hole.height, hedge.height - 0.04, back, front);
  const bump = lumpy(0.15, 1, 0.12);
  for (let i = 0; i < 46; i++) {
    const x = left + 0.15 + random() * (hedge.width - 0.3);
    const over = Math.abs(x - hedge.x) < hole + 0.16;
    const y = i < 24 ? hedge.height - 0.13 : over ? hedge.hole.height + 0.14 : 0.12 + random() * 0.5;
    add(bump, leaf, x, y, hedge.z + (random() - 0.5) * (hedge.depth - 0.24)).rotation.set(random() * 3, random() * 3, 0);
  }
  const border = buildHedge(outbuilding.maxX, maxX, maxZ);
  // Blaadjes en bloemen, ook die op de grond liggen. De kern van de heg staat buiten de tuin.
  border.traverse((object) => object instanceof THREE.InstancedMesh && markLoose(object, 'leaves'));
  root.add(border);

  // --- Boomkruinen ---
  const crown = lumpy(1.45, 4, 0.13);
  const crownLeaf = tiled(leafTexture, 5, 3);
  for (const { x, z, size } of layout.trees) {
    for (const [dx, y, dz, s] of [[0, 3.75, 0, 1], [0.95, 3.4, 0.4, 0.62], [-0.8, 3.3, -0.5, 0.55]] as const) {
      const ball = markLoose(add(crown, crownLeaf, x + dx * size, y * size, z + dz * size), 'leaves');
      ball.scale.setScalar(size * s);
      ball.rotation.y = x + dx;
    }
  }

  // --- Schutting: achter langs het pad, en links tot het bijgebouw ---
  const fence = (x: number, z: number, length: number, turn: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    root.add(g);
    add(box(length, FENCE_HEIGHT, 0.08), tiled(fenceTexture, length / 0.72, 1), 0, FENCE_HEIGHT / 2, -0.06, g);
    add(box(length + 0.1, 0.07, 0.16), looks.wood, 0, FENCE_HEIGHT + 0.03, -0.06, g);
    const posts = Math.round(length / 2);
    for (let i = 0; i <= posts; i++) add(box(0.11, FENCE_HEIGHT + 0.14, 0.11), looks.wood, -length / 2 + (i * length) / posts, (FENCE_HEIGHT + 0.14) / 2, -0.03, g);
  };
  fence(0, minZ, width, 0);
  fence(minX, (minZ + outbuilding.minZ) / 2, outbuilding.minZ - minZ, Math.PI / 2);

  /** Plat donker dak met een lichte rand, zoals je dat van boven ziet. */
  const flatRoof = (r: Rect, y: number, rim = 0.09) => {
    // Net binnen de rand, anders flikkeren de twee vlakken door elkaar.
    const edge = rim / 2;
    wall(roof, r.minX + edge, r.maxX - edge, y + 0.004, y + 0.12, r.minZ + edge, r.maxZ - edge);
    for (const [x0, x1, z0, z1] of [
      [r.minX, r.maxX, r.minZ, r.minZ + rim], [r.minX, r.maxX, r.maxZ - rim, r.maxZ],
      [r.minX, r.minX + rim, r.minZ, r.maxZ], [r.maxX - rim, r.maxX, r.minZ, r.maxZ],
    ] as const) wall(trim, x0, x1, y, y + 0.2, z0, z1);
  };

  // --- De lange schuur waar elke ronde begint ---
  const plankWall = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color = '#fff4e4') =>
    wall(tiled(boards, Math.max(x1 - x0, z1 - z0) / 1.1, (y1 - y0) / 2.3, color), x0, x1, y0, y1, z0, z1);
  const { door } = start;
  const [doorLeft, doorRight] = [door.x - door.width / 2, door.x + door.width / 2];
  const inside = start.maxZ - start.wall;
  plankWall(start.minX, start.minX + start.wall, 0, start.height, start.minZ, start.maxZ);
  plankWall(start.maxX - start.wall, start.maxX, 0, start.height, start.minZ, start.maxZ);
  plankWall(start.minX + start.wall, start.maxX - start.wall, 0, start.height, start.minZ, start.minZ + start.wall);
  plankWall(start.minX + start.wall, doorLeft, 0, start.height, inside, start.maxZ);
  plankWall(doorRight, start.maxX - start.wall, 0, start.height, inside, start.maxZ);
  plankWall(doorLeft, doorRight, door.height, start.height, inside, start.maxZ);
  flat(add(box(start.maxX - start.minX, 0.02, start.maxZ - start.minZ), tiled(boards, 4.5, 2), (start.minX + start.maxX) / 2, 0.008, (start.minZ + start.maxZ) / 2));
  flatRoof({ minX: start.minX - start.eaves, maxX: maxX - 0.01, minZ: start.minZ - start.eaves, maxZ: start.maxZ + start.eaves }, start.height);
  for (const x of [doorLeft - 0.05, doorRight + 0.05]) wall(trim, x - 0.05, x + 0.05, 0, door.height + 0.1, start.maxZ, start.maxZ + 0.04);
  wall(trim, doorLeft - 0.1, doorRight + 0.1, door.height, door.height + 0.1, start.maxZ, start.maxZ + 0.04);
  for (const x of [3.9, 7.2]) {
    wall(trim, x - 0.38, x + 0.38, 1.15, 1.85, start.maxZ, start.maxZ + 0.04);
    add(new THREE.PlaneGeometry(0.64, 0.58), pane, x, 1.5, start.maxZ + 0.045);
  }
  // Twee deuren die naar buiten openslaan.
  const doorBoards = tiled(boards, 1, 1, '#9db3a4');
  const hinges = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side < 0 ? doorLeft : doorRight, 0, start.maxZ - 0.04);
    root.add(hinge);
    const w = door.width / 2 - 0.01;
    add(box(w, door.height - 0.03, 0.06), doorBoards, (-side * w) / 2, door.height / 2, 0, hinge);
    for (const y of [0.25, door.height - 0.25]) add(box(w - 0.04, 0.09, 0.03), trim, (-side * w) / 2, y, 0.045, hinge);
    add(box(0.03, 0.18, 0.04), looks.metal, -side * (w - 0.07), 0.95, 0.07, hinge);
    return { hinge, side };
  });

  // --- Kleine schuur, met een deur waar het pad begint ---
  plankWall(smallShed.minX, smallShed.maxX, 0, smallShed.height, smallShed.minZ, smallShed.maxZ, '#d8b490');
  flatRoof({ minX: smallShed.minX - 0.12, maxX: smallShed.maxX + 0.12, minZ: smallShed.minZ, maxZ: smallShed.maxZ + 0.12 }, smallShed.height);
  wall(trim, -4.45, -3.35, 0, 1.95, smallShed.maxZ, smallShed.maxZ + 0.03);
  wall(doorBoards, -4.37, -3.43, 0, 1.87, smallShed.maxZ, smallShed.maxZ + 0.05);
  wall(looks.metal, -3.56, -3.5, 0.9, 1.05, smallShed.maxZ, smallShed.maxZ + 0.08);

  // --- Groot bijgebouw van steen met een grijs plat dak ---
  const brick = (w: number, h: number) => tiled(tex.bricks('red'), w / 1.65, h / 1.65);
  wall(brick(7, outbuilding.height), outbuilding.minX, outbuilding.maxX, 0, outbuilding.height, outbuilding.minZ, outbuilding.maxZ);
  flatRoof({ ...outbuilding, maxX: outbuilding.maxX + 0.12, minZ: outbuilding.minZ - 0.05 }, outbuilding.height, 0.14);
  const side = outbuilding.maxX;
  wall(trim, side, side + 0.04, 0, 2.1, 1.0, 2.1);
  wall(doorBoards, side, side + 0.06, 0, 2, 1.1, 2);
  wall(trim, side, side + 0.05, 1.05, 2.05, 3.7, 5.4);
  for (const z of [4.14, 4.96]) add(new THREE.PlaneGeometry(0.72, 0.84).rotateY(Math.PI / 2), pane, side + 0.055, 1.55, z);

  buildHouse();
  buildSurroundings();

  let wanted = 0;
  let opened = 0;
  return {
    root,
    setDoor: (open) => (wanted = Number(open)),
    update: (dt) => {
      if (opened === wanted) return;
      opened = wanted > opened ? Math.min(1, opened + dt / DOOR_TIME) : Math.max(0, opened - dt / DOOR_TIME);
      const turn = (1 - Math.cos(opened * Math.PI)) / 2;
      for (const { hinge, side: hand } of hinges) hinge.rotation.y = hand * turn * DOOR_ANGLE;
    },
  };

  /** Het grote huis met een donker schuin dak, een dakkapel en dakramen. Je kunt er niet in. */
  function buildHouse(): void {
    const { front: face, minZ: from, maxZ: to, depth: deep, eaves, ridge, doors } = house;
    const length = to - from;
    const middle = face + deep / 2;
    wall(tiled(tex.bricks('yellow'), length / 1.65, eaves / 1.65), face, face + deep, 0, eaves, from, to);
    const gable = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(deep, 0), new THREE.Vector2(deep / 2, ridge - eaves)]);
    add(new THREE.ExtrudeGeometry(gable, { depth: length, bevelEnabled: false }), tiled(tex.bricks('yellow'), 0.6, 0.6), face, eaves, from);
    const run = deep / 2 + 0.35;
    const pitch = Math.atan2(ridge - eaves, deep / 2);
    const slope = run / Math.cos(pitch);
    const tiles = tiled(tex.roofTiles(), length / 1.6, slope / 1.6, '#8d8f98');
    for (const hand of [-1, 1]) {
      const slab = new THREE.Group();
      slab.position.set(middle + (hand * run) / 2, ridge - (run / 2) * Math.tan(pitch) + 0.08, (from + to) / 2);
      slab.rotation.z = -hand * pitch;
      root.add(slab);
      // Een kwartslag gedraaid, zodat de rijen pannen langs de goot lopen.
      add(new THREE.BoxGeometry(length + 0.5, 0.14, slope).rotateY(Math.PI / 2), tiles, 0, 0, 0, slab);
      if (hand > 0) continue;
      for (const z of [-6.2, 7.6]) {
        add(box(1.15, 0.12, 0.85), trim, -0.2, 0.08, z, slab);
        add(box(0.98, 0.13, 0.68), lambert('#53687a'), -0.2, 0.085, z, slab);
      }
    }
    wall(lambert('#4a4644'), middle - 0.16, middle + 0.16, ridge + 0.02, ridge + 0.2, from - 0.25, to + 0.25);
    // Dakkapel met een plat dak.
    const [near, far] = [face + 1.3, face + 4.4];
    wall(trim, near, far, eaves + 0.7, eaves + 2.7, 0.9, 5.1);
    flatRoof({ minX: near - 0.2, maxX: far + 0.2, minZ: 0.7, maxZ: 5.3 }, eaves + 2.7);
    for (const z of [1.7, 3, 4.3]) add(new THREE.PlaneGeometry(1.1, 1.05).rotateY(-Math.PI / 2), pane, near - 0.012, eaves + 1.85, z);
    wall(tiled(tex.bricks('yellow'), 0.6, 1), middle - 0.4, middle + 0.4, ridge - 0.5, ridge + 1, 8.2, 9);
    // Gevel aan de tuin: tuindeuren, ramen, een plint en de goot.
    wall(looks.metal, face - 0.45, face - 0.32, eaves - 0.12, eaves, from, to);
    wall(stone, face - 0.03, face, 0, 0.25, from, to);
    const opening = (z: number, w: number, low: number, high: number, panes: number) => {
      wall(trim, face - 0.05, face, low, high, z - w / 2, z + w / 2);
      const each = (w - 0.08) / panes;
      for (let i = 0; i < panes; i++) {
        add(new THREE.PlaneGeometry(each - 0.09, high - low - 0.18).rotateY(-Math.PI / 2), pane, face - 0.055, (low + high) / 2, z - w / 2 + 0.04 + (i + 0.5) * each);
      }
    };
    opening(doors.z, doors.width, 0.14, 2.3, 2);
    opening(0.7, 1.3, 1.05, 2.3, 2);
    opening(5.7, 1.4, 1.05, 2.3, 2);
  }

  /** Wat je over de schutting en de heg heen ziet. Daar komt niemand. */
  function buildSurroundings(): void {
    // Het rechte pad achter de tuin, en het gazon van de buren links.
    flat(wall(lambert('#8b7a63', grain), -45, 45, -0.03, 0.0, minZ - 3.6, minZ - 1.1));
    flat(wall(tiled(grass, 5, 6, '#c7e08f'), -26, minX - 4.5, -0.03, 0.004, minZ - 0.6, 12));
    // Het lage dak van de buren achter de heg, met zonnepanelen.
    const shed = { minX: -6, maxX: 3.4, minZ: maxZ + 2, maxZ: maxZ + 6 };
    wall(brick(9, 2.4), shed.minX, shed.maxX, 0, 2.4, shed.minZ, shed.maxZ);
    flatRoof(shed, 2.4);
    for (let i = 0; i < 6; i++) wall(lambert('#2c3440'), shed.minX + 0.5 + i * 1.42, shed.minX + 1.75 + i * 1.42, 2.55, 2.62, shed.minZ + 0.6, shed.maxZ - 0.6);

    const trunk = new THREE.CylinderGeometry(0.17, 0.25, 2.8, 7);
    for (const [x, z, s] of [[-16, -13, 1.6], [-8, -13.5, 1.3], [-1, -14, 1.7], [7, -13, 1.4], [15, -15, 1.8], [-20, 1, 1.3], [-22, 11, 1.8], [-12, 13, 1.5], [6.5, 14, 1.4], [-3, 18, 1.9], [-27, -20, 2.2], [24, -20, 2]] as const) {
      add(trunk, looks.bark, x, 1.3 * s, z).scale.setScalar(s);
      add(crown, crownLeaf, x, 3.7 * s, z).scale.setScalar(s * 1.1);
    }
    for (const [x, z, turn, shade] of [[-26, -26, 0.3, 'red'], [6, -28, -0.1, 'yellow'], [-24, 24, 2.4, 'red'], [4, 28, 0.1, 'yellow']] as const) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = turn;
      root.add(g);
      add(box(10, 5, 6), tiled(tex.facade(shade), 2, 1), 0, 2.5, 0, g);
      for (const hand of [-1, 1]) add(box(10.4, 0.14, 4), tiled(tex.roofTiles(), 5, 2), 0, 6.1, hand * 1.6, g).rotation.x = hand * Math.atan2(2.2, 3.2);
      const end = new THREE.Shape([new THREE.Vector2(-3, 0), new THREE.Vector2(3, 0), new THREE.Vector2(0, 2.1)]);
      add(new THREE.ExtrudeGeometry(end, { depth: 9.9, bevelEnabled: false }).rotateY(Math.PI / 2), lambert('#8a8378'), -4.95, 5, 0, g);
    }
  }
}
