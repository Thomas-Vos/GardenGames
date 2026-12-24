import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drum, inMetres, slab } from '../metric';
import { plain, surface } from '../surface';
import { group, iron, isRich, oldWood, paint, put, timber, toned, zinc } from './kit';

/**
 * Gereedschap om op te hangen: elk stuk staat met de onderkant op nul, met de rug tegen de muur (z = 0) en is dunner
 * dan tien centimeter. Zo blijft het binnen de muur waar je tegenaan botst.
 */

const steel = () => plain('#6f7476', 0.42, 0.85, { patches: 0.3 });

/** Een steel van essenhout, een klein beetje krom. */
function shaft(parent: THREE.Object3D, from: number, to: number, r = 0.0145, z = 0.03): void {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, from, z), new THREE.Vector3(0.004, (from + to) / 2, z + 0.003), new THREE.Vector3(0, to, z)]);
  const pole = new THREE.TubeGeometry(curve, 6, r, isRich() ? 10 : 6, false).toNonIndexed();
  const uv = pole.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (to - from), uv.getY(i) * 0.09);
  put(parent, toned(pole, ({ y }) => (y > to - 0.4 ? 0.62 : 0.8)), oldWood());
  put(parent, new THREE.SphereGeometry(r, 10, 6).translate(0, to, z), oldWood());
}

/** Een plaatje staal met een kleine kromming, uit een omtrek. */
function blade(outline: readonly (readonly [number, number])[], bend = 0.03, thick = 0.003): THREE.BufferGeometry {
  const shape = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick, bevelEnabled: false, curveSegments: 4 });
  const position = shape.attributes.position!;
  for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) + position.getX(i) ** 2 * bend * 20);
  shape.computeVertexNormals();
  return inMetres(shape);
}

export function spade(parent: THREE.Object3D, x: number, y: number, tall = 1.08): THREE.Group {
  const root = group(parent, 'schep', x, y);
  put(root, blade([[-0.09, 0.27], [-0.088, 0.05], [-0.06, 0.012], [0, 0], [0.06, 0.012], [0.088, 0.05], [0.09, 0.27], [0.02, 0.285], [-0.02, 0.285]]), steel(), 0, 0, 0.012);
  put(root, drum(0.017, 0.022, 0.16, 10), steel(), 0, 0.34, 0.028);
  shaft(root, 0.38, tall - 0.07);
  // Een handvat in de vorm van een D: twee beugels met een stok ertussen.
  put(root, toned(drum(0.0125, 0.0125, 0.115, 10).rotateZ(Math.PI / 2), 0.62), oldWood(), 0, tall - 0.012, 0.03);
  for (const side of [-1, 1]) put(root, drum(0.0065, 0.008, 0.085, 8), steel(), side * 0.026, tall - 0.05, 0.03).rotation.z = side * -0.72;
  return root;
}

/** Een tuinhark of een bezem: een lange steel met onderaan iets breeds. */
export function rake(parent: THREE.Object3D, x: number, y: number, tall = 1.55): THREE.Group {
  const root = group(parent, 'hark', x, y);
  put(root, slab(0.36, 0.022, 0.02, 'long', 0.004), steel(), 0, 0.075, 0.03);
  const teeth = Array.from({ length: 13 }, (_, i) => new THREE.ConeGeometry(0.0045, 0.075, 5).rotateX(Math.PI - 0.12).translate((i - 6) * 0.028, 0.035, 0.032));
  put(root, mergeGeometries(teeth), steel());
  for (const side of [-1, 1]) put(root, drum(0.0045, 0.0045, 0.15, 6), steel(), side * 0.04, 0.13, 0.03).rotation.z = side * 0.62;
  put(root, drum(0.016, 0.016, 0.1, 10), steel(), 0, 0.2, 0.03);
  shaft(root, 0.17, tall);
  return root;
}

export function broom(parent: THREE.Object3D, x: number, y: number, tall = 1.42): THREE.Group {
  const root = group(parent, 'bezem', x, y);
  put(root, toned(timber(0.34, 0.04, 0.055, 'long', 0.01), 0.62), oldWood(), 0, 0.12, 0.034);
  const bristles: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) for (const row of [0, 1]) {
    const lean = (i - 12.5) * 0.012 + Math.sin(i * 7.3 + row) * 0.05;
    bristles.push(new THREE.CylinderGeometry(0.0055, 0.0075, 0.105, 5, 1, true).rotateZ(lean).translate((i - 12.5) * 0.0126 + lean * -0.03, 0.052, 0.024 + row * 0.018));
  }
  put(root, mergeGeometries(bristles), plain('#6d4a2c', 0.9));
  shaft(root, 0.13, tall, 0.013, 0.034);
  return root;
}

export function handsaw(parent: THREE.Object3D, x: number, y: number, turn = 0): THREE.Group {
  const root = group(parent, 'zaag', x, y);
  root.rotation.z = turn;
  put(root, blade([[-0.24, -0.012], [0.2, -0.055], [0.2, 0.055], [-0.24, 0.02]], 0, 0.0018), plain('#8d9294', 0.32, 0.9, { patches: 0.25 }), 0, 0, 0.02);
  const outline = new THREE.Shape([[0, -0.055], [0.05, -0.06], [0.1, -0.05], [0.125, -0.01], [0.118, 0.045], [0.085, 0.062], [0, 0.055]].map(([px, py]) => new THREE.Vector2(px, py)));
  outline.holes.push(new THREE.Path().absellipse(0.062, 0.002, 0.024, 0.034, 0, Math.PI * 2, true));
  put(root, toned(inMetres(new THREE.ExtrudeGeometry(outline, { depth: 0.02, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 10 }), 'long'), 0.72), oldWood(), 0.17, 0, 0.012);
  return root;
}

