import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { falconThings } from '../maps/falconThings';
import { hollowLog } from './falconLog';
import { clay, firedTone, flagstone, toned, wornRect, type Outline } from './masonry';
import { drum, inMetres, slab } from './metric';
import { mossy } from './moss';
import { quality } from './quality';
import { noise, rubble, stump } from './roughen';
import { plain, surface } from './surface';
import { contactShadow, seededRandom } from './textures';
import { birdWater, boulder } from './water';

type FalconThing = (typeof falconThings)[number];

const { bench, parasol } = falconLayout;
const { terrain } = falcon;
const QUARTER = Math.PI / 2;
const twice = [-1, 1] as const;
const { lerp } = THREE.MathUtils;

/** Wat er in één voorwerp zit. Alles hangt meteen in de groep met zijn naam, zodat de test weet wat het is. */
export interface Craft {
  add: (geometry: THREE.BufferGeometry, material: THREE.Material, at?: readonly [number, number, number]) => THREE.Mesh;
  group: THREE.Group;
  random: () => number;
  between: (from: number, to: number) => number;
  thing: FalconThing;
}

const looks = () => ({
  /** Verweerd grenen, grijs van de regen. */
  board: surface('houtOud', { tint: '#c9bda8', grime: 0.3 }),
  dark: surface('houtOud', { tint: '#7f7364', grime: 0.4 }),
  painted: surface('geverfdHout', { tint: '#efeadd', grime: 0.3 }),
  iron: surface('verfMetaal', { tint: '#e9e4d6', grime: 0.4 }),
  terracotta: surface('terracotta', { vertexColors: true, grime: 0.35 }),
  soil: surface('aarde'),
  zinc: surface('zink', { tint: '#aab1b1', grime: 0.4 }),
  cut: surface('kopshout'),
  bark: mossy('schors', 0.3),
  split: surface('houtLicht', { tint: '#cfb592' }),
  stone: mossy('natuursteen', 0.24, { vertexColors: true, grime: 0.5 }),
  cap: mossy('hardsteen', 0.12, { vertexColors: true, relief: 0.35 }),
});
type Look = ReturnType<typeof looks>;

/** Zoveel kanten krijgt iets ronds. Op een langzaam apparaat de helft. */
const rounded = (sides: number) => (quality().tier === 'laag' ? Math.ceil(sides / 2) : sides);

/** Draait een profiel rond, met een uv in meters. */
export function turned(profile: readonly (readonly [r: number, y: number])[], sides = 40): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), rounded(sides));
  const { uv } = geometry.attributes;
  const widest = Math.max(...profile.map(([r]) => r));
  let far = 0;
  const along = profile.map(([r, y], i) => (i ? (far += Math.hypot(r - profile[i - 1]![0], y - profile[i - 1]![1])) : 0));
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * Math.PI * 2 * widest, along[i % profile.length]!);
  return geometry;
}

/** Een buis langs punten, met een uv in meters. */
export function pipe(points: readonly (readonly [number, number, number])[], r: number, steps = 16, sides = 8): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const geometry = new THREE.TubeGeometry(curve, rounded(steps), r, rounded(sides));
  const { uv } = geometry.attributes;
  const length = curve.getLength();
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * length, uv!.getY(i) * Math.PI * 2 * r);
  return geometry;
}

/** Zet een balk van het ene punt naar het andere. De balk is gemaakt langs y. */
function beam(geometry: THREE.BufferGeometry, from: THREE.Vector3, to: THREE.Vector3): THREE.BufferGeometry {
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return geometry.applyQuaternion(turn).translate(...from.clone().lerp(to, 0.5).toArray());
}

const TALL: readonly string[] = ['tafel met parasol', 'regenton', 'holle boomstam', 'houtstapel', 'stenen valk', 'houten valk'];

/** Alles wat los in de tuin staat, behalve de planten. De plekken en maten komen uit de map; elke vorm blijft binnen zijn botsvorm. */
export function buildObjects(root: THREE.Object3D): void {
  const look = looks();
  const builders: Record<string, (made: Craft, look: Look) => void> = {
    'bank rond de boom': treeBench, plantenbak: planter, bloempot: flowerPot, 'tafel met parasol': bistroTable, krukje: stool,
    tuinbank: gardenBench, stoep: doorstep, muurtje: stackedWall, houtstapel: woodpile, hakblok: choppingBlock, krat: crate,
    compostbak: compostBin, 'stapel dakpannen': spareTiles, regenton: rainBarrel, vogelbad: birdBath, gieter: wateringCan, kei: rock,
    'stenen valk': pedestal, 'houten valk': falconStump, 'holle boomstam': hollowLog,
  };
  // Zonder omgevingsschaduw lijkt alles te zweven. Dan ligt er een zachte donkere vlek onder.
  const blot = quality().post ? null : new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.32, depthWrite: false });
  falconThings.forEach((thing, index) => {
    if (blot && thing.shadow) {
      const spot = new THREE.Mesh(new THREE.PlaneGeometry(...thing.shadow).rotateX(-QUARTER), blot);
      spot.position.set(thing.x, terrain(thing.x, thing.z) + 0.026, thing.z);
      spot.rotation.y = thing.turn ?? 0;
      root.add(spot);
    }
    const build = builders[thing.name];
    if (!build) return;
    const random = seededRandom(index * 71 + 5);
    const group = new THREE.Group();
    group.name = thing.name;
    group.position.set(thing.x, terrain(thing.x, thing.z), thing.z);
    group.rotation.y = thing.turn ?? 0;
    group.scale.setScalar(thing.size ?? 1);
    root.add(group);
    build({
      group, random, thing, between: (from, to) => lerp(from, to, random()),
      add: (geometry, material, [x, y, z] = [0, 0, 0]) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        // Een kei ligt half in de grond. Waar al een donkere vlek ligt, maken alleen de grote dingen ook echt schaduw.
        mesh.castShadow = thing.name !== 'kei' && (!blot || TALL.includes(thing.name));
        mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
      },
    }, look);
  });
}

