import * as THREE from 'three';
import { quality } from '../quality';
import { finish } from '../surface';
import { AnimalModel, hopPhase, type Motion } from './animal';
import { Clay, apart, mix, smooth, type Cast, type Point } from './clay';
import { eyeMaterial, eyeShape } from './eyes';
import { SUN_THROUGH, hairs } from './fur';
import { Pelt, dress, skeletonOf, type Look, type Spot } from './pelt';

/** Flink groter dan echt: een kikker mag niet veel moeilijker te raken zijn dan een kip. */
const SIZE = 1.45;
/** Een kikker heeft geen nek: zijn kop draait maar een beetje, en zijn lijf doet de rest. */
const TWIST = 0.4;
const NECK = { y: 0.088, z: -0.03 };
const HIP: Point = [0.05, 0.057, 0.082];
const KNEE: Point = [0.114, 0.071, 0.008];
const HEEL: Point = [0.1, 0.019, 0.122];
/** Hier begint de voet, met de tenen. */
const INSTEP: Point = [0.114, 0.0085, 0.048];
const SHOULDER: Point = [0.066, 0.062, -0.055];
const ELBOW: Point = [0.1, 0.04, -0.044];
const HAND: Point = [0.09, 0.0085, -0.076];
/** De toppen van de tenen achter en de vingers voor, van binnen naar buiten. */
const TOES: readonly Point[] = [[0.084, 0.0045, 0.024], [0.083, 0.0045, -0.004], [0.099, 0.0045, -0.032], [0.129, 0.0045, -0.046], [0.152, 0.0045, -0.008]];
const FINGERS: readonly Point[] = [[0.062, 0.0045, -0.083], [0.073, 0.0045, -0.107], [0.098, 0.0045, -0.112], [0.114, 0.0045, -0.092]];
const EYE = { at: [0.0535, 0.05, -0.044] as Point, radius: 0.0205, gaze: [0.84, 0.2, -0.5] as Point };

const BONES = ['body', 'head', 'throat', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'frontL', 'frontR'] as const;
const bone = (name: (typeof BONES)[number]) => BONES.indexOf(name);

const onHead = ([x, y, z]: Point): Point => [x, y + NECK.y, z + NECK.z];
const eyeSpot = onHead(EYE.at);
const EAR: Point = [0.077, 0.099, -0.036];
/** De bek, van het puntje van de snuit tot onder het oor. */
const MOUTH: readonly Point[] = [[0, 0.0815, -0.1475], [0.034, 0.081, -0.136], [0.061, 0.0785, -0.103], [0.075, 0.075, -0.06], [0.076, 0.069, -0.04]];
/** Op elke flank een plooi, van achter het oog tot de heup. */
const FOLD: readonly Point[] = [[0.06, 0.122, -0.034], [0.056, 0.117, 0.002], [0.046, 0.105, 0.045], [0.03, 0.085, 0.09]];

/** Hoe ver een plek van een lijn door deze punten af ligt, en hoeveel hoger dan de lijn. */
function toLine(x: number, y: number, z: number, line: readonly Point[]): { far: number; above: number } {
  let near = { far: Infinity, above: 0 };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
    const above = y - a[1] - dy * t;
    const far = Math.hypot(x - a[0] - dx * t, above, z - a[2] - dz * t);
    if (far < near.far) near = { far, above };
  }
  return near;
}

/** Een teen of vinger met kootjes en een bol topje. */
function digit(clay: Clay, on: number, twin: number, [x, y, z]: Point, tip: Point, thick: number): void {
  const at = (t: number, up: number): Point => [mix(x, tip[0], t), mix(y, tip[1], t) + up, mix(z, tip[2], t)];
  clay
    .limb(on, at(0.05, 0), at(0.55, 0.0012), thick, thick * 0.74, { twin, blend: 0.004 })
    .limb(on, at(0.5, 0.001), tip, thick * 0.84, thick * 0.6, { twin, blend: 0.002 })
    .ball(on, tip, [thick * 0.88, thick * 0.68, thick * 0.88], { twin, blend: 0.002 });
}

