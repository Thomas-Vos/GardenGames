import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { falconLayout } from '../maps/falconLayout';
import { fence } from './fences';
import { WILD_HEDGE, buildHedge } from './hedge';
import { drum, slab } from './metric';
import { markLoose } from './loose';
import { patchwork } from './patchwork';
import { quality } from './quality';
import { noise } from './roughen';
import { plain, surface } from './surface';
import { seededRandom } from './textures';
import { farTrees, type FarTree, type TreeKind } from './trees';

const { bounds: { minX, maxX, minZ, maxZ }, house: { left, back, right } } = falconLayout;

/** Lager dan een schutting, zodat je het bos erachter ziet. */
const FENCE_HEIGHT = 1.25;
/** Een dicht poortje in het hek aan de kant van de oprit. */
const GATE = { z: 4.45, width: 1.02 };
const QUARTER = Math.PI / 2;

/** De rand van de tuin: een dichte bosheg aan de voorkant, verder een hek van ruwe planken, en daarachter het bos. */
export function buildForest(root: THREE.Object3D): void {
  const random = seededRandom(2203);
  const between = (from: number, to: number) => from + (to - from) * random();

  const hedge = buildHedge(minX, maxX, maxZ, {
    ...WILD_HEDGE, height: 1.75, unevenness: 0.6, clearance: 0.16, shoots: 40, blossoms: 60, blossomColors: ['#f4ecd8', '#e8dfc4'], greens: ['#33452c', '#45583a', '#5b6f42', '#7e8c52'], fullness: quality().tier === 'laag' ? 0.45 : 0.62,
  });
  // Blaadjes, ook die op de grond liggen. De kern van de heg staat buiten de tuin.
  hedge.traverse((object) => object instanceof THREE.InstancedMesh && markLoose(object, 'leaves'));
  hedge.name = 'heg';
  patchwork(hedge, (x) => Math.floor((x - minX) / 6.4));
  root.add(hedge);

  const boards = (x: number, z: number, length: number, turn: number, seed: number) => {
    const row = fence({ length, height: FENCE_HEIGHT, look: 'houtOud', tint: '#8c8272', seed });
    row.name = 'hek';
    row.position.set(x, 0, z);
    row.rotation.y = turn;
    root.add(row);
  };
  boards(minX, maxZ, maxZ - minZ, QUARTER, 3);
  boards(minX, minZ, left.minX - minX, 0, 5);
  const [near, far] = [GATE.z - GATE.width / 2, GATE.z + GATE.width / 2];
  boards(maxX, right.maxZ, near - right.maxZ, -QUARTER, 7);
  boards(maxX, far, maxZ - far, -QUARTER, 9);
  root.add(gate());

  growForest();

  /** Het poortje kijkt de tuin in: geverfde planken, twee regels met een schoor, en smeedijzeren hengsels. */
  function gate(): THREE.Group {
    const door = new THREE.Group();
    door.name = 'hek';
    door.position.set(maxX, 0, GATE.z);
    door.rotation.y = -QUARTER;
    const paint = surface('geverfdHout', { tint: '#6d7f6c', grime: 0.5 });
    const iron = surface('gietijzer');
    const add = (parts: THREE.BufferGeometry[], material: THREE.Material) => {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      mesh.castShadow = mesh.receiveShadow = true;
      door.add(mesh);
    };
    const [wide, count] = [GATE.width - 0.04, 8];
    // De bovenkant loopt in een flauwe boog.
    add(Array.from({ length: count }, (_, i) => {
      const at = (i + 0.5) / count - 0.5;
      const tall = FENCE_HEIGHT + 0.13 - 0.3 * at * at;
      return slab(wide / count - 0.005, tall, 0.024, 'up').translate(at * wide, tall / 2 + 0.04, 0.004 + between(-0.0015, 0.0015));
    }), paint);
    const lean = Math.atan2(wide - 0.16, 0.66);
    add([0.3, 1.02].map((y) => slab(wide - 0.03, 0.095, 0.026, 'long').translate(0, y, 0.028)), paint);
    add([slab(0.085, Math.hypot(wide - 0.16, 0.66), 0.024, 'up').rotateZ(-lean).translate(0, 0.66, 0.027)], paint);
    add([0.3, 1.02].flatMap((y) => [slab(0.4, 0.036, 0.006, 'flat', 0.002).translate(-wide / 2 + 0.2, y, 0.044), drum(0.012, 0.012, 0.07, 10).translate(-wide / 2, y, 0.045)]), iron);
    add([slab(0.15, 0.028, 0.012, 'flat', 0.003).translate(wide / 2 - 0.07, 0.82, 0.026), drum(0.013, 0.013, 0.05, 12).rotateX(QUARTER).translate(wide / 2 - 0.13, 0.82, 0.045)], iron);
    return door;
  }

  /** Dicht op de tuin staan de bomen vol in blad, verderop zie je alleen nog stammen en donker. */
  function growForest(): void {
    const clearing = { minX: minX - 1.5, maxX: maxX + 1.7, minZ: back.minZ - 1.8, maxZ: maxZ + 1.9 };
    const isClear = (x: number, z: number, margin = 0) => x > clearing.minX - margin && x < clearing.maxX + margin && z > clearing.minZ - margin && z < clearing.maxZ + margin;
    const kinds: readonly TreeKind[] = ['den', 'esdoorn', 'spar', 'esdoorn', 'den', 'berk'];
    const trees: FarTree[] = [];
    const forest = new THREE.Group();
    const most = quality().tier === 'laag' ? 44 : 98;
    for (let attempt = 0; attempt < 5000 && trees.length < most; attempt++) {
      // Vooraan staan ze het dichtst bij elkaar.
      const spread = random() ** 1.7 * 16;
      const angle = random() * Math.PI * 2;
      const [x, z] = [Math.sin(angle) * (11 + spread), Math.cos(angle) * (9.4 + spread)];
      if (isClear(x, z) || trees.some((other) => Math.hypot(other.x - x, other.z - z) < 1.75 + spread * 0.05)) continue;
      const kind = kinds[trees.length % kinds.length]!;
      // Een spar is onderaan het breedst, dus die staat niet tegen het hek.
      if (kind === 'spar' && isClear(x, z, 1.4)) continue;
      trees.push({ kind, x, z, y: -0.05, size: between(1.15, 1.75) });
    }
    const isNear = ({ x, z }: FarTree) => isClear(x, z, 3.2);
    // Verderop is het verschil tussen soorten niet te zien, en elke soort kost vier tekenopdrachten.
    const distant = trees.filter((spot) => !isNear(spot)).map((spot, i): FarTree => ({ ...spot, kind: i % 3 ? 'esdoorn' : 'den' }));
    forest.add(farTrees(trees.filter(isNear), 220, false), farTrees(distant, 90, false));

    // Struikgewas achter het hek: kruinen zonder stam, half in de grond.
    const bushes: FarTree[] = [];
    const thicket = (at: (along: number, out: number) => readonly [number, number], from: number, to: number) => {
      for (let along = from; along < to; along += between(0.9, 1.3)) {
        for (const row of [0, 1]) {
          const [x, z] = at(along + between(-0.3, 0.3), 1.35 + row * 1.1 + between(0, 0.3));
          const size = between(0.42, 0.56) + row * 0.14;
          bushes.push({ kind: 'linde', x, z, y: -2.75 * size, size });
        }
      }
    };
    thicket((z, out) => [minX - out, z], minZ - 0.6, maxZ + 1.5);
    thicket((x, out) => [x, minZ - out], minX, left.minX - 0.9);
    thicket((z, out) => [maxX + out, z], right.maxZ + 0.6, maxZ + 1.5);
    forest.add(farTrees(bushes, 140, false));
    patchwork(forest, (x, z) => Math.floor((Math.atan2(x, z) / Math.PI + 1) * 3.999));
    root.add(forest);

    // Heel ver weg is het bos één donkere muur met toppen erop, dan zie je tussen de stammen door geen lucht.
    const wall = new THREE.CylinderGeometry(27, 27, 1, 320, 3, true);
    const { position } = wall.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [x, y, z] = [position!.getX(i), position!.getY(i) + 0.5, position!.getZ(i)];
      const far = 1 + 0.05 * noise(x * 0.3, y * 3, z * 0.3);
      // Bovenaan steken er toppen uit, hoog en spits of laag en rond.
      const top = 8.5 + 1.8 * noise(x * 0.3, 1, z * 0.3) + 1.7 * Math.abs(noise(x * 1.1, 4, z * 1.1)) + 0.7 * noise(x * 3.7, 8, z * 3.7);
      position!.setXYZ(i, x * far, y * top, z * far);
    }
    wall.computeVertexNormals();
    const dark = new THREE.Mesh(wall, plain('#1c2616', 1, 0, { side: THREE.BackSide }));
    dark.name = 'bosrand';
    root.add(dark);
  }
}
