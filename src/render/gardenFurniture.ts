import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SAND_HEIGHT, cloth, gardenThings, type GardenLook } from '../maps/gardenThings';
import { layout } from '../maps/layout';
import type { Part, Thing } from '../maps/thing';
import { looseFeather, type LooseFeather } from './animals/looseFeather';
import { plumageMaterial } from './animals/plumage';
import { growBush, leafy } from './bushes';
import { board, craft, lathe, shaded, stand } from './joinery';
import { earthMaterial, limb } from './foliage';
import { markLoose } from './loose';
import { inMetres, slab } from './metric';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

/** De meubels van de lobbytuin. Plek en botsvorm komen uit de map; hier staat hoe ze er van dichtbij uitzien. */

const { lerp, smoothstep } = THREE.MathUtils;
const isRich = () => quality().detail > 0.5;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Minder kanten en stukken op een langzame computer. */
const some = (count: number) => (isRich() ? count : Math.max(3, Math.round(count * 0.45)));

const thingOf = (name: string): Thing<GardenLook> => gardenThings.find((thing) => thing.name === name)!;

const weathered = () => surface('hout', { tint: '#c9b79f', vertexColors: true, grime: 0.35, relief: 0.8 });
const iron = () => plain('#26282a', 0.45, 0.7);

/** Een vlak van punten naast elkaar. `at` krijgt twee getallen van 0 tot 1 en geeft de plek en de uv in meters. */
function sheet(columns: number, rows: number, at: (u: number, w: number) => { p: THREE.Vector3; uv: readonly [number, number] }): THREE.BufferGeometry {
  const [points, uvs, index]: [number[], number[], number[]] = [[], [], []];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const { p, uv } = at(column / columns, row / rows);
      points.push(p.x, p.y, p.z);
      uvs.push(...uv);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      index.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Een ronde paal met kwasten en een afgeschuinde kop, van de grond naar `top`. */
function pole(foot: THREE.Vector3, top: THREE.Vector3, thick: number, thin: number, seed: number): { wood: THREE.BufferGeometry; end: THREE.BufferGeometry } {
  const steps = 9;
  const path = Array.from({ length: steps + 1 }, (_, i) => foot.clone().lerp(top, i / steps).add(v(Math.sin(i * 1.9 + seed) * 0.0025, 0, Math.cos(i * 2.3 + seed) * 0.0025)));
  // De kop is een beetje afgerond.
  path.push(foot.clone().lerp(top, 1.006));
  const radius = (i: number, angle: number) => lerp(thick, thin, Math.min(1, i / steps)) * (i > steps ? 0.86 : 1) * (1 + 0.02 * Math.sin(angle * 2 + seed + i * 0.35) + 0.014 * Math.sin(angle * 5 + i));
  const wood = limb(path, radius, some(20), weathered());
  const end = new THREE.CircleGeometry(thin * 0.87, some(20));
  const { uv, position } = end.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, position!.getX(i), position!.getY(i));
  const lean = top.clone().sub(foot).normalize();
  end.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), lean)).translate(path.at(-1)!.x, path.at(-1)!.y, path.at(-1)!.z);
  return { wood, end };
}

/** Touw langs punten. */
const rope = (points: readonly THREE.Vector3[], r: number, sides = 7) => limb(points, () => r, some(sides), surface('touw'));

/** Drie strengen om elkaar heen, zoals de rand van een rieten stoel. */
function braid(path: readonly THREE.Vector3[], r: number, turnsPerMetre = isRich() ? 9 : 5): THREE.BufferGeometry {
  const [along, side, up] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
  const material = surface('riet');
  const strands = [0, 1, 2].map((strand) => {
    let far = 0;
    const points = path.map((at, i) => {
      if (i) far += at.distanceTo(path[i - 1]!);
      along.copy(path[Math.min(path.length - 1, i + 1)]!).sub(path[Math.max(0, i - 1)]!).normalize();
      side.copy(along).cross(v(0, 1, 0)).normalize();
      up.copy(side).cross(along);
      const angle = far * turnsPerMetre * Math.PI * 2 + (strand * Math.PI * 2) / 3;
      return at.clone().addScaledVector(side, Math.cos(angle) * r).addScaledVector(up, Math.sin(angle) * r);
    });
    return limb(points, () => r * 0.95, some(6), material);
  });
  return mergeGeometries(strands);
}

