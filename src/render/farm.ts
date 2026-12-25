import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { orchardLayout } from '../maps/orchard';
import { beam, block, cord, hull, piece, softBall, softBlock, straws, strawTone, toned, varied, type Point } from './craft';
import { scatter, type Spot } from './foliage';
import { markLoose } from './loose';
import { drum } from './metric';
import { plants, pumpkin } from './plants';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';
import { apples } from './trees';

/** Alles wat er los in de boomgaard staat. Elke functie bouwt één soort ding, op de plek en met de maten uit de map. */

const { lerp, smoothstep } = THREE.MathUtils;
const isFine = () => quality().tier !== 'laag';
const dice = (seed: number) => {
  const random = seededRandom(seed);
  return { random, between: (from: number, to: number) => lerp(from, to, random()) };
};
const weathered = () => surface('houtOud', { vertexColors: true, grime: 0.25 });
const named = (name: string) => Object.assign(new THREE.Group(), { name });

/** Hooibalen: geperst stro in plakken, met touw eromheen en overal uitstekende halmen. */
export function hayBales(): THREE.Group {
  const root = named('hooibalen');
  const { width: w, height: h, depth: d } = orchardLayout.bale;
  const { random, between } = dice(77);
  const loose: Spot[] = [];
  const steps: Point = isFine() ? [30, 12, 13] : [14, 5, 6];
  orchardLayout.bales.forEach(({ x, z, level }, n) => {
    const y = (level + 0.5) * h;
    const seed = n * 4.7;
    const bale = new THREE.Group();
    bale.position.set(x, y, z);
    bale.rotation.y = [0.012, -0.018, 0.03][n]!;
    root.add(bale);
    /** Hoe diep het touw hier in het stro snijdt. */
    const groove = (px: number) => 0.016 * Math.exp(-(((Math.abs(px) - 0.27) / 0.035) ** 2));
    const shape = softBlock([w - 0.02, h - 0.004, d - 0.02], steps, 0.035, (p) => {
      // Een baal bestaat uit plakken die net niet gelijk liggen.
      const flake = Math.sin(p.x * 46 + seed + 1.5 * Math.sin(p.y * 5 + seed));
      const lump = 0.006 * flake + 0.007 * Math.sin(p.x * 13 + p.y * 17 + seed) * Math.cos(p.z * 15 - p.y * 9);
      const inward = 0.012 - lump + groove(p.x);
      p.y -= Math.sign(p.y) * (Math.abs(p.y) > h * 0.4 ? inward * 0.7 : 0);
      p.z -= Math.sign(p.z) * (Math.abs(p.z) > d * 0.4 ? inward : 0);
      if (Math.abs(p.x) > w * 0.45) p.x += 0.012 * Math.sin(p.y * 14 + seed) * Math.cos(p.z * 11) - Math.sign(p.x) * 0.014;
      if (p.y < 0) p.x *= 1 + 0.012 * (1 - Math.min(1, (p.y + h / 2) / 0.12));
    });
    piece(bale, toned(shape, (px, py, pz) => {
      const dirt = 0.78 + 0.22 * smoothstep(py + level * 0.3, -h / 2, -h / 2 + 0.16);
      const bleached = 1 + 0.14 * smoothstep(py, 0.1, h / 2) - 5 * groove(px) + 0.06 * Math.sin(px * 46 + seed + Math.sin(pz * 9));
      return new THREE.Color(1.24, 1.13, 0.9).multiplyScalar(dirt * bleached);
    }), surface('stro', { vertexColors: true, relief: 1.1 }));
    for (const side of [-0.27, 0.27]) {
      const [a, b, r] = [h / 2 - 0.018, d / 2 - 0.026, 0.05];
      const ring: Point[] = ([[a, -b + r], [a, 0], [a, b - r], [a - r, b], [0, b], [-a + r, b], [-a, b - r], [-a, 0], [-a, -b + r], [-a + r, -b], [0, -b], [a - r, -b]] as const)
        .map(([ry, rz]) => [side + between(-0.005, 0.005), ry, rz]);
      piece(bale, cord(ring, 0.0042, { closed: true, sides: isFine() ? 6 : 4, steps: isFine() ? 90 : 36, tension: 0.35 }), surface('touw', { tint: n ? '#d8c9a4' : '#e8b06a' })).castShadow = false;
      piece(bale, softBall(0.011, 2, (p) => { p.x *= 1.4; }), surface('touw', { tint: n ? '#d8c9a4' : '#e8b06a' }), [side, 0.06 + n * 0.03, b + 0.004]);
    }
    for (let i = 0; i < 540; i++) {
      // Op elk vlak evenveel per stuk, en vooral langs de randen.
      const [u, v] = [between(-0.5, 0.5), between(-0.5, 0.5)];
      const face = random();
      const out = face < 0.34 ? new THREE.Vector3(0, 0, 1) : face < 0.5 ? new THREE.Vector3(0, 0, -1) : face < 0.78 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(face < 0.89 ? 1 : -1, 0, 0);
      const at = out.z ? new THREE.Vector3(u * w, v * h, out.z * (d / 2 - 0.022)) : out.y ? new THREE.Vector3(u * w, h / 2 - 0.02, v * d) : new THREE.Vector3(out.x * (w / 2 - 0.028), u * h, v * d);
      const grow = new THREE.Vector3(between(-1, 1), between(-1, 0.7), between(-1, 1)).projectOnPlane(out).normalize().addScaledVector(out, between(0.02, random() < 0.2 ? 1.1 : 0.32)).normalize();
      loose.push({ at: at.add(bale.position), grow, spin: random() * 6.3, size: between(0.3, 0.95), tint: strawTone(random) });
    }
  });
  // Rondom ligt wat er in de loop van de tijd afviel.
  for (let i = 0; i < 420; i++) {
    const angle = random() * 6.28;
    const far = 1 + 0.5 * random() ** 2;
    loose.push({
      at: new THREE.Vector3(8.1 + Math.sin(angle) * 1.25 * far, 0.012 + 0.03 * random(), -7.2 + Math.cos(angle) * 0.42 * far), grow: new THREE.Vector3(between(-1, 1), between(0, 0.25), between(-1, 1)).normalize(),
      face: new THREE.Vector3(0, 1, 0), size: between(0.5, 1.4), tint: strawTone(random, 0.95),
    });
  }
  root.add(straws(loose, false));
  return root;
}