/** Acht zitvlakken van drie latten rond de stam. */
function treeBench({ add, between }: Craft, { board, dark }: Look): void {
  const { height, radius } = bench;
  const half = Math.PI / 8;
  const wood: THREE.BufferGeometry[] = [];
  const legs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const heading = i * half * 2;
    for (const [near, far] of [[0.29, 0.42], [0.432, 0.567], [0.579, radius - 0.015]] as const) {
      const [a, b] = [near * Math.tan(half) - 0.003, far * Math.tan(half) - 0.003];
      const plank = flagstone([[-a, near], [-b, far], [b, far], [a, near]], 0.032, 0.006, true);
      wood.push(inMetres(plank, 'long').rotateX(between(-0.006, 0.006)).translate(0, height + between(-0.002, 0.002), 0).rotateY(heading));
    }
    // Een rand onder de latten, en poten op de hoeken met een regel naar de stam.
    wood.push(slab(2 * 0.69 * Math.tan(half), 0.062, 0.022, 'long').translate(0, height - 0.066, 0.69).rotateY(heading));
    legs.push(slab(0.06, height - 0.03, 0.06, 'up').translate(0, (height - 0.03) / 2, 0.64).rotateY(heading + half));
    legs.push(slab(0.04, 0.05, 0.42, 'long').translate(0, height - 0.06, 0.45).rotateY(heading + half));
  }
  add(mergeGeometries(wood), board);
  add(mergeGeometries(legs), dark);
}

/** Een bak van dikke planken met aarde erin. De planten staan in falconPlants.ts. */
function planter({ add, between }: Craft, { board, dark, soil }: Look): void {
  const [w, h, d] = [0.5, 0.4, 1.2];
  const wood: THREE.BufferGeometry[] = [];
  const row = h / 3;
  for (let i = 0; i < 3; i++) {
    for (const side of twice) {
      wood.push(slab(0.024, row - 0.005, d - 0.02, 'long').rotateZ(between(-0.012, 0.012)).translate(side * (w / 2 - 0.012), (i + 0.5) * row, 0));
      wood.push(slab(w - 0.05, row - 0.005, 0.024, 'long').rotateX(between(-0.012, 0.012)).translate(0, (i + 0.5) * row, side * (d / 2 - 0.012)));
    }
  }
  for (const side of twice) {
    wood.push(slab(0.06, 0.024, d + 0.03, 'long').translate(side * (w / 2 - 0.02), h + 0.012, 0));
    wood.push(slab(w - 0.075, 0.024, 0.06, 'long').translate(0, h + 0.012, side * (d / 2 - 0.02)));
  }
  add(mergeGeometries(wood), board);
  const posts = twice.flatMap((a) => twice.map((b) => slab(0.05, h - 0.02, 0.05, 'up').translate(a * (w / 2 - 0.02), h / 2 - 0.01, b * (d / 2 - 0.02))));
  add(mergeGeometries(posts), dark);
  add(mound(w - 0.05, d - 0.05, 0.02), soil, [0, h - 0.045, 0]);
}

/** Een bobbelig vlak aarde. */
function mound(w: number, d: number, high: number, steps = 10): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(w, d, steps, Math.round((steps * d) / w)).rotateX(-QUARTER);
  const { position } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, z] = [position!.getX(i), position!.getZ(i)];
    const edge = Math.min(1, (w / 2 - Math.abs(x)) / 0.08, (d / 2 - Math.abs(z)) / 0.08);
    position!.setY(i, high * edge * (0.6 + 0.6 * noise(x * 14, w * 9, z * 14)));
  }
  geometry.computeVertexNormals();
  return inMetres(geometry);
}

/** Een pot van gebakken klei met een dikke rand. Onderaan slaat kalk uit en zit wat groene aanslag. */
function flowerPot({ add, random }: Craft, { terracotta, soil }: Look): void {
  const pot = turned([
    [0.17, 0], [0.186, 0.004], [0.194, 0.018], [0.246, 0.292], [0.25, 0.3], [0.279, 0.304], [0.287, 0.312], [0.289, 0.33], [0.289, 0.366], [0.283, 0.377],
    [0.27, 0.38], [0.252, 0.378], [0.244, 0.368], [0.238, 0.33], [0.232, 0.29],
  ], 48);
  const [clean, lime, green] = [new THREE.Color(1, 1, 1).multiplyScalar(0.9 + random() * 0.2), new THREE.Color('#e9ddd0'), new THREE.Color('#77805a')];
  const at = random() * 50;
  const tone = new THREE.Color();
  add(toned(pot, (x, y, z) => {
    const cloudy = noise(x * 7 + at, y * 6, z * 7);
    const low = THREE.MathUtils.smoothstep(0.17 - y + cloudy * 0.1, 0, 0.16);
    return tone.copy(clean).lerp(lime, 0.7 * THREE.MathUtils.smoothstep(noise(x * 5, y * 9 + at, z * 5), 0.1, 0.6)).lerp(green, low * 0.6);
  }), terracotta);
  add(inMetres(new THREE.CircleGeometry(0.24, 24).rotateX(-QUARTER)), soil, [0, 0.332, 0]);
}

