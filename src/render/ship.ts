import * as THREE from 'three';
import { inMetres } from './metric';
import { merge } from './shapes';
import { quality } from './quality';

/**
 * Hoe licht elk deel van het beeld is, vergeleken met het brons zelf. De romp is donker, de gladde band glimt, en op
 * de zeilen is het koper door de regen lichtgroen uitgeslagen.
 */
const TONES = {
  hull: [1.75, 1.45, 1.15], band: [3.9, 3.1, 1.95], seam: [0.75, 0.66, 0.55], deck: [2, 1.75, 1.4], wood: [1.9, 1.6, 1.25], sail: [3.5, 3.95, 3.35], shade: [2.7, 3.2, 2.75], rope: [1.15, 1.05, 0.9], dark: [0.45, 0.45, 0.45], gold: [4.4, 3.4, 1.9],
} as const;
type Tone = keyof typeof TONES;

const { lerp, clamp } = THREE.MathUtils;
const twice = [-1, 1] as const;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const isRich = () => quality().detail > 0.5;

/** Maakt een vorm klaar om samen te voegen: losse driehoeken met een kleur, met de normalen zoals ze waren. Een `tone` die van de plek afhangt, geldt per vakje van twee driehoeken. */
function cast(source: THREE.BufferGeometry, tone: Tone | ((p: THREE.Vector3) => Tone)): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  const { position } = geometry.attributes;
  const colors = new Float32Array(position!.count * 3);
  const [middle, corner] = [at(0, 0, 0), at(0, 0, 0)];
  const each = typeof tone === 'function' ? 6 : position!.count;
  for (let i = 0; i < position!.count; i += each) {
    let own: Tone;
    if (typeof tone === 'function') {
      middle.set(0, 0, 0);
      for (let k = 0; k < each; k++) middle.add(corner.fromBufferAttribute(position!, i + k));
      own = tone(middle.divideScalar(each));
    } else own = tone;
    for (let k = 0; k < each; k++) colors.set(TONES[own], (i + k) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'color'].includes(name)) geometry.deleteAttribute(name);
  return geometry;
}

/** Een rondhout of touw tussen twee punten. */
function spar(from: THREE.Vector3, to: THREE.Vector3, r: number, tone: Tone, end = r * 0.75, sides = 8): THREE.BufferGeometry {
  const way = to.clone().sub(from);
  const shape = new THREE.CylinderGeometry(end, r, way.length(), sides, 1, r < 0.004);
  shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(at(0, 1, 0), way.clone().normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return cast(shape, tone);
}
/** Staand want is dik genoeg om te gieten, en dun genoeg om doorheen te kijken. */
const rope = (from: THREE.Vector3, to: THREE.Vector3, r = 0.0017) => spar(from, to, r, 'rope', r, 3);
/** Een touw dat doorhangt. */
function slack(from: THREE.Vector3, to: THREE.Vector3, sag: number, r = 0.0015): THREE.BufferGeometry[] {
  const steps = 6;
  const point = (i: number) => from.clone().lerp(to, i / steps).add(at(0, -sag * 4 * (i / steps) * (1 - i / steps), 0));
  return Array.from({ length: steps }, (_, i) => rope(point(i), point(i + 1), r));
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, tone: Tone, tilt = 0) => cast(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), tone);
/** Een houten blok waar een touw doorheen loopt. */
const pulley = (p: THREE.Vector3, r = 0.0062) => cast(new THREE.SphereGeometry(r, 7, 5).scale(0.6, 1.15, 0.95).translate(p.x, p.y, p.z), 'wood');

/** Een vlak van `rows` bij `columns` punten, met vloeiende normalen. */
function sheet(rows: number, columns: number, point: (down: number, across: number) => THREE.Vector3, tone: Tone | ((p: THREE.Vector3) => Tone), downs?: readonly number[], acrosses?: readonly number[]): THREE.BufferGeometry {
  const [v, u] = [downs ?? Array.from({ length: rows + 1 }, (_, i) => i / rows), acrosses ?? Array.from({ length: columns + 1 }, (_, i) => i / columns)];
  const points = v.flatMap((down) => u.map((across) => point(down, across)));
  const index: number[] = [];
  for (let i = 0; i < v.length - 1; i++) for (let j = 0; j < u.length - 1; j++) {
    const [a, b, c, d] = [i * u.length + j, i * u.length + j + 1, (i + 1) * u.length + j, (i + 1) * u.length + j + 1];
    index.push(a, c, b, b, c, d);
  }
  const shape = new THREE.BufferGeometry().setFromPoints(points);
  shape.setIndex(index);
  shape.computeVertexNormals();
  return cast(shape, tone);
}