/** De hangmat: palen met touw, en een doek dat naar de uiteinden toe in plooien bij elkaar komt. */
export function hammock(): THREE.Group {
  const thing = thingOf('hangmat');
  const { root, add } = craft(thing.name);
  const half = cloth.length / 2;
  const doek = surface('hangmatdoek', { side: THREE.DoubleSide, through: '#6d5a3a' });
  /** Zo breed is de lap zelf. Aan de uiteinden zit al die stof in plooien. */
  const lap = 1.04;
  const place = (along: number, across: number): THREE.Vector3 => {
    const bunched = smoothstep(Math.abs(along), 0.5, 1);
    const pleat = Math.sin(across * Math.PI * 6.5 + Math.sign(along) * 0.7) * 0.021 * bunched ** 1.4;
    const crease = Math.sin(across * 9 + along * 4.3) * Math.sin(along * 7 + across * 2) * 0.004 + Math.sin(along * 23 + across * across * 9) * 0.0018 * (1 - bunched);
    // De randen hangen niet overal even strak.
    const loose = across ** 4 * Math.sin(along * 5.2 + Math.sign(across)) * 0.012 * (1 - bunched);
    return v(along * half, cloth.height(along) + across ** 2 * cloth.rim(along) + pleat + crease + loose, across * cloth.halfWidth(along) + Math.cos(across * Math.PI * 6.5) * 0.006 * bunched);
  };
  add(sheet(some(72), some(72), (u, w) => ({ p: place(u * 2 - 1, w * 2 - 1), uv: [u * cloth.length * 1.08, w * lap] })), doek);
  for (const side of [-1, 1]) {
    const hem = Array.from({ length: some(60) + 1 }, (_, i) => place((i / some(60)) * 2 - 1, side));
    add(limb(hem, () => 0.0065, 6, doek), doek);
  }

  const cords: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const lean = 0.12;
    const at = (y: number) => v(side * (thing.parts[0]!.at[0] ? layout.hammock.length / 2 : 0) + side * Math.sin(lean) * (y - 0.73), y, 0);
    const { wood, end } = pole(at(-0.05), at(1.475), 0.073, 0.056, side + 2);
    add(shaded(wood, () => new THREE.Color(0.86, 0.82, 0.76)), weathered());
    add(end, plain('#8f6f4c', 0.9, 0, { patches: 0.3 }));

    const ring = v(side * 1.49, 1.275, 0);
    const count = some(13);
    for (let i = 0; i < count; i++) {
      const from = place(side, (i / (count - 1)) * 1.9 - 0.95);
      const middle = from.clone().lerp(ring, 0.5).add(v(0, -0.012 - 0.008 * Math.sin(i * 2.1), 0));
      cords.push(limb([from.clone().add(v(-side * 0.02, 0.004, 0.001)), from, middle, ring], () => 0.0026, 5, surface('touw')));
    }
    // Een ijzeren ring, en touw dat een paar keer om de paal gaat.
    markLoose(add(new THREE.TorusGeometry(0.021, 0.0036, 8, 20).rotateX(Math.PI / 2 - 0.3), iron(), ring.x, ring.y, 0), 'cords');
    const knot = at(1.335);
    cords.push(rope([ring.clone().add(v(side * 0.016, 0, 0.004)), ring.clone().lerp(knot, 0.5).add(v(0, -0.008, 0.004)), knot.clone().add(v(-side * 0.056, 0, 0.008))], 0.0075));
    const coil = Array.from({ length: some(66) }, (_, i) => {
      const angle = (i / (some(66) - 1)) * Math.PI * 2 * 3.4 + (side > 0 ? Math.PI : 0);
      return knot.clone().add(v(Math.cos(angle) * 0.0655, (i / some(66) - 0.5) * 0.052, Math.sin(angle) * 0.0655));
    });
    cords.push(rope(coil, 0.0078));
    // Het losse eind bungelt naast de paal.
    const loose = coil.at(-1)!;
    cords.push(rope([loose, loose.clone().add(v(side * 0.004, -0.05, 0.014)), loose.clone().add(v(-side * 0.004, -0.13, 0.017)), loose.clone().add(v(side * 0.006, -0.2, 0.013))], 0.0072));
  }
  markLoose(add(mergeGeometries(cords), surface('touw')), 'cords');
  return stand(root, thing);
}