interface Log { x: number; y: number; r: number }

/** Stapelt stammen van allerlei diktes: elke volgende rolt naar het laagste plekje waar hij blijft liggen. */
function pile(width: number, height: number, random: () => number): Log[] {
  const logs: Log[] = [];
  for (let misses = 0; misses < 60;) {
    const r = lerp(0.032, 0.088, random() ** 1.25);
    const spots: Log[] = [{ x: r, y: r, r }, { x: width - r, y: r, r }];
    const touching = (a: Log, x: number) => {
      const dy = (a.r + r) ** 2 - (x - a.x) ** 2;
      if (dy >= 0) spots.push({ x, y: a.y + Math.sqrt(dy), r });
    };
    logs.forEach((a, i) => {
      const flat = Math.sqrt(Math.max(0, (a.r + r) ** 2 - (a.y - r) ** 2));
      spots.push({ x: a.x + flat, y: r, r }, { x: a.x - flat, y: r, r });
      touching(a, r);
      touching(a, width - r);
      for (const b of logs.slice(i + 1)) {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const between = Math.hypot(dx, dy);
        const [ra, rb] = [a.r + r, b.r + r];
        if (between > ra + rb) continue;
        const along = (ra * ra - rb * rb + between * between) / (2 * between);
        const up = Math.sqrt(Math.max(0, ra * ra - along * along));
        for (const side of [-1, 1]) spots.push({ x: a.x + (dx * along - side * dy * up) / between, y: a.y + (dy * along + side * dx * up) / between, r });
      }
    });
    const free = spots.filter(({ x, y }) => x >= r - 1e-6 && x <= width - r + 1e-6 && y >= r - 1e-6 && logs.every((a) => Math.hypot(a.x - x, a.y - y) >= a.r + r - 1e-4));
    const lowest = free.sort((a, b) => a.y - b.y)[0];
    if (lowest && lowest.y + r <= height) logs.push(lowest);
    else misses++;
  }
  return logs;
}