export function hammer(parent: THREE.Object3D, x: number, y: number, turn = 0): THREE.Group {
  const root = group(parent, 'hamer', x, y);
  root.rotation.z = turn;
  put(root, toned(timber(0.022, 0.27, 0.03, 'up', 0.008), 0.85), oldWood(), 0, 0.135, 0.03);
  put(root, slab(0.075, 0.028, 0.028, 'long', 0.005), steel(), 0.01, 0.272, 0.03);
  put(root, drum(0.016, 0.016, 0.03, 12).rotateZ(Math.PI / 2), steel(), 0.058, 0.272, 0.03);
  return root;
}

/** Een schepje of een harkje voor in een pot. */
export function trowel(parent: THREE.Object3D, x: number, y: number, color: string): THREE.Group {
  const root = group(parent, 'plantschepje', x, y);
  put(root, blade([[-0.03, 0.13], [-0.036, 0.06], [0, 0], [0.036, 0.06], [0.03, 0.13], [0, 0.14]], 0.05, 0.002), steel(), 0, 0, 0.014);
  put(root, drum(0.0055, 0.0055, 0.07, 8), steel(), 0, 0.165, 0.022);
  put(root, drum(0.011, 0.015, 0.11, 12), paint(color), 0, 0.245, 0.022);
  return root;
}

/** Opgerold touw of een tuinslang aan een haak. `thick` is de dikte van het touw. */
export function coil(parent: THREE.Object3D, x: number, y: number, r: number, thick: number, material: THREE.Material, loops = 5): THREE.Group {
  const root = group(parent, 'opgerold touw', x, y);
  for (let i = 0; i < loops; i++) {
    const wide = r * (1 - 0.05 * i + 0.03 * Math.sin(i * 5));
    const ring = new THREE.TorusGeometry(wide, thick, 6, isRich() ? 30 : 16).toNonIndexed();
    const uv = ring.attributes.uv!;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * wide * 6.28, uv.getY(k) * thick * 6.28);
    // Touw hangt onderaan uit elkaar.
    put(root, ring.scale(0.86 - i * 0.02, 1.12, 1).rotateZ(i * 0.35).rotateX(Math.sin(i * 3) * 0.02), material, Math.sin(i * 2.1) * 0.008, -wide * 1.08 + r * 0.03 * i, 0.02 + (i % 3) * thick * 1.7);
  }
  hook(root, 0, 0, 0.06);
  return root;
}

export function hook(parent: THREE.Object3D, x: number, y: number, out = 0.05): void {
  put(parent, drum(0.004, 0.004, out, 6).rotateX(Math.PI / 2), iron(), x, y, out / 2);
  put(parent, drum(0.004, 0.004, 0.02, 6), iron(), x, y + 0.008, out);
}

/** Een glazen pot met iets erin, voor op een plank. */
export function jar(parent: THREE.Object3D, x: number, y: number, z: number, r: number, h: number, inside: string): void {
  put(parent, drum(r, r, h * 0.86, 16).translate(0, h * 0.43, 0), plain(inside, 0.22), x, y, z);
  put(parent, drum(r * 0.86, r * 0.86, h * 0.14, 16).translate(0, h * 0.93, 0), zinc(), x, y, z);
}

/** Een verfblik met druipers over de rand. */
export function paintTin(parent: THREE.Object3D, x: number, y: number, z: number, color: string, size = 1): void {
  const [r, h] = [0.05 * size, 0.115 * size];
  put(parent, drum(r, r, h, 20).translate(0, h / 2, 0), surface('zink'), x, y, z);
  put(parent, drum(r * 1.03, r * 1.03, 0.008, 20).translate(0, h, 0), steel(), x, y, z);
  put(parent, drum(r * 0.88, r * 0.88, 0.006, 20).translate(0, h + 0.002, 0), paint(color), x, y, z);
  put(parent, drum(r * 1.012, r * 1.012, h * 0.5, 14, true, 0.4, 1.9).translate(0, h * 0.62, 0), paint(color), x, y, z);
}

export function clayPot(parent: THREE.Object3D, x: number, y: number, z: number, size: number, tilt = 0): void {
  const outline = [[0, 0], [0.052, 0], [0.056, 0.004], [0.073, 0.095], [0.082, 0.096], [0.084, 0.126], [0.078, 0.13], [0.072, 0.124], [0.068, 0.09], [0.05, 0.012], [0, 0.012]].map(([r, h]) => new THREE.Vector2(r! * size, h! * size));
  const pot = new THREE.LatheGeometry(outline, isRich() ? 16 : 9).toNonIndexed();
  const uv = pot.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 * size, uv.getY(i) * 0.3 * size);
  put(parent, pot, surface('terracotta'), x, y, z).rotation.z = tilt;
}
