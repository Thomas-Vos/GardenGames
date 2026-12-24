import * as THREE from 'three';
import { quality } from '../quality';
import { finish } from '../surface';
import { seededRandom } from '../textures';
import { AnimalModel, type Motion } from './animal';
import { Clay, apart, mix, smooth, type Point } from './clay';
import { eyeMaterial, eyeShape } from './eyes';
import { furMaterial, skinMaterial, thinCoat, type Coat } from './fur';
import { Pelt, dress, skeletonOf, type Layer, type Look, type Spot } from './pelt';
import { Gradual, pour, type Steps } from './steps';

/** Iets groter dan echt, zodat een egel even goed te zien is als de andere dieren. */
const SIZE = 1.15;
/** Een egel heeft bijna geen nek, dus zijn lijf doet veel van het opzij kijken. */
const TWIST = 0.4;
const NECK = { y: 0.078, z: -0.115 };
const LEGS = [-0.07, 0.1].flatMap((z) => [-0.06, 0.06].map((x) => ({ x, y: 0.05, z })));
const EYE = { at: [0.0318, 0.0155, -0.041] as Point, radius: 0.0077, gaze: [0.86, 0.22, -0.46] as Point };
/** Rechteroor, vlak voor de rand van de stekels. */
const EAR: Point = [0.0475, 0.0335, -0.0185];
const NOSE: Point = [0, -0.0075, -0.1015];

const BODY = 0;
const HEAD = 1;
const FIRST_LEG = 2;

const COAT: Coat = { deep: '#6e6259', spacing: 0.0017, gloss: 0.7, clumps: 1.5 };

/** Een plek op de kop, gezien vanuit de tuin in rust. */
const onHead = ([x, y, z]: Point): Point => [x, y + NECK.y, z + NECK.z];
const eyeSpot = onHead(EYE.at);
const noseSpot = onHead(NOSE);
const earSpot = onHead(EAR);

/** Boven nul op de stekelmantel: van het voorhoofd tot vlak boven de staart. In meters tot de rand. */
const mantle = (x: number, y: number, z: number) => Math.min(
  y - mix(0.066, 0.088, smooth(-0.03, -0.12, z)) - Math.max(0, z - 0.13) * 0.35,
  (z + 0.142 + Math.max(0, y - 0.115) * 0.35 + Math.abs(x) * 0.18) * 0.9,
);