/** De rieten stoel, met een kussen en een plaid over de rug. */
export function wickerChair(): THREE.Group {
  const thing = thingOf('rieten stoel');
  const { root, add } = craft(thing.name);
  const cane = surface('riet', { side: THREE.DoubleSide, relief: 1.6, tint: '#e2cda6', grime: 0.3 });
  const plaited = surface('riet', { tint: '#e2cda6', grime: 0.3 });

  // De romp is een mand die onderaan iets smaller is, met staanders die door het vlechtwerk heen duwen.
  const stakes = 34;
  const wall = (r: (y: number) => number, bottom: number, top: (angle: number) => number, from: number, span: number, out: number) =>
    sheet(some(stakes * 4), some(14), (u, w) => {
      const angle = from + u * span;
      const y = lerp(bottom, top(angle), w);
      const radius = r(y) + out + 0.0028 * Math.cos((angle * stakes)) * Math.sin(w * Math.PI);
      return { p: v(Math.sin(angle) * radius, y, Math.cos(angle) * radius), uv: [angle * 0.46, y] };
    });
  const belly = (y: number) => lerp(0.385, 0.455, Math.sin((Math.min(1, y / 0.4) * Math.PI) / 2));
  add(wall(belly, 0.012, () => 0.4, 0, Math.PI * 2, 0), cane);

  const [from, span] = [Math.PI * 0.62, Math.PI * 0.76];
  const [turnAt, height] = [from + span / 2, 0.72];
  // De rug loopt naar de armleuningen toe iets af.
  const topAt = (angle: number) => 0.38 + height - 0.1 * (Math.abs(angle - turnAt) / (span / 2)) ** 3;
  const back = (y: number) => lerp(0.45, 0.515, (y - 0.38) / height);
  add(wall(back, 0.38, topAt, from, span, 0.014), cane);
  add(wall(back, 0.38, topAt, from, span, -0.014), cane);

  const arc = (r: number, y: (angle: number) => number, start: number, sweep: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => {
    const angle = start + (i / steps) * sweep;
    return v(Math.sin(angle) * r, y(angle), Math.cos(angle) * r);
  });
  const circle = (r: number, y: number) => arc(r, () => y, 0, Math.PI * 2, some(150));
  add(braid(circle(0.392, 0.017), 0.0105), plaited);
  add(braid(circle(0.452, 0.4), 0.0125), plaited);
  // De rand loopt aan de voorkant langs de rug omlaag naar de zitting.
  const down = (angle: number) => Array.from({ length: some(40) }, (_, i) => {
    const y = lerp(0.4, topAt(angle) - 0.006, i / (some(40) - 1));
    return v(Math.sin(angle) * back(y), y, Math.cos(angle) * back(y));
  });
  const rim = arc(0.512, topAt, from, span, some(110));
  add(braid(rim, 0.0165, 7), plaited);
  for (const end of [from, from + span]) add(limb(down(end), () => 0.017, 9, plaited), plaited);

  const cushion = surface('wol', { tint: '#cbbd9d', relief: 0.35 });
  const pillow = lathe([[0, 0], [0.33, 0], [0.375, 0.012], [0.394, 0.034], [0.399, 0.052], [0.393, 0.07], [0.372, 0.088], [0.32, 0.1], [0.2, 0.106], [0.06, 0.102], [0, 0.094]], some(56));
  const soft = pillow.attributes.position!;
  for (let i = 0; i < soft.count; i++) {
    const [x, y, z] = [soft.getX(i), soft.getY(i), soft.getZ(i)];
    const [r, angle] = [Math.hypot(x, z), Math.atan2(z, x)];
    const pull = Math.sin(angle * 7 + 1) * 0.004 + Math.sin(angle * 13) * 0.0022;
    soft.setXYZ(i, x * (1 + (pull * r) / 0.2), y + (y > 0.06 ? pull * Math.sin((r / 0.4) * Math.PI) * 1.6 : 0), z * (1 + (pull * r) / 0.2));
  }
  pillow.computeVertexNormals();
  add(inMetres(pillow), cushion, 0, 0.398, 0.01);
  add(limb(arc(0.401, (angle) => 0.45 + 0.002 * Math.sin(angle * 5), 0, Math.PI * 2, some(72)), () => 0.0055, 6, cushion), cushion, 0, 0, 0.01);
  add(new THREE.SphereGeometry(0.014, 12, 6).scale(1, 0.4, 1), cushion, 0, 0.494, 0.01);

  // De plaid hangt over de rug: een stuk naar binnen, over de rand en dan achterlangs omlaag.
  const wool = surface('wol', { vertexColors: true, side: THREE.DoubleSide });
  const [inner, over, outer, wide] = [0.44, 0.075, 0.5, 0.52];
  const length = inner + over + outer;
  const edge = turnAt + 0.13;
  const drape = (u: number, s: number): THREE.Vector3 => {
    // Losjes neergegooid: hij ligt scheef en trekt naar onderen toe samen in plooien.
    const away = smoothstep(Math.abs(s - inner - over / 2), 0.04, 0.42);
    const angle = edge + ((u - 0.5) * wide * (1 - 0.17 * away)) / 0.5 + 0.09 * (s / length - 0.5);
    const top = topAt(angle) + 0.021;
    const fold = (0.5 + 0.5 * Math.sin(u * 24 + Math.sin(s * 7) * 0.9)) * 0.024 * away + (0.5 + 0.5 * Math.sin(u * 51 + s * 9)) * 0.006 * away;
    const sag = 0.02 * Math.sin(u * 4.4 + 0.6) * away;
    if (s < inner) return v(Math.sin(angle) * (back(top - inner + s) - 0.026 - fold), top - (inner - s) + sag, Math.cos(angle) * (back(top - inner + s) - 0.026 - fold));
    if (s < inner + over) {
      const a = ((s - inner) / over) * Math.PI;
      const r = 0.512 - Math.cos(a) * 0.027;
      return v(Math.sin(angle) * r, top + Math.sin(a) * 0.012, Math.cos(angle) * r);
    }
    const y = top - (s - inner - over);
    return v(Math.sin(angle) * (back(y) + 0.026 + fold), y + sag, Math.cos(angle) * (back(y) + 0.026 + fold));
  };
  const plaid = sheet(some(64), some(88), (u, w) => ({ p: drape(u, w * length), uv: [u * wide, w * length] }));
  const [cream, blue, rust] = [new THREE.Color('#cfc5b0'), new THREE.Color('#566f82'), new THREE.Color('#a0634a')];
  const { uv } = plaid.attributes;
  const colors = new Float32Array(uv!.count * 3);
  for (let i = 0; i < uv!.count; i++) {
    // Banen dwars over de lap, aan beide uiteinden hetzelfde.
    const far = Math.min(uv!.getY(i), length - uv!.getY(i));
    (far > 0.05 && far < 0.115 ? blue : far > 0.14 && far < 0.163 ? rust : far > 0.185 && far < 0.2 ? blue : cream).toArray(colors, i * 3);
  }
  add(plaid.setAttribute('color', new THREE.BufferAttribute(colors, 3)), wool);
  const tufts = [0, length].flatMap((end) => Array.from({ length: some(46) }, (_, i) => {
    const from = drape((i + 0.5) / some(46), end);
    return shaded(limb([from, from.clone().add(v(Math.sin(i * 3.1) * 0.003, -0.022, Math.cos(i * 5.3) * 0.003)), from.clone().add(v(Math.sin(i * 7.7) * 0.007, -0.045 - 0.006 * Math.sin(i * 2.3), Math.cos(i * 4.1) * 0.006))], (k) => 0.0021 - k * 0.0004, 4, wool), () => cream);
  }));
  add(mergeGeometries(tufts), wool);
  return stand(root, thing);
}

