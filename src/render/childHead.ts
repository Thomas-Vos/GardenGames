import * as THREE from 'three';
import { Clay, apart, mix, smooth, toLine, type Cast, type Point } from './animals/clay';
import { eyeMaterial, eyeShape } from './animals/eyes';
import { HAIR_SHINE, skinMaterial } from './animals/fur';
import { Pelt, type Look, type Spot } from './animals/pelt';
import { finish } from './surface';
import { seededRandom } from './textures';

/** Alles hier is gezien vanuit de nek, met het gezicht naar -z. Gewricht 0 is het hoofd zelf. */
export const JAW = 1;
export const LIDS = 2;
/** Even hoog als de mond, dan gaat de onderlip recht omhoog en niet naar voren. */
export const HINGE: Point = [0, 0.066, -0.004];
export const EYE = { at: [0.0305, 0.119, -0.0645] as Point, radius: 0.0148 };
/** Zoveel draait de kaak om de mond dicht te doen: hij is met een open mond geboetseerd. */
export const SHUT = 0.15;
/** Zoveel draait het bovenste ooglid om het oog dicht te doen. */
export const BLINK = 0.78;

const SKULL: Point = [0, 0.158, 0.012];
const EAR: Point = [0.0785, 0.119, 0.012];
const UPPER_LIP: readonly Point[] = [[0, 0.0776, -0.0895], [0.0075, 0.0786, -0.0882], [0.0205, 0.0808, -0.0795]];
const LOWER_LIP: readonly Point[] = [[0, 0.061, -0.0865], [0.01, 0.0641, -0.0845], [0.0195, 0.0775, -0.0795]];
/** Halve breedte van de mond, en hoe hoog het midden en de hoeken liggen: hij lacht een beetje. */
const MOUTH = { half: 0.0202, middle: 0.072, corner: 0.0806 };

/** Alleen het schedeldak en de vorm van het gezicht, zonder iets dat uitsteekt. Hier ligt het haar overheen. */
const skull = () => new Clay()
  .ball(0, SKULL, [0.079, 0.083, 0.093])
  .ball(0, [0, 0.172, -0.04], [0.06, 0.05, 0.046], { blend: 0.03 })
  .ball(0, [0, 0.098, -0.024], [0.066, 0.06, 0.06], { blend: 0.04 });