/** Doorsneden van achter naar voren: plek, halve breedte, hoogte van de reling en van de kiel. */
const STATIONS = [
  [-0.6, 0.1, 0.36, 0.16], [-0.52, 0.135, 0.34, 0.05], [-0.3, 0.165, 0.3, 0.01], [0, 0.175, 0.28, 0],
  [0.28, 0.16, 0.29, 0], [0.46, 0.105, 0.32, 0.03], [0.56, 0.045, 0.345, 0.1], [0.61, 0.006, 0.36, 0.2],
] as const;
const LENGTH = { from: STATIONS[0][0], to: STATIONS.at(-1)![0] };

/** Een vloeiende lijn door punten met oplopende x. */
function through(points: readonly (readonly [number, number])[]): (x: number) => number {
  return (x) => {
    let i = 0;
    while (i < points.length - 2 && x > points[i + 1]![0]) i++;
    const [p, q] = [points[i]!, points[i + 1]!];
    const slope = (k: number) => {
      const [a, b] = [points[Math.max(0, k - 1)]!, points[Math.min(points.length - 1, k + 1)]!];
      return (b[1] - a[1]) / (b[0] - a[0]);
    };
    const [wide, t] = [q[0] - p[0], clamp((x - p[0]) / (q[0] - p[0]), 0, 1)];
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * p[1] + (t3 - 2 * t2 + t) * wide * slope(i) + (3 * t2 - 2 * t3) * q[1] + (t3 - t2) * wide * slope(i + 1);
  };
}
const widthAt = through(STATIONS.map(([z, w]) => [z, w] as const));
const railAt = through(STATIONS.map(([z, , rail]) => [z, rail] as const));
const keelAt = through(STATIONS.map(([z, , , keel]) => [z, keel] as const));
/** Hoe breed de romp is van de kiel (0) tot de reling (1). */
const bellyAt = through([[0, 0.1], [0.12, 0.44], [0.25, 0.72], [0.4, 0.92], [0.55, 1.02], [0.8, 1.03], [1, 1]]);

/** Een plek op de huid van het schip. `out` is hoe ver hij daar nog buiten steekt. */
function skin(z: number, up: number, side: number, out = 0): THREE.Vector3 {
  const [keel, rail] = [keelAt(z), railAt(z)];
  return at(side * (Math.max(0.004, widthAt(z)) * bellyAt(up) + out), keel + (rail - keel) * up - out * (1 - up) * 0.6, z);
}

/** Zeven gangen planken onder het berghout, en daarboven de band met de geschutspoorten. */
const STRAKES = 13;
const PORTS = [-0.4, -0.26, -0.12, 0.02, 0.16, 0.3] as const;
const PORT_UP = 0.7;