/** De statafel: een gietijzeren voet en een blad van teakhout in een ijzeren band. */
export function standingTable(): THREE.Group {
  const thing = thingOf('statafel');
  const { root, add } = craft(thing.name);
  const { radius, top } = layout.table;
  const cast = surface('gietijzer', { rough: 0.9 });
  const random = seededRandom(88);
  add(lathe([[0.28, 0], [0.298, 0.003], [0.3, 0.012], [0.292, 0.021], [0.262, 0.026], [0.25, 0.034], [0.18, 0.04], [0.09, 0.052], [0.062, 0.075], [0.052, 0.12], [0.047, 0.16], [0.052, 0.166], [0.052, 0.182], [0.044, 0.19],
    [0.041, 0.55], [0.047, 0.556], [0.047, 0.572], [0.041, 0.58], [0.04, top - 0.17], [0.05, top - 0.13], [0.09, top - 0.075], [0.15, top - 0.062], [0.15, top - 0.05]], some(48)), cast);
  for (let i = 0; i < 4; i++) add(slab(0.36, 0.028, 0.026, 'long', 0.004).translate(0.2, top - 0.068, 0).rotateY((i * Math.PI) / 2 + 0.4), cast);

  const teak = weathered();
  const boards = 6;
  const each = (radius * 2 - 0.016) / boards;
  const inner = radius - 0.008;
  for (let i = 0; i < boards; i++) {
    const [x0, x1] = [-inner + i * each + 0.0018, -inner + (i + 1) * each - 0.0018];
    const outline: THREE.Vector2[] = [];
    for (let k = 0; k <= 10; k++) outline.push(new THREE.Vector2(lerp(x0, x1, k / 10), Math.sqrt(Math.max(0, inner ** 2 - lerp(x0, x1, k / 10) ** 2))));
    for (let k = 10; k >= 0; k--) outline.push(new THREE.Vector2(lerp(x0, x1, k / 10), -Math.sqrt(Math.max(0, inner ** 2 - lerp(x0, x1, k / 10) ** 2))));
    const plank = inMetres(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.03, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1, bevelOffset: -0.002 }).rotateX(-Math.PI / 2), 'long');
    const light = 0.8 + random() * 0.24;
    add(shaded(plank, () => new THREE.Color(light * 1.03, light * 0.96, light * 0.88)), teak, 0, top - 0.034 + random() * 0.0012, 0).rotation.y = 0.35;
  }
  add(lathe([[radius - 0.007, top - 0.052], [radius - 0.001, top - 0.052], [radius, top - 0.05], [radius, top - 0.004], [radius - 0.0015, top - 0.002], [radius - 0.006, top - 0.002], [radius - 0.0075, top - 0.004]], some(72)), cast);
  return stand(root, thing);
}

