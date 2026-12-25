import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { craft, lathe } from './joinery';
import { slab } from './metric';
import { neighbourHouse, type NeighbourOptions } from './neighbours';
import { quality } from './quality';
import { plain } from './surface';
import { seededRandom } from './textures';
import { farTrees, tree, type FarTree } from './trees';

/** Alles achter de schutting, de schuur en de heg van de lobby: de buren, hun bomen en de kerktoren van het dorp. */

/** Een telefoon tekent de helft van het groen in de verte. */
const share = () => (quality().detail > 0.5 ? 1 : 0.5);

type House = NeighbourOptions & { x: number; z: number; turn: number };

/** Naar het noorden kijk je vanaf de start, dus daar staat het meeste. */
const HOUSES: readonly House[] = [
  { x: -8.4, z: -11.6, turn: 0, width: 5.2, depth: 5, eaves: 4.5, rise: 2.1, boards: '#6f8a72', brick: 'baksteenRood', upstairsOnly: true, seed: 3 },
  { x: 1.2, z: -19.5, turn: 0.03, width: 9.4, depth: 6, eaves: 5.2, rise: 2.5, brick: 'baksteenRood', upstairsOnly: true, seed: 5 },
  { x: 11.6, z: -20.5, turn: -0.04, width: 9, depth: 6, eaves: 5.5, rise: 2.3, brick: 'baksteenGrijs', upstairsOnly: true, seed: 8 },
  { x: -16.5, z: -21, turn: 0.1, width: 9, depth: 6, eaves: 5.4, rise: 2.4, brick: 'baksteenGrijs', upstairsOnly: true, seed: 11 },
  { x: -19.5, z: -7.4, turn: Math.PI / 2 + 0.05, width: 9, depth: 6, eaves: 5.2, rise: 2.5, brick: 'baksteenRood', upstairsOnly: true, seed: 14 },
  { x: -19.8, z: 3.4, turn: Math.PI / 2, width: 9.4, depth: 6, eaves: 5.5, rise: 2.4, brick: 'baksteenGrijs', upstairsOnly: true, seed: 21 },
  { x: -18.6, z: 15, turn: Math.PI / 2 - 0.1, width: 9, depth: 6, eaves: 5.2, rise: 2.5, brick: 'baksteenRood', upstairsOnly: true, seed: 27 },
  { x: -7, z: 21, turn: Math.PI, width: 9.2, depth: 6, eaves: 5.4, rise: 2.5, brick: 'baksteenGrijs', upstairsOnly: true, seed: 33 },
  { x: 4.6, z: 21.4, turn: Math.PI - 0.03, width: 9.4, depth: 6, eaves: 5.2, rise: 2.4, brick: 'baksteenRood', upstairsOnly: true, seed: 38 },
];

/** Bomen verderop vullen de gaten tussen de huizen. */
const FAR: readonly FarTree[] = [
  { kind: 'linde', x: -3.4, z: -15.5, size: 0.95 }, { kind: 'esdoorn', x: 7, z: -13, size: 1.35 }, { kind: 'berk', x: -13.4, z: -14, size: 1.1 }, { kind: 'linde', x: -12, z: -26, size: 1.5 },
  { kind: 'esdoorn', x: 6.6, z: -28, size: 1.7 }, { kind: 'linde', x: 18, z: -14, size: 1.4 }, { kind: 'linde', x: 21, z: -28, size: 1.6 }, { kind: 'esdoorn', x: -26, z: -16, size: 1.6 },
  { kind: 'berk', x: -15, z: -1.8, size: 1.15 }, { kind: 'linde', x: -26, z: -2, size: 1.7 }, { kind: 'esdoorn', x: -14.4, z: 9.2, size: 1.2 }, { kind: 'linde', x: -27, z: 9, size: 1.6 },
  { kind: 'linde', x: -13.5, z: 19, size: 1.35 }, { kind: 'esdoorn', x: -1, z: 17, size: 1.1 }, { kind: 'linde', x: -2, z: 30, size: 1.7 }, { kind: 'berk', x: 11.4, z: 16.5, size: 1.2 },
  { kind: 'esdoorn', x: 14, z: 25, size: 1.6 }, { kind: 'linde', x: 19, z: 12, size: 1.5 },
];

/** Struiken en heggen van de buren: `count` naast elkaar, van het ene punt naar het andere. Ook van bovenaf zie je zo geen kale grond. */
const SHRUBS: readonly (readonly [fromX: number, fromZ: number, toX: number, toZ: number, count: number, size: number])[] = [
  [-13, -8.3, -4.6, -8.6, 7, 0.4], [-3.6, -9.2, 11, -9, 10, 0.44], [-9, -14.6, 13, -15.2, 14, 0.56], [-9.2, -7, -8.8, 6.4, 10, 0.4], [-15.4, -13, -15.6, 12, 16, 0.56],
  [-12, 8.6, 13, 8.4, 15, 0.4], [-14, 16.6, 13, 16.9, 17, 0.56], [13.4, 7, 14, 17, 7, 0.6], [-22, -16, -12, -17, 6, 0.6],
];

/** Bossages rondom het dorp. Zo zie je tussen de huizen door nergens waar de wereld ophoudt. */
function woods(): FarTree[] {
  const many = 64 * share();
  const random = seededRandom(17);
  const kinds = ['linde', 'esdoorn', 'linde'] as const;
  return Array.from({ length: many }, (_, i): FarTree => {
    // Afwisselend een boom en een grote struik, die elkaars gaten vullen.
    const [angle, isTree] = [((i + random() * 0.7) / many) * Math.PI * 2, i % 2 === 0];
    const [far, size] = [isTree ? 47 + random() * 8 : 38 + random() * 5, isTree ? 1.5 + random() * 0.5 : 1.15 + random() * 0.3];
    return { kind: kinds[i % 3]!, x: Math.sin(angle) * far, z: Math.cos(angle) * far, y: isTree ? -1 : -3.4 * size, size };
  });
}

