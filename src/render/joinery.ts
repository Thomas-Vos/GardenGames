import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Thing } from '../maps/thing';
import { inMetres, slab } from './metric';
import { quality } from './quality';

/** Gereedschap om een voorwerp uit losse stukken te timmeren. */
export interface Craft {
  root: THREE.Group;
  add(geometry: THREE.BufferGeometry, material: THREE.Material, x?: number, y?: number, z?: number): THREE.Mesh;
}

/** Een voorwerp in aanbouw. Elk stuk heet zoals het ding zelf, zodat de tests kunnen zeggen waar het misgaat. */
export function craft(name: string): Craft {
  const root = new THREE.Group();
  root.name = name;
  return {
    root,
    add(geometry, material, x = 0, y = 0, z = 0) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
      return mesh;
    },
  };
}

/** Zet een zelf getekend voorwerp op zijn plek uit de map. */
export function stand<T extends THREE.Object3D>(object: T, { x, z, raise = 0, turn = 0, size = 1 }: Pick<Thing, 'x' | 'z' | 'raise' | 'turn' | 'size'>, ground = 0): T {
  object.position.set(x, ground + raise, z);
  object.rotation.y = turn;
  object.scale.setScalar(size);
  return object;
}

/**
 * Een gedraaide vorm met een uv in meters, zoals een pot of een schaal. De punten zijn [straal, hoogte]: van onder naar
 * boven kijkt de vorm naar buiten, andersom naar binnen.
 */
export function lathe(points: readonly (readonly [number, number])[], sides: number): THREE.LatheGeometry {
  const geometry = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
  const { uv } = geometry.attributes;
  const around = Math.max(...points.map(([r]) => r)) * Math.PI * 2;
  let far = 0;
  const along = points.map(([r, y], i) => (i ? (far += Math.hypot(r - points[i - 1]![0], y - points[i - 1]![1])) : 0));
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * around, along[i % points.length]!);
  return geometry;
}

/** Geeft elk hoekpunt een kleur. De kleur van het materiaal komt daar nog overheen. */
export function shaded(geometry: THREE.BufferGeometry, tone: (x: number, y: number, z: number) => THREE.Color): THREE.BufferGeometry {
  const position = geometry.attributes.position!;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) tone(position.getX(i), position.getY(i), position.getZ(i)).toArray(colors, i * 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Een plank met een eigen tint: van dezelfde boom, maar niet dezelfde plank. Voor een materiaal met `vertexColors`. */
export function board(w: number, h: number, d: number, random: () => number, spread = 0.14, bevel?: number): THREE.BufferGeometry {
  const light = 1 - spread * random();
  const grey = (random() - 0.5) * spread * 0.6;
  const tone = new THREE.Color(light * (1 + grey), light, light * (1 - grey));
  return shaded(slab(w, h, d, 'long', bevel), () => tone);
}

const [BRIGHT, DARK] = [new THREE.Color(1, 1, 1), new THREE.Color(0.1, 0.09, 0.08)];

/** De bolle kop van een schroef met een gleuf, die naar +z kijkt. Voor een materiaal met `vertexColors`. */
export function screwHead(r: number, turn: number): THREE.BufferGeometry {
  const dome = inMetres(new THREE.SphereGeometry(r * 1.2, quality().detail > 0.5 ? 14 : 6, quality().detail > 0.5 ? 3 : 1, 0, Math.PI * 2, 0, 0.95).scale(1, 0.75, 1).translate(0, -r * 0.45, 0).rotateX(Math.PI / 2), 'flat', false);
  const slot = slab(r * 1.8, r * 0.26, r * 0.1, 'flat', 0).rotateZ(turn).translate(0, 0, r * 0.4);
  return mergeGeometries([shaded(dome, () => BRIGHT), shaded(slot, () => DARK)]);
}