/** Wilgenhout is veel lichter dan het hout van het plaatje. */
const WILLOW = new THREE.Color(2.3, 2.15, 1.75);

/** Een klomp van wilgenhout, met de neus naar +z. */
function clog(): THREE.BufferGeometry {
  const [length, sides] = [0.27, some(28)];
  const rings = some(34);
  const bell = (t: number, middle: number, width: number) => Math.exp(-(((t - middle) / width) ** 2));
  return sheet(sides, rings, (u, t) => {
    const angle = u * Math.PI * 2;
    // Smal bij de hiel, breed bij de bal van de voet, en een opgekrulde punt.
    const close = Math.sqrt(Math.max(0, 1 - Math.max(0, (0.06 - t) / 0.06) ** 2)) * Math.max(0, 1 - Math.max(0, (t - 0.8) / 0.2) ** 2.2);
    const wide = (0.041 + 0.012 * bell(t, 0.66, 0.24)) * close;
    const low = 0.006 * bell(t, 0.42, 0.12) + 0.05 * Math.max(0, (t - 0.78) / 0.22) ** 1.7;
    const high = 0.062 + 0.026 * bell(t, 0.56, 0.17) - 0.014 * bell(t, 0.8, 0.1) + 0.012 * Math.max(0, (t - 0.86) / 0.14);
    const [side, up] = [Math.sin(angle), -Math.cos(angle)];
    const x = Math.sign(side) * Math.abs(side) ** 0.8 * wide;
    let y = lerp(low, lerp(low, high, 0.5) + ((high - low) / 2) * Math.sign(up) * Math.abs(up) ** 0.7, close);
    // De opening voor de voet, met een rand van een centimeter hout eromheen.
    const open = 1 - smoothstep(Math.hypot((t - 0.31) / 0.25, x / 0.034), 0.86, 1.02);
    if (up > 0) y = lerp(y, 0.017, open);
    return { p: v(x, y, (t - 0.5) * length), uv: [t * length, u * 0.2] };
  });
}

