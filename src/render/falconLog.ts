import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { falconLayout } from '../maps/falconLayout';
import type { Craft } from './falconObjects';
import { toned } from './masonry';
import { inMetres } from './metric';
import { mossy } from './moss';
import { quality } from './quality';
import { noise } from './roughen';
import { plain, surface } from './surface';

const { lerp, smoothstep } = THREE.MathUtils;
const { length, radius, hollow } = falconLayout.log;

/** Hoogte van het hart boven de grond, en hoe ver de stam onderaan open is. Daar loop je over de grond. */
const HEART = radius - 0.07;
const GAP = 0.72;

/** Hoek 0 wijst recht omhoog, en loopt aan beide kanten door tot de opening onderaan. De eerste en laatste 4% gaan recht de grond in. */
const spread = (share: number) => THREE.MathUtils.clamp(lerp(-1.08, 1.08, share), -1, 1) * (Math.PI - GAP);
const isBuried = (share: number) => share < 0.01 || share > 0.99;

/** De bast is grillig en gegroefd, en heeft een paar bulten waar takken zaten. */
function outside(angle: number, x: number): number {
  const [up, side] = [Math.cos(angle), Math.sin(angle)];
  const ridge = Math.abs(noise(side * 9 + 3, x * 1.6, up * 9));
  const knot = (at: number, turn: number, high: number) => high * Math.exp(-(((x - at) / 0.075) ** 2) - ((angle - turn) / 0.19) ** 2);
  return radius - 0.004 + 0.022 * noise(side * 1.7, x * 0.9, up * 1.7) - 0.013 * ridge ** 0.6 + 0.006 * noise(side * 22, x * 5, up * 22) + knot(-0.42, 0.7, 0.055) + knot(0.52, -1.15, 0.045) + knot(0.2, 1.75, 0.03);
}
/** Van binnen is hij uitgerot: zachte kuilen en lange groeven. */
const inside = (angle: number, x: number) => hollow + 0.035 + 0.018 * noise(Math.sin(angle) * 2.4 + 9, x * 1.6, Math.cos(angle) * 2.4) + 0.009 * noise(Math.sin(angle) * 13, x * 2.2 + 4, Math.cos(angle) * 13);

/** Waar het hout afgebroken is: lange splinters, aan de bovenkant verder weggerot dan opzij. */
function broken(angle: number, end: number, deep: number): number {
  const [up, side] = [Math.cos(angle), Math.sin(angle)];
  const ragged = 0.5 + 0.5 * noise(side * 3 + end * 5, 4, up * 3);
  const splinter = 0.075 * noise(side * 3.2 + end * 7, 2, up * 3.2) + ragged * (0.05 * noise(side * 11 + end * 3, deep * 1.5, up * 11) + 0.022 * noise(side * 37, deep * 5 + end, up * 37));
  return length / 2 - 0.035 - 0.06 * Math.max(0, up) + splinter - 0.045 * Math.sin(deep * Math.PI);
}

/** Een gebogen vel over de hele stam: `at` geeft de plek bij een hoek en een stand in de lengte. */
function sheet(around: number, along: number, at: (u: number, v: number) => THREE.Vector3): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, around, along);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) position!.setXYZ(i, ...at(uv!.getX(i), uv!.getY(i)).toArray());
  geometry.computeVertexNormals();
  return geometry;
}
const point = (angle: number, r: number, x: number, buried = false) => new THREE.Vector3(x, buried ? -0.05 : HEART + Math.cos(angle) * r, Math.sin(angle) * r);

