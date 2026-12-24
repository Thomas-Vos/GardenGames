import * as THREE from 'three';
import { order } from '../baker';
import { quality } from '../quality';
import { recipes } from '../surfaces';
import { AnimalModel, hopPhase, type Motion } from './animal';
import { Clay, apart, mix, smooth, type Point } from './clay';
import { eyeMaterial, eyeShape, type EyeKind } from './eyes';
import { furMaterial, skinMaterial, thinCoat, type Coat } from './fur';
import { Pelt, dress, skeletonOf, type Layer, type Look, type Spot } from './pelt';
import { Gradual, type Steps } from './steps';

const HIP = { x: 0.078, y: 0.1, z: 0.11 };
const SHOULDER = { x: 0.042, y: 0.12, z: -0.1 };
/** De hiel. Vanaf hier ligt de voet plat op de grond. */
const HEEL = { x: 0.084, y: 0.026, z: 0.128 };
/** Zoveel van het opzij kijken doet een konijn met zijn lijf. */
const TWIST = 0.15;
const NECK = { y: 0.18, z: -0.125 };
/** Hier zit een oor aan de kop vast: aan de binnenkant bij een hangoor. */
const EAR = { x: 0.024, y: 0.06, z: 0.008 };
const LOP_EAR = { x: 0.034, y: 0.066, z: 0.004 };
/** Het rechteroog, gezien vanuit de kop. */
const EYE = { at: [0.0365, 0.034, -0.042] as Point, radius: 0.0122, gaze: [0.9, 0.12, -0.32] as Point };
const NOSE: Point = [0, 0.012, -0.1085];

const BONES = ['body', 'head', 'earL', 'earR', 'hindL', 'hindR', 'frontL', 'frontR', 'footL', 'footR'] as const;
const bone = (name: (typeof BONES)[number]) => BONES.indexOf(name);

/** De kleuren van één ras. Alle namen gaan over waar het haar zit. */
interface Breed extends Coat {
  back: string;
  flank: string;
  belly: string;
  nape: string;
  face: string;
  muzzle: string;
  /** De lichte ring om het oog. */
  ring: string;
  ear: string;
  /** Het randje van een oor. */
  brim: string;
  feet: string;
  tail: string;
  nose: string;
  lid: string;
  whisker: string;
  eye: EyeKind;
  lop?: boolean;
  /** Een zwart lijf met een witte voorkant en een bles. */
  banded?: boolean;
}

const BREEDS = {
  brown: {
    back: '#87705a', flank: '#a08a6f', belly: '#e6dfd2', nape: '#a0744d', face: '#947c62', muzzle: '#b3a083', ring: '#cdbb9d', ear: '#8d7560', brim: '#6a5341', feet: '#b19a7a', tail: '#f0ebe3',
    nose: '#a9736a', lid: '#2c1c14', whisker: '#e8e2d6', eye: 'dark', deep: '#857d78', ticking: 0.6,
  },
  white: {
    back: '#dedad1', flank: '#e0dcd4', belly: '#e4e1da', nape: '#dedad1', face: '#dfdbd3', muzzle: '#e1ddd6', ring: '#dfd3c9', ear: '#ded8cf', brim: '#dfd6cc', feet: '#dedacf', tail: '#e6e3dc',
    nose: '#dc9f98', lid: '#c9a096', whisker: '#f4f1ea', eye: 'pink', deep: '#cfc3b6',
  },
  dutch: {
    back: '#231f1d', flank: '#2a2522', belly: '#3a3430', nape: '#241f1d', face: '#231f1d', muzzle: '#e1ddd4', ring: '#231f1d', ear: '#211d1c', brim: '#191615', feet: '#e1ddd4', tail: '#2a2623',
    nose: '#cf958d', lid: '#15100e', whisker: '#efece4', eye: 'dark', deep: '#a59c94', second: '#e1ddd4', banded: true,
  },
  lop: {
    back: '#7f7b7a', flank: '#918d8b', belly: '#cbc7c1', nape: '#7b7776', face: '#83807e', muzzle: '#a39e99', ring: '#b5b0aa', ear: '#757170', brim: '#625e5c', feet: '#a19c97', tail: '#d5d1cb',
    nose: '#8d6a68', lid: '#221b1a', whisker: '#dcd9d3', eye: 'dark', deep: '#77716f', ticking: 0.25, lop: true,
  },
} satisfies Record<string, Breed>;