/** De houtstapel: stammen met schors, jaarringen op de kopse kant, en tussen twee palen op hun plek gehouden. */
export function logPile(): THREE.Group {
  const root = named('houtstapel');
  const { x, z, width, depth, height } = orchardLayout.logs;
  root.position.set(x, 0, z);
  const { random, between } = dice(58);
  const sides = isFine() ? 16 : 8;
  const barks: Record<string, THREE.BufferGeometry[]> = { schors: [], schorsGlad: [] };
  const ends: THREE.BufferGeometry[] = [];
  const raise = 0.05;
  for (const { x: at, y, r } of pile(width - 0.15, height - raise, random)) {
    const seed = random() * 20;
    const front = depth / 2 - 0.012 - 0.045 * random();
    const [bendX, bendY] = [between(-0.008, 0.008), between(-0.006, 0.006)];
    const radius = (angle: number, t: number) => r * (0.965 + 0.035 * Math.sin(angle * 2 + seed) + 0.02 * Math.sin(angle * 5 + seed * 3) + 0.014 * Math.sin(t * 9 + angle * 3 + seed));
    const place = (angle: number, t: number, share: number): Point => {
      const bow = Math.sin(t * Math.PI);
      return [Math.cos(angle) * radius(angle, t) * share + bendX * bow, Math.sin(angle) * radius(angle, t) * share + bendY * bow, lerp(front, -depth / 2, t)];
    };
    const tone = varied(random, 0.24);
    const [left, up] = [at - (width - 0.15) / 2, y + raise];
    // De schors loopt over de rand van de zaagsnede heen.
    const skin = hull(7, sides, (t, angle) => (t === 0 ? place(angle, 0, 0.93) : place(angle, Math.max(0, (t - 1 / 7) * 1.1667), 1)));
    const { uv } = skin.attributes;
    for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getY(i) + seed, uv!.getX(i) + seed * 0.37);
    (r < 0.055 && random() < 0.7 ? barks.schorsGlad! : barks.schors!).push(toned(skin, tone).translate(left, up, 0));
    const face = new THREE.CircleGeometry(1, sides);
    const { position, uv: flat } = face.attributes;
    // Dikke en dunne stammen hebben even brede jaarringen, dus de plaat houdt zijn maat. Elke stam is anders gedraaid.
    const turn = random() * 6.28;
    for (let i = 0; i < position!.count; i++) {
      const angle = Math.atan2(position!.getY(i), position!.getX(i));
      const [px, py] = i ? place(angle, 0, 0.935) : [0, 0];
      position!.setXYZ(i, px, py, front + 0.0005);
      flat!.setXY(i, px * Math.cos(turn) - py * Math.sin(turn), px * Math.sin(turn) + py * Math.cos(turn));
    }
    const fresh = between(0.78, 1.22);
    ends.push(toned(face, new THREE.Color(fresh * 1.06, fresh, fresh * between(0.82, 0.96))).translate(left, up, 0));
  }
  for (const [name, shapes] of Object.entries(barks)) if (shapes.length) piece(root, mergeGeometries(shapes), surface(name as 'schors', { vertexColors: true, tint: name === 'schors' ? '#c9bdb0' : '#d8cfc0' }));
  piece(root, mergeGeometries(ends), surface('kopshout', { vertexColors: true })).castShadow = false;
  const wood = weathered();
  for (const side of [-1, 1]) for (const back of [-0.2, 0.2]) piece(root, toned(block(0.06, height + 0.05, 0.06, 'up'), varied(random)), wood, [side * (width / 2 - 0.032), (height + 0.05) / 2, back]);
  for (const back of [-0.2, 0.2]) piece(root, toned(block(width - 0.08, 0.05, 0.08, 'long'), varied(random)), wood, [0, 0.025, back]);
  return root;
}