function face(): Clay {
  const clay = skull()
    .limb(0, [0, -0.03, 0.008], [0, 0.05, 0.006], 0.032, 0.033, { blend: 0.026 })
    .ball(0, [0, 0.062, -0.034], [0.047, 0.031, 0.044], { blend: 0.03 })
    // Bolle wangen, en een klein kinnetje.
    .ball(0, [0.037, 0.085, -0.05], [0.028, 0.027, 0.027], { twin: 0, blend: 0.03 })
    .ball(0, [0, 0.047, -0.0665], [0.0195, 0.0155, 0.018], { blend: 0.022 })
    .limb(0, [0, 0.126, -0.082], [0, 0.105, -0.0935], 0.0046, 0.0062, { blend: 0.018 })
    .ball(0, [0, 0.0992, -0.0985], [0.0074, 0.0068, 0.0082], { blend: 0.009 })
    .ball(0, [0.0072, 0.0965, -0.091], [0.0046, 0.0044, 0.0062], { twin: 0, blend: 0.005 })
    // Oogleden liggen als een dunne schil om de oogbol.
    .ball(0, EYE.at, EYE.radius + 0.0021, { twin: 0, blend: 0.012 });
  for (const [line, thick] of [[UPPER_LIP, 0.0036], [LOWER_LIP, 0.0042]] as const) for (let i = 1; i < line.length; i++) {
    const at = (j: number) => thick * (1 - (j / (line.length - 1)) * 0.45);
    clay.limb(0, line[i - 1]!, line[i]!, at(i - 1), at(i), { twin: 0, blend: 0.007 });
  }
  return clay
    .ball(0, EAR, [0.0068, 0.0195, 0.0128], { twin: 0, blend: 0.007, turn: [0.18, -0.42, 0.12] })
    .ball(0, [0.0765, 0.1015, 0.005], [0.005, 0.0065, 0.006], { twin: 0, blend: 0.005 })
    .ball(0, [0.0868, 0.1195, 0.0055], [0.0058, 0.0125, 0.0075], { twin: 0, blend: 0.004, cut: true, turn: [0.18, -0.42, 0.12] })
    // Vouw boven het oog, dan de opening zelf, iets schuin omhoog naar buiten.
    .limb(0, [0.022, 0.136, -0.0815], [0.039, 0.1358, -0.077], 0.0005, 0.0005, { twin: 0, blend: 0.004, cut: true })
    .ball(0, [0.0312, 0.119, -0.083], [0.0142, 0.0088, 0.0165], { twin: 0, blend: 0.0022, cut: true, turn: [0, 0, 0.07] })
    .ball(0, [0.0043, 0.0912, -0.0935], [0.0019, 0.0021, 0.0034], { twin: 0, blend: 0.002, cut: true })
    .limb(0, [0, 0.09, -0.0985], [0, 0.084, -0.0955], 0.0008, 0.0012, { blend: 0.004, cut: true })
    // Een lachende mond: van boven bijna recht, van onder bol.
    .limb(0, [0, MOUTH.middle, -0.088], [MOUTH.half, MOUTH.corner, -0.0805], 0.0022, 0.0009, { twin: 0, blend: 0.0025, cut: true })
    .ball(0, [0.0055, 0.0708, -0.079], [0.0108, 0.006, 0.026], { twin: 0, blend: 0.004, cut: true, turn: [0, 0, 0.39] });
}

/** De boven- en onderkant van de open mond, van het midden naar de mondhoek. Nagemeten aan de klei zelf. */
type Opening = readonly { top: number; low: number }[];
const SAMPLES = 24;
function measureMouth(clay: Clay): Opening {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const t = i / SAMPLES;
    const middle = mix(MOUTH.middle, MOUTH.corner, t);
    const edge = (step: number) => {
      let y = middle;
      while (clay.distance(t * MOUTH.half, y, -0.0815) > 0 && Math.abs(y - middle) < 0.02) y += step;
      return y;
    };
    return { top: edge(0.0001), low: edge(-0.0001) };
  });
}
function mouthAt(opening: Opening, aside: number): { top: number; low: number } {
  const at = Math.min(SAMPLES - 0.001, (aside / MOUTH.half) * SAMPLES);
  const [one, two] = [opening[Math.floor(at)]!, opening[Math.floor(at) + 1]!];
  return { top: mix(one.top, two.top, at % 1), low: mix(one.low, two.low, at % 1) };
}

/** Hoeveel een plek met de kaak meegaat: precies zoveel dat de onderlip overal tegen de bovenlip komt. */
function jaw(opening: Opening, { x, y, z }: Pick<Spot, 'x' | 'y' | 'z'>): number {
  const { top, low } = mouthAt(opening, Math.abs(x));
  const gap = (top - low) * smooth(MOUTH.half + 0.004, MOUTH.half, Math.abs(x));
  // Vlak onder de lip gaat het vel precies mee; lager wordt dat over de hele kin uitgesmeerd.
  const spread = (opening[0]!.top - opening[0]!.low) * smooth(0.042, 0, Math.abs(x));
  const under = smooth(low, low - 0.011, y);
  const travel = mix(Math.max(0, Math.min(gap, top - y)), spread, under) * mix(1, 0.3, smooth(low - 0.004, low - 0.026, y));
  return Math.min(1, travel / (SHUT * Math.max(0.02, HINGE[2] - z))) * smooth(-0.012, -0.05, z);
}