export type RabbitCoat = keyof typeof BREEDS;

/** Een plek op de kop, gezien vanuit de tuin in rust. */
const onHead = ([x, y, z]: Point): Point => [x, y + NECK.y, z + NECK.z];

/** Het lijf in klei. `fine` geeft ook oogleden en tenen, die alleen van dichtbij te zien zijn. */
function sculpt(fine: boolean): Clay {
  const [body, head, frontL, frontR, hindL, hindR, footL, footR] = (['body', 'head', 'frontL', 'frontR', 'hindL', 'hindR', 'footL', 'footR'] as const).map(bone) as [number, number, number, number, number, number, number, number];
  const clay = new Clay()
    // Bolle billen, een ronde rug en een diepe borst.
    .ball(body, [0, 0.146, 0.098], [0.084, 0.102, 0.098], { blend: 0.02 })
    .ball(body, [0, 0.158, 0.02], [0.076, 0.096, 0.115], { blend: 0.05 })
    .ball(body, [0, 0.139, -0.068], [0.06, 0.082, 0.086], { blend: 0.05 })
    .ball(body, [0, 0.098, 0.035], [0.07, 0.058, 0.115], { blend: 0.04 })
    .limb(body, [0, 0.15, -0.095], [0, 0.192, -0.128], 0.056, 0.045, { blend: 0.045 })
    .ball(body, [0, 0.168, 0.208], [0.021, 0.03, 0.026], { blend: 0.012, turn: [-0.35, 0, 0] })
    // Een dijbeen als een platte schijf tegen het lijf, met de knie naar voren.
    .ball(hindR, [0.066, 0.113, 0.094], [0.037, 0.074, 0.076], { twin: hindL, blend: 0.026, turn: [0.25, 0, 0.12] })
    .limb(hindR, [0.082, 0.085, 0.066], [0.088, 0.048, 0.048], 0.034, 0.025, { twin: hindL, blend: 0.03 })
    .limb(hindR, [0.088, 0.05, 0.06], [HEEL.x, 0.034, HEEL.z], 0.019, 0.0145, { twin: hindL, blend: 0.02 })
    .limb(footR, [HEEL.x, 0.021, HEEL.z + 0.004], [0.088, 0.0165, 0.026], 0.0142, 0.0138, { twin: footL, blend: 0.014, squash: [1, 0.86, 1] })
    // Schouders en rechte voorpoten.
    .ball(frontR, [0.044, 0.128, -0.082], [0.026, 0.052, 0.04], { twin: frontL, blend: 0.035, turn: [0.3, 0, 0] })
    .limb(frontR, [0.041, 0.105, -0.092], [0.04, 0.045, -0.101], 0.0205, 0.0122, { twin: frontL, blend: 0.026 })
    .limb(frontR, [0.04, 0.045, -0.101], [0.04, 0.017, -0.108], 0.0122, 0.0118, { twin: frontL, blend: 0.01 })
    .ball(frontR, [0.04, 0.0125, -0.119], [0.0145, 0.0115, 0.021], { twin: frontL, blend: 0.008 })
    // De kop: een ei met een lange neusrug, volle wangen en een zachte snuit.
    .ball(head, onHead([0, 0.028, -0.008]), [0.041, 0.046, 0.054], { blend: 0.035 })
    .limb(head, onHead([0, 0.04, -0.028]), onHead([0, 0.016, -0.083]), 0.0345, 0.0195, { blend: 0.022 })
    .ball(head, onHead([0.02, 0.006, -0.03]), [0.0235, 0.031, 0.038], { twin: head, blend: 0.024 })
    .ball(head, onHead([0, 0.003, -0.083]), [0.0215, 0.02, 0.0235], { blend: 0.014 })
    .ball(head, onHead([0.0088, 0.0015, -0.0965]), [0.0118, 0.0125, 0.0125], { twin: head, blend: 0.007 })
    .ball(head, onHead([0.0238, 0.059, 0.012]), [0.0165, 0.025, 0.0195], { twin: head, blend: 0.02, turn: [0.3, 0, -0.25] })
    .ball(head, onHead([0, -0.0145, -0.078]), [0.0125, 0.0085, 0.019], { blend: 0.01 });
  const toes = (paw: number, twin: number, x: number, y: number, z: number, size: number) => {
    for (const [side, ahead] of [[-0.0098, 0.004], [-0.0034, 0], [0.0034, 0.0005], [0.0098, 0.0055]] as const) {
      clay.limb(paw, [x + side * 0.75, y + 0.004, z + 0.02], [x + side * 1.2, y, z + ahead], size, size * 0.9, { twin, blend: 0.0024 });
    }
  };
  if (!fine) return clay;
  toes(footR, footL, 0.088, 0.0092, 0.002, 0.0066);
  toes(frontR, frontL, 0.04, 0.0085, -0.1345, 0.0058);
  const { at, radius, gaze } = EYE;
  const out = (far: number): Point => onHead([at[0] + gaze[0] * far, at[1] + gaze[1] * far, at[2] + gaze[2] * far]);
  const turn: Point = [0, Math.atan2(-gaze[2], gaze[0]), 0];
  return clay
    .ball(head, out(0.0004), radius + 0.0032, { twin: head, blend: 0.009 })
    .ball(head, out(radius), [0.0125, 0.0084, 0.0108], { twin: head, blend: 0.0022, cut: true, turn })
    .ball(head, onHead(NOSE), [0.0076, 0.0052, 0.0056], { blend: 0.0045 })
    // De neusgaten en de gespleten lip.
    .limb(head, onHead([0.0042, 0.0118, -0.1145]), onHead([0.0072, 0.0138, -0.109]), 0.0011, 0.0009, { twin: head, blend: 0.0012, cut: true })
    .limb(head, onHead([0, 0.0085, -0.1135]), onHead([0, -0.006, -0.108]), 0.0011, 0.0013, { blend: 0.002, cut: true })
    .limb(head, onHead([0.001, -0.0072, -0.1055]), onHead([0.0135, -0.0105, -0.09]), 0.0012, 0.0008, { twin: head, blend: 0.002, cut: true });
}

