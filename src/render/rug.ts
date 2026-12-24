import * as THREE from 'three';
import { layout } from '../maps/layout';
import type { Terrain } from '../maps/terrain';
import { shaded } from './joinery';
import type { Area } from './lawnMap';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

/** Het picknickkleed: neergelegd, niet gestreken. Het volgt de glooiingen van het gras en ligt net niet helemaal recht. */

const { lerp, smoothstep, clamp } = THREE.MathUtils;
const { x: middleX, z: middleZ, width, depth } = layout.rug;
const TURN = 0.014;
/** Zo hoog ligt het doek. Bijna gelijk met het gras, anders zakken poten erin weg. */
const LIFT = 0.007;
/** Hoger komt een vouw nergens boven het gras uit. */
const HIGHEST = 0.024;
const STEEPER = new THREE.Vector3(1.8, 1, 1.8);

/** Van een plek op de lap (vanaf het midden, in meters) naar een plek in de tuin. De randen golven een beetje. */
function placeOf(a: number, b: number): readonly [x: number, z: number] {
  const [edgeA, edgeB] = [smoothstep(Math.abs(a), width / 2 - 0.35, width / 2), smoothstep(Math.abs(b), depth / 2 - 0.35, depth / 2)];
  const x = a + edgeA * (0.014 * Math.sin(b * 4.1 + a) + 0.007 * Math.sin(b * 11 + 2)) - Math.sign(a) * edgeA * edgeB * 0.02;
  const z = b + edgeB * (0.016 * Math.sin(a * 3.3 + b * 2) + 0.007 * Math.sin(a * 9.7 + 1)) - Math.sign(b) * edgeA * edgeB * 0.016;
  return [middleX + x * Math.cos(TURN) + z * Math.sin(TURN), middleZ + z * Math.cos(TURN) - x * Math.sin(TURN)];
}

interface Crease { a: number; b: number; turn: number; long: number; bend: number; wide: number; high: number }

/** De kreukels: een paar langs de vouwen waarmee hij in de kast lag, en verder waar er toevallig aan getrokken is. */
const CREASES: readonly Crease[] = (() => {
  const random = seededRandom(97);
  const spread = (size: number) => (random() - 0.5) * 2 * size;
  const loose = Array.from({ length: 19 }, (_, i): Crease => {
    // De meeste beginnen bij een rand of hoek: daar trekt iedereen aan.
    const byEdge = i % 3 !== 0;
    const [a, b] = [spread(byEdge ? 0.5 : 0.3) * width, byEdge ? Math.sign(spread(1)) * depth * (0.25 + 0.2 * random()) : spread(0.3) * depth];
    return { a, b, turn: random() * Math.PI, long: 0.16 + random() * 0.34, bend: spread(0.9), wide: 0.014 + random() * 0.016, high: (byEdge ? 0.013 : 0.0095) * (0.6 + 0.6 * random()) };
  });
  const folds = [-0.52, 0.55].map((a): Crease => ({ a, b: 0, turn: Math.PI / 2 + spread(0.02), long: depth * 0.7, bend: spread(0.03), wide: 0.011, high: 0.0048 }));
  return [...folds, { a: 0, b: 0.06, turn: spread(0.015), long: width * 0.7, bend: 0.015, wide: 0.011, high: 0.0045 }, ...loose];
})();