/** Hoeveel een plek met het bovenste ooglid meegaat. */
function lid({ x, y, z }: Pick<Spot, 'x' | 'y' | 'z'>): number {
  const aside = Math.abs(x);
  const [ex, ey, ez] = EYE.at;
  if (apart(aside, y, z, EYE.at) > EYE.radius + 0.0065 || z > ez) return 0;
  const up = Math.atan2(y - ey, ez - z);
  return smooth(0.02, 0.14, up) * smooth(1.12, 0.62, up) * smooth(0.0145, 0.0085, Math.abs(aside - ex));
}

const C = {
  skin: new THREE.Color('#e9b599'), blush: new THREE.Color('#de8672'), lip: new THREE.Color('#bf6560'), rim: new THREE.Color('#c88f7c'),
  inside: new THREE.Color('#4a1614'), tooth: new THREE.Color('#f6eae2'), tongue: new THREE.Color('#b25a56'), scalp: new THREE.Color('#5a3d26'), lash: new THREE.Color('#3a2a1e'),
};

/** Hoe hoog de haargrens ligt: `around` 0 is het voorhoofd, 1.57 het oor en 3.14 de nek. */
const HAIRLINE: readonly (readonly [around: number, y: number])[] = [[0, 0.196], [0.55, 0.194], [0.95, 0.172], [1.2, 0.142], [1.62, 0.146], [1.95, 0.118], [2.3, 0.08], [3.2, 0.066]];
function hairline(x: number, z: number): number {
  const around = Math.atan2(Math.abs(x), SKULL[2] - z);
  const next = Math.max(1, HAIRLINE.findIndex(([a]) => a >= around));
  const [[a, low], [b, high]] = [HAIRLINE[next - 1]!, HAIRLINE[next]!];
  return mix(low, high, (around - a) / (b - a));
}

const paintFace = (opening: Opening) => (spot: Spot): Look => {
  const { x, y, z } = spot;
  const aside = Math.abs(x);
  const color = C.skin.clone();
  const toEar = apart(aside, y, z, EAR);
  const ear = smooth(0.026, 0.014, toEar) * smooth(0.074, 0.079, aside);
  const cheek = smooth(0.034, 0.008, apart(aside, y, z, [0.043, 0.087, -0.07]));
  const nose = smooth(0.017, 0.006, apart(aside, y, z, [0, 0.0975, -0.103]));
  const chin = smooth(0.02, 0.006, apart(aside, y, z, [0, 0.047, -0.084]));
  color.lerp(C.blush, Math.min(0.75, cheek * 0.42 + nose * 0.34 + chin * 0.16 + ear * 0.45));
  const lids = smooth(EYE.radius + 0.0062, EYE.radius + 0.002, apart(aside, y, z, EYE.at));
  color.lerp(C.rim, lids * 0.5);
  const toLip = Math.min(toLine(aside, y, z, UPPER_LIP).far - 0.0036, toLine(aside, y, z, LOWER_LIP).far - 0.004);
  const lip = smooth(0.0042, 0.0012, toLip) * smooth(0.0235, 0.018, aside);
  color.lerp(C.lip, lip * 0.7);
  // Binnen in de mond is het donker.
  const { top, low } = mouthAt(opening, aside);
  const deep = aside < MOUTH.half ? smooth(low - 0.0009, low + 0.0005, y) * smooth(top + 0.0006, top - 0.0006, y) : 0;
  color.lerp(C.inside, deep);
  const scalp = smooth(-0.019, -0.008, y - hairline(x, z)) * (1 - ear);
  color.lerp(C.scalp, scalp);
  // De hoofdhuid telt als vacht: die glimt niet tussen de haren door.
  return { color, thin: ear * 0.75, wet: Math.max(lip * 0.45, deep * 0.6) * (1 - scalp), fur: scalp * 0.004 };
};