function sculpt(fine: boolean): Clay {
  const clay = new Clay()
    .ball(BODY, [0, 0.102, 0.03], [0.104, 0.086, 0.146], { blend: 0.03 })
    .ball(BODY, [0, 0.077, 0.03], [0.094, 0.058, 0.138], { blend: 0.03 })
    .ball(BODY, [0, 0.098, -0.075], [0.074, 0.066, 0.066], { blend: 0.04 })
    // De kop is een spitse kegel met bolle wangen, en de neus wipt iets op.
    .ball(HEAD, onHead([0, 0.002, 0.004]), [0.055, 0.049, 0.055], { blend: 0.035 })
    .limb(HEAD, onHead([0, 0.003, -0.022]), onHead([0, -0.0095, -0.084]), 0.036, 0.0112, { blend: 0.022 })
    .ball(HEAD, onHead([0.021, -0.0135, -0.026]), [0.021, 0.02, 0.031], { twin: HEAD, blend: 0.018 })
    .limb(HEAD, onHead([0, -0.021, -0.03]), onHead([0, -0.0215, -0.07]), 0.014, 0.0062, { blend: 0.01 });
  LEGS.forEach(({ x, z }, i) => {
    if (x > 0) return;
    const [bone, twin] = [FIRST_LEG + i, FIRST_LEG + i + 1];
    const ahead = z < 0 ? 0 : 0.012;
    clay
      .limb(bone, [x, 0.052, z + ahead], [x * 1.05, 0.022, z - 0.002], 0.024, 0.0125, { twin, blend: 0.02 })
      .ball(bone, [x * 1.06, 0.0115, z - 0.009], [0.0135, 0.0092, 0.0185], { twin, blend: 0.01 });
    if (!fine) return;
    for (const [side, far] of [[-0.0112, -0.0215], [-0.0058, -0.0275], [0, -0.0295], [0.0058, -0.0275], [0.0112, -0.021]] as const) {
      clay.limb(bone, [x * 1.06 + side * 0.7, 0.009, z - 0.014], [x * 1.06 + side * 1.15, 0.0062, z + far], 0.0042, 0.0036, { twin, blend: 0.003 });
    }
  });
  if (!fine) return clay;
  const { at, radius, gaze } = EYE;
  const out = (far: number): Point => onHead([at[0] + gaze[0] * far, at[1] + gaze[1] * far, at[2] + gaze[2] * far]);
  const turn: Point = [0, Math.atan2(-gaze[2], gaze[0]), 0];
  return clay
    // Ronde oren, half verstopt in de vacht.
    .ball(HEAD, onHead(EAR), [0.0148, 0.0168, 0.0046], { twin: HEAD, blend: 0.004, turn: [-0.2, -0.75, -0.25] })
    .ball(HEAD, onHead([EAR[0] + 0.0024, EAR[1] + 0.0004, EAR[2] - 0.004]), [0.0108, 0.0125, 0.0042], { twin: HEAD, blend: 0.003, cut: true, turn: [-0.2, -0.75, -0.25] })
    .ball(HEAD, out(0.0004), radius + 0.0024, { twin: HEAD, blend: 0.007 })
    .ball(HEAD, out(radius), [0.0088, 0.0066, 0.0082], { twin: HEAD, blend: 0.0016, cut: true, turn })
    .ball(HEAD, noseSpot, [0.0098, 0.0082, 0.0088], { blend: 0.0032 })
    .limb(HEAD, onHead([0, -0.004, -0.1115]), onHead([0, -0.0175, -0.1055]), 0.0008, 0.0009, { blend: 0.0018, cut: true })
    .limb(HEAD, onHead([0.0052, -0.0085, -0.1105]), onHead([0.0092, -0.0068, -0.104]), 0.0017, 0.0011, { twin: HEAD, blend: 0.0014, cut: true })
    .limb(HEAD, onHead([0.0022, -0.0185, -0.0985]), onHead([0.0165, -0.0205, -0.062]), 0.0009, 0.0006, { twin: HEAD, blend: 0.0018, cut: true });
}

const C = Object.fromEntries(Object.entries({
  under: '#15100c', thinly: '#54463a', skirt: '#7f6d58', belly: '#958570', mask: '#9a8972', dark: '#4d3a2b', muzzle: '#6b5540', nose: '#0e0c0d', lid: '#15100d', ear: '#4d3e34', foot: '#4a3a31',
}).map(([name, color]) => [name, new THREE.Color(color)])) as Record<'under' | 'thinly' | 'skirt' | 'belly' | 'mask' | 'dark' | 'muzzle' | 'nose' | 'lid' | 'ear' | 'foot', THREE.Color>;

/** Kleur, lengte en richting van het haar. Een egel heeft grof, dun haar rondom, en dat houdt op waar de stekels beginnen. */
const coat = (under: THREE.Color, stubble: number) => ({ x, y, z, normal, pull }: Spot): Look => {
  const side = Math.abs(x);
  const [hy, hz] = [y - NECK.y, z - NECK.z];
  const head = pull(HEAD);
  const foot = (1 - smooth(0.018, 0.034, y)) * (1 - pull(BODY));
  const spiny = smooth(-0.004, 0.01, mantle(x, y, z));

  const color = C.skirt.clone().lerp(C.belly, smooth(-0.2, -0.8, normal[1]));
  let fur = mix(0.017, 0, smooth(-0.55, -0.8, normal[1]));
  let comb: Point = [x * 3, -0.75, 0.4];
  if (head > 0.3) {
    const share = smooth(0.3, 0.7, head);
    const face = C.mask.clone().lerp(C.dark, smooth(0.03, 0.012, Math.hypot(hy - 0.014, (hz + 0.052) * 0.8)) * 0.75);
    face.lerp(C.muzzle, smooth(-0.062, -0.09, hz) * 0.85);
    color.lerp(face, share);
    fur = mix(fur, mix(0.0025, 0.0115, smooth(-0.095, -0.012, hz)), share);
    if (share > 0.5) comb = [x * 12, -0.25, 0.9];
  }
  // Boven het voorhoofd liggen de stekels plat naar achteren. Daar kijk je tegen de wortels aan, en die staan in lang haar.
  const brow = smooth(0.034, 0.012, mantle(x, y, z)) * smooth(0.25, 0.6, head);
  color.lerp(under, spiny * (1 - brow * 0.75));
  color.lerp(C.foot, foot);
  fur = mix(mix(fur, 0.003, foot), stubble, Math.max(smooth(0.006, 0.02, mantle(x, y, z)) * (1 - brow), smooth(0.014, 0.009, y)));

  const toLid = apart(side, y, z, eyeSpot) - EYE.radius;
  const toNose = apart(x, y, z, noseSpot);
  const toEar = apart(side, y, z, earSpot);
  let wet = 0;
  if (head > 0.5) {
    fur *= smooth(0.0028, 0.0065, toLid) * smooth(0.0098, 0.0128, toNose);
    fur = mix(0.0016, fur, smooth(0.015, 0.019, toEar));
    color.lerp(C.ear, smooth(0.0185, 0.0155, toEar));
    color.lerp(C.lid, smooth(0.0038, 0.0026, toLid));
    color.lerp(C.nose, smooth(0.0112, 0.0098, toNose));
    wet = smooth(0.0112, 0.0096, toNose);
  }
  return { color, fur, comb, wet, thin: toEar < 0.016 ? 0.6 : 0 };
};