/** Hoe ver het doek hier boven zijn laagste stand uitkomt. */
function rise(a: number, b: number): number {
  let height = 0.0016 * Math.sin(a * 5.3 + b * 2.1) + 0.0014 * Math.sin(b * 7.7 - a * 3.1);
  for (const { a: a0, b: b0, turn, long, bend, wide, high } of CREASES) {
    const [da, db] = [a - a0, b - b0];
    const along = (da * Math.cos(turn) + db * Math.sin(turn)) / long;
    if (Math.abs(along) > 1) continue;
    const across = -da * Math.sin(turn) + db * Math.cos(turn) - bend * long * along * along;
    // Aan één kant valt een kreukel steiler dan aan de andere.
    const side = across / (across > 0 ? wide * 0.75 : wide * 1.6);
    height += high * Math.exp(-side * side) * (1 - along * along) ** 1.5;
  }
  // De rand krult hier en daar een stukje op.
  const rim = Math.max(smoothstep(Math.abs(a), width / 2 - 0.09, width / 2), smoothstep(Math.abs(b), depth / 2 - 0.09, depth / 2));
  return height + rim * 0.0065 * Math.max(0, Math.sin(a * 4.6 + 1) * Math.sin(b * 5.9 + a * 2));
}

const heightAt = (a: number, b: number) => clamp(LIFT + rise(a, b), 0.004, HIGHEST);

/** Hier ligt het kleed, dus hier groeit niets. Loopt net zo golvend als de rand zelf. */
export function rugAreas(): Area[] {
  const [wide, inset] = [0.1, 0.05];
  const along = (count: number, at: (t: number) => readonly [number, number]) =>
    Array.from({ length: count + 1 }, (_, i) => {
      const [x, z] = placeOf(...at((i / count) * 2 - 1));
      return { x, z };
    });
  const [halfA, halfB] = [width / 2 - inset, depth / 2 - inset];
  const sides = [-1, 1].flatMap((side) => [along(24, (t) => [t * halfA, side * halfB]), along(16, (t) => [side * halfA, t * halfB])]);
  return [{ kind: 'box', x: middleX, z: middleZ, halfW: halfA, halfD: halfB, turn: TURN }, ...sides.map((points): Area => ({ kind: 'line', points, width: wide - 0.03 }))];
}

