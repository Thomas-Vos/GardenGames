import * as THREE from 'three';
import { quality } from './quality';

/**
 * Vormen met een uv in meters. Een steen is dan overal even groot, hoe groot de muur ook is, en vormen met hetzelfde
 * oppervlak kunnen samen in één keer getekend worden. De uv ligt vast aan de vorm zelf, dus een gekantelde balk heeft zijn nerf nog mee.
 */

/** Welke kant de nerf op loopt: langs de u-as van het plaatje. `long` kiest de langste kant van de vorm. */
export type Grain = 'long' | 'up' | 'flat';

const AXES = ['x', 'y', 'z'] as const;
type Axis = (typeof AXES)[number];

/** Een vast, willekeurig getal bij een plek, zodat twee planken naast elkaar niet hetzelfde stuk van het plaatje tonen. */
const scatter = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

let count = 0;

/**
 * Zet de uv in meters: elk vlak krijgt het plaatje recht van voren.
 * Met `long` loopt u langs de langste kant (hout), met `up` loopt u omhoog, en met `flat` staat v omhoog (muren).
 */
export function inMetres(source: THREE.BufferGeometry, grain: Grain = 'flat', shift = grain !== 'flat'): THREE.BufferGeometry {
  // Een hoek die bij twee vlakken hoort, heeft twee uv's nodig.
  const geometry = source.index ? source.toNonIndexed() : source;
  const position = geometry.attributes.position!;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const longest: Axis = grain === 'up' ? 'y' : size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const uv = new Float32Array(position.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const normal = new THREE.Vector3();
  const id = ++count;
  const [du, dv] = shift ? [scatter(id) * 4, scatter(id + 0.5) * 4] : [0, 0];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    normal.copy(b).sub(a).cross(c.clone().sub(a));
    const [nx, ny, nz] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
    const facing: Axis = ny >= nx && ny >= nz ? 'y' : nx >= nz ? 'x' : 'z';
    let along: Axis;
    let across: Axis;
    if (grain === 'flat') {
      along = facing === 'x' ? 'z' : 'x';
      across = facing === 'y' ? 'z' : 'y';
    } else {
      // Kops hout heeft geen lange kant.
      along = facing === longest ? AXES.find((axis) => axis !== facing)! : longest;
      across = AXES.find((axis) => axis !== facing && axis !== along)!;
    }
    [a, b, c].forEach((point, corner) => {
      uv[(i + corner) * 2] = point[along] + du;
      uv[(i + corner) * 2 + 1] = point[across] + dv;
    });
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** Zo breed is de afgeronde rand van een blok, tenzij het blok daar te dun voor is. */
const BEVEL = 0.008;

/**
 * Een blok met afgeronde randen. Niets in het echt heeft een messcherpe rand, en juist op die randen vangt een ding licht.
 * Het blok wordt niet groter dan gevraagd, dus het past nog steeds in zijn botsvorm.
 */
export function slab(w: number, h: number, d: number, grain: Grain = 'flat', bevel = BEVEL): THREE.BufferGeometry {
  // Een rand van een paar millimeter zie je op een telefoon niet, en zonder rand is een blok bijna vier keer zo licht.
  if (bevel < BEVEL && quality().detail < 0.5) return inMetres(new THREE.BoxGeometry(w, h, d), grain);
  const r = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3);
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const positions: number[] = [];
  const normals: number[] = [];
  const push = (corner: readonly number[], normal: readonly number[]) => {
    positions.push(corner[0]!, corner[1]!, corner[2]!);
    normals.push(normal[0]!, normal[1]!, normal[2]!);
  };
  /** Hoekpunt op het vlak dat naar `axis` wijst, een stukje van de rand af. */
  const point = (axis: number, signs: readonly number[]) => [x, y, z].map((half, i) => signs[i]! * (i === axis ? half : half - r));
  const out = (axis: number, sign: number) => [0, 1, 2].map((i) => (i === axis ? sign : 0));
  const face = (corners: readonly (readonly [number[], number[]])[]) => {
    // Zorg dat de voorkant naar buiten wijst.
    const [p, q, s] = [corners[0]![0], corners[1]![0], corners[2]![0]].map((c) => new THREE.Vector3(...(c as [number, number, number])));
    const middle = corners.reduce((sum, [c]) => sum.add(new THREE.Vector3(...(c as [number, number, number]))), new THREE.Vector3());
    const order = q!.sub(p!).cross(s!.sub(p!)).dot(middle) > 0 ? corners : [...corners].reverse();
    for (let i = 1; i < order.length - 1; i++) for (const corner of [order[0]!, order[i]!, order[i + 1]!]) push(...corner);
  };
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const sign of [-1, 1]) {
      const at = (su: number, sv: number) => {
        const signs = [0, 0, 0];
        [signs[axis], signs[u], signs[v]] = [sign, su, sv];
        return signs;
      };
      face(([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([su, sv]) => [point(axis, at(su, sv)), out(axis, sign)] as const));
      // De randen tussen dit vlak en het volgende. De normalen lopen over, dus de rand oogt rond.
      for (const side of [-1, 1]) {
        const edge = (end: number) => {
          const signs = [0, 0, 0];
          [signs[axis], signs[u], signs[v]] = [sign, side, end];
          return signs;
        };
        face([
          [point(axis, edge(-1)), out(axis, sign)], [point(axis, edge(1)), out(axis, sign)],
          [point(u, edge(1)), out(u, side)], [point(u, edge(-1)), out(u, side)],
        ]);
      }
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const signs = [sx, sy, sz];
    face([[point(0, signs), out(0, sx)], [point(1, signs), out(1, sy)], [point(2, signs), out(2, sz)]]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return inMetres(geometry, grain);
}

/** Een pot, paal of buis met een uv in meters. `sides` mag laag zijn in de map; het beeld is altijd rond, behalve bij vier kanten of minder. */
export function drum(top: number, bottom: number, h: number, sides = 24, open = false, from = 0, span = Math.PI * 2): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(top, bottom, h, sides, 1, open, from, span).toNonIndexed();
  const { position, normal, uv } = geometry.attributes as Record<string, THREE.BufferAttribute>;
  const around = Math.max(top, bottom) * span;
  for (let i = 0; i < position!.count; i++) {
    const isCap = Math.abs(normal!.getY(i)) > 0.999;
    if (isCap) uv!.setXY(i, position!.getX(i), position!.getZ(i));
    else uv!.setXY(i, uv!.getX(i) * around, uv!.getY(i) * h);
  }
  return geometry;
}