/** Romp en kop, met de dijen en de armen eraan. Geeft ook terug waar de plooien op de huid liggen. */
function torso(): { clay: Clay; folds: readonly Point[] } {
  const [body, head, hipL, hipR, frontL, frontR] = [bone('body'), bone('head'), bone('hipL'), bone('hipR'), bone('frontL'), bone('frontR')];
  const clay = new Clay()
    .ball(body, [0, 0.081, -0.012], [0.08, 0.05, 0.07], { blend: 0.03 })
    .ball(body, [0, 0.07, 0.048], [0.069, 0.046, 0.07], { blend: 0.045, turn: [0.18, 0, 0] })
    .limb(body, [0, 0.063, 0.08], [0, 0.049, 0.122], 0.034, 0.013, { blend: 0.035 })
    // De brede, platte kop. De ogen liggen er als bulten bovenop.
    .ball(head, [0, 0.089, -0.038], [0.08, 0.044, 0.058], { blend: 0.035 })
    .ball(head, [0, 0.0915, -0.085], [0.0665, 0.033, 0.052], { blend: 0.03 })
    .ball(head, [0, 0.0885, -0.116], [0.0405, 0.0235, 0.033], { blend: 0.022 })
    .ball(bone('throat'), [0, 0.0665, -0.078], [0.05, 0.0225, 0.05], { blend: 0.022 })
    .ball(head, eyeSpot, EYE.radius + 0.0052, { twin: head, blend: 0.02 })
    // De dij, dik bij de heup, met de knie naar voren en opzij.
    .limb(hipR, HIP, KNEE, 0.0305, 0.0165, { twin: hipL, blend: 0.024 })
    .ball(hipR, [0.083, 0.062, 0.05], [0.026, 0.023, 0.036], { twin: hipL, blend: 0.02, turn: [0, -0.75, 0] })
    .limb(frontR, SHOULDER, ELBOW, 0.0185, 0.0125, { twin: frontL, blend: 0.02 })
    .limb(frontR, ELBOW, HAND, 0.0142, 0.0085, { twin: frontL, blend: 0.008 });
  // Schuif de plooi naar de huid toe.
  const folds = FOLD.map(([x, y, z]): Point => {
    const [nx, ny, nz] = clay.normal(x, y, z, 0.004);
    const d = clay.distance(x, y, z) + 0.0012;
    return [x - nx * d, y - ny * d, z - nz * d];
  });
  for (let i = 1; i < folds.length; i++) clay.limb(i === 1 ? head : body, folds[i - 1]!, folds[i]!, 0.0056 - i * 0.0005, 0.0051 - i * 0.0005, { twin: i === 1 ? head : body, blend: 0.006 });
  const out = (far: number): Point => onHead([EYE.at[0] + EYE.gaze[0] * far, EYE.at[1] + EYE.gaze[1] * far, EYE.at[2] + EYE.gaze[2] * far]);
  clay
    .ball(head, out(EYE.radius * 0.95), [0.0215, 0.0132, 0.0185], { twin: head, blend: 0.0035, cut: true, turn: [0, Math.atan2(-EYE.gaze[2], EYE.gaze[0]), 0.1] })
    .ball(head, [EAR[0] + 0.003, EAR[1], EAR[2]], [0.0055, 0.0098, 0.0098], { twin: head, blend: 0.004, cut: true })
    .limb(head, [0.0125, 0.1045, -0.1425], [0.0145, 0.1025, -0.1375], 0.0022, 0.0016, { twin: head, blend: 0.0025, cut: true });
  for (let i = 1; i < MOUTH.length; i++) clay.limb(head, MOUTH[i - 1]!, MOUTH[i]!, 0.0012, 0.0012, { twin: head, blend: 0.009, cut: true });
  for (const tip of FINGERS) digit(clay, frontR, frontL, HAND, tip, 0.0046);
  return { clay, folds };
}