const eyeSpot = onHead(EYE.at);
const noseSpot = onHead(NOSE);
/** Boven nul op de kale, heel fijne plekken: de oogleden en de neus. */
const bare = (x: number, y: number, z: number) => Math.max(0.0172 - apart(Math.abs(x), y, z, eyeSpot), 0.0135 - apart(x, y, z, noseSpot));
/** Boven nul waar het haar kort is: de voorkant van de kop en de poten. */
const short = (x: number, y: number, z: number) => Math.max(
  Math.min(-0.139 - z, y - 0.12),
  Math.min(0.088 - y, -0.066 - z),
  Math.min(0.05 - y, Math.abs(x) - 0.058),
);

/** De netten zijn voor elk ras hetzelfde, alleen de kleur verschilt. */
const nearCasts = new Gradual(function* () {
  const clay = sculpt(true);
  return {
    long: yield* clay.castSteps({ cell: 0.0195, within: (x, y, z) => -Math.max(short(x, y, z), bare(x, y, z)) }, 0.013),
    short: yield* clay.castSteps({ cell: 0.008, within: (x, y, z) => Math.min(short(x, y, z), -bare(x, y, z)) }, 0.009),
    bare: yield* clay.castSteps({ cell: 0.0024, within: bare, box: [[-0.07, 0.165, -0.265], [0.07, 0.245, -0.135]] }, 0.009),
  };
});
const farCasts = new Gradual(function* () {
  const clay = sculpt(false);
  return {
    long: yield* clay.castSteps({ cell: 0.03, within: (x, y, z) => -short(x, y, z) }, 0.013),
    short: yield* clay.castSteps({ cell: 0.0192, within: short }, 0.009),
  };
});

