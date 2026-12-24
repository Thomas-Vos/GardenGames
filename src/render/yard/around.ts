import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { yardLayout } from '../../maps/yardLayout';
import { fence } from '../fences';
import { buildHedge } from '../hedge';
import { markLoose } from '../loose';
import { inMetres, slab } from '../metric';
import { neighbourHouse, type NeighbourOptions } from '../neighbours';
import { farTrees, type FarTree } from '../trees';
import { CREAM, between, block, creeper, flat, group, isRich, put, randomFrom, redBrick, toned } from './kit';

const { bounds, outbuilding, house } = yardLayout;
const FENCE = { height: 1.8, tint: '#c2ae95' };

/** De randen van de tuin en alles wat je daar overheen ziet. Daar komt niemand. */
export function buildSurroundings(root: THREE.Group): void {
  // --- Schuttingen: achterin en links, tot aan het bijgebouw ---
  const back = fence({ length: bounds.maxX - bounds.minX, height: FENCE.height, tint: FENCE.tint, seed: 3 });
  back.position.set(bounds.minX, 0, bounds.minZ);
  const left = fence({ length: outbuilding.minZ - bounds.minZ, height: FENCE.height, tint: FENCE.tint, seed: 7 });
  left.position.set(bounds.minX, 0, outbuilding.minZ);
  left.rotation.y = Math.PI / 2;
  // Hun schaduw valt aan de kant van de buren.
  root.add(flat(back), flat(left));
  for (const [x, width, height, seed, coverage] of [[-7.1, 1.1, 1.4, 14, 0.6], [1.4, 1.6, 1.65, 15, 0.7]] as const) {
    creeper(root, x, 0.02, bounds.minZ - 0.01, { width, height, seed, coverage });
  }

  // --- De wilde heg, met daarachter een oude tuinmuur ---
  const hedge = buildHedge(outbuilding.maxX, bounds.maxX, bounds.maxZ);
  // Blaadjes en bloemen, ook die op de grond liggen. De kern van de heg staat buiten de tuin.
  hedge.traverse((object) => object instanceof THREE.InstancedMesh && markLoose(object, 'leaves'));
  // De kern van de heg geeft genoeg schaduw.
  hedge.children.forEach((part) => part instanceof THREE.InstancedMesh && flat(part));
  root.add(hedge);
  gardenWall(root, outbuilding.maxX - 0.2, house.front, bounds.maxZ + 1.35, 2.05);

  // --- Huizen van de buren ---
  const houses: readonly (readonly [x: number, z: number, turn: number, NeighbourOptions])[] = [
    [-9.5, -19, 0.06, { width: 9, depth: 7, eaves: 5.2, rise: 2.7, seed: 1 }],
    [2.6, -21, -0.05, { width: 8, depth: 6.4, eaves: 4.9, rise: 2.4, boards: '#5f7266', seed: 2 }],
    [13.5, -18.5, -0.1, { width: 8.5, depth: 6.4, eaves: 5, rise: 2.6, brick: 'baksteenGeel', seed: 5 }],
    [-24, -6.5, Math.PI / 2 - 0.1, { width: 9, depth: 6.5, eaves: 5, rise: 2.5, brick: 'baksteenGeel', seed: 4 }],
    [-25.5, 7, Math.PI / 2 + 0.12, { width: 8, depth: 6.5, eaves: 5.2, rise: 2.4, seed: 7 }],
    [-5.5, 22, Math.PI + 0.05, { width: 10, depth: 7, eaves: 5.1, rise: 2.7, seed: 8 }],
    [6, 25, Math.PI - 0.08, { width: 9, depth: 7, eaves: 5.1, rise: 2.6, brick: 'baksteenGeel', seed: 11 }],
  ];
  // Op een telefoon alleen de huizen waar je het vaakst naar kijkt.
  for (const [x, z, turn, options] of isRich() ? houses : houses.slice(0, 4)) {
    const neighbour = flat(neighbourHouse({ trim: CREAM, ...options, upstairsOnly: true }));
    neighbour.position.set(x, 0, z);
    neighbour.rotation.y = turn;
    root.add(neighbour);
  }

  // --- Bomen: een paar vlak achter de schutting, de rest in de tuinen verderop ---
  const near: readonly FarTree[] = [
    { kind: 'esdoorn', x: -11.6, z: -10.6, size: 1.25 }, { kind: 'berk', x: -4.6, z: -10.2, size: 1.2 }, { kind: 'linde', x: 6.6, z: -10.8, size: 1.35 },
    { kind: 'linde', x: -13.6, z: -2.2, size: 1.3 }, { kind: 'esdoorn', x: 1.6, z: 12.4, size: 1.2 }, { kind: 'berk', x: -8.6, z: 12, size: 1.25 },
  ];
  const far: readonly FarTree[] = [
    { kind: 'esdoorn', x: -17.5, z: -14, size: 1.7 }, { kind: 'linde', x: -3.4, z: -15.4, size: 1.5 }, { kind: 'spar', x: 8.4, z: -15.2, size: 1.6 }, { kind: 'esdoorn', x: 21, z: -15, size: 1.8 }, { kind: 'linde', x: -18.5, z: 1.4, size: 1.6 },
    { kind: 'spar', x: -20, z: 12.5, size: 1.7 }, { kind: 'linde', x: -13.8, z: 16, size: 1.5 }, { kind: 'linde', x: 5.4, z: 17.8, size: 1.55 }, { kind: 'spar', x: -1.4, z: 17, size: 1.5 }, { kind: 'esdoorn', x: -29, z: -18, size: 2.2 },
    { kind: 'linde', x: -2, z: -30, size: 2.2 }, { kind: 'esdoorn', x: -16, z: -29, size: 2.2 }, { kind: 'linde', x: 12, z: -30, size: 2.3 }, { kind: 'esdoorn', x: 27, z: -26, size: 2.3 }, { kind: 'linde', x: -33, z: 0, size: 2.2 },
    { kind: 'esdoorn', x: -31, z: 16, size: 2.2 }, { kind: 'linde', x: -17, z: 27, size: 2.1 }, { kind: 'esdoorn', x: 0.5, z: 33, size: 2.3 }, { kind: 'linde', x: 14, z: 32, size: 2.2 }, { kind: 'esdoorn', x: 21, z: 22, size: 2 },
  ];
  root.add(farTrees(near, 260, false), farTrees(isRich() ? far : far.slice(0, 13), 110, false));
}