/** Onderbeen en voet draaien los van de dij. Een ronde knie zit om het gewricht heen, dus er is geen gat. */
const shin = () => new Clay()
  .limb(bone('kneeR'), KNEE, HEEL, 0.0168, 0.0098, { twin: bone('kneeL') })
  .ball(bone('kneeR'), [0.1105, 0.056, 0.045], [0.0165, 0.0175, 0.034], { twin: bone('kneeL'), blend: 0.014, turn: [0.45, -0.1, 0] });

function foot(): Clay {
  const [right, twin] = [bone('ankleR'), bone('ankleL')];
  const clay = new Clay()
    .limb(right, HEEL, INSTEP, 0.0102, 0.0082, { twin })
    .ball(right, [INSTEP[0], 0.0075, INSTEP[2] - 0.004], [0.0125, 0.0062, 0.012], { twin, blend: 0.008 });
  for (const tip of TOES) digit(clay, right, twin, INSTEP, tip, 0.005);
  return clay;
}

const COLORS = { back: '#5c6230', head: '#666c37', flank: '#87804a', belly: '#cdc6a0', fold: '#a89a55', leg: '#656838', foot: '#7f7a48', web: '#8f8550', ear: '#6b5a34', lid: '#a0914c' };
const C = Object.fromEntries(Object.entries(COLORS).map(([name, color]) => [name, new THREE.Color(color)])) as Record<keyof typeof COLORS, THREE.Color>;

/** Strepen dwars over een poot: boven nul is donker. */
const bars = (along: number, count: number) => Math.sin(along * Math.PI * 2 * count) - 0.35;
/** Hoe ver een plek is op de weg van het ene naar het andere punt. */
const share = ([x, y, z]: Point, [a, b, c]: Point, [px, py, pz]: Point) => {
  const [dx, dy, dz] = [a - x, b - y, c - z];
  return ((px - x) * dx + (py - y) * dy + (pz - z) * dz) / (dx * dx + dy * dy + dz * dz);
};
/** Het donkere masker achter het oog. */
const MASK: readonly Point[] = [[0.07, 0.117, -0.052], [0.08, 0.1, -0.035], [0.079, 0.088, -0.014]];

/** De kleur van de huid. `uv` is hoeveel bulten en hoeveel vlekken er op een plek zitten. */
const hide = (folds: readonly Point[]) => ({ x, y, z, normal, pull }: Spot): Look => {
  const side = Math.abs(x);
  const here: Point = [side, y, z];
  const [thigh, calf, sole, arm] = ([['hipL', 'hipR'], ['kneeL', 'kneeR'], ['ankleL', 'ankleR'], ['frontL', 'frontR']] as const).map(([left, right]) => pull(bone(left)) + pull(bone(right))) as [number, number, number, number];
  const limbs = Math.min(1, thigh + calf + sole + arm);
  const finger = arm * smooth(0.03, 0.01, y);
  // Van boven groen, naar de buik toe eerst okergeel en dan roomwit.
  const low = limbs > 0.5 ? smooth(-0.35, -0.8, normal[1]) : Math.max(smooth(-0.15, -0.6, normal[1]), smooth(0.074, 0.058, y) * smooth(-0.02, -0.05, z));
  const color = C.back.clone().lerp(C.head, pull(bone('head'))).lerp(C.leg, limbs);
  color.lerp(C.flank, smooth(0.25, -0.55, normal[1]) * (1 - limbs * 0.4)).lerp(C.foot, Math.max(sole, finger) * 0.7).lerp(C.belly, low);
  const toFold = toLine(side, y, z, folds).far;
  const toEar = apart(side, y, z, EAR);
  const mouth = toLine(side, y, z, MOUTH);
  color.lerp(C.fold, smooth(0.0062, 0.0025, toFold) * (1 - limbs) * 0.85);
  color.lerp(C.ear, smooth(0.0112, 0.009, toEar) * 0.8);
  color.lerp(C.lid, smooth(EYE.radius + 0.0052, EYE.radius + 0.0025, apart(side, y, z, eyeSpot)) * 0.8);
  // De bek zelf tekent de shader: een lijn is veel dunner dan de mazen.
  const isMouth = pull(bone('head')) + pull(bone('throat')) > 0.5 ? smooth(-0.042, -0.05, z) : 0;

  let mark = Math.max(-1, Math.min(1, (0.0175 - toLine(side, y, z, MASK).far) * 60));
  if (thigh > 0.5) mark = bars(share(HIP, KNEE, here), 2.2);
  else if (calf > 0.5) mark = bars(share(KNEE, HEEL, here), 2.6);
  else if (sole > 0.5) mark = bars(share(HEEL, TOES[3]!, here), 3.2);
  else if (arm > 0.5) mark = bars(y * 14, 1.9);
  if (toEar < 0.0095) mark = -0.6;
  const spotty = (1 - low) * (1 - limbs) * smooth(0.004, 0.012, mouth.far) * smooth(0.003, 0.009, toFold);
  return { color, mark: mix(mark, -1, low), thin: Math.max(sole, finger) * 0.35, wet: isMouth, fur: mouth.above, uv: [mix(1, 0.35, low) * smooth(0.012, 0.018, toEar), spotty] };
};

