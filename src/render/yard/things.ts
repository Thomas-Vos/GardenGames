import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Thing } from '../../maps/thing';
import { yard } from '../../maps/yard';
import { yardLayout } from '../../maps/yardLayout';
import { groundPlants, yardThings } from '../../maps/yardThings';
import { shrub, type ShrubKind } from '../bushes';
import { clumpMaterial, type Spot } from '../foliage';
import { hedgeBlock } from '../hedge';
import { markLoose } from '../loose';
import { drum, inMetres, slab } from '../metric';
import { plants, type PlantKind } from '../plants';
import { brigStatue } from '../ship';
import { plain, surface } from '../surface';
import { tree, type TreeKind } from '../trees';
import { birdWater, pond, type Pond } from '../water';
import { between, block, bluestone, darkWood, flat, group, heads, iron, isRich, moss, nailHead, oldWood, put, randomFrom, shade, some, timber, toned, wood, yellowBrick } from './kit';
import { clayPot } from './tools';

/**
 * Alles wat los in de tuin staat, rijker getekend dan de blokken in de map maar binnen dezelfde botsvormen. Elke tekenaar
 * krijgt een groep op de goede plek, met dezelfde naam als het voorwerp.
 */
type Draw = (root: THREE.Group, thing: Thing, index: number) => void;

const { layout, terrain } = { layout: yardLayout, terrain: yard.terrain };
const TURN = Math.PI / 2;
const stone = () => surface('natuursteen', { vertexColors: true, relief: 0.6 });
/** Oude steen met fijnere putjes en korstmos dan op een groot beeld. */
function hewn(shape: THREE.BufferGeometry, tone: Parameters<typeof toned>[1]): THREE.BufferGeometry {
  const { uv } = shape.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * 1.7, uv!.getY(i) * 1.7);
  return toned(shape, tone);
}
const teak = () => oldWood();

/** Een gebogen lat: een stuk van een ring, met de nerf in de lengte. */
function arcSlat(r0: number, r1: number, from: number, to: number, thick: number): THREE.BufferGeometry {
  const steps = isRich() ? 7 : 3;
  const outline = new THREE.Shape();
  const arc = (r: number, a: number) => [Math.cos(a) * r, Math.sin(a) * r] as const;
  outline.moveTo(...arc(r0, from));
  for (let i = 0; i <= steps; i++) outline.lineTo(...arc(r1, from + ((to - from) * i) / steps));
  for (let i = steps; i >= 0; i--) outline.lineTo(...arc(r0, from + ((to - from) * i) / steps));
  const bevel = 0.004;
  const shape = new THREE.ExtrudeGeometry(outline, { depth: thick - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1 });
  shape.translate(0, 0, bevel);
  const { position, uv, normal } = shape.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    const r = Math.hypot(x, y);
    uv!.setXY(i, Math.atan2(y, x) * (r0 + r1) * 0.5 + r0 * 7, (Math.abs(normal!.getZ(i)) > 0.5 ? r : z) + from * 1.7);
  }
  // De bovenkant wijst omhoog.
  return shape.rotateX(-TURN);
}

const benchRound: Draw = (root) => {
  const { radius, height } = layout.bench;
  const random = randomFrom(12);
  const rings = [[0.325, 0.458], [0.472, 0.602], [0.616, radius - 0.002]] as const;
  const bolts: [number, number, number][] = [];
  const sectors = 8;
  for (let i = 0; i < sectors; i++) {
    const [from, to] = [(i * TURN) / 2, ((i + 1) * TURN) / 2];
    for (const [r0, r1] of rings) {
      const gap = 0.0035 / r1;
      const slat = arcSlat(r0, r1, from + gap, to - gap, 0.028);
      const tone = between(random, 0.78, 1.08);
      put(root, toned(slat, tone), teak(), 0, height - 0.029 + between(random, -0.0015, 0.0015), 0);
      for (const end of [from + 0.05, to - 0.05]) for (const off of [0.32, 0.68]) bolts.push([Math.cos(end) * (r0 + (r1 - r0) * off), -Math.sin(end) * (r0 + (r1 - r0) * off), height + 0.001]);
    }
  }
  for (let i = 0; i < sectors; i++) {
    // De poten staan waar ze in de map staan, met een ligger eroverheen tot bij de stam.
    const angle = ((i + 0.5) * Math.PI) / 4;
    const leg = group(root, root.name, 0, 0, 0, angle);
    const tone = between(random, 0.6, 0.8);
    put(leg, toned(timber(0.075, height - 0.09, 0.075, 'up', 0.007), ({ y }) => tone * (y < -0.08 ? 0.62 : 1)), oldWood(), 0, (height - 0.09) / 2, 0.6);
    put(leg, toned(timber(0.05, 0.062, 0.4, 'long', 0.005), tone), oldWood(), 0, height - 0.061, 0.535);
    put(leg, drum(0.009, 0.009, 0.007, 6).rotateZ(TURN), iron(), 0.029, height - 0.062, 0.6);
  }
  flat(put(root, heads(bolts.map(([x, z, y]) => [x, z, y] as const), 0.0065).rotateX(-TURN), plain('#5a5c5c', 0.45, 0.8)));
};

const TREES: readonly { kind: TreeKind; seed: number }[] = [{ kind: 'linde', seed: 2 }, { kind: 'appel', seed: 1 }, { kind: 'berk', seed: 4 }];
let planted = 0;
const trunk: Draw = (root, { size = 1 }) => {
  const own = tree({ ...TREES[planted++ % TREES.length]!, size, fruit: 30, leaves: 0.72 });
  root.scale.setScalar(1);
  // De linde strooit zonnevlekken over het pad, daarvoor is de helft van zijn blad genoeg. Bij de andere twee geven de takken
  // binnen in de kruin de schaduw. Die zijn elk één plaatje.
  const isFirst = planted === 1;
  own.children.filter((part) => part instanceof THREE.InstancedMesh).forEach((part, i) => { part.castShadow = isFirst ? part.castShadow && i !== 1 : part.material === clumpMaterial(); });
  root.add(own);
};

const SHRUBS: readonly { kind: ShrubKind; bloom?: string; high?: number }[] = [
  { kind: 'hortensia', bloom: '#8f8fc4', high: 1.62 }, { kind: 'struik', high: 1.7 }, { kind: 'struik', bloom: '#e9e2d2', high: 1.5 }, { kind: 'laurier', bloom: '#f4f0e6', high: 1.7 },
  { kind: 'struik', bloom: '#c98a9c', high: 1.6 }, { kind: 'struik', high: 1.66 }, { kind: 'roos', bloom: '#c47a88', high: 1.7 }, { kind: 'hortensia', bloom: '#a894c6', high: 1.65 },
];
const bush: Draw = (root, { parts }, index) => {
  const { kind, bloom, high = 1.6 } = SHRUBS[index % SHRUBS.length]!;
  const [{ h }] = parts as unknown as [{ h: number }];
  const green = shrub({ kind, radius: h / 2, height: (h / 2) * high, seed: index + 3, ...(bloom && { bloom }) });
  // De kern onder het blad geeft de schaduw.
  green.children.forEach((part) => part instanceof THREE.InstancedMesh && flat(part));
  root.add(green);
};

const hedge: Draw = (root) => {
  const { width, height, depth, hole } = layout.hedge;
  const green = hedgeBlock({ width, height, depth, hole, leaves: 0.62, seed: 3 });
  green.children.forEach((part) => part instanceof THREE.InstancedMesh && markLoose(flat(part), 'leaves'));
  root.add(green);
};