/**
 * De stekels: holle, spitse pennen die in groepjes kriskras over elkaar liggen, met langs de rand slierten grof haar.
 * `up` loopt van 0 bij de huid naar 1 op de punt, voor de lichte en donkere banden. Bij haar loopt het van 2 naar 3.
 * `bulging` stekels zijn in het midden het dikst, de andere zijn gewone kegeltjes. Een haar is een plat sprietje van één driehoek.
 */
function* spines(clay: Clay, tries: number, thick: number, bulging: boolean): Steps<THREE.BufferGeometry> {
  const random = seededRandom(83);
  const data = { position: [] as number[], normal: [] as number[], color: [] as number[], up: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[] };
  const index: number[] = [];
  const [root, normal, direction, across, over, at, out] = Array.from({ length: 7 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];

  /** Eén pen of haar vanaf `root` in de richting `direction`. */
  const grow = (long: number, wide: number, corners: number, color: Point, first: number, turn: number) => {
    across.crossVectors(direction, normal).normalize();
    over.crossVectors(across, direction);
    const onForehead = smooth(-0.118, -0.135, root.z);
    const start = data.up.length;
    const rings: readonly Point[] = corners > 2 && bulging ? [[0, 0.75, corners], [0.5, 1, corners], [1, 0, 1]] : [[0, 1, corners], [1, 0, 1]];
    for (const [up, share, count] of rings) for (let s = 0; s < count; s++) {
      const angle = (s / corners) * Math.PI * 2 + turn;
      out.copy(across).multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle));
      at.copy(root).addScaledVector(direction, long * up - 0.002).addScaledVector(out, share * wide);
      // Een heel lichte kromming naar achteren.
      at.z += up * up * long * 0.08;
      if (corners < 3) out.copy(over).addScaledVector(normal, 0.6).normalize();
      else if (!share) out.copy(over);
      data.position.push(at.x * SIZE, at.y * SIZE, at.z * SIZE);
      data.normal.push(out.x, out.y, out.z);
      data.color.push(...color);
      data.up.push(first + up);
      data.skinIndex.push(BODY, HEAD, 0, 0);
      data.skinWeight.push(1 - onForehead, onForehead, 0, 0);
    }
    const tip = data.up.length - 1;
    for (let s = 0; s < (corners < 3 ? 1 : corners); s++) {
      const next = (s + 1) % corners;
      index.push(tip - corners + s, tip, tip - corners + next);
      if (rings.length > 2) index.push(start + s, start + corners + next, start + next, start + s, start + corners + s, start + corners + next);
    }
  };
  const loose = (size: number) => out.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(size);

  for (let i = 0; i < tries; i++) {
    if (i % 32 === 0) yield;
    // Gelijkmatig verdeeld over een bol, en dan naar de huid geschoven.
    const height = 1 - ((i + 0.5) / tries) * 1.25;
    const around = i * 2.39996 + random() * 0.6;
    const ring = Math.sqrt(Math.max(0, 1 - height * height));
    const [ex, ez] = [Math.cos(around) * ring, Math.sin(around) * ring];
    // Een bol uitrekken tot een egel maakt de rug kaler dan de kont. Door overal een deel weg te laten wordt het weer gelijk.
    if (random() > Math.hypot(ex / 0.105, height / 0.088, ez / 0.17) * 0.088) continue;
    root.set(ex * 0.105, 0.098 + height * 0.088, 0.012 + ez * 0.17);
    for (let step = 0; step < 3; step++) {
      normal.set(...clay.normal(root.x, root.y, root.z, 0.012));
      root.addScaledVector(normal, -clay.distance(root.x, root.y, root.z));
    }
    const inside = mantle(root.x, root.y, root.z);
    if (inside < random() * 0.006 || apart(Math.abs(root.x), root.y, root.z, earSpot) < 0.0135) continue;
    const edge = smooth(0, 0.03, inside);
    // Ze liggen naar achteren en opzij, bij de rand platter, en elke pen wijst net een andere kant op.
    direction.set(root.x * 5.5, 0.12 - (1 - edge) * 0.35, mix(0.62, 0.95, smooth(-0.1, 0.08, root.z)));
    direction.addScaledVector(normal, -direction.dot(normal)).normalize().multiplyScalar(mix(1.15, 0.8, edge));
    direction.add(normal).add(loose(1)).normalize();
    if (direction.dot(normal) < 0.18) direction.addScaledVector(normal, 0.3).normalize();
    const tone = 0.78 + random() * 0.4;
    const warm = random() * 0.12;
    grow(mix(0.024, 0.041, edge) * (0.82 + random() * 0.36), thick * (0.8 + random() * 0.4), 3, [tone, tone * (1 - warm * 0.5), tone * (1 - warm)], 0, i);
  }

  // Grof haar dat onder de stekels uit over de flanken hangt.
  for (let i = 0; i < tries * 0.4; i++) {
    if (i % 32 === 0) yield;
    const around = random() * Math.PI * 2;
    root.set(Math.cos(around) * 0.105, 0.075 - random() * 0.02, 0.02 + Math.sin(around) * 0.15);
    for (let step = 0; step < 3; step++) {
      normal.set(...clay.normal(root.x, root.y, root.z, 0.012));
      root.addScaledVector(normal, -clay.distance(root.x, root.y, root.z));
    }
    if (root.z < -0.115 || mantle(root.x, root.y, root.z) < -0.03) continue;
    direction.set(root.x * 2, -1, 0.35).addScaledVector(normal, 0.75).add(loose(0.7)).normalize();
    const tone = 0.7 + random() * 0.6;
    grow(0.02 + random() * 0.014, thick * 0.42, 2, [C.skirt.r * tone, C.skirt.g * tone, C.skirt.b * tone], 2, i);
  }

  const shape = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['up', 1], ['skinWeight', 4]] as const) shape.setAttribute(name, new THREE.BufferAttribute(yield* pour(new Float32Array(data[name].length), data[name]), size));
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(yield* pour(new Uint8Array(data.skinIndex.length), data.skinIndex), 4));
  shape.setIndex(new THREE.BufferAttribute(yield* pour(new Uint16Array(index.length), index), 1));
  shape.computeBoundingSphere();
  yield;
  shape.computeBoundingBox();
  return shape;
}