function hull(): THREE.BufferGeometry[] {
  const fine = isRich();
  const downs: number[] = [];
  // Drie rijen punten per plank: de naad, en vlak erboven en eronder.
  for (let i = 0; i <= STRAKES; i++) for (const off of fine ? [-0.055, 0, 0.055] : [0]) {
    const up = (i + off) / STRAKES;
    if (up >= 0 && up <= 1) downs.push(up);
  }
  const relief = (up: number) => {
    const seam = Math.abs(up * STRAKES - Math.round(up * STRAKES));
    const wale = (up > 0.575 && up < 0.65) || (up > 0.83 && up < 0.89) ? 0.0042 : 0;
    return wale - (fine && seam < 0.02 && up > 0.02 && up < 0.98 ? 0.0024 : 0);
  };
  const columns = fine ? 46 : 16;
  const parts = twice.map((side) => sheet(0, 0, (up, along) => skin(lerp(LENGTH.from, LENGTH.to, along), up, side, relief(up)),
    (p) => {
      const up = (p.y - keelAt(p.z)) / (railAt(p.z) - keelAt(p.z));
      // In de naden tussen de planken blijft het brons donker.
      if (fine && up > 0.03 && up < 0.97 && Math.abs(up * STRAKES - Math.round(up * STRAKES)) < 0.05) return 'seam';
      return up > 0.65 && up < 0.83 ? 'band' : 'hull';
    }, side > 0 ? downs : [...downs].reverse(), Array.from({ length: columns + 1 }, (_, i) => i / columns)));

  // De reling: een dikke lijst die de vorm van het schip volgt, op korte stijltjes.
  const steps = fine ? 40 : 14;
  for (const side of twice) for (let i = 0; i < steps; i++) {
    const [z0, z1] = [lerp(LENGTH.from, LENGTH.to, i / steps), lerp(LENGTH.from, LENGTH.to, (i + 1) / steps)];
    parts.push(spar(skin(z0, 1, side).add(at(0, 0.003, 0)), skin(z1, 1, side).add(at(0, 0.003, 0)), 0.0062, 'gold', 0.0062, 6));
    if (fine) parts.push(spar(skin(z0, 0.61, side, 0.004), skin(z1, 0.61, side, 0.004), 0.0042, 'hull', 0.0042, 5));
  }

  // De spiegel achteraan: ramen op een rij onder een versierde lijst.
  const [stern] = STATIONS;
  const transom = (up: number, across: number, out = 0) => at((across * 2 - 1) * stern[1] * (0.1 + up * 0.92), stern[3] + (stern[2] - stern[3]) * up, stern[0] - 0.012 * Math.sin(across * Math.PI) - out);
  parts.push(sheet(8, 12, (down, across) => transom(1 - down, across), (p) => (p.y > 0.26 && p.y < 0.335 ? 'band' : 'hull')));
  for (let i = 0; i < 4; i++) {
    const p = transom(0.68, 0.2 + i * 0.2, 0.002);
    parts.push(box(0.026, 0.034, 0.006, p.x, p.y, p.z, 'gold'), box(0.019, 0.026, 0.0085, p.x, p.y, p.z, 'dark'));
    parts.push(box(0.0025, 0.027, 0.0105, p.x, p.y, p.z, 'gold'), box(0.02, 0.0025, 0.0105, p.x, p.y, p.z, 'gold'));
  }
  for (const [up, r] of [[0.44, 0.0045], [0.9, 0.0055], [1.03, 0.0075]] as const) {
    for (let i = 0; i < 10; i++) parts.push(spar(transom(up, i / 10, 0.004), transom(up, (i + 1) / 10, 0.004), r, 'gold', r, 6));
  }
  parts.push(spar(at(0, 0.365, -0.614), at(0, 0.395, -0.62), 0.004, 'dark', 0.004, 6), cast(new THREE.CylinderGeometry(0.012, 0.009, 0.026, 6).translate(0, 0.407, -0.62), 'gold'), cast(new THREE.ConeGeometry(0.014, 0.014, 6).translate(0, 0.427, -0.62), 'gold'));

  // Kiel, roer met scharnieren, en de scheg met het boegbeeld.
  parts.push(box(0.022, 0.04, 0.98, 0, 0.002, -0.045, 'hull'));
  parts.push(box(0.016, 0.26, 0.062, 0, 0.13, -0.617, 'hull', 0.06));
  for (const y of [0.05, 0.13, 0.21]) parts.push(box(0.022, 0.009, 0.055, 0, y, -0.6, 'gold'));
  const stem = new THREE.CatmullRomCurve3([at(0, 0.0, 0.42), at(0, 0.035, 0.52), at(0, 0.13, 0.592), at(0, 0.24, 0.632), at(0, 0.32, 0.668), at(0, 0.365, 0.7)]);
  const shin = new THREE.TubeGeometry(stem, 18, 0.013, 7, false);
  parts.push(cast(shin.scale(0.75, 1, 1), 'hull'));
  parts.push(cast(new THREE.SphereGeometry(0.0125, 10, 8).scale(0.9, 1.25, 0.9).translate(0, 0.402, 0.708), 'gold'), cast(new THREE.CylinderGeometry(0.008, 0.017, 0.05, 10).rotateX(0.35).translate(0, 0.372, 0.698), 'gold'));
  for (const side of twice) {
    parts.push(spar(skin(0.52, 0.93, side, 0.004), at(side * 0.008, 0.352, 0.69), 0.0045, 'gold', 0.0035, 6), spar(skin(0.52, 0.72, side, 0.004), at(side * 0.008, 0.3, 0.655), 0.0045, 'gold', 0.0035, 6));
    // Kraanbalk met het anker eraan.
    const cat = skin(0.45, 0.98, side);
    const end = at(cat.x + side * 0.05, cat.y + 0.02, 0.478);
    parts.push(spar(cat, end, 0.0065, 'wood', 0.006, 6), rope(end, at(end.x - side * 0.006, 0.29, 0.468)));
    const foot = at(end.x - side * 0.012, 0.165, 0.45);
    parts.push(spar(at(end.x - side * 0.006, 0.288, 0.468), foot, 0.0045, 'dark', 0.0055, 6), spar(at(foot.x, 0.27, 0.436), at(foot.x, 0.276, 0.496), 0.005, 'wood', 0.005, 6));
    const arms = new THREE.TorusGeometry(0.04, 0.0048, 6, 12, Math.PI * 0.8).rotateZ(Math.PI * 1.1).rotateY(Math.PI / 2).translate(foot.x, foot.y + 0.036, foot.z);
    parts.push(cast(arms, 'dark'));
  }
  return parts;
}