/** Dikke eiken planken op een onderstel, met het servies van vanmiddag er nog op. */
const table: Draw = (root) => {
  const random = randomFrom(5);
  const count = 6;
  const wide = 0.88 / count;
  for (let i = 0; i < count; i++) {
    const tone = between(random, 0.72, 0.98);
    // In het midden is de tafel lichter afgesleten, en aan de koppen is het hout donker van het water.
    put(root, toned(timber(1.9 - random() * 0.012, 0.044, wide - 0.005, 'long', 0.006), ({ x }) => tone * (Math.abs(x) > 0.9 ? 0.72 : 1)), wood(), between(random, -0.004, 0.004), 0.718 + between(random, -0.0012, 0.0012), (i + 0.5) * wide - 0.44);
  }
  for (const side of [-1, 1]) {
    put(root, toned(timber(1.66, 0.085, 0.03, 'long', 0.005), 0.68), wood(), 0, 0.652, side * 0.345);
    put(root, toned(timber(0.03, 0.085, 0.66, 'long', 0.005), 0.66), wood(), side * 0.8, 0.652, 0);
    for (const end of [-1, 1]) put(root, toned(timber(0.082, 0.692, 0.082, 'up', 0.01), ({ y }) => (y < -0.28 ? 0.5 : 0.76)), wood(), side * 0.82, 0.347, end * 0.36);
  }
  flat(put(root, heads(Array.from({ length: count }, (_, i) => [-0.79, 0.79].flatMap((x) => [-0.03, 0.03].map((off) => [x, -((i + 0.5) * wide - 0.44 + off), 0.7408] as const))).flat(), 0.0055).rotateX(-TURN), nailHead()));
  // Een loper van linnen, twee borden en een windlicht.
  const top = 0.7405;
  const cloth = new THREE.PlaneGeometry(1.36, 0.3, 40, 6).rotateX(-TURN);
  const { position } = cloth.attributes;
  for (let i = 0; i < position!.count; i++) position!.setY(i, 0.0025 + 0.002 * Math.sin(position!.getX(i) * 17 + position!.getZ(i) * 9) * Math.sin(position!.getZ(i) * 21) + (Math.abs(position!.getX(i)) > 0.66 ? 0.002 : 0));
  cloth.computeVertexNormals();
  flat(put(root, inMetres(cloth), surface('canvas', { tint: '#b9b29c' }), 0.04, top, 0.01)).rotation.y = 0.03;
  const china = plain('#e9e5da', 0.18, 0, { patches: 0.04 });
  const plate = (r: number) => new THREE.LatheGeometry([[0, 0.004], [r * 0.55, 0.004], [r * 0.66, 0.006], [r * 0.97, 0.018], [r, 0.02], [r * 0.985, 0.0165], [r * 0.6, 0.0005], [0, 0]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), isRich() ? 40 : 18);
  put(root, plate(0.125), china, -0.42, top + 0.004, 0.24);
  put(root, plate(0.085), china, -0.418, top + 0.018, 0.243);
  put(root, plate(0.125), china, 0.38, top + 0.004, -0.23);
  const cutlery = plain('#a9adad', 0.25, 1);
  for (const [x, z, turn] of [[-0.25, 0.24, 0.05], [0.21, -0.23, -0.04]] as const) {
    const fork = group(root, root.name, x, top + 0.004, z, turn);
    put(fork, slab(0.011, 0.003, 0.13, 'flat', 0.001), cutlery, 0, 0, 0.03);
    put(fork, slab(0.018, 0.0035, 0.062, 'flat', 0.001), cutlery, 0, 0.001, -0.065);
  }
  // Een schaaltje kersen.
  const bowl = new THREE.LatheGeometry([[0, 0.006], [0.05, 0.008], [0.082, 0.038], [0.086, 0.04], [0.082, 0.032], [0.05, 0], [0, 0]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), isRich() ? 32 : 16);
  put(root, bowl, plain('#54707a', 0.25), 0.02, top + 0.004, 0.03);
  const cherries = Array.from({ length: isRich() ? 26 : 8 }, (_, i) => new THREE.SphereGeometry(0.0095, 10, 7).translate(Math.sin(i * 2.4) * 0.013 * Math.sqrt(i), 0.026 + (i < 9 ? 0.014 : 0.004) + (i % 3) * 0.002, Math.cos(i * 2.4) * 0.013 * Math.sqrt(i)));
  put(root, mergeGeometries(cherries), plain('#5e1418', 0.22), 0.02, top + 0.004, 0.03);
};

const bench: Draw = (root, _, index) => {
  const random = randomFrom(40 + index);
  for (const side of [-1, 1]) {
    const tone = between(random, 0.76, 0.96);
    put(root, toned(timber(1.7, 0.045, 0.155, 'long', 0.007), ({ x }) => tone * (Math.abs(x) > 0.8 ? 0.72 : 1)), wood(), between(random, -0.004, 0.004), 0.4075, side * 0.0805).rotation.y = between(random, -0.002, 0.002);
    // Wangen met een schuine poot en een uitsparing onderin.
    const cheek = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.15, 0], [-0.075, 0], [-0.05, 0.075], [0.05, 0.075], [0.075, 0], [0.15, 0], [0.125, 0.384], [-0.125, 0.384]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.042, bevelEnabled: true, bevelSize: 0.004, bevelOffset: -0.004, bevelThickness: 0.004, bevelSegments: 1 });
    put(root, toned(inMetres(cheek.rotateY(TURN).translate(-0.021, 0, 0), 'up'), ({ y }) => (y < 0.1 ? 0.52 : 0.74)), wood(), side * 0.72, 0, 0);
  }
  put(root, toned(timber(1.5, 0.075, 0.03, 'long', 0.005), 0.68), wood(), 0, 0.19, 0);
  put(root, toned(timber(1.4, 0.05, 0.03, 'long', 0.004), 0.62), wood(), 0, 0.36, 0);
  flat(put(root, heads([-0.72, 0.72].flatMap((x) => [-0.115, -0.045, 0.045, 0.115].map((z) => [x, z, 0.4308] as const)), 0.0055).rotateX(-TURN), nailHead()));
};

/** Een kussen met ronde randen en een bies eromheen. */
function cushion(root: THREE.Object3D, w: number, h: number, d: number, tint: string): THREE.Group {
  const part = group(root, root.name);
  const cells = Math.round(d / 0.3);
  const shape = new THREE.BoxGeometry(w, h, d, isRich() ? 10 : 4, 2, cells * (isRich() ? 6 : 2));
  const { position } = shape.attributes;
  const p = new THREE.Vector3();
  for (let i = 0; i < position!.count; i++) {
    p.fromBufferAttribute(position!, i);
    // Het bolt op in het midden, is dunner langs de rand, en dwarsnaden trekken het in vakken.
    const puff = (1 - (Math.abs(p.x) / (w / 2)) ** 4) * (1 - (Math.abs(p.z) / (d / 2)) ** 10);
    const cell = (p.z / d + 0.5) * cells;
    const seam = Math.round(cell) > 0 && Math.round(cell) < cells ? Math.max(0, 1 - Math.abs(cell - Math.round(cell)) * 5) : 0;
    position!.setY(i, p.y * (0.5 + 0.5 * puff) * (1 - 0.28 * seam));
  }
  shape.computeVertexNormals();
  put(part, inMetres(shape), surface('canvas', { tint }), 0, 0, 0);
  const cord = surface('canvas', { tint: '#d9d2c0' });
  for (const side of [-1, 1]) {
    const edge = (long: number, turn: number, x: number, z: number) => put(part, drum(0.0042, 0.0042, long, 7).rotateZ(TURN).rotateY(turn), cord, x, side * h * 0.25, z);
    for (const end of [-1, 1]) { edge(w - 0.006, 0, 0, end * (d / 2)); edge(d - 0.006, TURN, end * (w / 2), 0); }
  }
  // Knopen trekken de vulling naar beneden.
  for (let i = 1; i < cells; i++) for (const x of [-0.13, 0.13]) put(part, new THREE.SphereGeometry(0.009, 10, 5).scale(1, 0.45, 1), cord, x, h * 0.355, (i / cells - 0.5) * d);
  return part;
}

