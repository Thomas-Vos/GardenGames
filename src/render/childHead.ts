import * as THREE from 'three';
import { Clay, apart, mix, smooth, toLine, type Cast, type Point } from './animals/clay';
import { eyeMaterial, eyeShape } from './animals/eyes';
import { skinMaterial } from './animals/fur';
import { Pelt, type Look, type Spot } from './animals/pelt';

/** Alles hier is gezien vanuit de nek, met het gezicht naar -z. Gewricht 0 is het hoofd zelf. */
export const JAW = 1;
export const LIDS = 2;
/** Even hoog als de mond, dan gaat de onderlip recht omhoog en niet naar voren. */
export const HINGE: Point = [0, 0.0655, -0.004];
export const EYE = { at: [0.027, 0.1185, -0.0612] as Point, radius: 0.0128 };
/** Zoveel draait de kaak om de mond dicht te doen: hij is met een open mond geboetseerd. */
export const SHUT = 0.15;
/** Zoveel draait het bovenste ooglid om het oog dicht te doen. */
export const BLINK = 1;

export const SKULL: Point = [0, 0.158, 0.012];
const EAR: Point = [0.0755, 0.1165, 0.012];
const UPPER_LIP: readonly Point[] = [[0, 0.0716, -0.0875], [0.0055, 0.0729, -0.0868], [0.0178, 0.0742, -0.0783]];
const LOWER_LIP: readonly Point[] = [[0, 0.0553, -0.0848], [0.009, 0.0584, -0.0828], [0.0172, 0.0708, -0.0783]];
/** Halve breedte van de mond, en hoe hoog het midden en de hoeken liggen: hij lacht een beetje. */
const MOUTH = { half: 0.0184, middle: 0.0668, corner: 0.0738, z: -0.079 };
/** De opening tussen de oogleden. De bovenste valt net over de iris. */
const OPENING = { at: [0.0272, 0.1177, -0.079] as Point, radii: [0.0117, 0.0065, 0.0165] as Point };
const BROW: readonly Point[] = [[0.0145, 0.1366, 0], [0.0215, 0.1388, 0], [0.0285, 0.1395, 0], [0.0355, 0.1383, 0], [0.0415, 0.1354, 0]];

/** De muts staat schuin: van voren hoog op het voorhoofd, van achteren laag in de nek. Dit is een plek op de rand, en welke kant op omhoog is. */
export const BRIM = { at: [0, 0.147, 0.006] as Point, up: [0, 0.9615, 0.2748] as Point };
/** Hoeveel meter boven de rand van de muts. */
export const fromBrim = (x: number, y: number, z: number) => (x - BRIM.at[0]) * BRIM.up[0] + (y - BRIM.at[1]) * BRIM.up[1] + (z - BRIM.at[2]) * BRIM.up[2];

/** Alleen de schedel met het voorhoofd en de wangen, zonder iets dat uitsteekt. Hier liggen het haar en de muts overheen. */
export const skull = () => new Clay()
  .ball(0, SKULL, [0.077, 0.077, 0.092])
  // Een kindje heeft een hoog, bol voorhoofd en daaronder een klein gezicht.
  .ball(0, [0, 0.156, -0.032], [0.0635, 0.047, 0.0515], { blend: 0.03 })
  .ball(0, [0, 0.101, -0.024], [0.0605, 0.053, 0.055], { blend: 0.035 });