function guns(): THREE.BufferGeometry[] {
  return twice.flatMap((side) => PORTS.flatMap((z) => {
    const p = skin(z, PORT_UP, side);
    // De romp loopt naar voren en naar achteren smaller toe, dus elke poort staat een beetje gedraaid.
    const turn = Math.atan2(widthAt(z + 0.02) - widthAt(z - 0.02), 0.04) * -side;
    const set = (shape: THREE.BufferGeometry, tone: Tone) => cast(shape.rotateY(turn).translate(p.x, p.y, p.z), tone);
    return [
      set(new THREE.BoxGeometry(0.009, 0.047, 0.05), 'hull'), set(new THREE.BoxGeometry(0.0115, 0.035, 0.038), 'dark'),
      // Het luik staat open, met twee touwtjes omhoog.
      set(new THREE.BoxGeometry(0.004, 0.036, 0.04).translate(0, 0.018, 0).rotateZ(-side * 1.15).translate(side * 0.004, 0.024, 0), 'band'),
      set(new THREE.CylinderGeometry(0.0062, 0.0085, 0.046, 9).rotateZ(-side * (Math.PI / 2)).translate(side * 0.02, -0.002, 0), 'dark'),
      set(new THREE.TorusGeometry(0.0062, 0.0019, 5, 9).rotateY(Math.PI / 2).translate(side * 0.042, -0.002, 0), 'dark'),
    ];
  }));
}

function deck(): THREE.BufferGeometry[] {
  const fine = isRich();
  const level = (z: number) => railAt(z) - 0.032;
  const seams = 11;
  const across = Array.from({ length: seams + 1 }, (_, i) => (fine ? [-0.08, 0, 0.08] : [0]).map((off) => (i + off) / seams)).flat().filter((u) => u >= 0 && u <= 1);
  const parts = [sheet(fine ? 24 : 8, 0, (along, u) => {
    const z = lerp(LENGTH.from + 0.01, LENGTH.to - 0.02, along);
    const groove = fine && Math.abs(u * seams - Math.round(u * seams)) < 0.02 ? 0.0016 : 0;
    return at((u * 2 - 1) * widthAt(z) * 0.985, level(z) + 0.006 * Math.cos((u - 0.5) * Math.PI) - groove, z);
  }, 'deck', undefined, across)];
  // Luiken met roosters, de kajuit met een koekoek, het stuurrad, de kaapstander en een sloep.
  const hatch = (z: number, w: number, d: number) => {
    const y = level(z) + 0.012;
    parts.push(box(w, 0.018, d, 0, y, z, 'wood'), box(w - 0.012, 0.02, d - 0.012, 0, y, z, 'dark'));
    for (let i = 1; i < 6; i++) parts.push(box(0.003, 0.022, d - 0.01, (i / 6 - 0.5) * w, y, z, 'wood'), box(w - 0.01, 0.022, 0.003, 0, y, z + (i / 6 - 0.5) * d, 'wood'));
  };
  hatch(0.37, 0.07, 0.06);
  hatch(-0.09, 0.08, 0.07);
  parts.push(box(0.13, 0.05, 0.12, 0, level(-0.42) + 0.025, -0.42, 'wood'), box(0.144, 0.008, 0.134, 0, level(-0.42) + 0.053, -0.42, 'gold'), box(0.05, 0.016, 0.06, 0, level(-0.42) + 0.063, -0.42, 'dark'));
  const wheel = at(0, level(-0.51) + 0.034, -0.51);
  parts.push(cast(new THREE.TorusGeometry(0.02, 0.0028, 6, 16).translate(wheel.x, wheel.y, wheel.z), 'gold'), box(0.012, 0.03, 0.016, 0, wheel.y - 0.019, wheel.z - 0.012, 'wood'));
  for (let i = 0; i < 4; i++) parts.push(cast(new THREE.CylinderGeometry(0.0017, 0.0017, 0.058, 5).rotateZ((i * Math.PI) / 4).translate(wheel.x, wheel.y, wheel.z), 'gold'));
  parts.push(cast(new THREE.CylinderGeometry(0.021, 0.013, 0.036, 12).translate(0, level(-0.285) + 0.018, -0.285), 'wood'), cast(new THREE.CylinderGeometry(0.024, 0.024, 0.007, 12).translate(0, level(-0.285) + 0.038, -0.285), 'gold'));
  const boat = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.034, 0.03, 0.085).translate(0, level(0.07) + 0.012, 0.07);
  parts.push(cast(boat, 'band'), box(0.004, 0.004, 0.165, 0, level(0.07) + 0.042, 0.07, 'hull'));
  for (const z of [0.03, 0.11]) parts.push(box(0.085, 0.012, 0.009, 0, level(z) + 0.006, z, 'wood'));
  return parts;
}