/** Kleur, lengte en richting van het haar op één plek van het lijf. */
function coat(breed: Breed): (spot: Spot) => Look {
  const colors = Object.fromEntries((['back', 'flank', 'belly', 'nape', 'face', 'muzzle', 'ring', 'feet', 'tail', 'nose', 'lid'] as const).map((key) => [key, new THREE.Color(breed[key])])) as Record<'back' | 'flank' | 'belly' | 'nape' | 'face' | 'muzzle' | 'ring' | 'feet' | 'tail' | 'nose' | 'lid', THREE.Color>;
  const [frontL, frontR, footL, footR, hindL, hindR] = (['frontL', 'frontR', 'footL', 'footR', 'hindL', 'hindR'] as const).map(bone) as [number, number, number, number, number, number];
  return ({ x, y, z, normal, pull }) => {
    const side = Math.abs(x);
    const [hy, hz] = [y - NECK.y, z - NECK.z];
    const isHead = smooth(0.03, -0.01, hz) * smooth(0.12, 0.15, y);
    const front = pull(frontL) + pull(frontR);
    const foot = Math.max(pull(footL) + pull(footR), smooth(0.05, 0.03, y) * (pull(hindL) + pull(hindR)));
    const isTail = smooth(0.182, 0.2, z) * smooth(0.032, 0.024, side);

    const color = colors.back.clone().lerp(colors.flank, smooth(0.35, -0.25, normal[1]) * smooth(0.27, 0.12, y));
    color.lerp(colors.nape, smooth(0.075, 0.035, Math.hypot(side * 1.4, hz - 0.045)) * smooth(0.18, 0.21, y) * 0.85);
    color.lerp(colors.belly, smooth(-0.25, -0.75, normal[1]) * smooth(0.13, 0.08, y));
    color.lerp(colors.feet, Math.max(smooth(0.1, 0.03, y) * front, foot) * 0.9);
    const tailUnder = isTail * smooth(0.19, 0.172, y + z * 0.1);
    color.lerp(colors.tail, tailUnder);
    if (isHead > 0) {
      const face = colors.face.clone().lerp(colors.muzzle, Math.max(smooth(-0.07, -0.097, hz), smooth(-0.004, -0.02, hy)));
      face.lerp(colors.belly, smooth(-0.012, -0.026, hy) * 0.9);
      face.lerp(colors.ring, smooth(0.021, 0.014, apart(side, y, z, eyeSpot)) * 0.8);
      color.lerp(face, isHead);
    }

    // Lengte: kort op de snuit en de poten, lang op de wangen, de borst en de billen.
    const chest = smooth(-0.05, -0.1, z) * smooth(0.19, 0.13, y) * smooth(-0.3, -0.8, normal[2]);
    let fur = mix(0.0125, 0.0155, Math.max(chest, smooth(0.08, 0.16, z), smooth(0, -0.6, normal[1])));
    fur = mix(fur, 0.02, isTail);
    fur = mix(fur, 0.0042, smooth(0.095, 0.05, y) * front);
    fur = mix(fur, 0.0036, foot);
    const cheek = smooth(-0.075, 0.005, hz) * smooth(0.045, 0.01, hy);
    fur = mix(fur, mix(mix(0.0018, 0.0052, smooth(-0.098, -0.03, hz)), 0.0105, cheek), isHead);
    const toLid = apart(side, y, z, eyeSpot) - EYE.radius;
    const toNose = apart(x, y, z, noseSpot);
    if (isHead > 0.5) {
      fur *= smooth(0.0036, 0.0085, toLid) * smooth(0.0072, 0.0105, toNose);
      color.lerp(colors.lid, smooth(0.0052, 0.0038, toLid));
      color.lerp(colors.nose, smooth(0.0095, 0.0072, toNose));
      // De neusgaten en de mondspleet zijn donker van binnen.
      const nostril = Math.min(apart(side, y, z, onHead([0.0042, 0.0118, -0.1135])), apart(side, y, z, onHead([0.0066, 0.0134, -0.11])));
      const lip = Math.max(side - 0.0009, Math.abs(hy + 0.001) - 0.0085, hz + 0.1);
      color.multiplyScalar(mix(0.28, 1, smooth(0.0008, 0.0024, nostril)) * mix(0.55, 1, smooth(0, 0.0014, lip)));
    }

    // Het haar ligt van neus naar staart, op de poten naar beneden.
    let comb: Point = [0, -0.25, 0.78];
    if (isTail > 0.4) comb = [0, 0.2, 0.4];
    else if (chest > 0.3) comb = [0, -0.7, 0.25];
    else if (foot > 0.5) comb = [0, -0.15, -0.95];
    else if (front > 0.5 && y < 0.11) comb = [0, -1, 0.1];
    else if (isHead > 0.5) comb = [x * 9, mix(0.1, -0.55, smooth(0.02, -0.02, hy)), 0.95];

    let mark = -1;
    if (breed.banded) {
      const wave = Math.sin(y * 41 + side * 23) * 0.005 + Math.sin(side * 67) * 0.003;
      const collar = Math.min(Math.max(hz - 0.024 + (hy - 0.02) * 0.35, 0.14 - y), -0.004 - z + wave);
      const blaze = Math.max(mix(0.0045, 0.0235, smooth(0.01, -0.088, hz)) - side + wave * 0.4, -0.088 - hz, -0.008 - hy - side * 0.12);
      mark = Math.max(collar, isHead > 0.05 ? blaze : -1, 0.036 - y - Math.max(0, 0.05 - side), Math.min(front - 0.5, -0.02 - z));
      if (toLid < 0.0046 || toNose < 0.009) mark = -1;
    }
    return { color, fur, comb, mark };
  };
}