function face(): Clay {
  const clay = skull()
    .limb(0, [0, -0.03, 0.01], [0, 0.05, 0.008], 0.034, 0.034, { blend: 0.022 })
    .ball(0, [0, 0.0665, -0.036], [0.037, 0.027, 0.0405], { blend: 0.024 })
    // Bolle wangen die in de kaak overlopen, en een klein kinnetje.
    .ball(0, [0.0355, 0.087, -0.045], [0.0255, 0.0245, 0.0265], { twin: 0, blend: 0.026 })
    .ball(0, [0, 0.0735, -0.062], [0.0235, 0.0165, 0.021], { blend: 0.018 })
    .ball(0, [0, 0.0475, -0.0655], [0.014, 0.0118, 0.0145], { blend: 0.016 })
    // Een klein, kort neusje met zachte vleugels.
    .limb(0, [0, 0.119, -0.0735], [0, 0.1005, -0.087], 0.0045, 0.0062, { blend: 0.014 })
    // Naast de neuswortel ligt de huid dieper, tot vlak voor de oogbol.
    .ball(0, [0.017, 0.1185, -0.0885], [0.0085, 0.0095, 0.0172], { twin: 0, blend: 0.013, cut: true })
    .ball(0, [0, 0.0945, -0.0925], [0.0076, 0.0068, 0.0074], { blend: 0.009 })
    .ball(0, [0.0085, 0.0918, -0.0852], [0.005, 0.0048, 0.0066], { twin: 0, blend: 0.006 })
    // Oogleden liggen als een dunne schil om de oogbol.
    .ball(0, EYE.at, EYE.radius + 0.0019, { twin: 0, blend: 0.009 });
  for (const [line, thick] of [[UPPER_LIP, 0.0034], [LOWER_LIP, 0.004]] as const) for (let i = 1; i < line.length; i++) {
    const at = (j: number) => thick * (1 - (j / (line.length - 1)) * 0.5);
    clay.limb(0, line[i - 1]!, line[i]!, at(i - 1), at(i), { twin: 0, blend: 0.008 });
  }
  return clay
    .ball(0, EAR, [0.0068, 0.0185, 0.0122], { twin: 0, blend: 0.007, turn: [0.18, -0.42, 0.12] })
    .ball(0, [EAR[0] - 0.002, EAR[1] - 0.017, EAR[2] - 0.0065], [0.005, 0.0062, 0.006], { twin: 0, blend: 0.005 })
    .ball(0, [EAR[0] + 0.0083, EAR[1] + 0.0005, EAR[2] - 0.0065], [0.0058, 0.0118, 0.0072], { twin: 0, blend: 0.004, cut: true, turn: [0.18, -0.42, 0.12] })
    // Een ondiepe vouw boven het oog, dan de opening zelf, iets schuin omhoog naar buiten.
    .limb(0, [0.0185, 0.1302, -0.0765], [0.036, 0.1305, -0.0715], 0.0004, 0.0004, { twin: 0, blend: 0.004, cut: true })
    .ball(0, OPENING.at, OPENING.radii, { twin: 0, blend: 0.0018, cut: true, turn: [0, 0, 0.06] })
    .ball(0, [0.0046, 0.0878, -0.0885], [0.0023, 0.0023, 0.0042], { twin: 0, blend: 0.0022, cut: true })
    .limb(0, [0, 0.0855, -0.0915], [0, 0.079, -0.0893], 0.0006, 0.0008, { blend: 0.0055, cut: true })
    // Een lachende mond: van boven bijna recht, van onder bol.
    .limb(0, [0, MOUTH.middle, -0.086], [MOUTH.half, MOUTH.corner, -0.0785], 0.002, 0.0008, { twin: 0, blend: 0.0025, cut: true })
    .ball(0, [0.0048, 0.0652, -0.077], [0.0096, 0.0056, 0.026], { twin: 0, blend: 0.004, cut: true, turn: [0, 0, 0.46] });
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
      while (clay.distance(t * MOUTH.half, y, MOUTH.z) > 0 && Math.abs(y - middle) < 0.02) y += step;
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
  if (z > ez) return 0;
  // De huid boven het lid rekt geleidelijk mee.
  const loose = smooth(EYE.radius + 0.0098, EYE.radius + 0.0024, apart(aside, y, z, EYE.at));
  const up = Math.atan2(y - ey, ez - z);
  return loose * smooth(-0.05, 0.1, up) * smooth(1.3, 0.55, up) * smooth(0.0168, 0.0124, Math.abs(aside - ex));
}

/** Hoeveel meter een plek van de rand van de oogopening ligt, van voren gezien. Onder nul is erbinnen. */
function toOpening(aside: number, y: number): number {
  const [dx, dy] = [(aside - OPENING.at[0]) / OPENING.radii[0], (y - OPENING.at[1]) / OPENING.radii[1]];
  const far = Math.hypot(dx, dy);
  return ((far - 1) * far) / Math.max(1, Math.hypot(dx / OPENING.radii[0], dy / OPENING.radii[1]));
}

const C = {
  skin: new THREE.Color('#f1c6ab'), blush: new THREE.Color('#df8878'), lip: new THREE.Color('#cb776f'), rim: new THREE.Color('#cf9483'), lash: new THREE.Color('#5d3d2e'),
  wall: new THREE.Color('#c07d70'), inside: new THREE.Color('#5a1f1c'), tooth: new THREE.Color('#fbf4ee'), tongue: new THREE.Color('#bf6a66'), hair: new THREE.Color('#b08a68'),
};