/** Een rij wimpers langs het bovenste ooglid. */
function addLashes(pelt: Pelt, clay: Clay): void {
  const look: Look = { color: C.lash };
  for (const side of [-1, 1]) for (let i = 0; i < 17; i++) {
    const t = i / 16;
    const angle = mix(2.75, 0.42, t);
    const edge: Point = [side * (0.0312 + Math.cos(angle) * 0.014), 0.1196 + Math.sin(angle) * 0.0086, -0.12];
    const [x, y, z] = clay.land(edge, [0, 0, 1]);
    const out = (t - 0.35) * 0.003;
    const long = mix(0.0022, 0.0038, Math.sin(t * Math.PI * 0.8));
    const w = lid({ x, y, z });
    pelt.spike('skin', [[x, y, z + 0.0008], [x + side * out * 0.5, y + long * 0.12, z - long * 0.62], [x + side * out, y + long * 0.55, z - long]], 0.00034, look, [0, LIDS], [1 - w, w]);
  }
}

/** Het gezicht met de mond, de tanden en de wimpers. */
function headShape(): THREE.BufferGeometry {
  const clay = face();
  const pelt = new Pelt();
  const opening = measureMouth(clay);
  const add = (cast: Cast, look: (spot: Spot) => Look = paintFace(opening)) => {
    // Kaak en oogleden hebben een precieze grens, dus die gewichten rekenen we zelf uit.
    for (let i = 0; i * 3 < cast.positions.length; i++) {
      const spot = { x: cast.positions[i * 3]!, y: cast.positions[i * 3 + 1]!, z: cast.positions[i * 3 + 2]! };
      const [down, shut] = [jaw(opening, spot), lid(spot)];
      cast.bones.splice(i * 4, 4, 0, JAW, LIDS, 0);
      cast.weights.splice(i * 4, 4, 1 - down - shut, down, shut, 0);
    }
    pelt.cast('skin', cast, look);
  };
  /** Rond de ogen, maar niet wat achter de oogbol zit. */
  const eyes = (x: number, y: number, z: number) => {
    const far = apart(Math.abs(x), y, z, EYE.at);
    return Math.min(EYE.radius + 0.0072 - far, far - EYE.radius + 0.0045);
  };
  const mouth = (x: number, y: number, z: number) => Math.max(0.0255 - apart(x, y, z, [0, 0.0715, -0.081]), 0.0145 - apart(x, y, z, [0, 0.0965, -0.094]));
  const fine = (x: number, y: number, z: number) => Math.max(eyes(x, y, z), mouth(x, y, z));
  const ears = (x: number, y: number, z: number) => Math.min(0.024 - apart(Math.abs(x), y, z, EAR), Math.abs(x) - 0.066);
  const front = (y: number, z: number) => Math.min(-0.028 - z, 0.186 - y, y - 0.02);
  add(clay.cast({ cell: 0.0022, within: fine, box: [[-0.056, 0.045, -0.12], [0.056, 0.145, -0.04]] }, 0.01));
  add(clay.cast({ cell: 0.0042, within: ears, box: [[-0.1, 0.09, -0.02], [0.1, 0.15, 0.045]] }, 0.01));
  add(clay.cast({ cell: 0.0052, within: (x, y, z) => Math.min(front(y, z), -fine(x, y, z), -ears(x, y, z)) }, 0.01));
  add(clay.cast({ cell: 0.0125, within: (x, y, z) => Math.min(-front(y, z), -ears(x, y, z)) }, 0.01));
  // Bovenste tanden en een tong. Van opzij zie je ze net achter de lippen.
  const teeth = new Clay().ball(0, [0, 0.0785, -0.0735], [0.0125, 0.0042, 0.0095]);
  const tongue = new Clay().ball(0, [0, 0.0612, -0.0665], [0.0105, 0.0045, 0.0145]);
  add(teeth.cast({ cell: 0.0034 }, 0.01), () => ({ color: C.tooth, wet: 0.7 }));
  add(tongue.cast({ cell: 0.0042 }, 0.01), () => ({ color: C.tongue, wet: 0.6 }));
  addLashes(pelt, clay);
  return pelt.shape();
}

