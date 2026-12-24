import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Een doorsnede van een lijf: middelpunt, halve breedte en halve hoogte. */
export interface Ring {
  x?: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** Kleur op de rug. */
  color: string;
  /** Kleur aan de onderkant, als die anders is. */
  under?: string;
}

/**
 * Trekt een huid over een rij doorsneden, van staart naar kop. Zo krijgt elk dier
 * een doorlopend low poly lijf in plaats van losse blokken.
 */
export function loft(rings: readonly Ring[], sides: number, repeatAround: number, repeatAlong: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const last = rings.length - 1;

  const push = (point: THREE.Vector3, color: THREE.Color, u: number, v: number) => {
    positions.push(point.x, point.y, point.z);
    colors.push(color.r, color.g, color.b);
    uvs.push(u, v);
  };

  const skin = rings.map((ring, i) => {
    const before = rings[Math.max(0, i - 1)]!;
    const after = rings[Math.min(last, i + 1)]!;
    const length = Math.hypot(after.y - before.y, after.z - before.z) || 1;
    // Loodrecht op de looplijn van het lijf, naar de rug toe.
    const upY = (before.z - after.z) / length;
    const upZ = (after.y - before.y) / length;
    const top = new THREE.Color(ring.color);
    const bottom = new THREE.Color(ring.under ?? ring.color);
    return Array.from({ length: sides + 1 }, (_, s) => {
      const angle = (s / sides) * Math.PI * 2;
      const up = Math.cos(angle) * ring.h;
      return {
        point: new THREE.Vector3((ring.x ?? 0) + Math.sin(angle) * ring.w, ring.y + upY * up, ring.z + upZ * up),
        color: top.clone().lerp(bottom, (1 - Math.cos(angle)) / 2),
        u: (s / sides) * repeatAround,
        v: (i / last) * repeatAlong,
      };
    });
  });

  const corner = (i: number, s: number) => {
    const { point, color, u, v } = skin[i]![s]!;
    push(point, color, u, v);
  };
  const cap = (i: number, s: number) => {
    const ring = rings[i]!;
    push(new THREE.Vector3(ring.x ?? 0, ring.y, ring.z), new THREE.Color(ring.color), 0, 0);
    corner(i, s);
  };

  for (let s = 0; s < sides; s++) {
    for (let i = 0; i < last; i++) {
      corner(i, s);
      corner(i, s + 1);
      corner(i + 1, s);
      corner(i, s + 1);
      corner(i + 1, s + 1);
      corner(i + 1, s);
    }
    cap(0, s + 1);
    corner(0, s);
    cap(last, s);
    corner(last, s + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Geeft een gewone vorm één kleur, zodat hij met een lijf kan worden samengevoegd. */
export function painted(source: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  const count = geometry.attributes.position!.count;
  const { r, g, b } = new THREE.Color(hex);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  // Alles op het effen hoekje van de texture.
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array<number>(count * 2).fill(0.01), 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Voegt vormen samen tot één geheel. Dat scheelt veel tekenwerk als er straks tientallen dieren zijn. */
export function merge(...geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(geometries);
}

/** Losse driehoeken met een kleur per hoek. */
export function triangles(points: readonly THREE.Vector3[], colors: readonly THREE.Color[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry().setFromPoints([...points]);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors.flatMap(({ r, g, b }) => [r, g, b]), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Onregelmatige bol, voor boomkruinen en struiken. */
export function lumpy(radius: number, detail: number, amount: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const points = geometry.attributes.position!;
  const point = new THREE.Vector3();
  for (let i = 0; i < points.count; i++) {
    point.fromBufferAttribute(points, i);
    const { x, y, z } = point.clone().divideScalar(radius);
    // Alleen afhankelijk van de plek, zodat vlakken op elkaar blijven aansluiten.
    const bump = Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7 - y * 2.9) + 0.6 * Math.sin(x * 9.7 - z * 8.3 + y * 7.1);
    point.multiplyScalar(1 + bump * amount);
    points.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

export const lambert = (color: string, map: THREE.Texture | null = null) => new THREE.MeshStandardMaterial({ color, map, flatShading: true });