/** De kruiwagen: een verveloze stalen kuip op een frame van buis, met een spaakwiel en een lading tuinaarde. */
export function wheelbarrow(): THREE.Group {
  const root = named('kruiwagen');
  const { x, z, turn } = orchardLayout.barrow;
  root.position.set(x, 0, z);
  root.rotation.y = turn;
  const { random, between } = dice(91);
  const fine = isFine();
  const painted = surface('verfMetaal', { tint: '#4f7157', side: THREE.DoubleSide, vertexColors: true });
  const steel = surface('verfMetaal', { tint: '#4a4d4c' });

  /** Een doorsnede van de kuip op hoogte t: onder klein, boven wijd en naar voren toe schuin. */
  const tub = (t: number, angle: number, inset = 0): Point => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const corner = 5;
    const reach = (Math.abs(c) ** corner + Math.abs(s) ** corner) ** (-1 / corner);
    const flare = t ** 0.75;
    const [front, back, half] = [lerp(-0.17, -0.42, flare), lerp(0.24, 0.35, flare), lerp(0.15, 0.255, flare)];
    const middle = (front + back) / 2;
    return [middle + c * reach * ((back - front) / 2 - inset), lerp(0.215, 0.5, t) + 0.022 * t * -c, s * reach * (half - inset)];
  };
  const [rows, sides] = fine ? [10, 56] : [4, 24];
  // Roest onderin en waar de verf eraf gestoten is.
  piece(root, toned(hull(rows, sides, (t, angle) => tub(t, angle)), (px, py, pz) => {
    const worn = smoothstep(Math.sin(px * 23 + pz * 9) + Math.sin(pz * 31 - py * 17) + (0.3 - py) * 4, 1.1, 1.9);
    return new THREE.Color(1, 1, 1).lerp(new THREE.Color(1.25, 0.62, 0.42), worn * 0.75);
  }), painted);
  piece(root, block(0.42, 0.012, 0.3, 'flat', 0.004), steel, [0.035, 0.213, 0]);
  piece(root, cord(Array.from({ length: 28 }, (_, i) => tub(1, (i / 28) * Math.PI * 2, -0.003)), 0.0075, { closed: true, sides: 8, steps: 84 }), painted);

  // De lading: een bult aarde met wat onkruid erop.
  const [across, along] = fine ? [40, 26] : [14, 10];
  const load = new THREE.PlaneGeometry(1, 1, across, along).rotateX(-Math.PI / 2);
  const { position, uv } = load.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [u, v] = [position!.getX(i) * 2, position!.getZ(i) * 2];
    const [px, pz] = [-0.035 + u * 0.36, v * 0.232];
    const edge = Math.max(Math.abs(u), Math.abs(v));
    const y = 0.455 + 0.075 * (1 - edge * edge) + 0.012 * Math.sin(px * 31) * Math.cos(pz * 37) + 0.008 * Math.sin(px * 71 + pz * 53);
    position!.setXYZ(i, px, y, pz);
    uv!.setXY(i, px, pz);
  }
  load.computeVertexNormals();
  piece(root, load, surface('aarde'));
  root.add(clods(Array.from({ length: 46 }, () => {
    const [u, v] = [between(-0.85, 0.85), between(-0.85, 0.85)];
    return [-0.035 + u * 0.36, 0.458 + 0.07 * (1 - Math.max(Math.abs(u), Math.abs(v)) ** 2), v * 0.232, between(0.006, 0.02)] as const;
  }), random));
  root.add(plants('grasrand', [[-0.2, 0.1], [0.1, -0.12], [0.18, 0.08]].map(([px, pz], i): Spot => ({ at: new THREE.Vector3(px, 0.5, pz), grow: new THREE.Vector3(between(-1, 1), 0.7, between(-1, 1)).normalize(), spin: i, size: 0.45, tint: new THREE.Color(1.15, 1, 0.8) }))));

  // Het frame: twee buizen van de as tot de handvatten, met poten eronder.
  for (const side of [-1, 1]) {
    piece(root, cord([[-0.45, 0.165, side * 0.055], [-0.3, 0.19, side * 0.1], [-0.12, 0.2, side * 0.15], [0.16, 0.2, side * 0.165], [0.36, 0.28, side * 0.2], [0.58, 0.39, side * 0.225]], 0.0135, { sides: 10, steps: 44 }), steel);
    piece(root, cord([[0.45, 0.325, side * 0.212], [0.52, 0.36, side * 0.219], [0.595, 0.398, side * 0.227]], 0.019, { sides: 12 }), surface('gietijzer', { rough: 1.3 }));
    piece(root, cord([[0.05, 0.205, side * 0.16], [0.13, 0.12, side * 0.175], [0.17, 0.018, side * 0.185], [0.21, 0.013, side * 0.185], [0.25, 0.018, side * 0.185], [0.27, 0.12, side * 0.18], [0.29, 0.245, side * 0.178]], 0.0115, { sides: 9, steps: 42, tension: 0.35 }), steel);
    beam(root, steel, [-0.36, 0.185, side * 0.092], [-0.335, 0.41, side * 0.15], 0.022, 0.004);
  }
  beam(root, steel, [0.21, 0.1, -0.18], [0.21, 0.1, 0.18], 0.018, 0.006);

  const wheel = new THREE.Group();
  wheel.position.set(-0.44, 0.168, 0);
  root.add(wheel);
  const tyre = new THREE.TorusGeometry(0.137, 0.031, fine ? 14 : 8, fine ? 48 : 20);
  piece(wheel, tyre, plain('#2b2a28', 0.92));
  if (fine) {
    // Blokjes in het loopvlak.
    const treads = Array.from({ length: 30 }, (_, i) => new THREE.BoxGeometry(0.012, 0.006, 0.02).translate(0, 0.167, (i % 2 ? 1 : -1) * 0.009).rotateZ((i / 30) * Math.PI * 2));
    piece(wheel, mergeGeometries(treads), plain('#2b2a28', 0.92));
  }
  piece(wheel, drum(0.112, 0.112, 0.034, 40, true).rotateX(Math.PI / 2), surface('roest', { side: THREE.DoubleSide }));
  piece(wheel, drum(0.02, 0.02, 0.1, 16).rotateX(Math.PI / 2), steel);
  const spokes = Array.from({ length: 10 }, (_, i) => drum(0.0042, 0.0042, 0.1, 6).translate(0, 0.063, 0).rotateX((i % 2 ? 1 : -1) * 0.14).rotateZ((i / 10) * Math.PI * 2));
  piece(wheel, mergeGeometries(spokes), surface('roest'));
  return root;
}