/** Een zinken gieter met een broes, met de tuit naar +x. */
function wateringCan(): { zinc: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[] } {
  const zinc = [
    lathe([[0.098, 0], [0.103, 0.004], [0.1, 0.01], [0.1, 0.075], [0.1025, 0.079], [0.1, 0.083], [0.1, 0.175], [0.103, 0.18], [0.1, 0.186], [0.074, 0.204], [0.0705, 0.207], [0.0705, 0.22], [0.068, 0.222], [0.0665, 0.22], [0.0665, 0.196]], some(36)),
    limb([v(0.09, 0.035, 0), v(0.135, 0.06, 0), v(0.2, 0.145, 0), v(0.255, 0.225, 0)], (i) => [0.022, 0.019, 0.015, 0.0125][i]!, some(14), surface('zink')),
    new THREE.CylinderGeometry(0.03, 0.013, 0.03, some(18)).rotateZ(-0.62).translate(0.264, 0.238, 0),
    limb(Array.from({ length: some(22) }, (_, i) => {
      const a = -0.25 + (i / (some(22) - 1)) * 2.7;
      return v(-0.1 - Math.sin(a) * 0.055, 0.115 - Math.cos(a) * 0.085 + 0.02, 0);
    }), () => 0.0075, 8, surface('zink')),
    limb(Array.from({ length: some(18) }, (_, i) => {
      const a = (i / (some(18) - 1)) * Math.PI;
      return v(Math.cos(a) * 0.066, 0.215 + Math.sin(a) * 0.055, 0);
    }), () => 0.0065, 8, surface('zink')),
  ];
  return { zinc, dark: [new THREE.CircleGeometry(0.066, some(24)).rotateX(-Math.PI / 2).translate(0, 0.2, 0)] };
}

/** Het bankje van oude planken op een onderstel, met klompen en een gieter eronder. */
export function bench(): THREE.Group {
  const thing = thingOf('bankje');
  const { root, add } = craft(thing.name);
  const random = seededRandom(54);
  const wood = weathered();
  const nudge = (size: number) => (random() - 0.5) * size;
  const bolts = plain('#5b5550', 0.5, 0.8);
  for (const x of [-0.17, 0, 0.17]) {
    add(board(0.14, 0.05, 1.7 - random() * 0.012, random, 0.26, 0.01), wood, x, 0.499 + nudge(0.002), nudge(0.012)).rotation.set(nudge(0.002), nudge(0.004), nudge(0.012));
    for (const z of [-0.65, 0.65]) add(new THREE.SphereGeometry(0.009, 10, 4, 0, Math.PI * 2, 0, 1.1).scale(1, 0.55, 1), bolts, x + nudge(0.01), 0.5195, z + nudge(0.006));
  }
  for (const z of [-0.65, 0.65]) {
    add(board(0.44, 0.065, 0.085, random, 0.2, 0.01), wood, 0, 0.032, z);
    add(board(0.42, 0.06, 0.075, random, 0.2), wood, 0, 0.443, z);
    for (const x of [-0.145, 0.145]) add(board(0.07, 0.36, 0.07, random, 0.2), wood, x, 0.24, z).rotation.z = x * 0.25;
  }
  add(board(0.03, 0.09, 1.25, random, 0.2), wood, 0, 0.2, 0);

  const willow = surface('hout', { tint: '#c9b79f', vertexColors: true, relief: 0.3, side: THREE.DoubleSide });
  for (const [x, z, turn] of [[0.09, 0.42, 1.36], [0.075, 0.27, 1.6]] as const) add(shaded(clog(), () => WILLOW), willow, x, 0.001, z).rotation.y = turn;
  const can = new THREE.Group();
  const { zinc, dark } = wateringCan();
  const metal = surface('zink', { side: THREE.DoubleSide });
  for (const shape of zinc) can.add(add(shape, metal));
  for (const shape of dark) can.add(add(shape, plain('#0d1110', 0.35)));
  can.name = thing.name;
  can.position.set(-0.02, 0.002, -0.24);
  can.rotation.y = 1.05;
  root.add(can);
  return stand(root, thing);
}