/** Hoorn, met de banden van een echte egelstekel: licht onderin, een donkere band, en een lichte punt. */
function spineMaterial(): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide }), {
    patches: 0,
    key: 'stekels',
    extend: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float up;\nvarying float vUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = up;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace('#include <color_fragment>', `
          float shift = ( vColor.r - 0.98 ) * 0.25;
          float band = smoothstep( 0.4, 0.52, vUp + shift ) * ( 1.0 - smoothstep( 0.72, 0.84, vUp + shift ) );
          diffuseColor.rgb = mix( vec3( 0.56, 0.45, 0.31 ), vec3( 0.07, 0.042, 0.026 ), band ) * mix( 0.42, 1.0, smoothstep( 0.05, 0.5, vUp ) );
          diffuseColor.rgb *= vColor.rgb;
          if ( vUp > 1.5 ) diffuseColor.rgb = vColor.rgb * mix( 0.5, 1.15, vUp - 2.0 );`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif ( vUp > 1.5 ) roughnessFactor = 0.9;')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          // Diep tussen de stekels komt bijna geen licht.
          float open = mix( 0.12, 1.0, smoothstep( 0.0, 0.75, vUp ) );
          reflectedLight.indirectDiffuse *= open;
          reflectedLight.indirectSpecular *= open;
          reflectedLight.directDiffuse *= mix( open, 1.0, 0.4 );
          reflectedLight.directSpecular *= open;`);
    },
  });
}

function addClawsAndWhiskers(pelt: Pelt): void {
  const claw: Look = { color: new THREE.Color('#2f241c') };
  LEGS.forEach(({ x, z }, i) => {
    for (const [side, far] of [[-0.0128, -0.0235], [-0.0066, -0.03], [0, -0.032], [0.0066, -0.03], [0.0128, -0.023]] as const) {
      const at = x * 1.06 + side;
      pelt.spike('skin', [[at, 0.0068, z + far], [at, 0.0062, z + far - 0.0055], [at, 0.0022, z + far - 0.0095]], 0.0016, claw, [FIRST_LEG + i], [1], 5);
    }
  });
  const hair: Look = { color: new THREE.Color('#2b2119') };
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const [row, column] = [i % 2, Math.floor(i / 2)];
    const from = onHead([side * (0.0098 + column * 0.0022), -0.0085 - row * 0.0045, -0.085 + column * 0.006]);
    const long = 0.017 + ((i * 5) % 3) * 0.004;
    pelt.spike('skin', [0, 0.33, 0.66, 1].map((t): Point => [from[0] + side * long * t * 0.9, from[1] - long * (0.1 * t + 0.35 * t * t), from[2] + long * (0.1 + 0.5 * t) * t]), 0.00028, hair, [HEAD], [1]);
  }
}

const bare = (x: number, y: number, z: number) => Math.max(0.0148 - apart(Math.abs(x), y, z, eyeSpot), 0.0155 - apart(x, y, z, noseSpot), 0.0225 - apart(Math.abs(x), y, z, earSpot));
const paw = (y: number) => 0.021 - y;
const face = (z: number) => -0.108 - z;

function* nearLayers(fine: Clay, coarse: Clay, horn: THREE.Material): Steps<Layer[]> {
  const [pelt, look] = [new Pelt(), coat(C.under, 0)];
  yield* pelt.castSteps('under', yield* fine.castSteps({ cell: 0.026, within: (x, y, z) => Math.min(mantle(x, y, z) - 0.02, -face(z)) }, 0.012), look);
  yield* pelt.castSteps('hair', yield* fine.castSteps({ cell: 0.0175, within: (x, y, z) => Math.min(0.02 - mantle(x, y, z), -paw(y), -face(z), -bare(x, y, z)) }, 0.012), look);
  yield* pelt.castSteps('hair', yield* fine.castSteps({ cell: 0.0108, within: (x, y, z) => Math.min(face(z), -bare(x, y, z), -paw(y)) }, 0.012), look);
  yield* pelt.castSteps('fine', yield* fine.castSteps({ cell: 0.0034, within: bare, box: [[-0.07, 0.045, -0.24], [0.07, 0.14, -0.09]] }, 0.012), look);
  yield* pelt.castSteps('skin', yield* fine.castSteps({ cell: 0.0068, within: (_x, y) => paw(y), box: [[-0.1, -0.01, -0.13], [0.1, 0.034, 0.14]] }, 0.008), look);
  addClawsAndWhiskers(pelt);
  yield;
  pelt.scale(SIZE);
  return [
    { shape: yield* pelt.shapeSteps(), material: skinMaterial(COAT) },
    { shape: yield* pelt.shapeSteps(['hair'], 7), material: furMaterial(7, COAT) },
    { shape: yield* pelt.shapeSteps(['fine'], 3), material: furMaterial(3, COAT) },
    { shape: yield* spines(coarse, 3400, 0.0015, true), material: horn },
  ];
}

function* farLayers(fine: Clay, coarse: Clay, horn: THREE.Material): Steps<Layer[]> {
  // Van ver staan er minder stekels. Daar vult stug haar in dezelfde kleur de rug.
  const [pelt, look, thin] = [new Pelt(), coat(C.thinly, 0.011), thinCoat(COAT, 0.0026)];
  yield* pelt.castSteps('under', yield* coarse.castSteps({ cell: 0.034, within: (x, y, z) => mantle(x, y, z) - 0.02 }, 0.012), look);
  yield* pelt.castSteps('hair', yield* coarse.castSteps({ cell: 0.0178, within: (x, y, z) => Math.min(0.02 - mantle(x, y, z), apart(x, y, z, noseSpot) - 0.013) }, 0.012), look);
  yield* pelt.castSteps('nose', yield* fine.castSteps({ cell: 0.0062, within: (x, y, z) => 0.0145 - apart(x, y, z, noseSpot), box: [[-0.03, 0.04, -0.25], [0.03, 0.1, -0.18]] }, 0.012), look);
  pelt.scale(SIZE);
  return [
    { shape: yield* pelt.shapeSteps(), material: skinMaterial(thin) },
    { shape: yield* pelt.shapeSteps(['under', 'hair'], 2), material: furMaterial(2, thin) },
    { shape: yield* spines(coarse, 900, 0.003, false), material: horn },
  ];
}

export const hedgehogParts = new Gradual(function* () {
  const [fine, coarse, horn] = [sculpt(true), sculpt(false), spineMaterial()];
  return {
    // Op een zwak apparaat zie je de versie voor ver weg ook van dichtbij.
    near: quality().tier === 'laag' ? null : yield* nearLayers(fine, coarse, horn),
    far: yield* farLayers(fine, coarse, horn),
    eyes: eyeShape(EYE.at, EYE.radius, EYE.gaze, 0.5),
  };
});

/** Hoe de gewrichten staan als de egel gewoon staat. */
const resting: THREE.Matrix4[] = [];
/** Verder weg dan dit volstaat een egel met minder, dikkere stekels. In meters. */
const FAR = 5;

export class HedgehogModel extends AnimalModel {
  private readonly body = new THREE.Group();
  /** De poten: die blijven staan als het lijf een beetje meedraait. */
  private readonly stand = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly legs: THREE.Group[];

  constructor() {
    super(0.42, 0.55);
    const p = hedgehogParts.get();
    const pivot = (parent: THREE.Object3D, { x, y, z }: { x: number; y: number; z: number }) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      parent.add(group);
      return group;
    };
    this.body.scale.setScalar(SIZE);
    this.root.add(this.body);
    this.head = pivot(this.body, { x: 0, ...NECK });
    this.body.add(this.stand);
    this.legs = LEGS.map((place) => pivot(this.stand, place));
    const skeleton = skeletonOf(this.root, [this.body, this.head, ...this.legs], resting);
    const lod = new THREE.LOD();
    if (!p.near) lod.addLevel(dress(p.far, skeleton));
    else lod.addLevel(dress(p.near, skeleton)).addLevel(dress(p.far, skeleton), FAR, 0.08);
    this.root.add(lod);
    this.part(this.head, p.eyes, eyeMaterial('bead'));
  }

  protected mouth() {
    return { parent: this.head, at: [0, -0.02, -0.088] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, peck, attack, look, walking, distance, trick, trickTime } = motion;
    // Snelle kleine pasjes, met een waggelend lijf.
    const stride = distance * 15;
    const swing = Math.sin(stride) * walking;
    const stretch = Math.max(air, jump);
    this.legs.forEach((leg, i) => (leg.rotation.x = (i === 0 || i === 3 ? swing : -swing) * 0.75 + stretch * 0.5));
    this.body.position.y = Math.abs(Math.cos(stride)) * 0.008 * walking;
    this.body.rotation.z = swing * 0.05;
    // Een aanval: kop omlaag en met de stekels vooruit.
    this.body.rotation.x = stretch * 0.25 - peck * 0.06 - attack * 0.55;
    this.body.position.y += attack * 0.07;
    this.head.rotation.x = -peck * 0.6 + Math.sin(stride * 0.5) * 0.06 * walking;
    this.head.position.z = NECK.z - peck * 0.018;
    // Zijn emote: neus omhoog, en met korte rukjes snuffelen.
    const sniff = Math.max(0, Math.sin(trickTime * 5)) * Math.sin(trickTime * 32) * trick;
    this.head.rotation.x += trick * 0.95 + sniff * 0.12;
    this.head.position.z -= sniff * 0.006;
    this.body.rotation.x += trick * 0.2;
    this.stand.rotation.x = -trick * 0.2;
    this.lookAside(look, TWIST, this.head, this.body, this.stand);
    this.sway(motion, 0.03, 0.5, this.head, this.body, this.stand);
  }
}