const lounger: Draw = (root, _, index) => {
  const random = randomFrom(70 + index);
  const [w, long] = [0.62, 1.75];
  for (const side of [-1, 1]) {
    put(root, toned(timber(0.04, 0.075, long, 'long', 0.008), between(random, 0.74, 0.86)), teak(), side * (w / 2 - 0.02), 0.224, 0);
    put(root, toned(timber(w - 0.08, 0.06, 0.035, 'long', 0.006), 0.74), teak(), 0, 0.222, side * (long / 2 - 0.02));
    for (const end of [-1, 1]) put(root, toned(timber(0.052, 0.2, 0.052, 'up', 0.007), ({ y }) => (y < -0.05 ? 0.5 : 0.72)), teak(), side * 0.27, 0.1, end * 0.78);
    // Aan het hoofdeinde zitten wielen, zodat je hem met de zon mee kunt rollen.
    put(root, toned(drum(0.088, 0.088, 0.026, isRich() ? 28 : 12).rotateZ(TURN), 0.62), teak(), side * 0.314, 0.09, 0.78);
    put(root, drum(0.016, 0.016, 0.036, 12).rotateZ(TURN), iron(), side * 0.316, 0.09, 0.78);
  }
  const slats = 16;
  for (let i = 0; i < slats; i++) put(root, toned(timber(w - 0.085, 0.018, 0.068, 'long', 0.004), between(random, 0.72, 0.98)), teak(), 0, 0.248 + between(random, -0.001, 0.001), ((i + 0.5) / slats - 0.5) * (long - 0.09));
  // De rugleuning staat schuin omhoog, op een steun.
  const angle = 0.555;
  const back = group(root, root.name, 0, 0.262, 0.352);
  back.rotation.x = -angle;
  for (let i = 0; i < 7; i++) put(back, toned(timber(w - 0.11, 0.016, 0.062, 'long', 0.004), between(random, 0.72, 0.95)), teak(), 0, 0.008, 0.05 + i * 0.079);
  for (const side of [-1, 1]) put(back, toned(timber(0.03, 0.035, 0.58, 'long', 0.005), 0.72), teak(), side * 0.225, -0.012, 0.29);
  const tint = '#8b9a9c';
  const seat = cushion(root, 0.53, 0.066, 1.2, tint);
  seat.position.set(0, 0.292, -0.235);
  const rest = cushion(back, 0.53, 0.062, 0.575, tint);
  rest.position.set(0, 0.05, 0.3);
};

const lowWall: Draw = (root) => {
  const random = randomFrom(8);
  put(root, toned(block(-0.118, 0.118, 0, 0.32, -1.3, 1.3), 0.94), yellowBrick());
  for (let i = 0; i < 5; i++) put(root, slab(0.3, 0.05, 0.512, 'flat', 0.007), bluestone(), between(random, -0.003, 0.003), 0.345, (i - 2) * 0.52).rotation.y = between(random, -0.006, 0.006);
  for (let i = 0; i < 4; i++) flat(put(root, slab(0.296, 0.03, 0.01, 'flat', 0.001), plain('#8d8778', 1), 0, 0.35, (i - 1.5) * 0.52));
  mossOn(root, some(16), -0.14, 0.14, 0.369, -1.28, 1.28, random);
};

/** Mos op een vlak: plukken van kleine bolletjes langs de randen, hooguit een centimeter hoog. */
function mossOn(root: THREE.Object3D, count: number, x0: number, x1: number, y: number, z0: number, z1: number, random: () => number): void {
  const tufts = Array.from({ length: count }, () => {
    const alongZ = random() < (z1 - z0) / (z1 - z0 + x1 - x0);
    const near = (from: number, to: number) => (random() < 0.5 ? from : to);
    const [x, z] = alongZ ? [near(x0, x1), between(random, z0, z1)] : [between(random, x0, x1), near(z0, z1)];
    return Array.from({ length: 5 + Math.floor(random() * 9) }, (_, i) => {
      const [turn, away] = [i * 2.4, 0.0075 * Math.sqrt(i) * between(random, 0.7, 1.4)];
      const size = between(random, 0.005, 0.0125);
      const [px, pz] = [x + Math.sin(turn) * away * (alongZ ? 1 : 2.4), z + Math.cos(turn) * away * (alongZ ? 2.4 : 1)];
      return inMetres(new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, TURN).scale(size, between(random, 0.35, 0.75) * size, size), 'flat', true)
        .translate(THREE.MathUtils.clamp(px, x0, x1), y - 0.001, THREE.MathUtils.clamp(pz, z0, z1));
    });
  });
  flat(put(root, mergeGeometries(tufts.flat()), moss()));
}

const doorstep: Draw = (root) => {
  put(root, slab(0.52, 0.055, 2.2, 'flat', 0.009), bluestone(), 0, 0.1125, 0);
  put(root, toned(block(-0.23, 0.25, 0, 0.09, -1.07, 1.07), 0.72), yellowBrick());
  // Een kokosmat voor de deur.
  put(root, toned(slab(0.36, 0.016, 0.7, 'flat', 0.005), 0.55), surface('stro', { vertexColors: true, relief: 0.6 }), 0.04, 0.148, 0.04).rotation.y = 0.03;
};

/** Een bak van dikke planken met hoekklossen, vol lavendel en geraniums. */
const planter: Draw = (root, { parts }, index) => {
  const [{ w, d }] = parts as unknown as [{ w: number; d: number }];
  const random = randomFrom(90 + index);
  const boards = 3;
  for (let i = 0; i < boards; i++) {
    const y = 0.03 + (i + 0.5) * 0.121;
    for (const side of [-1, 1]) {
      const tone = between(random, 0.62, 0.92) * (i ? 1 : 0.75);
      put(root, toned(timber(w - 0.012, 0.117, 0.024, 'long', 0.005), tone), wood(), 0, y, side * (d / 2 - 0.012)).rotation.z = between(random, -0.003, 0.003);
      put(root, toned(timber(0.024, 0.117, d - 0.055, 'long', 0.005), between(random, 0.62, 0.92) * (i ? 1 : 0.75)), wood(), side * (w / 2 - 0.018), y, 0);
    }
  }
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) put(root, toned(timber(0.05, 0.39, 0.05, 'up', 0.006), ({ y }) => (y < -0.1 ? 0.5 : 0.7)), wood(), a * (w / 2 - 0.027), 0.195, b * (d / 2 - 0.027));
    put(root, toned(timber(0.062, 0.024, d + 0.02, 'long', 0.005), 0.86), wood(), a * (w / 2 - 0.022), 0.397, 0);
    put(root, toned(timber(w - 0.08, 0.024, 0.062, 'long', 0.005), 0.82), wood(), 0, 0.396, a * (d / 2 - 0.022));
  }
  const soil = new THREE.PlaneGeometry(w - 0.06, d - 0.06, 6, 14).rotateX(-TURN);
  const { position } = soil.attributes;
  for (let i = 0; i < position!.count; i++) position!.setY(i, 0.012 * Math.sin(position!.getX(i) * 19) * Math.sin(position!.getZ(i) * 13));
  soil.computeVertexNormals();
  flat(put(root, inMetres(soil), surface('aarde'), 0, 0.352, 0));
  const kinds: readonly PlantKind[] = index % 2 ? ['lavendel', 'geranium', 'lavendel', 'tijm'] : ['geranium', 'lavendel', 'geranium', 'tijm'];
  shade(root, 0, 0.46, 0, w, 0.36, d);
  const each = isRich() ? 3 : 2;
  kinds.forEach((kind, k) => {
    const [isLow, count] = [kind === 'tijm', kind === 'tijm' ? each * 2 : each];
    root.add(flat(plants(kind, Array.from({ length: count }, (_, i): Spot => ({
      at: new THREE.Vector3(isLow ? -w / 2 + 0.12 : between(random, -0.06, 0.06), 0.35, ((i + (k + 0.5) / 4) / count - 0.5) * (d - 0.36)), spin: random() * 6.3, size: isLow ? 0.5 : between(random, 0.62, 0.85),
    })))));
  });
};