/** Een vierkant zeil aan zijn ra: bol van de wind, met naden tussen de banen doek, reefbanden en een touw in de rand. */
function squareSail(z: number, low: number, high: number, half: number, tone: Tone): THREE.BufferGeometry[] {
  const fine = isRich();
  const foot = half * 1.05;
  const point = (down: number, u: number, out = 0) => {
    const across = u * 2 - 1;
    const belly = Math.sin(down * Math.PI * 0.8) * (1 - across * across * 0.6) * 0.075 + 0.004 * Math.sin(across * 9 + down * 4) * down;
    // Onderaan is het zeil rond uitgesneden, en aan de ra hangt het in kleine bochtjes.
    const cut = 0.018 * down * (1 - across * across) - 0.012 * down * across * across;
    const lace = down < 0.05 ? 0.0025 * Math.abs(Math.sin(u * Math.PI * 9)) : 0;
    return at(across * lerp(half * 0.95, foot, down), high - 0.006 - lace - (high - low - 0.006) * down + cut, z + 0.026 + belly + out);
  };
  const panels = Math.max(5, Math.round(half / 0.026));
  const across = Array.from({ length: panels + 1 }, (_, i) => (fine ? [-0.07, 0, 0.07] : [0]).map((off) => (i + off) / panels)).flat().filter((u) => u >= 0 && u <= 1);
  const bands = high - low > 0.18 ? [0.2, 0.36] : [0.24];
  const downs = (fine ? [0, 0.04, 0.1, ...bands.flatMap((b) => [b - 0.016, b - 0.012, b + 0.012, b + 0.016]), 0.46, 0.56, 0.66, 0.76, 0.86, 0.94, 0.965, 1] : [0, 0.25, 0.5, 0.75, 1]);
  const parts = [sheet(0, 0, (down, u) => {
    const isSeam = Math.abs(u * panels - Math.round(u * panels)) < 0.02;
    const isBand = bands.some((b) => Math.abs(down - b) < 0.013);
    return point(down, u, fine ? (isSeam ? 0.0024 : 0) + (isBand ? 0.0022 : 0) : 0);
  }, tone, downs, across)];
  // Touw in de rand, en knoopkoordjes om het zeil kleiner te maken.
  const edge = 12;
  for (let i = 0; i < edge; i++) {
    const [a, b] = [i / edge, (i + 1) / edge];
    for (const u of [0, 1]) parts.push(spar(point(a, u), point(b, u), 0.0027, 'shade', 0.0027, 5));
    parts.push(spar(point(1, a), point(1, b), 0.0027, 'shade', 0.0027, 5));
  }
  if (fine) for (const b of bands) for (let i = 0; i < panels * 2; i++) {
    const p = point(b, (i + 0.5) / (panels * 2), 0.003);
    parts.push(spar(p, at(p.x + 0.0015 * Math.sin(i * 5), p.y - 0.021, p.z + 0.004), 0.0012, 'rope', 0.0009, 4));
  }
  return parts;
}

interface MastPlan { z: number; tall: number }
const MASTS: readonly MastPlan[] = [{ z: 0.24, tall: 1.16 }, { z: -0.2, tall: 1.24 }];
const SAILS = [[0.42, 0.68, 0.25], [0.73, 0.94, 0.205], [0.97, 1.11, 0.15]] as const;
const TOP = 0.72;
const TREES = 0.955;