/** Vliezen tussen de tenen, dun genoeg om de zon door te laten. */
function addWebs(pelt: Pelt, rows: number): void {
  const look: Look = { color: C.web, thin: 1, uv: [0.3, 0.4] };
  for (const side of [-1, 1]) for (let i = 1; i < TOES.length; i++) {
    const [one, two] = [TOES[i - 1]!, TOES[i]!];
    pelt.sheet('skin', 4, rows, (u, v) => {
      const across = side > 0 ? u : 1 - u;
      // Tussen twee tenen hangt het vlies in een boog terug.
      const arch = Math.sin(across * Math.PI);
      const far = v * (0.86 - arch * 0.34);
      const at = (c: 0 | 2) => mix(INSTEP[c], mix(one[c], two[c], across), far);
      return [side * at(0), 0.0042 + arch * 0.0012 * v, at(2)];
    }, () => ({ look, bones: [bone(side < 0 ? 'ankleL' : 'ankleR')], weights: [1] }));
  }
}

/** Een natte huid met korrels, wratten en vlekken. De korrels zitten vast aan de huid zelf, dus ze rekken niet uit. */
function hideMaterial(): THREE.MeshPhysicalMaterial {
  return finish(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.58, clearcoat: 0.45, clearcoatRoughness: 0.24, side: THREE.DoubleSide }), {
    patches: 0,
    key: 'kikker',
    extend: (shader) => {
      Object.assign(shader.uniforms, { grains: { value: hairs() } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec2 extra;
          attribute vec4 fur;
          varying vec2 vExtra;
          varying vec2 vBumps;
          varying vec3 vRoot;
          varying float vMouth;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvExtra = extra; vBumps = uv; vRoot = position; vMouth = fur.w;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler3D grains;
          varying vec2 vExtra;
          varying vec2 vBumps;
          varying vec3 vRoot;
          varying float vMouth;
          // Hoe hoog de huid hier is: fijne korrels met hier en daar een wrat.
          float bumps( vec3 at ) {
            float fine = texture( grains, at * 31.0 ).r;
            float wart = smoothstep( 0.86, 1.0, texture( grains, at * 6.6 + 0.3 ).r );
            return fine * 0.4 + wart * 1.1;
          }`)
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SUN_THROUGH}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float grit = bumps( vRoot );
          vec4 cloud = texture( grains, vRoot * 2.1 );
          vec4 small = texture( grains, vRoot * 7.0 + 0.5 );
          // Grillige vlekken met een rafelrand en daar vlak omheen een lichte zoom.
          float ragged = ( texture( grains, vRoot * 17.0 ).b - 0.5 ) * 0.09 + ( grit - 0.3 ) * 0.035;
          float blot = cloud.b * 0.5 + small.a * 0.36 + small.b * 0.14 + ragged;
          float spot = max( ( blot - 0.575 ) * 12.0, 0.0 ) * smoothstep( 0.1, 0.6, vBumps.y );
          spot = max( spot, ( vExtra.x + ( small.b - 0.5 ) * 1.9 + ragged * 7.0 ) * 1.3 );
          float dark = smoothstep( 0.2, 0.85, spot );
          float hem = smoothstep( - 0.1, 0.3, spot ) * ( 1.0 - dark ) * step( 0.001, spot );
          diffuseColor.rgb *= 0.74 + 0.36 * small.a + 0.3 * cloud.a;
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.2, 1.12, 0.95 ), hem * 0.5 );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.052, 0.038, 0.014 ) * ( 0.6 + 0.8 * small.a ), dark * 0.84 );
          diffuseColor.rgb *= mix( 1.0, 0.78 + 0.4 * smoothstep( 0.0, 0.5, grit ), vBumps.x );
          // De bek: een donkere spleet met een lichte bovenlip.
          float jaw = saturate( - vExtra.y );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.38, 0.2 ), jaw * smoothstep( 0.001, 0.003, vMouth ) * smoothstep( 0.0095, 0.005, vMouth ) * 0.5 );
          float slit = jaw * ( 1.0 - smoothstep( 0.0006, 0.0021, abs( vMouth ) ) );
          diffuseColor.rgb *= 1.0 - slit * 0.86;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 lean = vec3( bumps( vRoot + vec3( 0.0005, 0.0, 0.0 ) ), bumps( vRoot + vec3( 0.0, 0.0005, 0.0 ) ), bumps( vRoot + vec3( 0.0, 0.0, 0.0005 ) ) ) - grit;
          normal = normalize( normal - lean * vBumps.x * 0.95 );`)
        .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
          // Het laagje slijm vult de kuiltjes voor een deel op.
          clearcoatNormal = normalize( mix( clearcoatNormal, normal, 0.8 ) );`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          reflectedLight.directDiffuse += sunThrough( normalize( vNormal ), geometryViewDir ) * diffuseColor.rgb * vec3( 1.5, 1.2, 0.6 ) * max( vExtra.y, 0.0 ) * 1.6;`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          reflectedLight.indirectDiffuse *= mix( 1.0, 0.7 + 0.3 * smoothstep( 0.0, 0.5, grit ), vBumps.x );
          clearcoatSpecularIndirect *= 0.5 * ( 1.0 - slit );
          clearcoatSpecularDirect *= 1.0 - slit;`);
    },
  });
}

/** De hele huid. `fine` heeft fijne mazen rond de ogen en de tenen; de andere is voor ver weg. */
function wrap(fine: boolean): THREE.BufferGeometry {
  const pelt = new Pelt();
  const { clay, folds } = torso();
  const look = hide(folds);
  const paint = (cast: Cast) => pelt.cast('skin', cast, look);
  const cell = (near: number, far: number) => (fine ? near : far);
  const eyes = (x: number, y: number, z: number) => Math.max(EYE.radius + 0.0085 - apart(Math.abs(x), y, z, eyeSpot), 0.0145 - apart(Math.abs(x), y, z, EAR));
  const face = (z: number) => -0.052 - z;
  const hands = (x: number, y: number) => Math.min(0.02 - y, Math.abs(x) - 0.045);
  const rest = (x: number, y: number, z: number) => Math.min(fine ? -eyes(x, y, z) : 1, -hands(x, y));
  const soft = 0.012;
  if (fine) paint(clay.cast({ cell: 0.0036, within: eyes, box: [[-0.1, 0.075, -0.12], [0.1, 0.18, -0.01]] }, soft));
  paint(clay.cast({ cell: cell(0.0048, 0.0095), within: (x, y, z) => Math.min(face(z), rest(x, y, z)) }, soft));
  paint(clay.cast({ cell: cell(0.0072, 0.0155), within: (x, y, z) => Math.min(-face(z), rest(x, y, z)) }, soft));
  paint(clay.cast({ cell: cell(0.0034, 0.0066), within: (x, y) => hands(x, y), box: [[-0.13, -0.01, -0.13], [0.13, 0.034, 0]] }, soft));
  paint(shin().cast({ cell: cell(0.0072, 0.0125) }, soft));
  paint(foot().cast({ cell: cell(0.0036, 0.0068) }, soft));
  addWebs(pelt, fine ? 5 : 2);
  return pelt.scale(SIZE).shape();
}

/** Eén meter lang; de animatie maakt hem korter. Aan het eind een kleverige knots. */
function tongueShape(): THREE.BufferGeometry {
  const profile = [[0, 0], [0.012, 0], [0.0105, 0.3], [0.009, 0.8], [0.013, 0.92], [0.021, 0.96], [0.0225, 1], [0.018, 1.04], [0.008, 1.06], [0, 1.063]] as const;
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14).rotateX(-Math.PI / 2).scale(1, 0.7, 1);
}

const LEG: readonly (readonly [Point, Point])[] = [[HIP, KNEE], [KNEE, HEEL], [HEEL, TOES[3]!]];
/** Zo wijzen dij, onderbeen en voet als een kikker gestrekt door de lucht gaat. Rechts; links is het spiegelbeeld. */
const STRETCHED: readonly Point[] = [[0.62, -0.2, 0.76], [0.2, -0.24, 0.95], [0.06, -0.34, 0.94]];

/** Hoe ver heup, knie en enkel daarvoor elk draaien ten opzichte van het gewricht erboven. */
function unfold(side: number): THREE.Quaternion[] {
  const turns = LEG.map(([from, to], i) => {
    const rest = new THREE.Vector3(side * (to[0] - from[0]), to[1] - from[1], to[2] - from[2]).normalize();
    const [x, y, z] = STRETCHED[i]!;
    return new THREE.Quaternion().setFromUnitVectors(rest, new THREE.Vector3(side * x, y, z).normalize());
  });
  return turns.map((turn, i) => (i ? turns[i - 1]!.clone().invert().multiply(turn) : turn.clone()));
}

function createParts() {
  const material = hideMaterial();
  const layers = (fine: boolean) => [{ shape: wrap(fine), material }];
  return {
    near: quality().tier === 'laag' ? null : layers(true),
    far: layers(false),
    eyes: eyeShape(EYE.at, EYE.radius, EYE.gaze),
    tongue: tongueShape(),
    wet: finish(new THREE.MeshPhysicalMaterial({ color: '#a5434d', roughness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.15 })),
    unfolding: [unfold(-1), unfold(1)],
  };
}

let parts: ReturnType<typeof createParts> | null = null;
/** Hoe de gewrichten staan als de kikker zit. */
const resting: THREE.Matrix4[] = [];
/** Verder weg dan dit zie je losse tenen toch niet. In meters. */
const FAR = 5;
const STILL = new THREE.Quaternion();
const SIDEWAYS = new THREE.Vector3(1, 0, 0);

export class FrogModel extends AnimalModel {
  private readonly body = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly throat: THREE.Group;
  /** De poten: die blijven staan als het lijf een beetje meedraait. */
  private readonly stand = new THREE.Group();
  /** Per achterpoot de heup, de knie en de enkel, en hoe ver die openklappen. */
  private readonly hind: THREE.Group[][];
  private readonly unfolding: THREE.Quaternion[][];
  private readonly front: THREE.Group[];
  private readonly tongue: THREE.Group;
  private readonly tilt = new THREE.Quaternion();

  constructor() {
    super(0.46, 0.5);
    const p = (parts ??= createParts());
    const pivot = (parent: THREE.Object3D, [x, y, z]: Point, [px, py, pz]: Point = [0, 0, 0]) => {
      const group = new THREE.Group();
      group.position.set(x - px, y - py, z - pz);
      parent.add(group);
      return group;
    };
    const flip = ([x, y, z]: Point, side: number): Point => [x * side, y, z];
    this.body.scale.setScalar(SIZE);
    this.root.add(this.body);
    this.head = pivot(this.body, [0, NECK.y, NECK.z]);
    this.throat = pivot(this.head, [0, -0.012, -0.045]);
    this.body.add(this.stand);
    this.hind = [-1, 1].map((side) => {
      const hip = pivot(this.stand, flip(HIP, side));
      const knee = pivot(hip, flip(KNEE, side), flip(HIP, side));
      return [hip, knee, pivot(knee, flip(HEEL, side), flip(KNEE, side))];
    });
    this.unfolding = p.unfolding;
    this.front = [-1, 1].map((side) => pivot(this.stand, flip(SHOULDER, side)));
    this.tongue = this.joint(this.head, 0, 0.082 - NECK.y, -0.135 - NECK.z, p.tongue, p.wet);
    this.tongue.visible = false;
    const [left, right] = this.hind as [THREE.Group[], THREE.Group[]];
    const skeleton = skeletonOf(this.root, [this.body, this.head, this.throat, ...left.flatMap((joint, i) => [joint, right[i]!]), ...this.front], resting);
    const lod = new THREE.LOD();
    if (p.near) lod.addLevel(dress(p.near, skeleton)).addLevel(dress(p.far, skeleton), FAR, 0.08);
    else lod.addLevel(dress(p.far, skeleton));
    this.root.add(lod);
    this.part(this.head, p.eyes, eyeMaterial('frog'));
  }

  protected mouth() {
    return { parent: this.head, at: [0, 0.082 - NECK.y, -0.14 - NECK.z] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, time, peck, attack, look, walking, distance, dance, beat, trick, trickTime } = motion;
    // Een aanval: de tong schiet naar voren. Bij zijn emote steekt hij hem uit, en wiebelt ermee.
    const out = trick * (0.11 + Math.sin(trickTime * 9) * 0.025);
    this.tongue.visible = attack > 0.02 || trick > 0.02;
    this.tongue.scale.z = Math.max(0.01, attack * 0.32, out);
    this.tongue.rotation.set(-0.3 * trick, Math.sin(trickTime * 6) * 0.3 * trick, 0);
    // Sprongen met gestrekte achterpoten.
    const hop = hopPhase(distance, 1.5);
    const lift = Math.sin(hop * Math.PI) * walking;
    const lean = Math.cos(hop * Math.PI) * walking;
    const stretch = Math.max(air, jump);
    // Schuin staan duwt de poten omlaag, dus dan gaat het lijf iets omhoog.
    this.body.position.y = lift * 0.15 + Math.abs(lean) * 0.045 - peck * 0.012;
    this.body.rotation.x = lean * 0.35 - peck * 0.3 + stretch * 0.3;
    this.body.rotation.z = this.head.rotation.x = 0;
    this.lookAside(look, TWIST, this.head, this.body, this.stand);
    // Bij de afzet klappen dij, onderbeen en voet na elkaar open.
    const reach = Math.min(1, lift * 1.1 + stretch);
    this.hind.forEach((leg, side) => leg.forEach((joint, i) => {
      joint.quaternion.slerpQuaternions(STILL, this.unfolding[side]![i]!, reach);
      if (i === 0) joint.quaternion.premultiply(this.tilt.setFromAxisAngle(SIDEWAYS, peck * 0.25 - lean * 0.3));
    }));
    for (const leg of this.front) leg.rotation.x = lift * 0.7 - lean * 0.3 + stretch * 0.5 + peck * 0.25;
    // Een kikker ademt met zijn keel: korte pufjes, en dan even niets.
    const puff = Math.max(0, Math.sin(time * 9)) * smooth(-0.35, 0.3, Math.sin(time * 1.3));
    this.throat.scale.set(1 + puff * 0.05, 1 + puff * 0.32, 1 + puff * 0.06);
    this.sway(motion, 0.05, 0.4, this.head, this.body, this.stand);
    const step = Math.sin(beat * Math.PI) * dance;
    this.front[0]!.rotation.x += Math.max(0, step);
    this.front[1]!.rotation.x += Math.max(0, -step);
  }
}