/** Een cirkel als omtrek, afgesneden op een strook: zo passen latten in een rond blad. */
function slice(r: number, from: number, to: number, steps = 5): Outline {
  const side = (z: number) => Math.sqrt(Math.max(0, r * r - z * z));
  const zs = Array.from({ length: steps + 1 }, (_, i) => lerp(from, to, i / steps));
  return [...zs.map((z) => [-side(z), z] as const), ...zs.reverse().map((z) => [side(z), z] as const)];
}

/** Een wit bistrotafeltje met afgebladderde latten, en een parasol van doek met houten baleinen. */
function bistroTable({ add, between, random }: Craft, { painted, iron }: Look): void {
  add(turned([[0, 0], [0.335, 0], [0.34, 0.01], [0.335, 0.022], [0.29, 0.03], [0.2, 0.036], [0.11, 0.05], [0.07, 0.075], [0.052, 0.12], [0.044, 0.2], [0.048, 0.21], [0.048, 0.225], [0.04, 0.235], [0.036, 0.5], [0.044, 0.56], [0.05, 0.6], [0.12, 0.64], [0.13, 0.655]]), iron);
  const slats: THREE.BufferGeometry[] = [];
  const [r, count] = [0.538, 9];
  for (let i = 0; i < count; i++) {
    const [from, to] = [lerp(-r, r, i / count) + 0.003, lerp(-r, r, (i + 1) / count) - 0.003];
    slats.push(inMetres(flagstone(slice(r, from, to), 0.026, 0.004, true), 'long').translate(0, 0.72 + between(-0.0015, 0.0015), 0));
  }
  for (const x of twice) slats.push(slab(0.05, 0.022, 0.9, 'long').translate(x * 0.24, 0.681, 0));
  add(mergeGeometries(slats), painted);
  add(new THREE.TorusGeometry(0.546, 0.012, 8, 64).scale(1, 1, 1.5).rotateX(QUARTER).translate(0, 0.703, 0), iron);

  const wood = surface('hout', { tint: '#b08a5c' });
  const { radius, height } = parasol;
  const peak = height + 0.355;
  add(drum(0.021, 0.021, peak - 0.72, 14).translate(0, (peak + 0.72) / 2, 0), wood);
  add(turned([[0, 0.1], [0.012, 0.094], [0.02, 0.07], [0.016, 0.05], [0.03, 0.03], [0.034, 0]], 16), wood, [0, peak - 0.012, 0]);
  const brass = surface('verfMetaal', { tint: '#7d6a3e', rough: 0.7 });
  for (const y of [2.02, peak - 0.07]) add(drum(0.036, 0.036, 0.05, 16), brass, [0, y, 0]);
  add(drum(0.03, 0.03, 0.05, 16), brass, [0, 0.745, 0]);

  /** De baleinen buigen naar de punt toe iets door. */
  const rib = (t: number) => [lerp(0.045, radius, t), peak - 0.012 - (peak - height - 0.012) * (0.86 * t + 0.14 * t * t)] as const;
  const [panels, sections, sides] = [8, 12, 12];
  const point = (panel: number, u: number, t: number) => {
    const [r, y] = rib(t);
    const [a, b] = [panel, panel + 1].map((k) => (k / panels) * Math.PI * 2);
    const x = lerp(Math.sin(a!) * r, Math.sin(b!) * r, u);
    const z = lerp(Math.cos(a!) * r, Math.cos(b!) * r, u);
    // Tussen de baleinen hangt het doek een paar centimeter door, en de rand trekt een beetje naar binnen.
    const sag = Math.sin(u * Math.PI) * t;
    return new THREE.Vector3(x * (1 - 0.012 * sag), y - 0.03 * sag * (1.35 - t) - 0.002 * Math.sin(u * 40) * t, z * (1 - 0.012 * sag));
  };
  const cloth: THREE.BufferGeometry[] = [];
  const weave = (at: (u: number, v: number) => THREE.Vector3, rows: number, width: number, tall: number) => {
    const sheet = new THREE.PlaneGeometry(1, 1, sides, rows);
    const { position, uv } = sheet.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [u, v] = [uv!.getX(i), 1 - uv!.getY(i)];
      position!.setXYZ(i, ...at(u, v).toArray());
      uv!.setXY(i, (u - 0.5) * width * (rows > 3 ? lerp(0.05, 1, v) : 1), v * tall);
    }
    sheet.computeVertexNormals();
    cloth.push(toned(sheet, (x, y, z) => new THREE.Color().setScalar(0.94 + 0.06 * noise(x * 2, y * 3, z * 2) - 0.1 * Math.max(0, noise(x * 5, y * 9, z * 5) - 0.35))));
  };
  const wide = 2 * radius * Math.sin(Math.PI / panels);
  for (let panel = 0; panel < panels; panel++) {
    weave((u, v) => point(panel, u, v), sections, wide, radius * 1.05);
    // De volant hangt met een golfje af en is onderaan geschulpt.
    const blow = random() * 6;
    weave((u, v) => {
      const top = point(panel, u, 1);
      const long = 0.082 + 0.016 * Math.abs(Math.sin(u * Math.PI * 3));
      const out = 1 + (v * (0.006 + 0.01 * Math.sin(u * 9 + blow))) / radius;
      return top.set(top.x * out, top.y - v * long, top.z * out);
    }, 3, wide, 0.1);
  }
  const doek = surface('canvas', { tint: '#ebe5d9', side: THREE.DoubleSide, vertexColors: true, through: '#6b6250', patches: 0.06 });
  add(mergeGeometries(cloth), doek);

  const sticks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < panels; i++) {
    const angle = (i / panels) * Math.PI * 2;
    const at = (t: number, drop: number) => {
      const [r, y] = rib(t);
      return new THREE.Vector3(Math.sin(angle) * r, y - drop, Math.cos(angle) * r);
    };
    for (let k = 0; k < 4; k++) sticks.push(beam(slab(0.013, at(k / 4, 0).distanceTo(at((k + 1) / 4, 0)) + 0.004, 0.018, 'up'), at(k / 4, 0.014), at((k + 1) / 4 - (k === 3 ? 0.004 : 0), 0.014)));
    const hub = new THREE.Vector3(Math.sin(angle) * 0.034, 2.025, Math.cos(angle) * 0.034);
    const end = at(0.52, 0.024);
    sticks.push(beam(slab(0.011, hub.distanceTo(end), 0.016, 'up'), hub, end));
  }
  add(mergeGeometries(sticks), wood);
}