/** Een lok: een smal lint dat over het hoofd ligt en bij de punt uit elkaar valt. */
interface Lock {
  root: THREE.Vector3;
  /** Hierheen kamt het. */
  toward: THREE.Vector3;
  length: number;
  width: number;
  /** Zo hoog boven de huid ligt de lok. */
  rise: number;
  /** Welk deel van die hoogte hij al bij de wortel heeft. */
  start: number;
}

const TOP = new THREE.Vector3(0.012, 0.241, 0.04);

/** Haar met de kruin een beetje scheef, en van voren opzij gekamd. */
function hairShape(): THREE.BufferGeometry {
  const clay = skull();
  const random = seededRandom(41);
  const data = { position: [] as number[], normal: [] as number[], uv: [] as number[], strand: [] as number[], tone: [] as number[] };
  const index: number[] = [];
  const normalAt = (p: THREE.Vector3) => new THREE.Vector3(...clay.normal(p.x, p.y, p.z, 0.006));

  const add = ({ root, toward, length, width, rise, start: early }: Lock, steps: number) => {
    const start = data.position.length / 3;
    const place = root.clone().addScaledVector(normalAt(root), rise * early);
    const tone = [random(), random()];
    const out = normalAt(place);
    const along = toward.clone().addScaledVector(out, 0.55).normalize();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      out.copy(normalAt(place));
      const side = along.clone().cross(out).normalize();
      const half = (width / 2) * (0.7 + 0.9 * t - 1.25 * t * t);
      for (const edge of [-1, 1]) {
        data.position.push(...place.clone().addScaledVector(side, edge * half).addScaledVector(out, -Math.abs(half) * 0.12).toArray());
        data.normal.push(...out.clone().addScaledVector(side, edge * 0.45).normalize().toArray());
        data.uv.push((edge + 1) / 2, t);
        data.strand.push(...along.toArray());
        data.tone.push(...tone);
      }
      if (i === steps) break;
      const row = start + i * 2;
      index.push(row, row + 1, row + 3, row, row + 3, row + 2);
      // Een stap verder: langs de huid, en steeds meer naar beneden.
      place.addScaledVector(along, length / steps);
      const next = normalAt(place);
      const height = clay.distance(place.x, place.y, place.z);
      place.addScaledVector(next, rise * Math.max(early, smooth(-0.05, 0.4, t)) * (1 - 0.55 * smooth(0.55, 1, t)) - height);
      along.addScaledVector(next, -along.dot(next)).normalize().add(new THREE.Vector3(0, -0.22, 0)).normalize();
    }
  };

  const COUNT = 1800;
  for (let i = 0; i < COUNT; i++) {
    // Gelijk verdeeld over een bol, van onder naar boven. Zo liggen de lokken van de kruin over de andere heen.
    const y = ((i + 0.5) / COUNT) * 2 - 1;
    const angle = i * 2.39996 + (random() - 0.5) * 0.5;
    const flat = Math.sqrt(1 - y * y);
    const toward = new THREE.Vector3(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
    const from = new THREE.Vector3(...SKULL).addScaledVector(toward, 0.16);
    const root = new THREE.Vector3(...clay.land([from.x, from.y, from.z], [-toward.x, -toward.y, -toward.z]));
    if (root.y < hairline(root.x, root.z) + (random() - 0.7) * 0.01) continue;
    const out = normalAt(root);
    const comb = root.clone().sub(TOP);
    comb.addScaledVector(out, -comb.dot(out)).normalize();
    // Rond de kruin draait het haar in een kringetje, zodat daar geen kale plek zit.
    const whorl = smooth(0.05, 0.012, root.distanceTo(TOP));
    comb.add(out.clone().cross(comb).multiplyScalar(0.35 + 2.5 * whorl));
    const fringe = smooth(0.01, -0.05, root.z) * smooth(0.16, 0.19, root.y);
    comb.x += fringe * 0.85;
    comb.add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.45));
    comb.addScaledVector(out, -comb.dot(out)).normalize();
    const high = smooth(0.12, 0.22, root.y);
    const layer = random();
    add({ root, toward: comb, length: mix(0.03, mix(0.062, 0.05, fringe), high) * (0.8 + random() * 0.4), width: mix(0.006, 0.0095, random()) * mix(0.9, 1.25, high), rise: mix(0.0015, mix(0.006, 0.0125, high), layer), start: whorl * 0.7 }, 3);
  }

  // Wenkbrauwen van korte haartjes, van de neus naar buiten.
  const brow = face();
  for (const side of [-1, 1]) for (let i = 0; i < 60; i++) {
    const t = random();
    const [x, y] = [mix(0.0145, 0.0455, t), 0.1405 + Math.sin(t * Math.PI * 0.8) * 0.0042 + (random() - 0.5) * 0.0038 * (1 - t * 0.6)];
    const root = new THREE.Vector3(...brow.land([side * x, y, -0.14], [0, 0, 1]));
    const start = data.position.length / 3;
    const out = new THREE.Vector3(...brow.normal(root.x, root.y, root.z, 0.003));
    const along = new THREE.Vector3(side, mix(0.55, -0.35, t) + (random() - 0.5) * 0.3, 0);
    along.addScaledVector(out, -along.dot(out)).normalize();
    const across = along.clone().cross(out);
    for (const [step, half] of [[0, 0.0004], [0.5, 0.0005], [1, 0.0001]] as const) for (const edge of [-1, 1]) {
      data.position.push(...root.clone().addScaledVector(along, step * 0.0072).addScaledVector(out, 0.0004 + step * 0.0006 - step * step * 0.0008).addScaledVector(across, edge * half).toArray());
      data.normal.push(...out.toArray());
      data.uv.push(0.5, 0.35);
      data.strand.push(...along.toArray());
      data.tone.push(0.8 + random() * 0.6, 0);
    }
    for (const row of [start, start + 2]) index.push(row, row + 1, row + 3, row, row + 3, row + 2);
  }
  const shape = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(data)) shape.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' || name === 'tone' ? 2 : 3));
  return shape.setIndex(index);
}