/** De terracotta pot met de hortensia. */
export function hydrangea(): THREE.Group {
  const thing = thingOf('bloempot');
  const { root, add } = craft(thing.name);
  const clay = surface('terracotta', { grime: 0.4 });
  add(lathe([
    [0.236, 0], [0.252, 0.002], [0.262, 0.012], [0.268, 0.03], [0.343, 0.396], [0.347, 0.412], [0.366, 0.416], [0.389, 0.42], [0.3985, 0.428], [0.4, 0.437], [0.4, 0.452], [0.397, 0.4555], [0.397, 0.4595], [0.4, 0.463],
    [0.4, 0.49], [0.396, 0.501], [0.386, 0.506], [0.372, 0.506], [0.362, 0.5], [0.358, 0.488], [0.353, 0.44],
  ], some(64)), clay);
  add(inMetres(new THREE.CircleGeometry(0.357, some(40)).rotateX(-Math.PI / 2)), earthMaterial(), 0, 0.462, 0);
  const { r, at: [x, y, z] } = thing.parts.find((part) => part.shape === 'bush') as Extract<Part, { shape: 'bush' }>;
  const bush = growBush(leafy('hortensia', '#d99aa8'), r, 36);
  bush.position.set(x, y + r, z);
  root.add(bush);
  return stand(root, thing);
}