/** Hoe diep een plek in een plooi ligt: hoeveel dichterbij de klei is dan je langs de normaal zou verwachten. */
function creased(clay: Clay, { x, y, z, normal }: Spot): number {
  const missing = [0.0025, 0.006, 0.014].map((far) => 1 - clay.distance(x + normal[0] * far, y + normal[1] * far, z + normal[2] * far) / far);
  return 0.55 * smooth(0.22, 1.25, missing.reduce((sum, share) => sum + Math.max(0, share), 0) / 3);
}

const paintFace = (clay: Clay, opening: Opening) => (spot: Spot): Look => {
  const { x, y, z } = spot;
  const aside = Math.abs(x);
  const color = C.skin.clone();
  const ear = smooth(0.026, 0.014, apart(aside, y, z, EAR)) * smooth(0.069, 0.075, aside);
  const cheek = smooth(0.034, 0.004, apart(aside, y, z, [0.044, 0.084, -0.066]));
  const nose = smooth(0.016, 0.004, apart(aside, y, z, [0, 0.093, -0.099]));
  const chin = smooth(0.02, 0.004, apart(aside, y, z, [0, 0.047, -0.08]));
  color.lerp(C.blush, Math.min(0.7, cheek * 0.42 + nose * 0.26 + chin * 0.14 + ear * 0.5));

  const isFront = z < EYE.at[2];
  color.lerp(C.rim, smooth(EYE.radius + 0.009, EYE.radius + 0.002, apart(aside, y, z, EYE.at)) * 0.42);
  const edge = isFront ? toOpening(aside, y) : 1;
  // Wimpers zijn van een meter afstand niet meer dan een zachte donkere rand langs het bovenste lid.
  const above = smooth(-0.002, 0.0025, y - OPENING.at[1]);
  color.lerp(C.lash, smooth(0.0019, 0.0002, edge) * mix(0.12, 0.8, above));
  color.lerp(C.wall, smooth(0, -0.0012, edge));
  const brow = isFront ? smooth(0.0036, 0.0004, toLine(aside, y, 0, BROW).far) : 0;
  color.lerp(C.hair, brow * 0.55);

  const { top, low } = mouthAt(opening, aside);
  // Boven de mond is een lip smaller dan eronder, en naar de hoeken toe lopen ze allebei uit in een punt.
  const full = 1 - Math.min(1, aside / MOUTH.half) ** 2.4;
  const outside = y > top ? (y - top) / mix(0.0008, 0.0056 - smooth(0.005, 0, aside) * 0.0012, full) : (low - y) / mix(0.0008, 0.0078, full);
  const lip = isFront && z < -0.07 && aside < MOUTH.half ? smooth(1.25, 0.7, outside) * smooth(0, 0.3, full) : 0;
  color.lerp(C.lip, lip * 0.62);
  // Binnen in de mond is het donker.
  const deep = aside < MOUTH.half && z < -0.05 ? smooth(low - 0.0007, low + 0.0007, y) * smooth(top + 0.0007, top - 0.0007, y) * smooth(0.0012, 0.0032, top - low) : 0;
  color.lerp(C.inside, deep);
  // Onder de haren rond de muts schemert hun kleur door.
  const scalp = smooth(-0.012, 0.004, fromBrim(x, y, z) + 0.028 * smooth(-0.01, 0.07, z)) * (1 - ear);
  color.lerp(C.hair, scalp * 0.8);
  // De mond is open geboetseerd. Als hij bijna dicht is, valt er op de binnenkant van de onderlip ook geen licht.
  const inner = aside < MOUTH.half ? smooth(low - 0.0036, low - 0.0004, y) * smooth(top + 0.002, top, y) * smooth(-0.05, -0.06, z) : 0;
  const shade = Math.max(creased(clay, spot), deep, inner * 0.8, smooth(0.0004, -0.0012, edge) * 0.6);
  return { color, thin: ear * 0.85, wet: Math.max(lip * 0.3, deep * 0.6, smooth(0.0007, 0, edge) * (1 - above) * 0.6) * (1 - scalp), uv: [shade, 0] };
};