/** Linten waar de shader losse haren op tekent. */
const hairMaterial = () => finish(new THREE.MeshStandardMaterial({
  color: '#6a4a30',
  roughness: 0.8,
  side: THREE.DoubleSide,
  // Net als bij een vacht: een half haar vult een deel van de beeldpunten, en het beeld zelf blijft dicht.
  alphaToCoverage: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.ZeroFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneFactor,
}), {
  patches: 0,
  key: 'haar',
  extend: (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 strand;
        attribute vec2 tone;
        varying vec3 vStrand;
        varying vec2 vTone;
        varying vec2 vLock;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrand = normalMatrix * strand; vTone = tone; vLock = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vStrand;
        varying vec2 vTone;
        varying vec2 vLock;
        ${HAIR_SHINE}`)
      .replace('#include <color_fragment>', `
        // Haren naast elkaar, een paar tegelijk iets korter dan de rest.
        float across = vLock.x + ( placeNoise( vec3( vLock.y * 2.5, vTone * 60.0 ) ) - 0.5 ) * 0.16;
        float hair = placeNoise( vec3( across * 17.0, vLock.y * 0.9, vTone.x * 90.0 ) );
        float bunch = placeNoise( vec3( across * 5.5, vLock.y * 0.5, vTone.y * 90.0 + 7.0 ) );
        float edge = 1.0 - abs( vLock.x - 0.5 ) * 2.0;
        float left = edge * 1.3 + hair * 1.3 + bunch * 0.9 - 0.5 - smoothstep( 0.2, 1.05, vLock.y ) * 2.5 - smoothstep( 0.14, 0.0, vLock.y ) * 1.6;
        float dense = clamp( left / max( fwidth( left ), 0.05 ) + 0.5, 0.0, 1.0 );
        if ( dense < 0.05 ) discard;
        #include <color_fragment>
        diffuseColor.a = dense;
        // De ene lok is lichter dan de andere, en de punten zijn door de zon gebleekt.
        diffuseColor.rgb *= ( 0.5 + 0.75 * hair ) * ( 0.75 + 0.5 * vTone.x ) * mix( 0.62, 1.0, smoothstep( 0.0, 0.5, vLock.y ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.7, 1.55, 1.35 ), smoothstep( 0.55, 1.0, vTone.y ) * smoothstep( 0.1, 0.8, vLock.y ) * 0.6 );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Een lint heeft geen achterkant: het haar volgt overal de ronding van het hoofd.
        normal = normalize( vNormal );
        vec3 strandAt = normalize( vStrand + ( vec3( hair, bunch, fract( hair * 7.0 ) ) - 0.5 ) * 0.22 );`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #if NUM_DIR_LIGHTS > 0
          vec3 toSun = directionalLights[ 0 ].direction;
          float facing = saturate( dot( normal, toSun ) * 0.8 + 0.2 );
          reflectedLight.directSpecular = directLight.color * facing * hair * vec3( 0.55, 0.42, 0.3 ) * hairShine( strandAt, normal, toSun, geometryViewDir, diffuseColor.rgb * 3.0 );
        #endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float open = mix( 0.45, 1.0, smoothstep( 0.0, 0.5, vLock.y ) );
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.indirectSpecular *= open * 0.15;`);
  },
});