/** De zandbak: planken op hoekpalen, en zand dat tegen de randen omhoog ligt. */
export function sandbox(): THREE.Group {
  const thing = thingOf('zandbak');
  const { root, add } = craft(thing.name);
  const { width, depth } = layout.sandbox;
  const random = seededRandom(23);
  const nudge = (size: number) => (random() - 0.5) * size;
  const wood = weathered();
  const [thick, high] = [0.05, 0.1];
  const [rimX, rimZ] = [(width + thick) / 2, (depth + thick) / 2];

  // Vloeiende hoopjes, tot net over de rand van de plank aan de voorkant.
  const front = depth / 2 + 0.04;
  const lumps = Array.from({ length: 9 }, () => ({ x: nudge(width), z: nudge(depth), r: 0.09 + random() * 0.16, h: nudge(0.012) }));
  add(sheet(some(110), some(64), (u, w) => {
    // Bij de voorste plank liggen de punten dichter bij elkaar, want daar loopt het zand in slierten over het hout.
    const [x, z] = [(u - 0.5) * width, w < 0.5 ? lerp(-depth / 2, depth / 2 - 0.13, w * 2) : lerp(depth / 2 - 0.13, front, w * 2 - 1)];
    let y = SAND_HEIGHT + 0.0016 * Math.sin(x * 21 + z * 9) * Math.sin(z * 17 - x * 6);
    for (const lump of lumps) y += lump.h * Math.exp(-((x - lump.x) ** 2 + (z - lump.z) ** 2) / lump.r ** 2);
    // Tegen de planken waait het zand op, het hoogst in de hoeken achteraan.
    const [bySide, byBack] = [Math.exp(-(width / 2 - Math.abs(x)) / 0.06), Math.exp(-(z + depth / 2) / 0.07)];
    y += (bySide + byBack + 1.3 * bySide * byBack) * 0.012 * (0.7 + 0.3 * Math.sin(x * 7 + z * 5));
    // Op de voorste plank loopt het zand uit in een grillige rand.
    const over = z - depth / 2 + 0.004;
    if (over > -0.03) y = lerp(y, SAND_HEIGHT + 0.0022 - Math.max(0, over) * 0.17 + 0.0011 * (Math.sin(x * 41 + z * 30) + Math.sin(x * 97 - z * 80) + 1.5 * Math.sin(x * 9 + 2)), smoothstep(over, -0.03, 0));
    return { p: v(x, y, z), uv: [x, z] };
  }), surface('zand')).castShadow = false;

  const plank = (long: number, tall: number, x: number, z: number, turn: number, drop = 0) => {
    add(board(long, tall + 0.03, thick - 0.004, random, 0.24, 0.009), wood, x, (tall - 0.03) / 2 - drop, z).rotation.set(nudge(0.03), turn + nudge(0.004), nudge(0.004));
  };
  plank(width, high, 0, -rimZ, 0);
  for (const side of [-1, 1]) plank(depth, high, side * rimX, 0, Math.PI / 2);
  plank(width, SAND_HEIGHT, 0, rimZ, 0);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const post = shaded(slab(0.085, 0.165, 0.085, 'up', 0.013), () => new THREE.Color(0.78, 0.73, 0.66));
    add(post, wood, a * rimX, 0.043, b * rimZ).rotation.y = nudge(0.06);
  }

  // Een schepje en een vormpje, zo plat dat je er gewoon overheen loopt.
  const red = plain('#b04438', 0.42, 0, { patches: 0.2 });
  const spade = new THREE.Group();
  const scoop = sheet(some(16), some(16), (u, w) => {
    const [x, z] = [(u - 0.5) * 0.074 * (1 - 0.42 * Math.max(0, w - 0.45) ** 1.6), w * 0.1];
    return { p: v(x, 0.004 + 0.011 * (2 * u - 1) ** 2 * (1 - 0.5 * w) + 0.006 * (1 - w) ** 3, z), uv: [x, z] };
  });
  spade.add(add(scoop, plain('#b04438', 0.42, 0, { patches: 0.2, side: THREE.DoubleSide })));
  spade.add(add(limb([v(0, 0.008, 0.006), v(0, 0.011, -0.04), v(0, 0.01, -0.12)], () => 0.0068, 10, red), red));
  spade.add(add(limb([v(-0.026, 0.01, -0.146), v(-0.02, 0.01, -0.127), v(0, 0.01, -0.12), v(0.02, 0.01, -0.127), v(0.026, 0.01, -0.146), v(0, 0.01, -0.152), v(-0.026, 0.01, -0.146)], () => 0.006, 9, red), red));
  spade.position.set(-0.52, SAND_HEIGHT + 0.004, -0.33);
  spade.rotation.y = 0.9;
  const star = new THREE.Shape(Array.from({ length: 40 }, (_, i) => {
    const angle = (i / 40) * Math.PI * 2;
    const r = 0.031 + 0.013 * Math.cos(angle * 5);
    return new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
  }));
  const mould = new THREE.ExtrudeGeometry(star, { depth: 0.014, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3 }).rotateX(-Math.PI / 2);
  add(mould, plain('#c79a3a', 0.4, 0, { patches: 0.2 }), -0.36, SAND_HEIGHT - 0.002, -0.41).rotation.set(0.12, 0.5, 0.08);
  spade.name = thing.name;
  root.add(spade);

  // Wat veren die de kippen in het zand lieten liggen, plat genoeg om overheen te lopen.
  const plumes: readonly (readonly [x: number, z: number, angle: number, feather: LooseFeather])[] = [
    [-0.58, 0.3, 0.6, { cell: 'secondary', base: '#beb9ae', length: 0.11 }],
    [-0.3, -0.38, 2.4, { cell: 'pencilled', base: '#6b4732', accent: '#33221a', length: 0.075, width: 0.036 }],
    [0.18, 0.36, 4, { cell: 'sickle', base: '#131518', sheen: -0.8, length: 0.15, width: 0.026 }],
    [0.62, -0.14, 1.2, { cell: 'downy', base: '#c4beb0', length: 0.06, width: 0.036 }],
    [0.4, -0.42, 5.2, { cell: 'laced', base: '#77513b', accent: '#8a6449', length: 0.07, width: 0.032 }],
  ];
  for (const [x, z, angle, feather] of plumes) add(looseFeather(feather), plumageMaterial(), x, SAND_HEIGHT + 0.006, z).rotation.y = angle;
  return stand(root, thing);
}