/** Een oor: een vel dat onderaan een koker is en naar boven opengaat. De buitenkant is behaard, van binnen is het bijna kaal. */
function* addEar(pelt: Pelt, breed: Breed, side: number, columns: number, rows: number): Steps<void> {
  const lop = breed.lop === true;
  const base = lop ? LOP_EAR : EAR;
  const from = new THREE.Vector3(...onHead([base.x, base.y, base.z]));
  // Middenlijn van de rug van het oor, van diep in de kop naar de punt.
  const path = new THREE.CatmullRomCurve3((lop
    ? [[-0.014, -0.034, 0.008], [-0.006, -0.0115, 0.008], [0.0115, -0.0015, 0.006], [0.0265, -0.011, 0.003], [0.036, -0.045, -0.002], [0.0395, -0.09, -0.007], [0.036, -0.134, -0.009]]
    : [[-0.007, -0.038, -0.002], [-0.0015, -0.004, 0.006], [0.006, 0.045, 0.017], [0.0125, 0.09, 0.03], [0.016, 0.128, 0.042], [0.017, 0.156, 0.052]]
  ).map(([x, y, z]) => new THREE.Vector3(x, y, z).add(from)));
  /** Halve breedte en hoe ver het oor dichtgevouwen is, van onder naar boven. Onderin is het een smalle koker, half in de kop. */
  const width = (v: number) => (lop
    ? mix(0.0125, 0.0295, smooth(0.15, 0.62, v)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.72) / 0.28) ** 2.4))
    : mix(0.0085, 0.0268, smooth(0.04, 0.5, v)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.56) / 0.44) ** 2.2)));
  const fold = (v: number) => (lop ? mix(2.6, 1.05, smooth(0.16, 0.62, v)) : mix(2.5, 1.12, smooth(0.05, 0.45, v))) - smooth(0.7, 1, v) * 0.12;
  const open = lop ? new THREE.Vector3(-0.98, -0.05, 0.05) : new THREE.Vector3(0.42, 0.05, -0.9);
  const place = (u: number, v: number, inner: boolean): Point => {
    const at = path.getPoint(Math.min(1, v));
    const along = path.getTangent(Math.min(1, v));
    const ahead = open.clone().addScaledVector(along, -open.dot(along)).normalize();
    const across = new THREE.Vector3().crossVectors(along, ahead).normalize();
    const reach = fold(v);
    const angle = (u * 2 - 1) * reach;
    const radius = width(v) / Math.sin(Math.min(reach, Math.PI / 2)) + 0.0004;
    const edge = Math.abs(u * 2 - 1);
    // De rand golft een klein beetje, en het vel wordt naar de rand toe dun.
    const thick = inner ? (lop ? 0.006 : 0.0021) * (1 - edge ** 3) * mix(1.4, 0.7, v) : 0;
    at.addScaledVector(across, Math.sin(angle) * (radius - thick)).addScaledVector(ahead, radius - Math.cos(angle) * (radius - thick));
    return [at.x * side, at.y, at.z];
  };
  const [color, brim, inner, face] = [breed.ear, breed.brim, '#cfa79b', breed.face].map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color];
  const [ear, head] = [bone(side < 0 ? 'earL' : 'earR'), bone('head')];
  const hang = (v: number) => {
    const share = smooth(0.12, 0.3, v);
    return { bones: [ear, head], weights: [share, 1 - share] };
  };
  const toTip = (v: number, lean: number): Point => {
    const { x, y, z } = path.getTangent(v).multiplyScalar(lean);
    return [x * side, y, z];
  };
  // Het vel is gespiegeld voor het linkeroor, dus dan moet u andersom lopen om de voorkant naar buiten te houden.
  const flip = (u: number, back: boolean) => (side > 0 === back ? 1 - u : u);
  pelt.sheet(lop ? 'long' : 'short', columns, rows, (u, v) => place(flip(u, true), v, false), (u, v) => {
    const edge = Math.abs(u * 2 - 1);
    const look: Look = { color: face.clone().lerp(color, smooth(0.2, 0.45, v)).lerp(brim, Math.max(smooth(0.72, 1, edge) * 0.35, smooth(0.82, 1, v) * 0.8)), thin: smooth(0.1, 0.3, v), fur: mix(0.007, lop ? 0.0068 : 0.0026, smooth(0.1, 0.4, v)), comb: toTip(v, 0.75) };
    return { look, ...hang(v) };
  });
  yield;
  pelt.sheet('short', columns, rows, (u, v) => place(flip(u, false), v, true), (u, v) => {
    const edge = Math.abs(u * 2 - 1);
    // Van binnen kaal en roze, met donshaar langs de rand en onderin.
    const down = Math.max(smooth(0.62, 1, edge), lop ? 0.5 : 0, smooth(0.38, 0.16, v) * 2.2, smooth(0.9, 1, v));
    const look: Look = { color: inner.clone().lerp(color, Math.max(smooth(0.8, 1, edge) * 0.7, lop ? smooth(0.5, 0.36, v) : smooth(0.34, 0.2, v))), thin: smooth(0.1, 0.3, v), fur: (lop ? 0.0045 : 0.0032) * down * (1 - smooth(0.97, 1, edge) * 0.4), comb: toTip(v, 0.8) };
    return { look, ...hang(v) };
  });
}