function mast({ z, tall }: MastPlan): THREE.BufferGeometry[] {
  const fine = isRich();
  const parts: THREE.BufferGeometry[] = [
    // Drie stengen boven elkaar, elk een stukje voor de vorige langs.
    spar(at(0, 0.2, z), at(0, TOP + 0.045, z), 0.0165, 'wood', 0.0125, 12), spar(at(0, TOP - 0.02, z + 0.017), at(0, TREES + 0.03, z + 0.012), 0.0105, 'wood', 0.008, 10),
    spar(at(0, TREES - 0.015, z + 0.02), at(0, tall, z + 0.012), 0.007, 'wood', 0.0035, 8), cast(new THREE.SphereGeometry(0.0075, 10, 6).scale(1, 0.7, 1).translate(0, tall, z + 0.012), 'gold'),
    box(0.03, 0.012, 0.045, 0, TOP + 0.045, z + 0.008, 'wood'), box(0.022, 0.009, 0.034, 0, TREES + 0.03, z + 0.014, 'wood'),
    // De mars: het platform halverwege, met een randje.
    cast(new THREE.CylinderGeometry(0.052, 0.04, 0.009, 18).scale(1, 1, 0.8).translate(0, TOP, z + 0.004), 'wood'),
    cast(new THREE.TorusGeometry(0.051, 0.0028, 6, 22).rotateX(Math.PI / 2).scale(1, 1, 0.8).translate(0, TOP + 0.006, z + 0.004), 'gold'),
    cast(new THREE.CylinderGeometry(0.02, 0.012, 0.03, 10).translate(0, TOP - 0.018, z + 0.002), 'wood'),
    box(0.074, 0.005, 0.007, 0, TREES, z + 0.02, 'wood'), box(0.074, 0.005, 0.007, 0, TREES, z + 0.002, 'wood'), box(0.006, 0.006, 0.036, 0, TREES - 0.004, z + 0.01, 'wood'),
  ];
  // Banden om de ondermast.
  for (const y of [0.36, 0.44, 0.52, 0.6]) parts.push(cast(new THREE.CylinderGeometry(0.0168, 0.0168, 0.007, 12).translate(0, y, z), 'dark'));

  // Het want: hoofdtouwen aan weerskanten met weeflijnen ertussen, waar matrozen in klimmen.
  const ladder = (side: number, feet: readonly THREE.Vector3[], heads: readonly THREE.Vector3[], rungs: number) => {
    feet.forEach((foot, i) => parts.push(rope(foot, heads[i]!, 0.0019)));
    const [first, last] = [0, feet.length - 1];
    for (let k = 1; k <= rungs; k++) {
      const t = k / (rungs + 1.6);
      parts.push(rope(feet[first]!.clone().lerp(heads[first]!, t).add(at(side * 0.0012, 0, 0)), feet[last]!.clone().lerp(heads[last]!, t).add(at(side * 0.0012, 0, 0)), 0.0013));
    }
  };
  for (const side of twice) {
    const count = fine ? 5 : 3;
    const feet = Array.from({ length: count }, (_, i) => {
      const back = z + 0.035 - (i * 0.13) / (count - 1);
      return at(side * (widthAt(back) * 1.03 + 0.016), railAt(back) - 0.012, back);
    });
    ladder(side, feet, feet.map((_, i) => at(side * 0.018, TOP - 0.02, z + 0.012 - i * 0.005)), fine ? 15 : 7);
    // De rust: een plank buiten de romp, met onder elk touw twee schijven.
    const middle = feet[Math.floor(count / 2)]!;
    parts.push(box(0.03, 0.0065, 0.165, middle.x - side * 0.008, middle.y - 0.006, z - 0.03, 'wood'));
    if (fine) for (const foot of feet) for (const up of [0.008, 0.026]) parts.push(cast(new THREE.CylinderGeometry(0.0058, 0.0058, 0.005, 8).rotateZ(Math.PI / 2).translate(foot.x - side * up * 0.32, foot.y + up, foot.z), 'dark'));
    for (const foot of feet) parts.push(rope(foot, skin(foot.z, 0.66, side, 0.004), 0.0016));
    const upper = [0.02, 0.002, -0.016].map((off) => at(side * 0.049, TOP + 0.008, z + off));
    ladder(side, upper, upper.map((_, i) => at(side * 0.012, TREES - 0.006, z + 0.016 - i * 0.003)), fine ? 8 : 4);
    // Pardoens schuin naar achteren, tot op de reling.
    const back = z - 0.14;
    parts.push(rope(at(side * widthAt(back), railAt(back), back), at(side * 0.004, TREES + 0.02, z + 0.01)), rope(at(side * widthAt(back - 0.025), railAt(back - 0.025), back - 0.025), at(side * 0.003, tall - 0.03, z + 0.012)));
  }

  // De zeilen, elk aan een ra die naar de punten dunner wordt.
  SAILS.forEach(([low, high, half], i) => {
    const reach = half + 0.02;
    parts.push(...squareSail(z, low, high, half, 'sail'));
    for (const side of twice) {
      const tip = at(side * reach, high, z + 0.022);
      parts.push(spar(at(0, high, z + 0.022), tip, 0.0098 - i * 0.0017, 'wood', 0.0045 - i * 0.0006, 8));
      // Toppenants naar de mast, brassen naar achteren, en paarden waar je op staat.
      const above = [TOP + 0.05, TREES + 0.03, tall - 0.012][i]!;
      parts.push(rope(at(side * (reach - 0.012), high + 0.003, z + 0.022), at(0, above, z + 0.012)), pulley(at(side * (reach - 0.01), high - 0.012, z + 0.018), 0.0058 - i * 0.0007));
      if (z > 0) parts.push(rope(at(side * (reach - 0.008), high, z + 0.018), at(side * 0.012, high - 0.06, -0.19)));
      else parts.push(rope(at(side * (reach - 0.008), high, z + 0.018), i ? at(side * 0.01, 0.74, -0.24) : at(side * widthAt(-0.5), railAt(-0.5), -0.5)));
      if (fine) parts.push(...slack(at(side * 0.012, high - 0.006, z + 0.014), at(side * (reach - 0.03), high - 0.003, z + 0.016), 0.026));
      // Schoothoorn: van de onderste hoek van het zeil naar de ra eronder.
      const corner = at(side * half * 1.05, low - 0.012, z + 0.026 + Math.sin(0.8 * Math.PI) * 0.4 * 0.075);
      parts.push(pulley(corner, 0.005), rope(corner, i ? at(side * (SAILS[i - 1]![2] + 0.008), SAILS[i - 1]![1] + 0.004, z + 0.022) : at(side * widthAt(z - 0.12) * 0.98, railAt(z - 0.12), z - 0.12)));
    }
    parts.push(cast(new THREE.TorusGeometry(0.0145 - i * 0.003, 0.003, 5, 12).rotateX(Math.PI / 2).translate(0, high, z + 0.01), 'dark'));
  });
  return parts;
}