/** Een krukje met vier schuine poten. Waar je zit en waar je je voeten zet is de verf eraf. */
function stool({ add, between }: Craft, { painted, iron }: Look): void {
  const [top, foot, high] = [0.125, 0.185, 0.37];
  const legs = Array.from({ length: 4 }, (_, i) => {
    const angle = (i + 0.5) * QUARTER;
    const at = (r: number, y: number) => new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
    return beam(inMetres(drum(0.02, 0.015, high + 0.004, 12), 'up'), at(foot, 0), at(top, high));
  });
  add(mergeGeometries(legs), painted);
  add(new THREE.TorusGeometry(lerp(foot, top, 0.38), 0.007, 8, 40).rotateX(QUARTER), iron, [0, high * 0.38, 0]);
  add(turned([[0, 0], [0.13, 0], [0.135, -0.03], [0.128, -0.034]], 32), painted, [0, high, 0]);
  const seat = Array.from({ length: 4 }, (_, i) => {
    const [from, to] = [lerp(-0.208, 0.208, i / 4) + 0.0015, lerp(-0.208, 0.208, (i + 1) / 4) - 0.0015];
    return inMetres(flagstone(slice(0.208, from, to), 0.032, 0.007, true), 'long').translate(0, 0.41 + between(-0.001, 0.001), 0);
  });
  add(mergeGeometries(seat), painted);
}

function gardenBench({ add, between }: Craft, { board, dark }: Look): void {
  const slats = [-0.142, -0.04, 0.062].map((z) => slab(1.3 + between(-0.01, 0), 0.034, 0.094, 'long', 0.007).rotateX(between(-0.01, 0.01)).translate(0, 0.413, z));
  add(mergeGeometries(slats), board);
  const frame = twice.flatMap((side) => [
    ...[-0.15, 0.07].map((z) => slab(0.06, 0.35, 0.055, 'up').translate(side * 0.53, 0.175, z)),
    slab(0.05, 0.055, 0.31, 'long').translate(side * 0.53, 0.368, -0.04),
    slab(0.035, 0.045, 0.2, 'long').translate(side * 0.53, 0.12, -0.04),
  ]);
  frame.push(slab(1.04, 0.05, 0.03, 'long').translate(0, 0.12, -0.04));
  add(mergeGeometries(frame), dark);
}

/** Twee platen hardsteen op een voetje van baksteen. De voorrand is rond gelopen. */
function doorstep({ add, random, between }: Craft, { cap }: Look): void {
  const plates = twice.map((side) => {
    const plate = inMetres(flagstone(wornRect(1.045, 0.45, random, 6, 0.003), 0.055, 0.012, true), 'flat', true);
    return toned(plate.translate(side * 0.526, 0.14 + between(-0.002, 0.002), 0), new THREE.Color('#d5d4cc').multiplyScalar(between(0.9, 1.1)));
  });
  add(mergeGeometries(plates), cap);
  const bricks: THREE.BufferGeometry[] = [];
  const count = 10;
  for (let i = 0; i < count; i++) bricks.push(toned(slab(2.04 / count - 0.01, 0.08, 0.09, 'flat', 0.005).translate(((i + 0.5) / count - 0.5) * 2.04, 0.042, 0.155 + between(-0.002, 0.002)), firedTone(random)));
  for (const side of twice) bricks.push(toned(slab(0.09, 0.08, 0.3, 'flat', 0.005).translate(side * 0.97, 0.042, 0), firedTone(random)));
  add(mergeGeometries(bricks), clay());
}