function addWhiskers(pelt: Pelt, breed: Breed): void {
  const look: Look = { color: new THREE.Color(breed.whisker) };
  const claw: Look = { color: new THREE.Color('#4a3a30') };
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const [row, column] = [Math.floor(i / 3), i % 3];
      const root = onHead([side * (0.0175 + column * 0.0012), 0.006 - row * 0.0048, -0.0995 + column * 0.0052]);
      const long = 0.036 + ((i * 7) % 5) * 0.005 + column * 0.005;
      const [up, back] = [0.32 - row * 0.3 + ((i * 3) % 4) * 0.05, -0.12 + column * 0.22];
      const point = (t: number): Point => [root[0] + side * long * t * 0.92, root[1] + long * (up * t - 0.34 * t * t), root[2] + long * (back * t + 0.3 * t * t)];
      pelt.spike('skin', [0, 0.2, 0.4, 0.6, 0.8, 1].map(point), 0.00034, look, [bone('head')], [1]);
    }
    for (const x of [-0.011, -0.0038, 0.0038, 0.011]) {
      const spread = x < -0.01 || x > 0.01 ? 0.0045 : 0;
      pelt.spike('skin', [[side * (0.088 + x), 0.0085, 0.001 + spread], [side * (0.088 + x), 0.0065, -0.006 + spread], [side * (0.088 + x), 0.002, -0.0095 + spread]], 0.0019, claw, [bone(side < 0 ? 'footL' : 'footR')], [1], 5);
      pelt.spike('skin', [[side * (0.04 + x * 0.95), 0.0075, -0.137 + spread], [side * (0.04 + x * 0.95), 0.0058, -0.1435 + spread], [side * (0.04 + x * 0.95), 0.0015, -0.1465 + spread]], 0.0017, claw, [bone(side < 0 ? 'frontL' : 'frontR')], [1], 5);
    }
  }
}

