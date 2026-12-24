import * as THREE from 'three';
import { doorLeaf, house } from '../maps/house';
import { facadeThings } from '../maps/houseThings';
import { sunnyWindows } from './houseRooms';
import { buildKitchen } from './kitchen';
import { box, lambert } from './shapes';
import * as tex from './textures';
import { buildThing } from './things';

const WALL = house.wall;
/** Zoveel meter gevel past er in één texture met bakstenen. */
const BRICKS = 1.65;
const ROOF_THICKNESS = 0.16;
/** Hoe ver het dak over de gevel en over de zijmuren steekt. */
const OVERHANG = { front: 0.4, side: 0.45 };

interface Opening {
  z: number;
  /** Onderkant. */
  y: number;
  width: number;
  height: number;
  /** Aantal ruiten naast elkaar. */
  panes: number;
  shutters?: boolean;
}

const WINDOWS: Opening[] = [
  { z: -1, y: 1, width: 2.5, height: 1.5, panes: 2 },
  { z: -3.1, y: 3.45, width: 1.2, height: 1.45, panes: 2, shutters: true },
  { z: 0.2, y: 3.45, width: 1.2, height: 1.45, panes: 2, shutters: true },
  { z: 3.5, y: 3.45, width: 1.2, height: 1.45, panes: 2, shutters: true },
  { z: 0.2, y: 6.2, width: 0.9, height: 1.1, panes: 2 },
];

function repeated(texture: THREE.Texture, x: number, y: number): THREE.MeshStandardMaterial {
  texture.repeat.set(x, y);
  return lambert('#ffffff', texture);
}

/**
 * Het huis naast de tuin: twee verdiepingen, een zolder onder een puntdak en een
 * keukendeur op een kier. De voorgevel kijkt naar de tuin (-x).
 */