/** Een gestapeld muurtje: drie lagen brokken natuursteen, met platen hardsteen erop waar je op kunt springen. */
function stackedWall({ add, random, between, thing }: Craft, { stone, cap }: Look): void {
  const [body, ...rest] = thing.parts;
  if (body?.shape !== 'block') return;
  const { w: length, h: high, d: deep } = body;
  const rocks: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  const tones = ['#a9a294', '#8d8778', '#b7ab95', '#777468', '#9b8f7e'];
  const lay = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    tint.set(tones[Math.floor(random() * tones.length)]!).multiplyScalar(between(1.1, 1.5));
    rocks.push(toned(rubble(w, h, d, random).rotateY(between(-0.05, 0.05)).rotateZ(between(-0.03, 0.03)).translate(x, y, z), tint));
  };
  const levels = [0, 0.115, 0.218, high];
  for (let course = 0; course < 3; course++) {
    const [low, up] = [levels[course]!, levels[course + 1]!];
    for (const side of twice) {
      for (let x = -length / 2; x < length / 2 - 0.05;) {
        const w = Math.min(length / 2 - x, between(0.13, 0.31));
        const wide = length / 2 - x - w < 0.09 ? length / 2 - x : w;
        lay(wide + 0.004, up - low + 0.004, deep / 2 + 0.03, x + wide / 2, (low + up) / 2, side * (deep / 4 + between(-0.004, 0.008)));
        x += wide;
      }
    }
  }
  add(mergeGeometries(rocks), stone);
  // Tussen de stenen is het donker en vol aarde.
  add(slab(length - 0.05, high - 0.01, deep - 0.05), plain('#2b261e', 1), [0, high / 2, 0]);
  const caps = rest.filter((part) => part.shape === 'block' && part.look === 'white').map((part) => {
    const wide = (part as { w: number }).w;
    const plate = inMetres(flagstone(wornRect(wide + 0.009, 0.31, random, 5, 0.004), 0.05, 0.009, true), 'flat', true);
    return toned(plate.rotateY(between(-0.008, 0.008)).rotateX(between(-0.008, 0.008)).translate(part.at[0], high + 0.052 + between(-0.002, 0.003), 0), tint.set('#dcdad0').multiplyScalar(between(0.85, 1.12)).clone());
  });
  add(mergeGeometries(caps), cap);
}

/** Een gekloofd blok haardhout langs x: `span` is het deel van de ronde stam dat over is. */
function firewood(r: number, long: number, span: number, random: () => number): { bark: THREE.BufferGeometry; split?: THREE.BufferGeometry; ends: THREE.BufferGeometry } {
  const sides = Math.max(5, Math.round((span / (Math.PI * 2)) * 18));
  const isWhole = span > 6.2;
  const rim = Array.from({ length: sides + 1 }, (_, i) => {
    const angle = -span / 2 + (i / sides) * span;
    const far = r * (1 + 0.07 * noise(Math.sin(angle) * 1.6 + r * 70, long * 30, Math.cos(angle) * 1.6));
    return [Math.sin(angle) * far, Math.cos(angle) * far] as const;
  });
  if (isWhole) rim[sides] = rim[0]!;
  const bark = new THREE.PlaneGeometry(1, 1, 1, sides);
  const { position, uv } = bark.attributes;
  for (let row = 0; row <= sides; row++) {
    for (const side of [0, 1]) {
      const [y, z] = rim[row]!;
      position!.setXYZ(row * 2 + side, (0.5 - side) * long, y, z);
      uv!.setXY(row * 2 + side, side * long + r * 40, (row / sides) * span * r + long * 7);
    }
  }
  bark.computeVertexNormals();
  const heart = isWhole ? [0, 0] : [r * 0.04, -r * 0.06];
  const flat: number[] = [];
  const flatUv: number[] = [];
  const turn = random() * 6;
  for (const end of twice) {
    for (let i = 0; i < sides; i++) {
      const [a, b] = end > 0 ? [rim[i + 1]!, rim[i]!] : [rim[i]!, rim[i + 1]!];
      for (const [y, z] of [heart, a, b] as const) {
        flat.push((end * long) / 2, y!, z!);
        flatUv.push(y! * Math.cos(turn) - z! * Math.sin(turn), y! * Math.sin(turn) + z! * Math.cos(turn));
      }
    }
  }
  const ends = new THREE.BufferGeometry();
  ends.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  ends.setAttribute('uv', new THREE.Float32BufferAttribute(flatUv, 2));
  ends.computeVertexNormals();
  if (isWhole) return { bark: bark.toNonIndexed(), ends };
  const [first, last] = [rim[0]!, rim[sides]!];
  const faces: number[] = [];
  for (const [p, q] of [[heart, first], [last, heart]] as const) {
    const corner = (x: number, [y, z]: readonly number[]) => [(x * long) / 2, y!, z!];
    faces.push(...corner(-1, p), ...corner(1, q), ...corner(-1, q), ...corner(-1, p), ...corner(1, p), ...corner(1, q));
  }
  const split = new THREE.BufferGeometry();
  split.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3));
  split.computeVertexNormals();
  return { bark: bark.toNonIndexed(), split: inMetres(split, 'long'), ends };
}