const VEINS = order('konijnenoor', recipes.konijnenoor);
/** Verder weg dan dit zie je losse haren toch niet. In meters. */
const FAR = 5;

function* wearFur(pelt: Pelt, layers: readonly string[], shells: number, coat: Coat): Steps<Layer> {
  return { shape: yield* pelt.shapeSteps(layers, shells), material: furMaterial(shells, coat) };
}

function* nearLayers(breed: Breed): Steps<Layer[]> {
  const casts = yield* nearCasts.wait();
  const [pelt, look] = [new Pelt(), coat(breed)];
  yield* pelt.castSteps('long', casts.long, look);
  yield* pelt.castSteps('short', casts.short, look);
  yield* pelt.castSteps('fine', casts.bare, look);
  for (const side of [-1, 1]) {
    yield* addEar(pelt, breed, side, 9, 12);
    yield;
  }
  addWhiskers(pelt, breed);
  yield;
  return [
    { shape: yield* pelt.shapeSteps(), material: skinMaterial(breed, VEINS.color) },
    yield* wearFur(pelt, ['long'], breed.lop ? 8 : 10, breed),
    yield* wearFur(pelt, ['short', 'fine'], 3, { ...breed, spacing: 0.0008 }),
  ];
}

function* farLayers(breed: Breed, shells: number): Steps<Layer[]> {
  const casts = yield* farCasts.wait();
  const [pelt, look] = [new Pelt(), coat(breed)];
  yield* pelt.castSteps('all', casts.long, look);
  yield* pelt.castSteps('all', casts.short, look);
  for (const side of [-1, 1]) {
    yield* addEar(pelt, breed, side, 4, 6);
    yield;
  }
  const thin = thinCoat(breed, 0.0016);
  return [{ shape: yield* pelt.shapeSteps(), material: skinMaterial(thin, VEINS.color) }, yield* wearFur(pelt, ['all', 'long', 'short'], shells, thin)];
}

function* createParts(breed: Breed) {
  // Op een zwak apparaat zie je de versie voor ver weg ook van dichtbij.
  const isOnly = quality().tier === 'laag';
  return {
    near: isOnly ? null : yield* nearLayers(breed),
    far: yield* farLayers(breed, isOnly ? 3 : 2),
    eyes: eyeShape(EYE.at, EYE.radius, EYE.gaze, isOnly ? 0.5 : 0.7),
  };
}

const partsOf = (coat: RabbitCoat) => new Gradual(() => createParts(BREEDS[coat]));
export const rabbitParts = { brown: partsOf('brown'), white: partsOf('white'), dutch: partsOf('dutch'), lop: partsOf('lop') } satisfies Record<RabbitCoat, unknown>;
/** Hoe de gewrichten staan als het konijn gewoon zit. Gelijk voor alle konijnen met dezelfde oren. */
const resting: Record<'lop' | 'upright', THREE.Matrix4[]> = { lop: [], upright: [] };

export class RabbitModel extends AnimalModel {
  private readonly body = new THREE.Group();
  /** De poten: die blijven staan als het lijf een beetje meedraait. */
  private readonly stand = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly ears: THREE.Group[];
  /** Hangoren zwaaien naar buiten, rechtopstaande oren wiebelen. */
  private readonly lop: boolean;
  private readonly hind: THREE.Group[];
  private readonly feet: THREE.Group[];
  private readonly front: THREE.Group[];