/** Een eiken ton van losse duigen met ijzeren banden en een houten deksel. */
const barrel: Draw = (root) => {
  const random = randomFrom(14);
  const [staves, tall] = [17, 0.935];
  const girth = (y: number) => 0.262 + 0.027 * Math.sin((Math.PI * y) / tall) ** 0.9;
  const rows = isRich() ? 9 : 4;
  for (let i = 0; i < staves; i++) {
    const [from, to] = [(i / staves) * Math.PI * 2, ((i + 1) / staves) * Math.PI * 2];
    // Aan de randen buigt elke duig een klein stukje naar binnen: dat is de naad.
    const across = [[from + 0.004, -0.005], [from + 0.022, 0], [(from + to) / 2, 0.0012], [to - 0.022, 0], [to - 0.004, -0.005]] as const;
    const [positions, uvs, index]: [number[], number[], number[]] = [[], [], []];
    for (let r = 0; r <= rows; r++) for (const [angle, off] of across) {
      const y = (r / rows) * tall;
      const reach = girth(y) + off;
      positions.push(Math.sin(angle) * reach, y, Math.cos(angle) * reach);
      uvs.push(y + i * 0.37, angle * 0.27);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < across.length - 1; c++) {
      const a = r * across.length + c;
      index.push(a, a + 1, a + across.length, a + 1, a + across.length + 1, a + across.length);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    shape.setIndex(index);
    const loose = shape.toNonIndexed();
    shape.computeVertexNormals();
    loose.setAttribute('normal', shape.toNonIndexed().attributes.normal!);
    const tone = between(random, 0.62, 0.95);
    put(root, toned(loose, ({ y }) => tone * (y < 0.12 ? 0.6 : 1)), wood());
  }
  put(root, drum(0.255, 0.255, tall - 0.02, 20), plain('#17130f', 1), 0, tall / 2, 0);
  const band = plain('#57504a', 0.6, 0.6, { patches: 0.5 });
  for (const y of [0.075, 0.235, 0.7, 0.86]) {
    const [low, high] = [girth(y - 0.02), girth(y + 0.02)];
    put(root, drum(high + 0.0035, low + 0.0035, 0.04, isRich() ? 40 : 18), band, 0, y, 0);
    put(root, slab(0.03, 0.034, 0.005, 'flat', 0.002), band, 0.02, y, girth(y) + 0.0045);
    put(root, drum(0.004, 0.004, 0.006, 6).rotateX(TURN), nailHead(), 0.02, y, girth(y) + 0.008);
  }
  // Het deksel: vijf planken, rond gezaagd, met twee klampen eronder en een greep erop.
  const planks = 5;
  const r = 0.287;
  for (let i = 0; i < planks; i++) {
    const [z0, z1] = [(i / planks) * 2 * r - r + 0.002, ((i + 1) / planks) * 2 * r - r - 0.002];
    const outline = new THREE.Shape();
    const steps = 6;
    const edge = (z: number) => Math.sqrt(Math.max(0, r * r - z * z));
    for (let k = 0; k <= steps; k++) { const z = THREE.MathUtils.lerp(z0, z1, k / steps); if (k) outline.lineTo(edge(z), z); else outline.moveTo(edge(z), z); }
    for (let k = steps; k >= 0; k--) { const z = THREE.MathUtils.lerp(z0, z1, k / steps); outline.lineTo(-edge(z), z); }
    const plank = new THREE.ExtrudeGeometry(outline, { depth: 0.024, bevelEnabled: false }).rotateX(-TURN);
    put(root, toned(inMetres(plank, 'long'), between(random, 0.68, 0.92)), wood(), 0, 0.972 + between(random, -0.001, 0.001), 0);
  }
  put(root, drum(0.27, 0.268, 0.034, 28), plain('#1c1712', 1), 0, 0.955, 0);
  put(root, toned(timber(0.07, 0.03, 0.4, 'long', 0.007), 0.7), wood(), -0.06, 1.011, 0);
  // Een kraantje om de gieter te vullen.
  const brass = plain('#a88a4c', 0.35, 0.9, { patches: 0.3 });
  put(root, drum(0.012, 0.012, 0.06, 10).rotateZ(TURN), brass, -0.3, 0.155, 0);
  put(root, drum(0.0095, 0.0095, 0.04, 10), brass, -0.325, 0.14, 0);
  put(root, slab(0.012, 0.03, 0.008, 'flat', 0.002), brass, -0.305, 0.18, 0);
};

type Point2 = readonly [number, number];
/** Een blok haardhout langs x: `outline` is de doorsnede (z, y), en waar `bark` waar is zit nog schors. */
function log(outline: readonly Point2[], bark: readonly boolean[], long: number): { ends: THREE.BufferGeometry; skin: THREE.BufferGeometry; split: THREE.BufferGeometry | null } {
  const n = outline.length;
  const [ends, skin, split]: [number[], number[], number[]] = [[], [], []];
  for (const side of [-1, 1]) {
    const x = (side * long) / 2;
    for (let i = 1; i < n - 1; i++) {
      const [a, b, c] = [outline[0]!, outline[i]!, outline[i + 1]!];
      for (const [z, y] of side > 0 ? [a, c, b] : [a, b, c]) ends.push(x, y, z);
    }
  }
  for (let i = 0; i < n; i++) {
    const [[z0, y0], [z1, y1]] = [outline[i]!, outline[(i + 1) % n]!];
    const [l, r] = [-long / 2, long / 2];
    (bark[i] ? skin : split).push(l, y0, z0, r, y0, z0, r, y1, z1, l, y0, z0, r, y1, z1, l, y1, z1);
  }
  const shape = (points: number[]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    return geometry;
  };
  // Het hart van de stam ligt op de oorsprong, zodat de jaarringen kloppen.
  const faces = shape(ends);
  const uv = new Float32Array((ends.length / 3) * 2);
  for (let i = 0; i < ends.length / 3; i++) uv.set([ends[i * 3 + 2]!, ends[i * 3 + 1]!], i * 2);
  faces.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return { ends: faces, skin: inMetres(shape(skin), 'long'), split: split.length ? inMetres(shape(split), 'long') : null };
}

/** Gekloofd haardhout, los opgestapeld: hele, halve en kwart blokken door elkaar. */
const woodpile: Draw = (root) => {
  const random = randomFrom(3);
  const bark = surface('schors', { vertexColors: true });
  const [ring, inner] = [surface('kopshout', { vertexColors: true }), wood()];
  const parts = { ends: [] as THREE.BufferGeometry[], skin: [] as THREE.BufferGeometry[], split: [] as THREE.BufferGeometry[] };
  const half = 0.9;
  const rows = 6;
  for (let row = 0; row < rows; row++) {
    const y = 0.012 + (row + 0.5) * 0.134;
    let z = -half + between(random, 0, 0.03);
    while (z < half - 0.06) {
      const pick = random();
      const wide = Math.min(half - z, between(random, 0.115, 0.185));
      const r = wide / 2;
      const outline: Point2[] = [];
      const covered: boolean[] = [];
      const arc = (from: number, to: number, steps: number, reach: number) => {
        for (let i = 0; i <= steps; i++) {
          const angle = THREE.MathUtils.lerp(from, to, i / steps);
          const own = reach * (1 + 0.05 * Math.sin(angle * 3 + z * 40));
          outline.push([Math.cos(angle) * own, Math.sin(angle) * own]);
          covered.push(i < steps);
        }
      };
      const steps = isRich() ? 9 : 5;
      let turn = 0;
      const [cy, cz]: [number, number] = [0, 0];
      if (pick < 0.3) {
        arc(0, Math.PI * 2 * (1 - 1 / (steps + 2)), steps + 1, Math.min(r, 0.072));
        covered[covered.length - 1] = true;
      } else if (pick < 0.62) {
        arc(0, Math.PI, steps, Math.min(r * 1.05, 0.092));
        turn = random() < 0.5 ? between(random, -0.25, 0.25) : Math.PI + between(random, -0.25, 0.25);
      } else {
        arc(Math.PI / 4, (Math.PI * 3) / 4 + 0.15, Math.max(3, steps - 4), Math.min(r * 1.75, 0.128));
        outline.push([0, 0]);
        covered.push(false);
        turn = random() < 0.5 ? between(random, -0.2, 0.2) : Math.PI + between(random, -0.2, 0.2);
      }
      const long = between(random, 0.5, 0.6);
      const made = log(outline, covered, long);
      // De doorsnede in het midden van zijn vak.
      const box = new THREE.Box3().setFromBufferAttribute(made.ends.attributes.position as THREE.BufferAttribute);
      const lift = (box.min.y + box.max.y) / 2;
      const tone = between(random, 0.62, 1.12);
      const place = (shape: THREE.BufferGeometry, light: number) => toned(shape, tone * light).translate(0, -lift, 0).rotateX(turn).rotateY(between(random, -1, 1) * 0.03).translate(between(random, -0.015, 0.03), y + cy + between(random, -0.006, 0.006), z + r + cz);
      parts.ends.push(place(made.ends, 1.02));
      parts.skin.push(place(made.skin, 0.9));
      if (made.split) parts.split.push(place(made.split, 0.95));
      z += wide - 0.004;
    }
  }
  put(root, new THREE.BoxGeometry(0.42, 0.76, 1.72), plain('#17120e', 1), 0, 0.38, 0);
  put(root, mergeGeometries(parts.ends), ring);
  put(root, mergeGeometries(parts.skin), bark);
  put(root, mergeGeometries(parts.split), inner);
  // Twee balken houden het hout van de natte grond.
  for (const x of [-0.18, 0.18]) put(root, toned(timber(0.06, 0.03, 1.78, 'long', 0.005), 0.5), darkWood(), x, 0.013, 0);
};

const crate: Draw = (root, _, index) => {
  const random = randomFrom(60 + index);
  const [w, h] = [0.455, 0.36];
  put(root, new THREE.BoxGeometry(w - 0.06, 0.02, w - 0.06), plain('#1a1511', 1), 0, 0.05, 0);
  const nails: [number, number, number][] = [];
  for (let level = 0; level < 3; level++) {
    const y = 0.052 + level * 0.128;
    for (const side of [-1, 1]) {
      put(root, toned(timber(w, 0.098, 0.013, 'long', 0.002), between(random, 0.72, 1.08)), wood(), between(random, -0.002, 0.002), y, side * (w / 2 - 0.0065)).rotation.z = between(random, -0.006, 0.006);
      put(root, toned(timber(0.013, 0.098, w - 0.028, 'long', 0.002), between(random, 0.72, 1.08)), wood(), side * (w / 2 - 0.0065), y, 0).rotation.x = between(random, -0.006, 0.006);
      for (const x of [-1, 1]) for (const up of [-0.026, 0.026]) nails.push([x * (w / 2 - 0.026), y + up, w / 2 + 0.0012]);
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) put(root, toned(timber(0.034, h - 0.005, 0.034, 'up', 0.004), 0.66), wood(), a * (w / 2 - 0.031), h / 2, b * (w / 2 - 0.031));
  for (let i = 0; i < 4; i++) put(root, toned(timber(w - 0.03, 0.011, 0.098, 'long', 0.002), between(random, 0.6, 0.9)), wood(), 0, 0.02, (i - 1.5) * 0.105);
  for (const turn of [0, TURN, Math.PI, -TURN]) flat(put(root, heads(nails, 0.0036).rotateY(turn), nailHead()));
  if (index % 2) {
    for (let i = 0; i < 5; i++) clayPot(root, Math.sin(i * 1.26) * 0.12, 0.2, Math.cos(i * 1.26) * 0.12, between(random, 1.05, 1.3), between(random, -0.12, 0.12));
    clayPot(root, 0, 0.27, 0, 1.15, 0.1);
  } else {
    // Aanmaakhout: dunne stokjes, kriskras.
    const sticks = Array.from({ length: some(34) }, (_, i) => toned(timber(between(random, 0.26, 0.37), between(random, 0.014, 0.026), between(random, 0.012, 0.024), 'long', 0.002), between(random, 0.85, 1.25)).rotateZ(between(random, -0.09, 0.09)).rotateY(between(random, -0.5, 0.5) + (i % 5 ? 0 : TURN)).translate(between(random, -0.02, 0.02), 0.1 + i * 0.0085, between(random, -0.15, 0.15)));
    put(root, mergeGeometries(sticks), wood());
  }
};

const compost: Draw = (root) => {
  const random = randomFrom(22);
  const w = 1.04;
  for (let level = 0; level < 6; level++) {
    const y = 0.072 + level * 0.126;
    for (const side of [-1, 1]) {
      const shape = () => toned(timber(w - random() * 0.02, 0.1, 0.022, 'long', 0.004), between(random, 0.6, 0.92) * (level ? 1 : 0.7));
      put(root, shape(), oldWood(), between(random, -0.006, 0.006), y, side * (w / 2 - 0.011)).rotation.z = between(random, -0.008, 0.008);
      const other = put(root, shape(), oldWood(), side * (w / 2 - 0.034), y, 0);
      other.rotation.set(between(random, -0.008, 0.008), TURN, 0, 'YXZ');
      other.scale.x = 0.93;
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) put(root, toned(timber(0.085, 0.8, 0.085, 'up', 0.008), ({ y }) => (y < -0.25 ? 0.5 : 0.75)), oldWood(), a * 0.5, 0.4, b * 0.5);
  // De hoop zelf, met schillen, blad en gras door elkaar.
  const heap = new THREE.PlaneGeometry(0.94, 0.94, 22, 22).rotateX(-TURN);
  const { position } = heap.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, z] = [position!.getX(i), position!.getZ(i)];
    position!.setY(i, 0.63 + 0.11 * Math.cos(x * 3) * Math.cos(z * 3) + 0.018 * Math.sin(x * 23 + z * 11) * Math.cos(z * 19) + between(random, -0.008, 0.008));
  }
  heap.computeVertexNormals();
  put(root, toned(inMetres(heap), ({ x, z }) => 0.72 + 0.3 * Math.sin(x * 7 + z * 5)), surface('aarde', { vertexColors: true }));
  put(root, new THREE.BoxGeometry(0.94, 0.6, 0.94), plain('#17120e', 1), 0, 0.31, 0);
  const peels = ['#c9772e', '#7d8f3e', '#a7603a', '#d6c069', '#5e6f33'];
  for (let i = 0; i < some(34); i++) {
    const [x, z] = [between(random, -0.4, 0.4), between(random, -0.4, 0.4)];
    const peel = new THREE.TorusGeometry(between(random, 0.018, 0.034), 0.006, 5, 12, between(random, 1.6, 4)).scale(1, 1, 1.7).rotateX(TURN + between(random, -0.5, 0.5)).rotateY(random() * 6);
    put(root, peel, plain(peels[i % peels.length]!, 0.65), x, 0.637 + 0.11 * Math.cos(x * 3) * Math.cos(z * 3), z);
  }
  root.add(plants('ondergroei', [{ at: new THREE.Vector3(0.3, 0.67, 0.28), size: 0.5 }, { at: new THREE.Vector3(-0.32, 0.66, -0.26), size: 0.42, spin: 2 }]));
};

/** Drie pallets op elkaar, elk een beetje anders neergelegd. */
const pallets: Draw = (root) => {
  const random = randomFrom(17);
  for (let level = 0; level < 3; level++) {
    const own = group(root, root.name, between(random, -0.012, 0.012), level * 0.131, between(random, -0.012, 0.012), between(random, -0.022, 0.022));
    const grey = between(random, 0.7, 1.02);
    const plank = (w: number, h: number, d: number, x: number, y: number, z: number) => put(own, toned(timber(w, h, d, 'long', 0.003), grey * between(random, 0.82, 1.1)), level === 1 ? wood() : oldWood(), x, y, z).rotation.y = between(random, -0.004, 0.004);
    for (const z of [-0.33, 0, 0.33]) {
      plank(1.14, 0.018, 0.098, 0, 0.009, z);
      for (const x of [-0.5, 0, 0.5]) put(own, toned(timber(0.14, 0.072, 0.094, 'long', 0.004), grey * between(random, 0.66, 0.85)), wood(), x, 0.054, z);
    }
    for (const x of [-0.5, 0, 0.5]) plank(0.12, 0.018, 0.76, x, 0.099, 0);
    const spots: [number, number, number][] = [];
    for (const [i, z] of [-0.335, -0.17, 0, 0.17, 0.335].entries()) {
      plank(1.145, 0.018, i % 2 ? 0.095 : 0.12, 0, 0.1175, z);
      for (const x of [-0.5, 0, 0.5]) for (const off of [-0.025, 0.025]) spots.push([x + off, -z + off * 0.5, 0.1268]);
    }
    flat(put(own, heads(spots, 0.0042).rotateX(-TURN), nailHead()));
  }
};

/** Een pot van gebakken klei met een dikke rand, en planten die eroverheen hangen. */
const pot: Draw = (root, _, index) => {
  const random = randomFrom(33 + index);
  const outline = [[0, 0], [0.183, 0], [0.19, 0.008], [0.252, 0.295], [0.284, 0.301], [0.29, 0.31], [0.29, 0.368], [0.283, 0.379], [0.268, 0.379], [0.26, 0.37], [0.25, 0.33], [0, 0.33]].map(([r, y]) => new THREE.Vector2(r, y));
  const clay = new THREE.LatheGeometry(outline, isRich() ? 44 : 20).toNonIndexed();
  const { position, uv } = clay.attributes;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, uv!.getX(i) * 1.6, position!.getY(i));
  // Onderaan en onder de rand slaat de kalk uit.
  put(root, toned(clay, ({ y }) => (y < 0.06 ? 0.72 : y > 0.28 && y < 0.31 ? 0.8 : 1)), surface('terracotta', { vertexColors: true }));
  const soil = new THREE.CircleGeometry(0.258, 28).rotateX(-TURN);
  put(root, inMetres(soil), surface('aarde'), 0, 0.342, 0);
  const kinds = (['geranium', 'lavendel', 'rozen'] as const)[index % 3]!;
  const count = kinds === 'rozen' ? 2 : kinds === 'geranium' || !isRich() ? 4 : 5;
  shade(root, 0, 0.5, 0, 0.6, 0.5);
  root.add(flat(plants(kinds, Array.from({ length: count }, (_, i): Spot => {
    const [turn, off] = [i * 2.4 + random(), i ? 0.13 : 0];
    return { at: new THREE.Vector3(Math.sin(turn) * off, 0.335, Math.cos(turn) * off), grow: new THREE.Vector3(Math.sin(turn) * off * 2, 1, Math.cos(turn) * off * 2).normalize(), size: between(random, 0.8, 1.05) };
  }))));
  root.add(flat(plants('tijm', Array.from({ length: 5 }, (_, i): Spot => ({ at: new THREE.Vector3(Math.sin(i * 1.3) * 0.21, 0.34, Math.cos(i * 1.3) * 0.21), spin: i, size: 0.62 })))));
};