export function buildHouse(): THREE.Group {
  const root = new THREE.Group();
  const { front, minZ, maxZ, depth, eaves, ridge, door } = house;
  const width = maxZ - minZ;
  const middle = (minZ + maxZ) / 2;
  const pitch = Math.atan2(ridge - eaves, width / 2);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // De voorgevel gebruikt meters als textuurmaat, de losse muren hun eigen herhaling.
  const brick = repeated(tex.bricks('house'), 1 / BRICKS, 1 / BRICKS);
  const sideBrick = repeated(tex.bricks('house'), depth / BRICKS, eaves / BRICKS);
  const stone = lambert('#a7a298');
  const darkStone = lambert('#5f5e5b');
  const white = lambert('#d2cec3');
  const metal = lambert('#3a3d40');
  const shutter = repeated(tex.planks('sign'), 0.5, 1);
  shutter.color.set('#b4dcc8');
  const doorWood = repeated(tex.planks('sign'), 1, 1);
  doorWood.color.set('#b4dcc8');
  const pane = lambert('#ffffff', tex.windowPane());
  const tiles = repeated(tex.roofTiles(), depth / 1.6, 4.2);

  // --- Voorgevel met gaten voor de ramen en de deur ---
  const doorLeft = door.z - door.width / 2;
  const doorRight = door.z + door.width / 2;
  const facade = new THREE.Shape();
  facade.moveTo(minZ, 0);
  facade.lineTo(doorLeft, 0);
  facade.lineTo(doorLeft, door.height);
  facade.lineTo(doorRight, door.height);
  facade.lineTo(doorRight, 0);
  facade.lineTo(maxZ, 0);
  facade.lineTo(maxZ, eaves);
  facade.lineTo(middle, ridge);
  facade.lineTo(minZ, eaves);
  facade.closePath();
  for (const { z, y, width: w, height: h } of WINDOWS) {
    const hole = new THREE.Path();
    hole.moveTo(z - w / 2, y);
    hole.lineTo(z - w / 2, y + h);
    hole.lineTo(z + w / 2, y + h);
    hole.lineTo(z + w / 2, y);
    hole.closePath();
    facade.holes.push(hole);
  }
  // Na het draaien loopt de tekening over z en y, en de dikte het huis in.
  add(new THREE.ExtrudeGeometry(facade, { depth: WALL, bevelEnabled: false }).rotateY(-Math.PI / 2), brick, front + WALL, 0, 0);

  add(box(depth - WALL, eaves, WALL), sideBrick, front + WALL + (depth - WALL) / 2, eaves / 2, minZ + WALL / 2);
  // In de muren aan de zonkant zitten gaten, want daar schijnt de zon door de ramen naar binnen.
  const holes = (axis: 'x' | 'z') => sunnyWindows.filter((window) => window.axis === axis).map(({ from, to, bottom, top }) => new THREE.Path([[from, bottom], [from, top], [to, top], [to, bottom]].map(([along, y]) => new THREE.Vector2(along, y))));
  const side = new THREE.Shape([[front + WALL, 0], [front + depth, 0], [front + depth, eaves], [front + WALL, eaves]].map(([x, y]) => new THREE.Vector2(x, y)));
  side.holes.push(...holes('z'));
  add(new THREE.ExtrudeGeometry(side, { depth: WALL, bevelEnabled: false }), brick, 0, 0, maxZ - WALL);
  const rear = new THREE.Shape([[minZ, 0], [maxZ, 0], [maxZ, eaves], [middle, ridge], [minZ, eaves]].map(([z, y]) => new THREE.Vector2(z, y)));
  rear.holes.push(...holes('x'));
  add(new THREE.ExtrudeGeometry(rear, { depth: WALL, bevelEnabled: false }).rotateY(-Math.PI / 2), brick, front + depth, 0, 0);

  // Donkere plint, onderbroken door de deur, en een lijst tussen de verdiepingen.
  for (const [from, to] of [[minZ, doorLeft], [doorRight, maxZ]] as const) {
    add(box(0.05, 0.28, to - from), darkStone, front - 0.025, 0.14, (from + to) / 2);
  }
  add(box(0.09, 0.14, width), stone, front - 0.045, 2.85, middle);

  // --- Ramen ---
  for (const { z, y, width: w, height: h, panes, shutters } of WINDOWS) {
    add(box(0.07, h, w), white, front + 0.17, y + h / 2, z);
    const paneWidth = (w - 0.09 * (panes + 1)) / panes;
    for (let i = 0; i < panes; i++) {
      const at = z - w / 2 + 0.09 + paneWidth / 2 + i * (paneWidth + 0.09);
      add(new THREE.PlaneGeometry(paneWidth, h - 0.18).rotateY(-Math.PI / 2), pane, front + 0.13, y + h / 2, at);
    }
    if (h < 1.5) add(box(0.03, 0.05, w - 0.1), white, front + 0.125, y + h * 0.66, z);
    // De onderste vensterbank zit binnen bereik en komt uit de map.
    if (y > 1) add(box(0.3, 0.07, w + 0.2), stone, front - 0.02, y - 0.035, z);
    add(box(0.05, 0.16, w + 0.24), stone, front - 0.025, y + h + 0.08, z);
    if (!shutters) continue;
    for (const side of [-1, 1]) {
      const at = z + side * (w / 2 + 0.33);
      add(box(0.05, h, 0.5), shutter, front - 0.035, y + h / 2, at);
      for (const bar of [0.18, 0.82]) add(box(0.03, 0.09, 0.46), shutter, front - 0.072, y + h * bar, at);
    }
  }

  // --- Dak ---
  const run = width / 2 + OVERHANG.side;
  const slope = run / Math.cos(pitch);
  const roofLength = depth + OVERHANG.front * 2;
  for (const side of [-1, 1]) {
    const across = middle + side * (run / 2);
    const height = ridge - (run / 2) * Math.tan(pitch);
    const lift = ROOF_THICKNESS / 2 / Math.cos(pitch);
    add(box(roofLength, ROOF_THICKNESS, slope), tiles, front + depth / 2, height + lift, across).rotation.x = side * pitch;
    // Witte planken langs de schuine rand.
    add(box(0.06, 0.26, slope), white, front - OVERHANG.front - 0.03, height + lift - 0.05, across).rotation.x = side * pitch;
    // Dakgoot aan de lage kant.
    const gutterY = ridge - run * Math.tan(pitch) + 0.02;
    add(box(roofLength, 0.11, 0.13), metal, front + depth / 2, gutterY, middle + side * (run + 0.05));
  }
  add(box(roofLength + 0.04, 0.14, 0.3), lambert('#5b4038'), front + depth / 2, ridge + 0.2, middle);
  add(box(0.8, 2, 0.8), brick, front + 3.2, ridge + 0.1, middle + 1.7);
  add(box(0.95, 0.12, 0.95), darkStone, front + 3.2, ridge + 1.15, middle + 1.7);
  add(new THREE.CylinderGeometry(0.14, 0.17, 0.4, 8), lambert('#97604a'), front + 3.2, ridge + 1.4, middle + 1.7);

  root.add(buildDoor(add, doorWood, white, pane, metal));
  const looks = { stone, white, metal, tiles, glow: new THREE.MeshBasicMaterial({ color: '#ffe2a0' }) };
  for (const thing of facadeThings) root.add(buildThing(thing, looks));
  root.add(buildKitchen());
  return root;
}

type Add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) => THREE.Mesh;

function buildDoor(add: Add, wood: THREE.Material, white: THREE.Material, pane: THREE.Material, metal: THREE.Material): THREE.Group {
  const { front, door } = house;
  // Kozijn
  const { post } = door;
  for (const side of [-1, 1]) add(box(0.2, door.height, post), white, front + 0.1, door.height / 2, door.z + side * (door.width / 2 - post / 2));
  add(box(0.2, post, door.width), white, front + 0.1, door.height - post / 2, door.z);

  // Het scharnier zit rechts; de deur draait naar binnen, zodat hij in de tuin niet in de weg staat.
  const hinge = new THREE.Group();
  hinge.position.set(doorLeaf.x, 0, doorLeaf.z);
  hinge.rotation.y = -door.angle;
  const w = doorLeaf.length;
  const h = door.height - post - 0.03;
  add(box(0.06, h, w), wood, 0, h / 2 + 0.02, -w / 2, hinge);
  for (const face of [-1, 1]) {
    add(box(0.02, 0.72, w - 0.24), white, face * 0.035, 1.5, -w / 2, hinge);
    add(new THREE.PlaneGeometry(w - 0.32, 0.64).rotateY((face * Math.PI) / 2), pane, face * 0.047, 1.5, -w / 2, hinge);
    add(box(0.02, 0.62, w - 0.24), wood, face * 0.037, 0.55, -w / 2, hinge);
    add(new THREE.SphereGeometry(0.035, 8, 6), metal, face * 0.075, 1, -w + 0.09, hinge);
  }

  // Deurmat
  add(box(door.mat.depth, 0.014, door.mat.width), lambert('#75603f'), front - door.mat.depth / 2 - 0.04, 0.001, door.z).castShadow = false;
  return hinge;
}