/** Het gezicht met de mond en de tanden. `isFine` is voor dichtbij. */
export function headShape(isFine: boolean): THREE.BufferGeometry {
  const clay = face();
  const pelt = new Pelt();
  const opening = measureMouth(clay);
  const add = (cast: Cast, look: (spot: Spot) => Look = paintFace(clay, opening)) => {
    // Kaak en oogleden hebben een precieze grens, dus die gewichten rekenen we zelf uit.
    for (let i = 0; i * 3 < cast.positions.length; i++) {
      const spot = { x: cast.positions[i * 3]!, y: cast.positions[i * 3 + 1]!, z: cast.positions[i * 3 + 2]! };
      const [down, shut] = [jaw(opening, spot), lid(spot)];
      cast.bones.splice(i * 4, 4, 0, JAW, LIDS, 0);
      cast.weights.splice(i * 4, 4, 1 - down - shut, down, shut, 0);
    }
    pelt.cast('skin', cast, look);
  };
  const cell = (near: number, far: number) => (isFine ? near : far);
  /** Rond de ogen, maar niet wat achter de oogbol zit. */
  const eyes = (x: number, y: number, z: number) => {
    const far = apart(Math.abs(x), y, z, EYE.at);
    return Math.min(EYE.radius + 0.0082 - far, far - EYE.radius + 0.004);
  };
  const brows = (x: number, y: number, z: number) => Math.min(0.0065 - toLine(Math.abs(x), y, 0, BROW).far, -0.04 - z);
  const lids = (x: number, y: number, z: number) => Math.max(eyes(x, y, z), brows(x, y, z));
  const mouth = (x: number, y: number, z: number) => Math.min(Math.max(0.0235 - apart(x, y, z, [0, 0.0655, -0.078]), 0.0155 - apart(x, y, z, [0, 0.092, -0.0885])), -lids(x, y, z));
  const fine = (x: number, y: number, z: number) => Math.max(lids(x, y, z), mouth(x, y, z));
  const ears = (x: number, y: number, z: number) => Math.min(0.0235 - apart(Math.abs(x), y, z, EAR), Math.abs(x) - 0.063);
  const front = (y: number, z: number) => Math.min(-0.024 - z, 0.182 - y, y - 0.022);
  const covered = (x: number, y: number, z: number) => fromBrim(x, y, z) - 0.012;
  add(clay.cast({ cell: cell(0.0019, 0.0031), within: lids, box: [[-0.056, 0.095, -0.12], [0.056, 0.152, -0.035]] }, 0.01));
  add(clay.cast({ cell: cell(0.0022, 0.0034), within: mouth, box: [[-0.03, 0.035, -0.12], [0.03, 0.112, -0.035]] }, 0.01));
  add(clay.cast({ cell: cell(0.0042, 0.0092), within: ears, box: [[-0.1, 0.085, -0.02], [0.1, 0.145, 0.045]] }, 0.01));
  add(clay.cast({ cell: cell(0.0054, 0.0112), within: (x, y, z) => Math.min(front(y, z), -fine(x, y, z), -ears(x, y, z), -covered(x, y, z)) }, 0.01));
  add(clay.cast({ cell: cell(0.0105, 0.028), within: (x, y, z) => Math.min(-front(y, z), -ears(x, y, z), -covered(x, y, z)) }, 0.01));
  // Bovenste tanden en een tong, net achter de lippen.
  const teeth = new Clay().ball(0, [0, 0.0728, -0.071], [0.0118, 0.004, 0.0105]);
  const tongue = new Clay().ball(0, [0, 0.0555, -0.065], [0.0098, 0.0042, 0.0145]);
  add(teeth.cast({ cell: cell(0.0034, 0.0062) }, 0.01), () => ({ color: C.tooth, wet: 0.7, uv: [0.35, 0] }));
  add(tongue.cast({ cell: cell(0.0044, 0.0075) }, 0.01), () => ({ color: C.tongue, wet: 0.6, uv: [0.55, 0] }));
  return pelt.shape();
}

/** Een mollig handje dat omlaag hangt, met de pols op nul en de duim naar voren. */
export function handShape(isFine: boolean): THREE.BufferGeometry {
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
  pelt.cast('skin', clay.cast({ cell: isFine ? 0.0048 : 0.0092 }, 0.01), ({ x, y, z }) => {
    // Vingertoppen en knokkels zijn roder dan de rest.
    const knuckle = fingers.reduce((most, [at]) => Math.max(most, smooth(0.008, 0.002, Math.hypot(y + 0.049 - Math.abs(at) * 0.22, z - at))), 0) * smooth(0.002, 0.006, x);
    return { color: C.skin.clone().lerp(C.blush, Math.max(smooth(-0.06, -0.078, y) * 0.5, knuckle * 0.42)), thin: smooth(-0.05, -0.07, y) * 0.4 };
  });
  return pelt.shape();
}

export const childSkin = () => skinMaterial({ soft: 0.5 });

/** Dieren zijn klein, dus het kindje kijkt een beetje omlaag. */
export const childEyes = (isFine: boolean) => ({ shape: eyeShape(EYE.at, EYE.radius, [0, -0.1, -1], isFine ? 0.75 : 0.42), material: eyeMaterial('child') });