/** Losse kluiten aarde, elk een ander brokje. */
function clods(spots: readonly (readonly [x: number, y: number, z: number, r: number])[], random: () => number): THREE.InstancedMesh {
  const shape = softBall(1, 0, (p) => p.multiplyScalar(0.85 + 0.25 * Math.sin(p.x * 3 + p.y * 5) * Math.cos(p.z * 4 + 1)).setY(p.y * 0.75));
  return scatter(shape, surface('aarde'), spots.map(([x, y, z, r]) => ({ at: new THREE.Vector3(x, y, z), spin: random() * 6.28, size: r, tint: varied(random, 0.3) })), false);
}

/** De picknicktafel: een zwaar blad op schragen met twee losse banken, vergrijsd en vastgezet met bouten. */
export function picnicTable(): THREE.Group {
  const root = named('picknicktafel');
  const { x, z, width, depth, top, seat, leg } = orchardLayout.picnic;
  root.position.set(x, 0, z);
  const { random, between } = dice(36);
  const wood = weathered();
  const board = (w: number, h: number, d: number, at: Point, grain: 'long' | 'up' = 'long') => {
    const mesh = piece(root, toned(block(w, h, d, grain, 0.007), varied(random, 0.17)), wood, at);
    mesh.rotation.set(between(-0.004, 0.004), between(-0.0025, 0.0025), between(-0.002, 0.002));
    return mesh;
  };
  const bolts: THREE.BufferGeometry[] = [];
  const bolt = (bx: number, y: number, bz: number) => bolts.push(new THREE.SphereGeometry(0.011, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).translate(bx, y, bz), drum(0.016, 0.016, 0.002, 12).translate(bx, y + 0.0005, bz));

  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const pz = -depth / 2 + ((i + 0.5) * depth) / planks;
    board(width - random() * 0.025, 0.045, depth / planks - 0.009 - random() * 0.004, [between(-0.008, 0.008), top - 0.0235, pz]);
    for (const side of [-1, 1]) for (const d of [-0.038, 0.038]) bolt(side * 0.6 + between(-0.006, 0.006), top - 0.0015, pz + d);
  }
  board(1.12, 0.068, 0.045, [0, top - 0.083, 0]);
  for (const side of [-1, 1]) {
    board(0.075, 0.075, depth - 0.1, [side * 0.6, top - 0.083, 0]);
    board(0.075, 0.07, leg + 0.13, [side * 0.6, 0.036, 0]);
    for (const d of [-1, 1]) {
      board(0.07, top - 0.19, 0.11, [side * 0.6, top / 2 - 0.024, d * (leg / 2 - 0.055)], 'up');
      bolts.push(drum(0.012, 0.012, 0.006, 12).rotateZ(Math.PI / 2).translate(side * 0.638, top - 0.16, d * (leg / 2 - 0.055)));
    }
    board(0.03, 0.09, leg - 0.12, [side * 0.6, 0.36, 0]);
    // Elke bank is één dikke plank met een schoor onder het midden.
    const pz = side * 0.78;
    board(width - 0.02, 0.05, 0.262, [0, seat - 0.026, pz]);
    board(1.14, 0.08, 0.035, [0, seat - 0.092, pz]);
    for (const end of [-1, 1]) {
      board(0.05, seat - 0.052, 0.225, [end * 0.6, (seat - 0.052) / 2, pz], 'up');
      for (const d of [-0.07, 0.07]) bolt(end * 0.6, seat - 0.0015, pz + d);
    }
  }
  piece(root, mergeGeometries(bolts.map((shape) => shape.index ? shape.toNonIndexed() : shape)), surface('roest')).castShadow = false;
  // Een paar appels die iemand vast geplukt heeft.
  const fruit = apples([[0.42, 0.1], [0.5, 0.055], [0.455, 0.02], [-0.3, -0.17], [0.53, 0.14]].map(([px, pz], i): Spot => ({ at: new THREE.Vector3(px, top + 0.034, pz), spin: i * 2.3, grow: new THREE.Vector3(between(-0.25, 0.25), 1, between(-0.25, 0.25)).normalize(), size: 0.72 })));
  root.add(fruit);
  return root;
}