/** Een driehoekig zeil langs een stag, met naden evenwijdig aan het achterlijk. */
function stagsail(head: THREE.Vector3, tack: THREE.Vector3, clew: THREE.Vector3, bulge: number, tone: Tone): THREE.BufferGeometry[] {
  const point = (down: number, u: number) => {
    const p = head.clone().lerp(tack.clone().lerp(clew, u), down);
    return p.add(at(bulge * Math.sin(down * Math.PI * 0.85) * Math.sin(u * Math.PI) + bulge * 0.35 * u * down, 0.012 * down * Math.sin(u * Math.PI), 0));
  };
  const panels = 7;
  const us = Array.from({ length: panels + 1 }, (_, i) => (isRich() ? [-0.08, 0, 0.08] : [0]).map((off) => (i + off) / panels)).flat().filter((u) => u >= 0 && u <= 1);
  const parts = [sheet(12, 0, (down, u) => point(down, u).add(at(isRich() && Math.abs(u * panels - Math.round(u * panels)) < 0.02 ? 0.0022 : 0, 0, 0)), tone, undefined, us)];
  for (let i = 0; i < 10; i++) {
    parts.push(spar(point(i / 10, 1), point((i + 1) / 10, 1), 0.0024, 'shade', 0.0024, 5), spar(point(1, i / 10), point(1, (i + 1) / 10), 0.0024, 'shade', 0.0024, 5), spar(point(i / 10, 0), point((i + 1) / 10, 0), 0.0024, 'shade', 0.0024, 5));
  }
  return parts;
}

/**
 * Een brik als beeld: een zeilschip met twee masten, allebei met vierkante zeilen. Gegoten in brons, met elke plank, elk
 * touw en elke geschutspoort erop. De boeg wijst naar +z en de kiel ligt op nul. De romp is 1,2 meter lang. De uv is in meters.
 */