/** Een mollig handje dat omlaag hangt, met de pols op nul en de duim naar voren. */
function handShape(): THREE.BufferGeometry {
  const clay = new Clay()
    .limb(0, [0, 0.02, 0.002], [0, -0.012, 0], 0.0175, 0.0165)
    .ball(0, [0, -0.034, -0.001], [0.0115, 0.0235, 0.0215], { blend: 0.012 })
    .limb(0, [0.001, -0.022, -0.014], [-0.003, -0.041, -0.03], 0.0085, 0.0066, { blend: 0.008 })
    .limb(0, [-0.003, -0.041, -0.03], [-0.005, -0.053, -0.0345], 0.0066, 0.0054, { blend: 0.003 });
  const fingers = [[-0.0155, 0.0275, -0.0225], [-0.0052, 0.031, -0.008], [0.0058, 0.029, 0.0075], [0.0152, 0.0225, 0.0205]] as const;
  for (const [z, long, tip] of fingers) {
    const knuckle: Point = [0.001, -0.049 + Math.abs(z) * 0.22, z];
    const middle: Point = [0.0005, knuckle[1] - long * 0.55, mix(z, tip, 0.55)];
    clay
      .limb(0, knuckle, middle, 0.0066, 0.0061, { blend: 0.0035 })
      .limb(0, middle, [-0.0045, knuckle[1] - long, tip], 0.0061, 0.0051, { blend: 0.002 });
  }
  const pelt = new Pelt();
  pelt.cast('skin', clay.cast({ cell: 0.0046 }, 0.01), ({ x, y }) => ({
    color: C.skin.clone().lerp(C.blush, Math.max(smooth(-0.06, -0.078, y) * 0.5, smooth(0.006, 0.012, x) * smooth(-0.03, -0.045, y) * 0.3)),
    thin: smooth(-0.05, -0.07, y) * 0.4,
  }));
  return pelt.shape();
}

/** Het hoofd en een hand, met alles wat erop zit. */
export function childSkin() {
  const { at, radius } = EYE;
  return {
    skin: skinMaterial({ soft: 0.5 }),
    head: headShape(),
    hand: handShape(),
    // Dieren zijn klein, dus het kindje kijkt een beetje omlaag.
    eyes: { shape: eyeShape(at, radius, [0.03, -0.14, -1], 0.75), material: eyeMaterial('child') },
    hair: { shape: hairShape(), material: hairMaterial() },
  };
}