  constructor(coatName: RabbitCoat) {
    super(0.4, 0.62);
    const breed: Breed = BREEDS[coatName];
    const parts = rabbitParts[coatName].get();
    const lop = (this.lop = breed.lop === true);

    const pivot = (parent: THREE.Object3D, x: number, y: number, z: number) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      parent.add(group);
      return group;
    };
    const both = (make: (side: number) => THREE.Group) => [-1, 1].map(make);
    this.root.add(this.body);
    this.body.add(this.stand);
    this.head = pivot(this.body, 0, NECK.y, NECK.z);
    const ear = lop ? LOP_EAR : EAR;
    this.ears = both((side) => pivot(this.head, side * ear.x, ear.y, ear.z));
    this.hind = both((side) => pivot(this.stand, side * HIP.x, HIP.y, HIP.z));
    this.feet = this.hind.map((leg, i) => pivot(leg, (i ? 1 : -1) * (HEEL.x - HIP.x), HEEL.y - HIP.y, HEEL.z - HIP.z));
    this.front = both((side) => pivot(this.stand, side * SHOULDER.x, SHOULDER.y, SHOULDER.z));

    const joints = [this.body, this.head, ...this.ears, ...this.hind, ...this.front, ...this.feet];
    const skeleton = skeletonOf(this.root, joints, lop ? resting.lop : resting.upright);
    const lod = new THREE.LOD();
    if (!parts.near) lod.addLevel(dress(parts.far, skeleton));
    else lod.addLevel(dress(parts.near, skeleton)).addLevel(dress(parts.far, skeleton), FAR, 0.08);
    this.root.add(lod);
    this.part(this.head, parts.eyes, eyeMaterial(breed.eye));
  }

  protected mouth() {
    return { parent: this.head, at: [0, -0.008, -0.104] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, time, peck, look, walking, distance, bath, shake, dance, beat, trick, trickTime } = motion;
    // Een konijn huppelt: afzetten, zweven en op de voorpoten landen.
    const hop = hopPhase(distance, 1.9);
    const lift = Math.sin(hop * Math.PI) * walking;
    const lean = Math.cos(hop * Math.PI) * walking;
    const crouch = peck * 0.02;
    const stretch = Math.max(air, jump);
    // Graven in het zand: neus omlaag, billen omhoog en om de beurt krabben met de voorpoten.
    const dip = bath * 0.12 + shake * 0.16;
    const scratch = Math.sin(time * 24) * shake;
    // Schuin staan duwt de poten omlaag, dus dan gaat het lijf iets omhoog.
    this.body.position.y = lift * 0.075 + Math.abs(lean) * 0.02 - crouch - dip * 0.06;
    this.body.rotation.x = lean * 0.2 - peck * 0.1 + stretch * 0.2 - dip;
    this.body.rotation.z = scratch * 0.05;
    this.head.rotation.x = -lean * 0.12 - peck * 0.75 - bath * 0.1 - shake * 0.4 + scratch * 0.04;
    this.head.position.y = NECK.y - peck * 0.045;
    this.lookAside(look, TWIST, this.head, this.body, this.stand);
    this.hind.forEach((leg) => (leg.rotation.x = lift * 0.95 - lean * 0.2 + stretch * 0.8 + peck * 0.1 + dip));
    // Los van de grond hangt de voet slap naar achteren.
    this.feet.forEach((foot) => (foot.rotation.x = -lift * 1.25 - stretch * 1.35));
    this.front.forEach((leg, i) => (leg.rotation.x = -lift * 0.7 - lean * 0.2 + (i ? 0.12 : 0) * lift - stretch * 0.6 + peck * 0.1 + dip + shake * 0.3 + (i ? scratch : -scratch) * 0.75));
    this.sway(motion, 0.045, 0.8, this.head, this.body, this.stand);
    const step = Math.sin(beat * Math.PI) * dance;
    this.front[0]!.rotation.x += Math.max(0, step);
    this.front[1]!.rotation.x += Math.max(0, -step);
    // Alleen naar buiten, want naar binnen gaan de oren door elkaar of door de kop.
    this.ears.forEach((ear, i) => {
      const side = i ? 1 : -1;
      const swing = trick * (0.5 + Math.sin(trickTime * 15 + i * Math.PI) * 0.5) + dance * (0.25 - Math.cos(beat * Math.PI * 2) * 0.25);
      ear.rotation.z = side * swing * (this.lop ? 1.1 : -0.55);
      ear.rotation.x = this.lop ? 0 : Math.sin(trickTime * 15 + i * Math.PI) * trick * 0.2;
    });
  }
}