/** Een omgevallen eik die van binnen is uitgerot. Je kunt eroverheen en erdoorheen; de wand volgt de botsvorm uit de map. */
export function hollowLog({ add, between }: Craft): void {
  const fine = quality().tier !== 'laag';
  // Bast, binnenkant en breukrand hebben rondom evenveel punten, dan sluiten ze precies op elkaar aan.
  const around = fine ? 100 : 40;
  const along = fine ? 36 : 16;
  const x = (angle: number, t: number, deep: number) => lerp(-broken(angle, -1, deep), broken(angle, 1, deep), t);

  const bark = sheet(along, around, (t, s) => {
    const angle = spread(1 - s);
    const at = x(angle, t, 0);
    return point(angle, outside(angle, at), at, isBuried(s));
  });
  setAlong(bark, radius);
  add(bark, mossy('schors', 0.52, { tint: '#d6ccbd' }));

  const rot = sheet(along / 2, around, (t, s) => {
    const angle = spread(s);
    const at = x(angle, t, 1);
    return point(angle, inside(angle, at), at, isBuried(s));
  });
  setAlong(rot, hollow);
  const [fresh, old, damp] = [new THREE.Color('#a4835c'), new THREE.Color('#6a4f38'), new THREE.Color('#3a2c21')];
  const tone = new THREE.Color();
  const wood = surface('houtOud', { vertexColors: true, relief: 1.5 });
  add(toned(rot, (px, y, z) => {
    const deep = smoothstep(length / 2 - Math.abs(px), 0, 0.5);
    return tone.copy(fresh).lerp(old, 0.35 + 0.65 * deep).lerp(damp, 0.75 * smoothstep(0.3 - y + 0.15 * noise(px * 5, y * 6, z * 6), 0, 0.3));
  }), wood);

  // De twee breukvlakken: splinters van licht hout, met een grijze rand.
  for (const end of [-1, 1]) {
    const rim = sheet(fine ? 4 : 2, around, (deep, s) => {
      const angle = spread(end > 0 ? 1 - s : s);
      const at = broken(angle, end, deep);
      return point(angle, lerp(outside(angle, end * at), inside(angle, end * at), deep), end * at, isBuried(s));
    });
    // De nerf loopt naar buiten toe, zoals bij hout dat afgescheurd is.
    const { position, uv } = rim.attributes;
    for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * 0.16 + position!.getX(i) * 0.6, uv!.getY(i) * 2 * (Math.PI - GAP) * radius);
    add(toned(rim, (px, y, z) => {
      const worn = 0.5 + 0.5 * noise(y * 21, px * 6, z * 21);
      return tone.set('#c9a878').lerp(old, 0.25 + 0.55 * worn).multiplyScalar(1.45 + 0.6 * noise(y * 60, 1, z * 60) ** 2);
    }), wood);
  }

  // Elfenbankjes op de flank, in groepjes boven elkaar.
  const shelves: THREE.BufferGeometry[] = [];
  for (const [at, turn] of [[-0.62, 1.05], [-0.5, 1.3], [0.36, -0.95], [0.72, 1.2], [-0.12, -1.35]] as const) {
    for (let i = 0; i < 4; i++) {
      const [px, angle] = [at + between(-0.08, 0.08), turn + i * 0.13 * Math.sign(turn) + between(-0.03, 0.03)];
      const r = between(0.026, 0.052);
      const cap = new THREE.CylinderGeometry(r, r * 0.72, 0.012, 14, 1, false, 0, Math.PI);
      const { position } = cap.attributes;
      // Naar de rand toe dunner en een beetje golvend.
      for (let k = 0; k < position!.count; k++) {
        const far = Math.hypot(position!.getX(k), position!.getZ(k)) / r;
        position!.setY(k, position!.getY(k) * (1.25 - far * 0.8) + 0.004 * Math.sin(position!.getZ(k) * 160) * far);
      }
      cap.computeVertexNormals();
      const facing = Math.sign(turn);
      const place = point(angle, outside(angle, px) - 0.008, px);
      const shelf = inMetres(cap.rotateY(facing > 0 ? -Math.PI / 2 : Math.PI / 2).rotateX(facing * -0.12).translate(place.x, place.y, place.z));
      shelves.push(toned(shelf, (qx, _, qz) => {
        const band = Math.hypot(qx - place.x, qz - place.z) / r;
        return tone.set('#8a6f52').lerp(damp, 0.6 * Math.abs(Math.sin(band * 9))).lerp(new THREE.Color('#e8dcc2'), smoothstep(band, 0.8, 1));
      }));
    }
  }
  add(mergeGeometries(shelves), plain('#ffffff', 0.85, 0, { vertexColors: true }));
}

/** De nerf loopt over de lengte van de stam, met een uv in meters. */
function setAlong(geometry: THREE.BufferGeometry, r: number): void {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, position!.getX(i), uv!.getY(i) * 2 * (Math.PI - GAP) * r);
}