/** Rijen gekloofd hout, met de zaagvlakken naar het pad toe. Bovenop liggen er een paar los. */
function woodpile({ add, random, between }: Craft, { dark, split, cut }: Look): void {
  const [barks, splits, ends]: [THREE.BufferGeometry[], THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], [], []];
  const lay = (r: number, span: number, y: number, z: number, roll: number) => {
    const long = between(0.52, 0.62);
    const log = firewood(r, long, span, random);
    const swing = between(-0.03, 0.03);
    const shift = between(-0.015, 0.02);
    const put = (geometry: THREE.BufferGeometry) => geometry.rotateX(roll).rotateY(swing).translate(shift, y, z);
    barks.push(put(log.bark));
    ends.push(put(log.ends));
    if (log.split) splits.push(put(log.split));
  };
  const [rows, half] = [6, 0.86];
  for (let row = 0; row < rows; row++) {
    const y = 0.085 + row * 0.128;
    for (let z = -half + (row % 2 ? 0.075 : 0.02); z < half - 0.04;) {
      const r = between(0.058, 0.088);
      const kind = random();
      const span = kind < 0.3 ? 6.283 : kind < 0.7 ? Math.PI : Math.PI / 2;
      // Een half of kwart blok is kleiner dan een heel, dus dat komt van een dikkere stam.
      const big = span > 6 ? r : span > 3 ? r * 1.25 : r * 1.7;
      const lift = span > 6 ? 0 : span > 3 ? -big * 0.35 : -big * 0.5;
      lay(big, span, y + lift * 0.4 + between(-0.008, 0.008), z + r, span > 6 ? random() * 6 : between(-0.5, 0.5) + (random() < 0.25 ? Math.PI : 0) - QUARTER);
      z += r * 2 + 0.004;
    }
  }
  add(mergeGeometries(barks), surface('schors'));
  add(mergeGeometries(splits), split);
  add(mergeGeometries(ends), cut);
  // Twee balken onder de stapel, en daarbinnen is het pikdonker.
  add(mergeGeometries(twice.map((side) => slab(0.06, 0.05, 1.76, 'long').translate(side * 0.18, 0.025, 0))), dark);
  add(slab(0.4, 0.66, 1.6), plain('#17120d', 1), [0, 0.38, 0]);
  add(mergeGeometries(twice.map((side) => slab(0.05, 0.84, 0.045, 'up').translate(-0.2, 0.42, side * 0.915))), dark);
}

/** Een stronk met een bijltje erop en spaanders eromheen. */
function choppingBlock({ add, random, between }: Craft, { bark, cut, split }: Look): void {
  const block = stump({ top: 0.262, bottom: 0.3, height: 0.435, seed: 4 });
  add(block.bark, bark);
  add(block.cut, cut);
  const handle = pipe([[-0.19, 0.452, 0.06], [-0.05, 0.456, 0.02], [0.08, 0.453, -0.015], [0.17, 0.455, -0.05]], 0.0125, 12, 8);
  add(handle, surface('hout', { tint: '#c29a68' }));
  const blade = new THREE.Shape([[0.02, -0.022], [0.075, -0.05], [0.09, -0.046], [0.098, 0], [0.09, 0.046], [0.075, 0.05], [0.02, 0.024], [-0.03, 0.02], [-0.03, -0.02]].map(([x, y]) => new THREE.Vector2(x, y)));
  const head = new THREE.ExtrudeGeometry(blade, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
  add(inMetres(head.rotateX(-QUARTER).rotateY(-1.3).translate(0.165, 0.446, -0.05)), surface('roest', { tint: '#9a9a96', rough: 0.8 }));
  const chips = Array.from({ length: Math.round(46 * quality().detail) }, () => {
    const [heading, far] = [random() * 6.28, 0.33 + 0.42 * random() ** 1.6];
    const [x, z] = [Math.sin(heading) * far, Math.cos(heading) * far];
    return slab(between(0.02, 0.06), between(0.004, 0.009), between(0.012, 0.024), 'long', 0.002).rotateX(between(-0.12, 0.12)).rotateY(random() * 6.28).translate(x, 0.014, z);
  });
  add(mergeGeometries(chips), split);
}

/** Een veilingkist van latten met aanmaakhout erin. */
function crate({ add, between }: Craft, { board, dark, split }: Look): void {
  const [w, h] = [0.46, 0.37];
  const slats: THREE.BufferGeometry[] = [];
  for (const y of [0.055, 0.183, 0.311]) {
    for (const side of twice) {
      slats.push(slab(w - 0.004, 0.105 + between(-0.004, 0.004), 0.011, 'long', 0.003).rotateZ(between(-0.008, 0.008)).translate(0, y, side * (w / 2 - 0.006)));
      slats.push(slab(0.011, 0.105 + between(-0.004, 0.004), w - 0.03, 'long', 0.003).rotateX(between(-0.008, 0.008)).translate(side * (w / 2 - 0.006), y, 0));
    }
  }
  for (let i = 0; i < 4; i++) slats.push(slab(w - 0.03, 0.01, 0.1, 'long', 0.003).translate(0, 0.02, (i - 1.5) * 0.108));
  add(mergeGeometries(slats), board);
  add(mergeGeometries(twice.flatMap((a) => twice.map((b) => slab(0.032, h + 0.012, 0.032, 'up', 0.004).translate(a * (w / 2 - 0.028), h / 2 + 0.006, b * (w / 2 - 0.028))))), dark);
  const sticks = Array.from({ length: 20 }, (_, i) => slab(between(0.3, 0.39), between(0.014, 0.034), between(0.016, 0.036), 'long', 0.003)
    .rotateZ(between(-0.09, 0.09)).rotateY(between(-0.2, 0.2)).translate(between(-0.02, 0.02), 0.17 + (i / 20) * 0.14 + between(-0.01, 0.01), between(-0.175, 0.175)));
  add(mergeGeometries(sticks), split);
  add(slab(w - 0.06, 0.22, w - 0.06), plain('#1d1812', 1), [0, 0.13, 0]);
}

/** Een compostbak van losse planken met kieren, tot de rand vol. */
function compostBin({ add, between }: Craft, { dark, board, soil }: Look): void {
  const planks: THREE.BufferGeometry[] = [];
  for (const [i, y] of [0.075, 0.235, 0.395, 0.555, 0.7].entries()) {
    for (const side of twice) {
      const tall = i === 4 ? 0.11 : 0.128;
      planks.push(slab(1.04, tall, 0.022, 'long').rotateZ(between(-0.008, 0.008)).translate(0, y, side * 0.51));
      planks.push(slab(0.022, tall, 0.99, 'long').rotateX(between(-0.008, 0.008)).translate(side * 0.51, y, 0));
    }
  }
  add(mergeGeometries(planks), dark);
  add(mergeGeometries(twice.flatMap((a) => twice.map((b) => slab(0.07, 0.8, 0.07, 'up').translate(a * 0.475, 0.4, b * 0.475)))), board);
  add(mound(0.99, 0.99, 0.07, 16), surface('bosgrond', { tint: '#b9a98f' }), [0, 0.67, 0]);
  add(slab(0.97, 0.66, 0.97), soil, [0, 0.33, 0]);
}

/** Dakpannen die over zijn, rechtop in twee lagen op een pallet. */
function spareTiles({ add, random, between }: Craft, { dark }: Look): void {
  const pallet = [
    ...[-0.2, 0, 0.2].map((x) => slab(0.07, 0.05, 1.1, 'long').translate(x, 0.026, 0)),
    ...Array.from({ length: 8 }, (_, i) => slab(0.5, 0.018, 0.1, 'long').translate(0, 0.061, (i - 3.5) * 0.142)),
  ];
  add(mergeGeometries(pallet), dark);
  /** Eén pan: een golf van klei, 21 cm breed en ruim een centimeter dik. */
  const tile = () => {
    const [w, h, steps] = [0.212, 0.25, 6];
    const wave = (u: number) => 0.017 * Math.sin(u * Math.PI * 2 - 0.6) + 0.008 * Math.cos(u * Math.PI);
    const line = Array.from({ length: steps + 1 }, (_, i) => [(i / steps - 0.5) * w, wave(i / steps)] as const);
    const shape = new THREE.Shape([...line.map(([x, y]) => new THREE.Vector2(x, y)), ...[...line].reverse().map(([x, y]) => new THREE.Vector2(x, y + 0.013))]);
    return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-QUARTER);
  };
  const tiles: THREE.BufferGeometry[] = [];
  const cool = new THREE.Color('#6d6660');
  for (const row of [0, 1]) {
    for (const side of twice) {
      for (let z = -0.5 + row * 0.03; z < 0.49 - row * 0.12; z += 0.033) {
        if (row && random() < 0.08) continue;
        const one = inMetres(tile(), 'flat', true).rotateX(0.1).rotateY(between(-0.02, 0.02)).translate(side * 0.108, 0.072 + row * 0.252, z);
        tiles.push(toned(one, firedTone(random).lerp(cool, random() < 0.2 ? 0.7 : 0.1).multiplyScalar(1.05)));
      }
    }
  }
  add(mergeGeometries(tiles), clay());
}