/** De moestuin: bakken van oude planken met rulle aarde, kolen, sla, wortels en pompoenen. */
export function vegetableBeds(): THREE.Group {
  const root = named('moestuin');
  const { beds, bed, vegetables, vegetable } = orchardLayout;
  const { random, between } = dice(23);
  const fine = isFine();
  const wood = weathered();
  const lumps: (readonly [number, number, number, number])[] = [];
  /** Hoogte van de aarde: hobbelig, met ruggen in het bed van de wortels en een kuiltje langs de rand. */
  const soilAt = (row: number, x: number, z: number) => {
    const edge = Math.min(bed.width / 2 - 0.05 - Math.abs(x), bed.depth / 2 - 0.05 - Math.abs(z));
    const ridge = row === 1 ? 0.012 * Math.cos(((z - 0.2) / 0.2) * Math.PI) : 0;
    return bed.height - 0.014 + ridge + 0.009 * Math.sin(x * 11 + row) * Math.cos(z * 13 + row) + 0.006 * Math.sin(x * 29 + z * 23) - 0.03 * (1 - smoothstep(edge, 0, 0.12));
  };
  beds.forEach(({ x, z }, row) => {
    const box = new THREE.Group();
    box.position.set(x, 0, z);
    root.add(box);
    const plank = (w: number, d: number, at: Point) => {
      const tone = varied(random, 0.2);
      const mesh = piece(box, toned(block(w, bed.height / 2 - 0.004, d, 'long', 0.007), (_, y) => tone.clone().multiplyScalar(0.72 + 0.28 * smoothstep(at[1] + y, 0, 0.16))), wood, at);
      mesh.rotation.set(between(-0.02, 0.02), between(-0.003, 0.003), between(-0.004, 0.004));
    };
    for (const layer of [0, 1]) {
      const y = (layer + 0.5) * (bed.height / 2);
      for (const side of [-1, 1]) {
        plank(bed.width - 0.02, 0.036, [between(-0.006, 0.006), y, side * (bed.depth / 2 - 0.022)]);
        plank(0.036, bed.depth - 0.09, [side * (bed.width / 2 - 0.022), y, 0]);
      }
    }
    for (const sx of [-1, 0, 1]) for (const side of [-1, 1]) {
      // Hoekpalen steken een stukje boven de planken uit.
      const tall = bed.height + between(0.03, 0.055);
      piece(box, toned(block(0.065, tall, 0.065, 'up', 0.008), varied(random, 0.18)), wood, [sx * (bed.width / 2 - 0.068), tall / 2, side * (bed.depth / 2 - 0.07)]).rotation.y = between(-0.05, 0.05);
    }

    const soil = new THREE.PlaneGeometry(bed.width - 0.07, bed.depth - 0.07, fine ? 62 : 26, fine ? 22 : 10).rotateX(-Math.PI / 2);
    const { position, uv } = soil.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [px, pz] = [position!.getX(i), position!.getZ(i)];
      position!.setY(i, soilAt(row, px, pz) + 0.006 * Math.sin(px * 83 + pz * 61) * Math.sin(pz * 97));
      uv!.setXY(i, px + row * 0.4, pz);
    }
    soil.computeVertexNormals();
    piece(box, soil, surface('aarde')).castShadow = false;
    for (let i = 0; i < (fine ? 130 : 30); i++) {
      const [px, pz] = [between(-0.5, 0.5) * (bed.width - 0.14), between(-0.5, 0.5) * (bed.depth - 0.14)];
      lumps.push([x + px, soilAt(row, px, pz), z + pz, between(0.005, 0.017)]);
    }
  });
  root.add(clods(lumps, random));

  const rowOf = (z: number) => beds.findIndex((spot) => Math.abs(spot.z - z) < 0.5);
  const on = (x: number, z: number) => {
    const row = rowOf(z);
    return new THREE.Vector3(x, soilAt(row, x - beds[row]!.x, z - beds[row]!.z), z);
  };
  const cabbages = vegetables.filter(({ kind }) => kind === 'cabbage');
  root.add(plants('kool', cabbages.map(({ x, z }, i): Spot => ({ at: on(x, z), spin: i * 1.9, size: between(0.78, 0.95) }))));
  // De dichte krop midden in de kool: die houdt je tegen, het blad eromheen buigt mee.
  root.add(scatter(new THREE.SphereGeometry(vegetable * 0.52, 16, 12), plain('#7d9468', 0.6), cabbages.map(({ x, z }) => ({ at: on(x, z).setY(bed.height + 0.05) })), false));
  const pumpkins = vegetables.filter(({ kind }) => kind === 'pumpkin');
  pumpkins.forEach(({ x, z }, i) => {
    const fruit = pumpkin(vegetable * between(0.86, 0.98), i);
    fruit.position.copy(on(x, z)).y -= 0.008;
    root.add(fruit);
  });
  root.add(plants('pompoenblad', pumpkins.map(({ x, z }, i): Spot => ({ at: on(x, z).add(new THREE.Vector3(0.12, 0, z > beds[2].z ? -0.08 : 0.08)), spin: i * 1.3 + 0.4, size: between(0.5, 0.62) }))));
  const carrots = vegetables.filter(({ kind }) => kind === 'carrot');
  // Het loof van wortels en sla ligt al op donkere aarde: daar zie je geen schaduw van.
  const low = [plants('wortel', carrots.flatMap(({ x, z }) => (fine ? [-0.17, -0.06, 0.05, 0.16] : [-0.14, 0.09]).map((dx): Spot => ({ at: on(x + dx + between(-0.02, 0.02), z + between(-0.015, 0.015)), spin: random() * 6, size: between(0.75, 1.1) })))),
    // Tussen de rijen door groeit sla.
    plants('sla', [...Array.from({ length: 5 }, (_, i): Spot => ({ at: on(beds[1].x - 1.02 + i * 0.5, beds[1].z), spin: i * 1.7, size: between(0.6, 0.85) })), ...Array.from({ length: 4 }, (_, i): Spot => ({ at: on(beds[0].x - 0.75 + i * 0.5, beds[0].z + between(-0.02, 0.02)), spin: i * 2.1, size: between(0.55, 0.7) }))])];
  for (const group of low) group.traverse((part) => { part.castShadow = false; });
  root.add(...low);

  // Bordjes op een stokje, net boven de aarde.
  for (const [row, color] of [[0, '#7f9a5c'], [1, '#c9702c'], [2, '#cf8a2a']] as const) {
    const { x, z } = beds[row]!;
    const label = new THREE.Group();
    label.position.set(x + bed.width / 2 - 0.13, bed.height - 0.02, z + 0.02);
    label.rotation.set(-0.12, 0.5 + between(-0.2, 0.2), between(-0.06, 0.06));
    root.add(label);
    piece(label, toned(block(0.075, 0.05, 0.007, 'long', 0.002), varied(random, 0.05)), surface('geverfdHout', { tint: '#e6e1d3', vertexColors: true }), [0, 0.054, 0]);
    piece(label, toned(block(0.014, 0.07, 0.006, 'up', 0.002), varied(random)), wood, [0, 0.015, -0.005]);
    piece(label, softBall(0.011, 2, (p) => { p.z *= 0.12; if (row === 1) p.x *= 0.55; }), plain(color, 0.7), [0, 0.054, 0.0035]);
  }
  return root;
}

/** Gevallen appels in het gras, het dichtst bij de stam. */
export function windfall(floor: (x: number, z: number) => number): THREE.InstancedMesh {
  const { between, random } = dice(12);
  return markLoose(apples(orchardLayout.trees.flatMap(({ x, z, size }) => Array.from({ length: 9 }, (_, i): Spot => {
    const [angle, far] = [i * 2.4 + between(-0.4, 0.4), 0.33 * size + 1.35 * random() ** 1.6];
    const [px, pz] = [x + Math.sin(angle) * far, z + Math.cos(angle) * far];
    const rotten = random() < 0.2;
    return {
      at: new THREE.Vector3(px, floor(px, pz) + 0.028, pz), grow: new THREE.Vector3(between(-1, 1), between(-0.3, 1), between(-1, 1)).normalize(),
      size: between(0.68, 0.86), tint: rotten ? new THREE.Color(0.5, 0.36, 0.25) : new THREE.Color().setScalar(between(0.8, 1.05)),
    };
  }))), 'leaves');
}
