import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slab } from './metric';

/** Maten van een steen met zijn voeg in de oppervlakken van metselwerk: zie src/render/surfaces/masonry.ts. */
const [HALF, LAYER] = [0.105, 0.0625];
/** Zo ver staan stenen in een rollaag uit elkaar, en zo hoog zijn ze. */
const [PITCH, TALL] = [0.0615, 0.21];

/**
 * Een rollaag: stenen op hun kop, die boven een raam of deur de muur dragen. Het midden van de onderkant ligt op de oorsprong en
 * de stenen steken `proud` voor de muur (z = 0) uit. Voor `baksteenGrijs`: elke steen krijgt het plaatje van één hele steen.
 */
export function soldierCourse(width: number, random: () => number, proud = 0.004): THREE.BufferGeometry {
  const count = Math.max(2, Math.round(width / PITCH));
  const each = width / count;
  return mergeGeometries(Array.from({ length: count }, (_, i) => {
    const shape = slab(each - 0.0095, TALL - 0.004, 0.05, 'flat', 0.0035);
    const { position, uv } = shape.attributes;
    const [row, column] = [Math.floor(random() * 16), Math.floor(random() * 8)];
    const [u, v] = [(2 * column + 1 - (row % 2)) * HALF, (row + 0.5) * LAYER];
    // De lange kant van de steen in het plaatje staat hier rechtop, en de rand met specie blijft weg.
    for (let k = 0; k < uv!.count; k++) uv!.setXY(k, u + (position!.getY(k) / TALL) * 0.178, v + ((position!.getX(k) + position!.getZ(k) * 0.3) / each) * 0.036);
    return shape.rotateZ((random() - 0.5) * 0.012).translate((i + 0.5 - count / 2) * each, TALL / 2, proud - 0.025 + random() * 0.0025);
  }));
}

/** De voegen achter een rollaag. */
export const soldierJoints = (width: number): THREE.BufferGeometry => slab(width, TALL, 0.02, 'flat', 0.001).translate(0, TALL / 2, -0.009);