/** Een oud wijnvat als regenton: duigen met een buikje, hoepels, een deksel van planken en een kraantje. */
function rainBarrel({ add, between }: Craft, { zinc }: Look): void {
  const oak = surface('houtOud', { tint: '#a08565', grime: 0.5 });
  const belly = (t: number) => 0.262 + 0.032 * Math.sin(t * Math.PI);
  const count = 18;
  const staves = Array.from({ length: count }, (_, i) => {
    const stave = new THREE.PlaneGeometry(1, 1, 3, 10);
    const { position } = stave.attributes;
    const half = Math.PI / count - 0.006;
    const inset = between(-0.0015, 0.0015);
    for (let k = 0; k < position!.count; k++) {
      const [u, t] = [position!.getX(k) + 0.5, position!.getY(k) + 0.5];
      const angle = lerp(-half, half, u);
      // De naden tussen de duigen vallen iets terug.
      const r = belly(t) + inset - 0.005 * Math.abs(u * 2 - 1) ** 6;
      position!.setXYZ(k, Math.sin(angle) * r, t * 0.94, Math.cos(angle) * r);
    }
    stave.computeVertexNormals();
    return inMetres(stave, 'up').rotateY((i / count) * Math.PI * 2);
  });
  add(mergeGeometries(staves), oak);
  add(drum(0.25, 0.25, 0.92, 20), plain('#120e0a', 1), [0, 0.46, 0]);
  for (const y of [0.05, 0.2, 0.7, 0.88]) {
    const [low, high] = [belly(y / 0.94), belly((y + 0.045) / 0.94)];
    add(turned([[low - 0.003, y], [low + 0.0035, y], [high + 0.0035, y + 0.045], [high - 0.003, y + 0.045]], 48), zinc);
  }
  const lid = Array.from({ length: 5 }, (_, i) => {
    const [from, to] = [lerp(-0.288, 0.288, i / 5) + 0.002, lerp(-0.288, 0.288, (i + 1) / 5) - 0.002];
    return inMetres(flagstone(slice(0.288, from, to), 0.03, 0.005, true), 'long').translate(0, 0.972 + between(-0.002, 0.002), 0);
  });
  lid.push(slab(0.05, 0.024, 0.44, 'long').translate(-0.12, 0.984, 0), slab(0.05, 0.024, 0.44, 'long').translate(0.12, 0.984, 0));
  add(mergeGeometries(lid), oak);
  const brass = surface('verfMetaal', { tint: '#8a713a', rough: 0.6 });
  add(mergeGeometries([drum(0.012, 0.012, 0.06, 12).rotateX(QUARTER).translate(0, 0.2, 0.3), drum(0.009, 0.011, 0.035, 12).translate(0, 0.182, 0.322), slab(0.04, 0.007, 0.01).translate(0, 0.222, 0.312)].map((g) => g.index ? g.toNonIndexed() : g)), brass);
}