/** Het doek met zijn franje. Alles ligt plat op het gras, dus het hoeft niet solide te zijn. */
export function picnicRug(terrain: Terrain): THREE.Group {
  const root = new THREE.Group();
  root.name = 'kleed';
  const fine = quality().detail > 0.5;
  const [columns, rows] = fine ? [124, 78] : [56, 34];
  const lay = (a: number, b: number, lift: number) => {
    const [x, z] = placeOf(a, b);
    return [x, terrain(x, z) + lift, z] as const;
  };

  const points: number[] = [];
  const uv: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const [a, b] = [(column / columns - 0.5) * width, (row / rows - 0.5) * depth];
      points.push(...lay(a, b, heightAt(a, b)));
      // In het dal naast een kreukel komt minder licht.
      const around = (rise(a + 0.03, b) + rise(a - 0.03, b) + rise(a, b + 0.03) + rise(a, b - 0.03)) / 4;
      const light = clamp(1 - (around - rise(a, b)) * 100, 0.55, 1.08);
      shade.push(light, light, lerp(light, 1, 0.12));
      uv.push(a + width / 2 + 0.17, b);
      if (row === rows || column === columns) continue;
      const i = row * (columns + 1) + column;
      index.push(i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2);
    }
  }
  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  sheet.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  sheet.setIndex(index);
  sheet.computeVertexNormals();
  // Een kreukel mag niet hoog zijn, maar je moet hem wel zien liggen. Daarom vangt hij licht alsof hij steiler is.
  const { normal } = sheet.attributes;
  const bend = new THREE.Vector3();
  for (let i = 0; i < normal!.count; i++) {
    bend.fromBufferAttribute(normal as THREE.BufferAttribute, i).multiply(STEEPER).normalize();
    normal!.setXYZ(i, bend.x, bend.y, bend.z);
  }
  const cloth = new THREE.Mesh(sheet, surface('picknickkleed', { patches: 0.1, vertexColors: true }));
  cloth.name = 'kleed';
  cloth.receiveShadow = true;
  root.add(cloth);

  // De franje: losse draden van de ketting, per plukje bij elkaar geknoopt.
  const random = seededRandom(12);
  const [threads, tones, turns]: [number[], number[], number[]] = [[], [], []];
  const every = fine ? 0.0165 : 0.034;
  const tone = new THREE.Color();
  for (const side of [-1, 1]) {
    for (let a = -width / 2 + 0.006; a < width / 2; a += every) {
      const base = a + (random() - 0.5) * 0.004;
      const long = 0.058 + 0.026 * random();
      const lean = (random() - 0.5) * 0.034;
      const strands = fine ? 4 : 2;
      tone.set('#d8d0bd').multiplyScalar(0.8 + 0.25 * random());
      for (let s = 0; s < strands; s++) {
        const [fan, curl] = [((s + 0.5) / strands - 0.5) * 0.017 + (random() - 0.5) * 0.008, (random() - 0.5) * 0.014];
        const half = fine ? 0.00095 : 0.0019;
        const steps = fine ? 4 : 2;
        let before: readonly (readonly number[])[] | null = null;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          // Tot de knoop zitten de draden tegen elkaar aan.
          const open = smoothstep(t, 0.16, 1);
          const at = base + lean * t * t + fan * open + curl * Math.sin(t * 2.6) * open;
          const b = side * (depth / 2 - 0.004 + long * t);
          const y = lerp(heightAt(base, (side * depth) / 2), 0.0115 + 0.005 * random(), smoothstep(t, 0, 0.4)) + 0.0012;
          const now = [-half, half].map((offset) => lay(at + offset, b, y));
          if (before) {
            const [p, q, r, u] = side > 0 ? [before[0]!, now[0]!, before[1]!, now[1]!] : [before[1]!, now[1]!, before[0]!, now[0]!];
            threads.push(...p, ...q, ...r, ...r, ...q, ...u);
            for (let c = 0; c < 6; c++) turns.push(0, 1, 0);
            const shade = 0.72 + 0.28 * Math.min(1, t * 2);
            for (let c = 0; c < 6; c++) tones.push(tone.r * shade, tone.g * shade, tone.b * shade);
          }
          before = now;
        }
      }
    }
  }
  const fringe = new THREE.BufferGeometry();
  fringe.setAttribute('position', new THREE.Float32BufferAttribute(threads, 3));
  fringe.setAttribute('normal', new THREE.Float32BufferAttribute(turns, 3));
  fringe.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  const tassels = new THREE.Mesh(fringe, plain('#ffffff', 0.95, 0, { vertexColors: true, side: THREE.DoubleSide }));
  tassels.name = 'franje';
  tassels.receiveShadow = true;
  root.add(tassels);

  // Een zoom van een centimeter: daar is het doek dubbel, dus dikker en donkerder langs de naad.
  const seam = [-1, 1].flatMap((side) => {
    const strip: number[] = [];
    const steps = fine ? 150 : 50;
    for (let i = 0; i < steps; i++) {
      const [a0, a1] = [(i / steps - 0.5) * width, ((i + 1) / steps - 0.5) * width];
      const corner = (a: number, inward: number) => lay(a, side * (depth / 2 - inward), heightAt(a, side * (depth / 2 - inward)) + 0.0014);
      const [p, q, r, u] = side > 0 ? [corner(a0, 0.0115), corner(a0, 0.0095), corner(a1, 0.0115), corner(a1, 0.0095)] : [corner(a0, 0.0095), corner(a0, 0.0115), corner(a1, 0.0095), corner(a1, 0.0115)];
      strip.push(...p, ...q, ...r, ...r, ...q, ...u);
    }
    return strip;
  });
  const stitches = new THREE.BufferGeometry();
  stitches.setAttribute('position', new THREE.Float32BufferAttribute(seam, 3));
  stitches.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: seam.length / 3 }, () => [0, 1, 0]).flat(), 3));
  shaded(stitches, () => tone.set('#5f6f86'));
  const line = new THREE.Mesh(stitches, tassels.material);
  line.name = 'zoom';
  line.receiveShadow = true;
  root.add(line);
  return root;
}