/** Een tuinmuur van oude steen met een ezelsrug van stenen op hun kant, half onder de klimop. */
function gardenWall(root: THREE.Group, from: number, to: number, z: number, height: number): void {
  const wall = group(root, 'tuinmuur');
  const long = to - from;
  put(wall, toned(block(from, to, 0, height, z, z + 0.22), ({ y }) => 0.9 - 0.2 * Math.max(0, y - height + 0.3)), redBrick());
  const random = randomFrom(19);
  const count = Math.round(long / 0.066);
  const caps = Array.from({ length: count }, (_, i) => {
    const cap = isRich() ? slab(0.056, 0.105, 0.27, 'flat', 0.012) : new THREE.BoxGeometry(0.056, 0.105, 0.27);
    return toned(inMetres(cap, 'flat', true), between(random, 0.55, 0.9)).translate(from + ((i + 0.5) * long) / count, height + 0.05 + between(random, -0.003, 0.003), z + 0.11);
  });
  flat(put(wall, mergeGeometries(caps), redBrick())).userData.apart = true;
  for (const [x, width, seed] of [[-3.4, 1.9, 21], [5.2, 2, 23]] as const) {
    creeper(wall, x, height - 0.82, z, { width, height: 0.9, seed, coverage: 0.7, hanging: true }).rotation.y = Math.PI;
  }
}