/** Een vogelbad uit één stuk steen. Het water en de natte rand komen uit water.ts. */
function birdBath({ add, group, thing: { x, z } }: Craft): void {
  const stone = mossy('kei', 0.3, { grime: 0.6 });
  add(turned([
    [0.198, -0.02], [0.2, 0.035], [0.192, 0.052], [0.17, 0.06], [0.16, 0.085], [0.128, 0.1], [0.1, 0.12], [0.088, 0.16], [0.08, 0.27], [0.078, 0.38], [0.086, 0.44], [0.106, 0.476],
    [0.112, 0.49], [0.106, 0.505], [0.12, 0.522], [0.18, 0.548], [0.25, 0.584], [0.3, 0.622], [0.32, 0.648], [0.318, 0.655],
  ], 48), stone);
  const water = birdWater(new THREE.Vector3(x, terrain(x, z), z));
  water.position.set(0, 0, 0);
  group.add(water);
}

/** Een zinken gieter met een tuit en een broes. */
function wateringCan({ add }: Craft, { zinc }: Look): void {
  add(turned([[0, 0.004], [0.128, 0.004], [0.133, 0], [0.135, 0.01], [0.13, 0.018], [0.112, 0.225], [0.115, 0.232], [0.113, 0.24], [0.104, 0.241], [0.1, 0.2]], 40), zinc);
  // Voor half dicht, zodat er niets overheen gutst.
  add(inMetres(new THREE.CircleGeometry(0.106, 20, -QUARTER, Math.PI).rotateX(-QUARTER)), zinc, [0, 0.232, 0]);
  add(inMetres(new THREE.CircleGeometry(0.106, 24).rotateX(-QUARTER)), plain('#14191a', 0.3), [0, 0.2, 0]);
  add(pipe([[0.1, 0.05, 0], [0.16, 0.12, 0], [0.24, 0.215, 0], [0.292, 0.285, 0]], 0.0145, 14, 12), zinc);
  add(pipe([[0.106, 0.205, 0], [0.16, 0.2, 0], [0.225, 0.2, 0]], 0.005, 8, 8), zinc);
  add(turned([[0.0145, -0.04], [0.02, -0.02], [0.042, 0.012], [0.044, 0.018], [0.04, 0.022], [0, 0.028]], 24).rotateZ(-0.72), zinc, [0.302, 0.298, 0]);
  add(pipe([[0.07, 0.236, 0], [0.05, 0.3, 0], [-0.02, 0.334, 0], [-0.1, 0.31, 0], [-0.152, 0.23, 0], [-0.158, 0.14, 0], [-0.124, 0.075, 0]], 0.008, 28, 10), zinc);
}

/** Een zwerfkei met mos op zijn rug. */
function rock({ add, thing }: Craft): void {
  const [part] = thing.parts;
  if (part?.shape !== 'bush') return;
  const stone = boulder(part.r, Math.round(Math.abs(thing.x * 3 + thing.z)));
  // Zo hoog als de botsvorm, die een stuk boven de helft uit de grond steekt.
  add(stone.geometry.scale(1, 1.22, 1), mossy('kei', 0.42, { vertexColors: true, grime: 0.5 }));
}

/** De sokkel van de stenen valk: een brede voet, een schacht met een ingekapte rand en een dekplaat. */
function pedestal({ add, random }: Craft): void {
  const { foot } = falconLayout.statues.stone;
  const stone = mossy('kei', 0.22, { tint: '#cfc5ad', vertexColors: true, grime: 0.7, relief: 0.45 });
  const pale = new THREE.Color(1, 1, 1);
  const worn = (w: number, h: number, y: number, bevel: number) => toned(slab(w, h, w, 'flat', bevel).translate(0, y + h / 2, 0), pale.clone().multiplyScalar(0.92 + random() * 0.14));
  const shaft = foot - 0.16;
  add(mergeGeometries([
    worn(0.54, 0.07, 0, 0.012), worn(0.47, 0.024, 0.068, 0.011), worn(0.38, shaft - 0.03, 0.088, 0.01),
    worn(0.42, 0.022, foot - 0.09, 0.01), worn(0.49, 0.07, foot - 0.07, 0.014),
    // Aan elke kant een verdiept veld met een lijst eromheen.
    ...[0, 1, 2, 3].flatMap((side) => {
      const edge = (w: number, h: number, x: number, y: number) => toned(slab(w, h, 0.014, 'flat', 0.005).translate(x, y, 0.193), pale).rotateY(side * QUARTER);
      const [middle, tall] = [0.088 + (shaft - 0.03) / 2, shaft - 0.08];
      return [edge(0.3, 0.02, 0, middle + tall / 2), edge(0.3, 0.02, 0, middle - tall / 2), ...twice.map((s) => edge(0.02, tall, s * 0.14, middle))];
    }),
  ]), stone);
}

/** De stronk waar de houten valk uit gehakt is. */
function falconStump({ add }: Craft, { bark, cut }: Look): void {
  const block = stump({ top: 0.268, bottom: 0.33, height: falconLayout.statues.wood.foot + 0.004, seed: 11, sides: 72 });
  add(block.bark, bark);
  add(block.cut, cut);
}