/** Een gedraaide zuil met een schaal erop, zoals ze uit een mal komen: strakke randen en een gladde schacht. */
const birdBath: Draw = (root) => {
  const outline = [[0, 0], [0.19, 0], [0.19, 0.05], [0.178, 0.06], [0.16, 0.064], [0.158, 0.082], [0.146, 0.098], [0.116, 0.108], [0.106, 0.112], [0.104, 0.124], [0.092, 0.132], [0.089, 0.2], [0.083, 0.32], [0.078, 0.44], [0.079, 0.452], [0.096, 0.456], [0.103, 0.468], [0.096, 0.48], [0.088, 0.484], [0.1, 0.505], [0.15, 0.528], [0.23, 0.56], [0.285, 0.596], [0.306, 0.61], [0.32, 0.618], [0.325, 0.634], [0.32, 0.648], [0.29, 0.65], [0, 0.63]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = toCreasedNormals(new THREE.LatheGeometry(outline, isRich() ? 48 : 20), 0.6);
  const { position, uv } = body.attributes;
  for (let i = 0; i < position!.count; i += 3) {
    // De schaal is veel wijder dan de schacht, dus daar past het plaatje vaker omheen.
    const around = Math.min(position!.getY(i), position!.getY(i + 1), position!.getY(i + 2)) > 0.482 ? 1.5 : 0.62;
    for (let k = i; k < i + 3; k++) uv!.setXY(k, uv!.getX(k) * around, position!.getY(k) + Math.hypot(position!.getX(k), position!.getZ(k)) * 0.8);
  }
  const damp = new THREE.Color();
  put(root, hewn(body, ({ x, y, z }) => {
    const wet = THREE.MathUtils.clamp(1 - y / 0.14, 0, 1) + (y > 0.52 && y < 0.62 ? 0.35 * (0.5 + 0.5 * Math.sin(Math.atan2(x, z) * 5)) : 0);
    return damp.setRGB(0.95 - 0.35 * wet, 0.95 - 0.27 * wet, 0.9 - 0.42 * wet);
  }), stone());
};

/** De sokkel van de brik. De koperen plaat kijkt naar de vijver. */
const pedestal: Draw = (root) => {
  const { foot } = layout.brig;
  const rock = stone();
  const weather = new THREE.Color();
  /** Onderaan groen van het mos, en donkere strepen waar de regen van de rand druipt. */
  const worn = (from: number) => ({ x, y, z }: THREE.Vector3) => {
    const high = from + y;
    const wet = THREE.MathUtils.clamp(1 - high / 0.16, 0, 1);
    const run = high < foot - 0.05 ? 0.12 * Math.max(0, Math.sin(z * 31 + x * 17)) : 0;
    return weather.setRGB(0.98 - 0.4 * wet - run, 0.98 - 0.3 * wet - run, 0.93 - 0.46 * wet - run);
  };
  const course = (w: number, h: number, d: number, y: number, bevel: number) => put(root, hewn(slab(w, h, d, 'flat', bevel), worn(y)), rock, 0, y, 0);
  course(0.56, 0.07, 1.06, 0.035, 0.012);
  course(0.52, 0.035, 1.01, 0.084, 0.014);
  course(0.42, foot - 0.17, 0.9, 0.1 + (foot - 0.17) / 2, 0.006);
  // Verdiepte vlakken in de zijkanten, met een lijst eromheen.
  const [low, high] = [0.145, foot - 0.115];
  for (const side of [-1, 1]) {
    for (const y of [low, high]) course3(root, rock, 0.012, 0.02, 0.74, side * 0.212, y, 0);
    for (const z of [-0.37, 0.37]) course3(root, rock, 0.012, high - low + 0.02, 0.02, side * 0.212, (low + high) / 2, z);
    for (const y of [low, high]) course3(root, rock, 0.27, 0.02, 0.012, 0, y, side * 0.452);
    for (const x of [-0.135, 0.135]) course3(root, rock, 0.02, high - low + 0.02, 0.012, x, (low + high) / 2, side * 0.452);
  }
  course(0.45, 0.022, 0.935, foot - 0.069, 0.009);
  course(0.5, 0.05, 1, foot - 0.033, 0.013);
  course(0.47, 0.012, 0.97, foot - 0.004, 0.005);
  // Het koperen plaatje, met vier schroefjes.
  put(root, slab(0.006, 0.075, 0.2, 'flat', 0.002), plain('#9c8048', 0.36, 0.9, { patches: 0.4 }), -0.2125, 0.275, 0);
  for (const y of [-0.028, 0.028]) for (const z of [-0.09, 0.09]) put(root, drum(0.0042, 0.0042, 0.003, 8).rotateZ(TURN), plain('#6e5a33', 0.4, 0.9), -0.217, 0.275 + y, z);
  // Twee klossen met een uitsparing, waar de romp in rust.
  for (const end of [-1, 1]) {
    const cradle = new THREE.Shape([[-0.13, 0], [0.13, 0], [0.13, 0.085], [0.1, 0.08], [0.05, 0.042], [0, 0.028], [-0.05, 0.042], [-0.1, 0.08], [-0.13, 0.085]].map(([x, y]) => new THREE.Vector2(x, y)));
    put(root, toned(inMetres(new THREE.ExtrudeGeometry(cradle, { depth: 0.06, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }).translate(0, 0, -0.03), 'long'), 0.62), darkWood(), 0, foot, end * 0.3);
  }
  mossOn(root, some(12), -0.262, 0.262, 0.07, -0.51, 0.51, randomFrom(6));

  const { size } = layout.brig;
  const ship = put(root, brigStatue(), surface('brons', { vertexColors: true, side: THREE.DoubleSide, relief: 0.5, rough: 0.9 }), 0, foot + 0.03, 0);
  ship.name = 'brik';
  ship.scale.setScalar(size);
};
const course3 = (root: THREE.Object3D, rock: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => put(root, hewn(slab(w, h, d, 'flat', 0.004), 0.92), rock, x, y, z);

const stoneBench: Draw = (root) => {
  const damp = new THREE.Color();
  put(root, hewn(slab(1.5, 0.078, 0.38, 'flat', 0.016), ({ y }) => (y < 0 ? 0.72 : 0.98)), stone(), 0, 0.381, 0);
  for (const side of [-1, 1]) {
    const console_ = new THREE.Shape([[-0.16, 0], [0.16, 0], [0.16, 0.05], [0.135, 0.075], [0.12, 0.15], [0.125, 0.23], [0.155, 0.29], [0.16, 0.342], [-0.16, 0.342], [-0.155, 0.29], [-0.125, 0.23], [-0.12, 0.15], [-0.135, 0.075], [-0.16, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    const shape = new THREE.ExtrudeGeometry(console_, { depth: 0.18, bevelEnabled: true, bevelSize: 0.006, bevelOffset: -0.006, bevelThickness: 0.006, bevelSegments: 2 }).translate(0, 0, -0.09).rotateY(TURN);
    put(root, hewn(inMetres(shape), ({ y }) => damp.setRGB(0.92 - 0.3 * (y < 0.06 ? 1 : 0), 0.93 - 0.22 * (y < 0.06 ? 1 : 0), 0.88 - 0.34 * (y < 0.06 ? 1 : 0))), stone(), side * 0.5, 0, 0);
  }
  mossOn(root, some(7), -0.73, 0.73, 0.419, -0.175, 0.175, randomFrom(9));
};

const wateringCan: Draw = (root) => {
  const tin = surface('zink', { vertexColors: true });
  const side = [[0, 0.004], [0.122, 0.004], [0.127, 0], [0.13, 0.01], [0.125, 0.018], [0.118, 0.12], [0.112, 0.21], [0.117, 0.214], [0.117, 0.222], [0.112, 0.226], [0.104, 0.232], [0.05, 0.236]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(side, isRich() ? 36 : 16).toNonIndexed();
  const { position, uv } = body.attributes;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, uv!.getX(i) * 0.7, position!.getY(i));
  put(root, toned(body, ({ y }) => (y < 0.03 ? 0.7 : 1)), tin);
  // De halve kap voorop, waar geen water overheen klotst.
  put(root, toned(drum(0.104, 0.104, 0.003, 24, false, 0, Math.PI), 0.9), tin, 0, 0.234, 0);
  flat(put(root, new THREE.CircleGeometry(0.1, 24).rotateX(-TURN), plain('#1b1f20', 0.3), 0, 0.2365, 0));
  put(root, toned(drum(0.102, 0.102, 0.012, 24, false, 0, Math.PI), 0.95), tin, 0, 0.24, 0);
  const spout = new THREE.CatmullRomCurve3([new THREE.Vector3(0.1, 0.055, 0), new THREE.Vector3(0.17, 0.1, 0), new THREE.Vector3(0.245, 0.19, 0), new THREE.Vector3(0.292, 0.252, 0)]);
  const tube = new THREE.TubeGeometry(spout, 12, 0.0145, 12, false).toNonIndexed();
  for (let i = 0; i < tube.attributes.position!.count; i++) tube.attributes.uv!.setXY(i, tube.attributes.uv!.getX(i) * 0.3, tube.attributes.uv!.getY(i) * 0.09);
  put(root, toned(tube, 0.95), tin);
  put(root, toned(drum(0.034, 0.016, 0.04, 20).rotateZ(-0.72), 0.95), tin, 0.302, 0.264, 0);
  put(root, new THREE.SphereGeometry(0.034, 18, 6, 0, Math.PI * 2, 0, TURN).scale(1, 0.28, 1).rotateZ(-0.72), plain('#a88a4c', 0.4, 0.9, { patches: 0.3 }), 0.315, 0.279, 0);
  put(root, toned(drum(0.0035, 0.0035, 0.17, 6).rotateZ(1.32), 0.9), tin, 0.172, 0.222, 0);
  // Een hengsel bovenop en een oor achterop.
  const grip = (points: readonly Point2[]) => put(root, toned(inMetres(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0))), 18, 0.0068, 8, false)), 0.95), tin);
  grip([[0.075, 0.236], [0.06, 0.295], [0.0, 0.325], [-0.06, 0.3], [-0.095, 0.24], [-0.122, 0.17], [-0.12, 0.09]]);
  for (const y of [0.075, 0.16]) put(root, toned(drum(0.1225 - y * 0.05, 0.1235 - y * 0.05, 0.006, 32), 0.9), tin, 0, y, 0);
};

/** Een grote platte steen in het water: bovenop glad gelopen, onderaan nat. */
const steppingStone: Draw = (root, { parts }, index) => {
  const [{ bottom }] = parts as unknown as [{ bottom: number }];
  const random = randomFrom(120 + index);
  const bumps = [random() * 6, random() * 6, random() * 6];
  const sides = isRich() ? 40 : 18;
  const rings = [[0, 0.119], [0.35, 0.12], [0.62, 0.119], [0.8, 0.116], [0.9, 0.11], [0.955, 0.1], [0.985, 0.084], [1, 0.055], [1, 0.025], [0.97, 0]] as const;
  const [positions, index_]: [number[], number[]] = [[], []];
  rings.forEach(([r, y], i) => {
    for (let k = 0; k <= sides; k++) {
      const angle = ((k % sides) / sides) * Math.PI * 2;
      const reach = bottom * r * (0.965 + 0.035 * Math.sin(angle * 2 + bumps[0]!) + 0.028 * Math.sin(angle * 3 + bumps[1]!) + 0.012 * Math.sin(angle * 7 + bumps[2]!) * r);
      const dent = 0.0035 * Math.sin(Math.cos(angle) * reach * 26 + bumps[1]!) * Math.sin(Math.sin(angle) * reach * 31);
      positions.push(Math.sin(angle) * reach, y + dent, Math.cos(angle) * reach);
      if (i && k < sides) {
        const [a, b, c, d] = [(i - 1) * (sides + 1) + k, (i - 1) * (sides + 1) + k + 1, i * (sides + 1) + k, i * (sides + 1) + k + 1];
        index_.push(a, c, b, b, c, d);
      }
    }
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setIndex(index_);
  shape.computeVertexNormals();
  const wet = new THREE.Color();
  put(root, toned(inMetres(shape, 'flat', true), ({ x, y, z }) => {
    const soak = THREE.MathUtils.clamp((0.062 + 0.012 * Math.sin(Math.atan2(x, z) * 5) - y) / 0.02, 0, 1);
    const tread = 1.05 - 0.25 * THREE.MathUtils.smoothstep(Math.hypot(x, z) / bottom, 0.55, 1);
    return wet.setRGB(tread * (1 - 0.55 * soak), tread * (1 - 0.48 * soak), tread * (0.97 - 0.62 * soak));
  }), stone());
};

const DRAW: Readonly<Record<string, Draw>> = {
  boom: trunk, 'bank rond de boom': benchRound, struik: bush, heg: hedge, tuintafel: table, tuinbank: bench, ligbed: lounger, muurtje: lowWall, stoep: doorstep, plantenbak: planter,
  regenton: barrel, houtstapel: woodpile, krat: crate, compostbak: compost, 'stapel pallets': pallets, bloempot: pot, vogelbad: birdBath, brik: pedestal, 'stenen bankje': stoneBench,
  gieter: wateringCan, stapsteen: steppingStone,
};

/** Tekent alles uit de map. De overkapping staat bij de schuren, en van de planten zelf is alleen het hart solide. */
export function placeThings(root: THREE.Group): void {
  planted = 0;
  const seen = new Map<string, number>();
  for (const thing of yardThings) {
    const draw = DRAW[thing.name];
    if (!draw) continue;
    const { name, x, z, turn = 0, size = 1 } = thing;
    const index = seen.get(name) ?? 0;
    seen.set(name, index + 1);
    const own = group(root, name, x, terrain(x, z), z, turn);
    own.scale.setScalar(size);
    draw(own, thing, index);
    // De tests noemen een voorwerp bij zijn naam, ook als het uit losse stukken bestaat.
    own.traverse((part) => { if (part instanceof THREE.Mesh) part.name = name; });
  }
}

/** De vijver met alles wat erin en eromheen groeit, en het water in het vogelbad. */
export function placeWater(root: THREE.Group): Pond {
  const { pond: basin } = layout;
  const pool = pond({ shape: 'rect', width: basin.maxX - basin.minX, depth: basin.maxZ - basin.minZ, depthLook: 0.36, level: 0.014, seed: 8, weed: 0.2 });
  pool.position.set((basin.minX + basin.maxX) / 2, 0, (basin.minZ + basin.maxZ) / 2);
  root.add(pool);
  // Het water zelf blijft apart, maar de stenen eromheen mogen bij de rest van de tuin.
  for (const stone of pool.children.filter(({ name }) => name === 'vijverrand')) root.attach(stone);
  const bath = yardThings.find(({ name }) => name === 'vogelbad')!;
  root.add(birdWater(new THREE.Vector3(bath.x, terrain(bath.x, bath.z), bath.z)));

  const random = randomFrom(64);
  const spot = (x: number, z: number, size: number, y = 0): Spot => ({ at: new THREE.Vector3(x, y, z), spin: random() * 6.3, size });
  // Riet en lisdodden in de hoek, waar ze niemand in de weg staan. Leliebladeren tussen de stapstenen.
  const reeds = [
    plants('riet', [spot(-1.78, 5.66, 0.62), spot(-1.5, 5.74, 0.5), spot(-1.86, 5.4, 0.52)]),
    plants('lisdodde', [spot(-1.62, 5.56, 0.72), spot(-1.88, 5.72, 0.8), spot(0.98, 4.5, 0.6)]),
    flat(plants('waterlelie', [spot(0.72, 5.52, 0.95, 0.016), spot(-0.88, 4.58, 1, 0.016)])),
    flat(plants('lelieblad', [spot(-0.75, 5.5, 0.95, 0.016), spot(0.05, 4.55, 0.8, 0.016), spot(0.95, 5.05, 0.75, 0.016), spot(-1.62, 4.62, 0.8, 0.016)])),
  ];
  root.add(...reeds);
  const beside = root.children.filter(({ name, position: { x, z } }) => name === 'stapsteen' || name === 'brik' || (name === 'stenen bankje' && x < 0) || (name === 'bloempot' && z > 4));
  // Los gestrooide planten kan het water alleen per soort blad spiegelen.
  pool.mirror(...reeds.flatMap(({ children }) => children), ...beside);
  return pool;
}

/** Planten in de volle grond: hosta's en varens uit de map, en lagere planten in de borders eromheen. */
export function plantBorders(root: THREE.Group): void {
  const random = randomFrom(303);
  const bins = new Map<PlantKind, Spot[]>();
  const grow = (kind: PlantKind, x: number, z: number, size: number) => bins.set(kind, [...(bins.get(kind) ?? []), { at: new THREE.Vector3(x, terrain(x, z) + 0.006, z), spin: random() * 6.3, size, tint: new THREE.Color().setScalar(between(random, 0.88, 1.08)) }]);
  groundPlants.forEach(({ x, z }, i) => grow(i % 2 ? 'varen' : 'hosta', x, z, 0.9 + (i % 3) * 0.1));
  /** Vult een strook met planten. Laag spul staat vooraan, zodat je er nog een dier tussen ziet. */
  const border = (from: Point2, to: Point2, deep: Point2, kinds: readonly (readonly [PlantKind, number])[], every: number) => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const count = Math.round((long / every) * (isRich() ? 1 : 0.42));
    for (let i = 0; i < count; i++) {
      const [kind, size] = kinds[Math.floor(random() * kinds.length)]!;
      const [t, off] = [(i + between(random, 0.15, 0.85)) / count, random()];
      grow(kind, THREE.MathUtils.lerp(from[0], to[0], t) + deep[0] * off, THREE.MathUtils.lerp(from[1], to[1], t) + deep[1] * off, size * between(random, 0.8, 1.15));
    }
  };
  // Langs de schutting achterin.
  border([-2, -6.85], [2.4, -6.85], [0, 0.25], [['varen', 0.66], ['lavendel', 0.8], ['varen', 0.8], ['ondergroei', 0.7], ['siergras', 0.5]], 0.36);
  border([-1.2, -6.5], [2.3, -6.5], [0, 0.12], [['tijm', 0.8], ['tijm', 0.9], ['geranium', 0.7]], 0.5);
  border([5.95, -6.85], [8.8, -6.85], [0, 0.16], [['varen', 0.6], ['ondergroei', 0.65]], 0.44);
  // Langs de lange schuur: lavendel met geraniums.
  border([3.0, -4.35], [3.0, -0.95], [-0.12, 0], [['lavendel', 0.85], ['lavendel', 0.72], ['tijm', 0.9], ['geranium', 0.75]], 0.32);
  // Langs het bijgebouw en aan de voet van de grote heg.
  border([-6.24, 2.5], [-6.24, 6.7], [0.14, 0], [['varen', 0.62], ['ondergroei', 0.65]], 0.45);
  border([-6, 6.82], [-3.5, 6.82], [0, -0.16], [['varen', 0.58], ['ondergroei', 0.65]], 0.45);
  border([-8.85, -5.6], [-8.85, -3.3], [0.14, 0], [['varen', 0.62], ['ondergroei', 0.6]], 0.42);
  // Tussen de struiken.
  border([-5.75, -3], [-5.6, -1.2], [0.1, 0], [['ondergroei', 0.5], ['varen', 0.45]], 0.5);
  border([-5.85, 0.5], [-5.7, 2.2], [0.1, 0], [['ondergroei', 0.5], ['varen', 0.45]], 0.5);
  // Ze staan vrijwel allemaal in de schaduw of met de rug naar een muur, dus hun eigen schaduw zie je niet.
  for (const [kind, spots] of bins) root.add(flat(plants(kind, spots)));
}