function shrubs(): THREE.Group {
  const random = seededRandom(83);
  const nudge = (size: number) => (random() - 0.5) * size;
  const kinds = ['linde', 'linde', 'esdoorn'] as const;
  return farTrees(SHRUBS.flatMap(([fromX, fromZ, toX, toZ, count, size]) => Array.from({ length: Math.ceil(count * share()) }, (_, i): FarTree => {
    // Minder struiken zijn ook grotere struiken.
    const [t, own] = [(i + 0.5) / Math.ceil(count * share()), size * (0.8 + 0.45 * random()) * share() ** -0.4];
    // De stam zit onder de grond, dan is een kleine boom een struik.
    return { kind: kinds[i % 3]!, x: THREE.MathUtils.lerp(fromX, toX, t) + nudge(0.9), z: THREE.MathUtils.lerp(fromZ, toZ, t) + nudge(0.9), y: -3.1 * own, size: own };
  })), 60, false);
}

export function outlook(): THREE.Group {
  const root = new THREE.Group();
  for (const { x, z, turn, ...options } of HOUSES) {
    const house = neighbourHouse(options);
    house.position.set(x, 0, z);
    house.rotation.y = turn;
    // Zo ver weg valt hun schaduw nooit in de tuin.
    house.traverse((part) => { part.castShadow = false; });
    root.add(house);
  }
  // De bomen achter de heg geven zonnevlekken op het gras. De schaduw van de andere twee valt bij de buren.
  ([['berk', -9.5, -3, 1, false], ['esdoorn', -10, 4, 1.25, false], ['linde', -3, 11, 1.2, true], ['esdoorn', 4, 10.5, 1, true]] as const).forEach(([kind, x, z, size, casts], seed) => {
    // Tien meter verderop zie je geen losse blaadjes meer.
    const near = tree({ kind, seed, size, leaves: 0.7 });
    near.position.set(x, 0, z);
    if (!casts) near.traverse((part) => { part.castShadow = false; });
    root.add(near);
  });
  root.add(farTrees([{ kind: 'linde', x: 3.4, z: -10, size: 1.15 }], 300, false));
  root.add(farTrees([...FAR, ...woods()], 130, false));
  root.add(shrubs(), churchTower());
  return root;
}

/** De toren van de dorpskerk. */
function churchTower(): THREE.Group {
  const { root, add } = craft('kerktoren');
  const [brick, stone, slate, gold] = [plain('#7d5848', 0.95, 0, { patches: 0.25 }), plain('#b3aa98', 0.9), plain('#414a55', 0.6, 0, { patches: 0.2 }), plain('#c9a040', 0.3, 0.8)];
  const wide = 6.4;
  add(new THREE.BoxGeometry(wide, 21, wide), brick, 0, 10.5, 0);
  for (const y of [8.5, 15.2, 20.9]) add(slab(wide + 0.5, 0.45, wide + 0.5), stone, 0, y, 0);
  const holes: THREE.BufferGeometry[] = [];
  for (let side = 0; side < 4; side++) {
    for (const x of [-1.25, 1.25]) {
      const arch = new THREE.Shape();
      arch.moveTo(-0.62, 0).lineTo(-0.62, 2.7).absarc(0, 2.7, 0.62, Math.PI, 0, true).lineTo(0.62, 0);
      holes.push(new THREE.ShapeGeometry(arch, 8).translate(x, 16.4, wide / 2 + 0.03).rotateY((side * Math.PI) / 2));
    }
    // De klok met zijn gouden wijzers.
    add(new THREE.CircleGeometry(1.05, 32).translate(0, 13, wide / 2 + 0.05).rotateY((side * Math.PI) / 2), slate);
    add(new THREE.RingGeometry(0.94, 1.08, 32).translate(0, 13, wide / 2 + 0.08).rotateY((side * Math.PI) / 2), gold);
    add(slab(0.12, 0.85, 0.05).translate(0, 0.36, 0).rotateZ(-0.6).translate(0, 13, wide / 2 + 0.12).rotateY((side * Math.PI) / 2), gold);
    add(slab(0.14, 0.62, 0.05).translate(0, 0.26, 0).rotateZ(1.2).translate(0, 13, wide / 2 + 0.12).rotateY((side * Math.PI) / 2), gold);
  }
  add(mergeGeometries(holes), plain('#1b1a1c', 1));
  // Een achtkante spits die onderaan uitwaaiert.
  const spire = lathe([[wide * 0.74, 21.1], [wide * 0.56, 22.4], [wide * 0.4, 25], [wide * 0.2, 31], [0.12, 37.5]], 8).toNonIndexed();
  spire.computeVertexNormals();
  add(spire, slate).rotation.y = Math.PI / 8;
  add(new THREE.SphereGeometry(0.38, 12, 8), gold, 0, 37.9, 0);
  add(slab(0.08, 1.9, 0.08), gold, 0, 38.9, 0);
  // Het dak van de kerk zelf komt net boven de huizen uit.
  add(new THREE.CylinderGeometry(6.6, 6.6, 26, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 6).scale(1, 0.9, 1), slate, 15.5, 11.2, 0);
  root.position.set(-10.6, 0, -44);
  root.scale.setScalar(0.69);
  root.rotation.y = 0.35;
  return root;
}