export function brigStatue(): THREE.BufferGeometry {
  const tip = at(0, 0.47, 0.84);
  const [fore, main] = MASTS as readonly [MastPlan, MastPlan];
  // Achteraan een zeil in de lengte, tussen een gaffel en een giek.
  const gaff = { throat: at(0, 0.74, -0.222), peak: at(0, 0.845, -0.47), tack: at(0, 0.41, -0.222), clew: at(0, 0.43, -0.6) };
  const spanker = (down: number, u: number, out = 0) => {
    const [top, foot] = [gaff.throat.clone().lerp(gaff.peak, u), gaff.tack.clone().lerp(gaff.clew, u)];
    return top.lerp(foot, down).add(at(0.032 * Math.sin(down * Math.PI) * Math.sin(u * Math.PI * 0.8) + out, 0, 0));
  };
  const cloths = Array.from({ length: 9 }, (_, i) => (isRich() ? [-0.08, 0, 0.08] : [0]).map((off) => (i + off) / 8)).flat().filter((u) => u >= 0 && u <= 1);
  const edge = Array.from({ length: 10 }, (_, i) => [i / 10, (i + 1) / 10] as const);
  const whole = merge(
    ...hull(), ...guns(), ...deck(), ...MASTS.flatMap(mast),
    // De boegspriet, met een tuig van kettingen eronder.
    spar(at(0, 0.31, 0.5), at(0, 0.405, 0.7), 0.015, 'wood', 0.011, 10), spar(at(0, 0.4, 0.66), tip, 0.0085, 'wood', 0.0045, 8), box(0.02, 0.024, 0.012, 0, 0.405, 0.7, 'wood'),
    rope(tip, at(0, 0.29, 0.652)), rope(at(0, 0.405, 0.7), at(0, 0.2, 0.62), 0.0022), spar(at(0, 0.4, 0.7), at(0, 0.335, 0.715), 0.0032, 'wood', 0.0025, 5), ...twice.map((side) => rope(at(0, 0.405, 0.7), skin(0.5, 0.95, side))),
    // Stagen van de masten naar voren.
    rope(at(0, fore.tall - 0.02, fore.z + 0.012), tip, 0.0019), rope(at(0, TREES + 0.01, fore.z + 0.015), at(0, 0.44, 0.775), 0.0019), rope(at(0, TOP - 0.01, fore.z + 0.012), at(0, 0.38, 0.65), 0.0024),
    rope(at(0, TOP - 0.01, main.z + 0.012), at(0, 0.3, fore.z - 0.03), 0.0024), rope(at(0, TREES + 0.01, main.z + 0.015), at(0, TOP - 0.02, fore.z - 0.01), 0.0019), rope(at(0, main.tall - 0.025, main.z + 0.012), at(0, TREES + 0.02, fore.z - 0.006), 0.0017),
    ...stagsail(at(0, 1.0, 0.335), at(0, 0.505, 0.785), at(0.012, 0.47, 0.42), 0.034, 'sail'), ...stagsail(at(0, 0.82, 0.32), at(0, 0.45, 0.655), at(0.01, 0.41, 0.36), 0.026, 'shade'),
    sheet(10, 0, (down, u) => spanker(down, u, isRich() && Math.abs(u * 8 - Math.round(u * 8)) < 0.02 ? 0.0022 : 0), 'sail', undefined, cloths),
    ...edge.flatMap(([a, b]) => [spar(spanker(a, 1), spanker(b, 1), 0.0024, 'shade', 0.0024, 5), spar(spanker(1, a), spanker(1, b), 0.0024, 'shade', 0.0024, 5)]),
    spar(gaff.throat, gaff.peak.clone().add(at(0, 0.012, -0.028)), 0.0078, 'wood', 0.0045), spar(gaff.tack, gaff.clew.clone().add(at(0, 0.002, -0.02)), 0.009, 'wood', 0.0055),
    ...[0.12, 0.3, 0.48, 0.66, 0.84].map((down) => cast(new THREE.TorusGeometry(0.0185, 0.0024, 5, 12).rotateX(Math.PI / 2).translate(0, lerp(gaff.throat.y, gaff.tack.y, down), main.z), 'gold')),
    rope(gaff.peak, at(0, TREES, main.z)), ...twice.map((side) => rope(gaff.peak, at(side * widthAt(-0.56), railAt(-0.56), -0.56))), rope(gaff.clew, at(0, 0.37, -0.57), 0.0022), pulley(at(0, 0.4, -0.585)),
    // Een wimpel in de grote mast.
    sheet(2, 14, (down, u) => at(0.006 * Math.sin(u * 9) * u, main.tall - 0.012 - 0.012 * down * (1 - u * 0.85) - 0.01 * u, main.z + 0.008 - u * 0.1), 'band'),
  );
  return inMetres(whole);
}
