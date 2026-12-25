import * as THREE from 'three';
import { ROOM_HEIGHT, rooms } from '../maps/hideHouseThings';
import { PAINT } from './houseRooms';
import { frameAround, fringe } from './indoorHall';
import { books, drape, fine, join, knob, shaker, sheet, soft, STUFF, tube, turned, wobble, type Piece } from './interior';
import { candle } from './lamps';
import { drum, inMetres, slab } from './metric';
import { plain, surface } from './surface';
import { seededRandom } from './textures';
import { markLoose } from './things';

const BRASS = '#b8935a';
const OAK = '#b89873';
const { woonkamer } = rooms;

/** Een schouw van baksteen met een zwartgeblakerde haard. Het gat zelf blijft leeg, want daar kun je in zitten. */
export function fireplace(p: Piece): void {
  const [width, depth, opening, high] = [1.5, 0.62, 0.9, 0.62];
  const pillar = (width - opening) / 2;
  const brick = surface('baksteenRood', { vertexColors: true, rough: 0.95 });
  /** Bij het vuur is de steen zwart, en boven het gat trekt de rook een waaier. */
  const sooty = ({ x, y, z }: THREE.Vector3) => {
    const inside = z < depth / 2 - 0.004 ? 1 : 0;
    const plume = Math.max(0, 1 - Math.hypot(x / 0.5, Math.max(0, y - high + 0.06) / 0.3)) * (0.6 + 0.4 * wobble(x * 9, y * 9, 1));
    const dark = inside ? 0.8 - 0.25 * Math.max(0, (z + 0.1) / 0.4) : plume * 0.75;
    return new THREE.Color('#d8c8bc').lerp(new THREE.Color('#2f2a26'), THREE.MathUtils.clamp(dark, 0, 0.94));
  };
  /** Een vlak van baksteen, fijn genoeg verdeeld voor de roetvlekken. `u` is de breedte. */
  const face = (w: number, h: number, x: number, y: number, z: number, turn: [number, number, number] = [0, 0, 0]) => {
    const plane = new THREE.PlaneGeometry(w, h, fine(Math.ceil(w / 0.06)), fine(Math.ceil(h / 0.06))).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn))).translate(x, y, z);
    p.put(inMetres(plane), brick, [0, 0, 0], { color: sooty });
  };
  const [front, back, mantel] = [depth / 2, -depth / 2 + 0.06, 1.05];
  for (const s of [-1, 1]) {
    const x = (s * (opening + pillar)) / 2;
    face(pillar, high, x, high / 2, front);
    face(depth, mantel, s * width / 2, mantel / 2, 0, [0, (s * Math.PI) / 2, 0]);
    face(depth - 0.06, high, (s * opening) / 2, high / 2, 0.03, [0, (-s * Math.PI) / 2, 0]);
  }
  face(width, mantel - high - 0.11, 0, (mantel + high + 0.11) / 2, front);
  for (const s of [-1, 1]) face(pillar - 0.02, 0.11, (s * (opening + pillar + 0.02)) / 2, high + 0.055, front);
  face(opening, high, 0, high / 2, back);
  face(opening, depth - 0.06, 0, high, 0.03, [Math.PI / 2, 0, 0]);
  // Een rollaag van staande stenen boven het gat.
  const count = 17;
  for (let i = 0; i < count; i++) {
    const wide = (opening + 0.04) / count;
    const stone = slab(wide - 0.008, 0.108, 0.05, 'flat', 0.004);
    const { uv } = stone.attributes;
    for (let k = 0; k < uv!.count; k++) uv!.setXY(k, uv!.getY(k) * 0.9 + 0.105 + i * 0.22, uv!.getX(k) * 0.7 + 0.03);
    const at = -opening / 2 - 0.02 + (i + 0.5) * wide;
    p.put(stone, brick, [at, high + 0.056, front - 0.021], { color: ({ y }) => new THREE.Color('#d2beb0').lerp(new THREE.Color('#1c1917'), THREE.MathUtils.clamp(0.45 * (0.5 - y / 0.108) * Math.max(0, 1 - Math.abs(at) / 0.5) + 0.1 * wobble(i * 3, 0, 0), 0, 0.9)) });
  }
  p.put(slab(opening + 0.04, 0.112, 0.03, 'flat', 0.001), STUFF.mat(), [0, high + 0.056, front - 0.026], { color: '#8d857a' });

  // De boezem erboven is gestuukt.
  const breast = STUFF.stuc();
  const tall = ROOM_HEIGHT - mantel;
  p.put(inMetres(new THREE.PlaneGeometry(width, tall).translate(0, mantel + tall / 2, front)), breast, [0, 0, 0], { color: PAINT.woonkamer });
  for (const s of [-1, 1]) p.put(inMetres(new THREE.PlaneGeometry(depth, tall).rotateY((s * Math.PI) / 2).translate((s * width) / 2, mantel + tall / 2, 0)), breast, [0, 0, 0], { color: PAINT.woonkamer });

  // Een eiken schouwbalk op twee klossen.
  p.block(STUFF.eiken(), [width + 0.2, 0.066, 0.2], [0, mantel + 0.002, front], { color: '#9c7a58', bevel: 0.01 });
  for (const s of [-1, 1]) p.block(STUFF.eiken(), [0.09, 0.075, 0.09], [s * (width / 2 - 0.14), mantel - 0.073, front + 0.045], { color: '#9c7a58', bevel: 0.012 });

  p.put(slab(opening + 0.02, 0.016, depth - 0.05, 'flat', 0.003), surface('hardsteen', { rough: 0.8 }), [0, 0.003, 0.02]);
  // As, een haardplaat en wat er van het laatste vuur over is.
  const iron = STUFF.gietijzer();
  p.put(slab(0.5, 0.42, 0.016, 'flat', 0.006), iron, [0, 0.235, back + 0.01]);
  p.put(sheet(fine(26), fine(18), [0.8, 0.45], (u, v) => {
    const edge = Math.min(1, 6 * Math.min(u, 1 - u, v, 1 - v));
    return [(u - 0.5) * 0.84, 0.009 + edge * (0.007 + 0.01 * Math.abs(wobble(u * 9, 1, v * 7))), 0.17 - v * 0.42];
  }), STUFF.mat(), [0, 0, 0], { color: ({ x, z }) => new THREE.Color('#8b857c').lerp(new THREE.Color('#2a2725'), 0.5 + 0.5 * wobble(x * 22, 3, z * 22)) });
  const charred = surface('schors', { vertexColors: true });
  [[-0.1, 0.055, 0.04, 0.34, 0.06], [0.12, 0.05, 0.043, 0.3, -0.12], [0.02, 0.128, 0.036, 0.3, 0.1]].forEach(([x, y, r, long, lean]) => {
    const log = drum(r!, r! * 0.92, long!, 14).rotateZ(Math.PI / 2 + lean!);
    p.put(log, charred, [x!, y!, back + 0.052], { color: ({ x: at }) => (Math.abs(at) > long! * 0.36 ? '#b8b0a4' : '#3a3431') });
  });
  // Een hardstenen plaat op de vloer.
  p.put(slab(width + 0.14, 0.022, 0.36, 'flat', 0.006), surface('hardsteen', { rough: 0.8 }), [0, 0.008, front + 0.18]);

  onMantel(p, front, mantel + 0.068);
  // Boven de schouw hangt een ronde spiegel in een lijst.
  p.put(turned([[0.3, 0.004], [0.316, 0.02], [0.336, 0.022], [0.35, 0.012], [0.352, 0]], 56).rotateX(Math.PI / 2), STUFF.noten(), [0, 1.72, front], { color: '#cfa873' });
  p.put(new THREE.CircleGeometry(0.303, 56), plain('#dfe4e2', 0.035, 1, { patches: 0 }), [0, 1.72, front + 0.007]);
}

/** Kaarsen, een klok en een vaas op de schouw. Alles staat vlak tegen de muur. */
function onMantel(p: Piece, front: number, y: number): void {
  const z = front + 0.05;
  for (const [x, tall] of [[-0.56, 0.17], [-0.46, 0.1]] as const) {
    p.put(turned([[0, 0], [0.036, 0], [0.038, 0.005], [0.03, 0.012], [0.009, 0.02], [0.008, tall - 0.02], [0.014, tall - 0.014], [0.0165, tall], [0, tall]], 24), STUFF.chroom(), [x, y, z], { color: BRASS });
    const light = candle({ radius: 0.011, height: 0.13, seed: tall * 90 });
    light.position.set(x, y + tall, z);
    light.traverse((part) => {
      part.name = p.root.name;
      part.castShadow = false;
    });
    p.root.add(light);
  }
  // Een pendule van notenhout.
  const arch = new THREE.Shape([new THREE.Vector2(-0.085, 0), new THREE.Vector2(0.085, 0)]);
  arch.lineTo(0.085, 0.13);
  arch.absarc(0, 0.13, 0.085, 0, Math.PI, false);
  p.put(inMetres(new THREE.ExtrudeGeometry(arch, { depth: 0.06, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 24 }), 'up'), STUFF.noten(), [0.05, y + 0.004, front + 0.012], { color: '#c08f68' });
  const dial = front + 0.077;
  p.put(new THREE.CircleGeometry(0.058, 36), STUFF.glad(), [0.05, y + 0.13, dial], { color: ({ x, y: up }) => (Math.hypot(x, up) > 0.052 ? BRASS : '#eae3d0') });
  for (let i = 0; i < 12; i++) p.put(new THREE.PlaneGeometry(0.0025, 0.008).translate(0, 0.045, 0).rotateZ((i / 6) * Math.PI), STUFF.mat(), [0.05, y + 0.13, dial + 0.0006], { color: '#2a2622' });
  for (const [long, angle] of [[0.028, -2], [0.043, 1.05]] as const) p.put(new THREE.PlaneGeometry(0.0032, long).translate(0, long / 2, 0).rotateZ(angle), STUFF.mat(), [0.05, y + 0.13, dial + 0.0012], { color: '#2a2622' });
  p.put(turned([[0, 0], [0.028, 0], [0.034, 0.012], [0.044, 0.06], [0.036, 0.11], [0.018, 0.145], [0.017, 0.165], [0.023, 0.18], [0.02, 0.18], [0.013, 0.16], [0, 0.15]], 28), STUFF.glad(), [0.5, y, z], { color: ({ y: up }) => (Math.abs(up - 0.07) < 0.016 ? '#5f7f98' : '#e3dfd2') });
  // Droogbloemen in de vaas.
  const random = seededRandom(5);
  const stems = Array.from({ length: fine(9) }, () => {
    const [a, out, tall] = [random() * 6.3, 0.02 + random() * 0.035, 0.12 + random() * 0.1];
    const tip: [number, number, number] = [Math.cos(a) * out, tall, Math.sin(a) * out * 0.7];
    return { line: tube([[0, 0, 0], [tip[0] * 0.4, tall * 0.5, tip[2] * 0.4], tip], 0.0011, 4, 5), tip };
  });
  p.put(join(stems.map(({ line }) => line)), STUFF.mat(), [0.5, y + 0.165, z], { color: '#8d7d54' });
  p.put(join(stems.map(({ tip }, i) => new THREE.SphereGeometry(0.008 + 0.004 * (i % 3), 10, 8).scale(1, 1.7, 1).translate(...tip))), STUFF.mat(), [0.5, y + 0.165, z], { color: ({ x }) => (x > 0 ? '#c9a45c' : '#b8876a') });
}

/** Gekloofd hout: drie lagen stammetjes met bast en jaarringen. */
export function logPile(p: Piece): void {
  const [bark, ends] = [surface('schors', { vertexColors: true }), surface('kopshout', { vertexColors: true })];
  const random = seededRandom(9);
  [5, 4, 3].forEach((count, layer) => {
    for (let i = 0; i < count; i++) {
      const r = 0.056 + random() * 0.012;
      const x = (i - (count - 1) / 2) * 0.119 + (random() - 0.5) * 0.01;
      const y = 0.064 + layer * 0.114;
      const long = 0.31 + random() * 0.05;
      const roll = random() * 6.3;
      const isSplit = random() > 0.45;
      const round = isSplit ? new THREE.CylinderGeometry(r * 1.12, r * 1.12, long, fine(18), 1, true, 0, Math.PI) : new THREE.CylinderGeometry(r, r * 0.96, long, fine(24), 1, true);
      const { uv } = round.attributes;
      for (let k = 0; k < uv!.count; k++) uv!.setXY(k, uv!.getY(k) * long + i, uv!.getX(k) * r * (isSplit ? 3.5 : 6.3) + layer);
      const tone = new THREE.Color('#ffffff').multiplyScalar(0.85 + random() * 0.25);
      const place = (geometry: THREE.BufferGeometry) => geometry.rotateX(Math.PI / 2).rotateZ(roll).translate(x, y, (random() - 0.5) * 0.03);
      const shift = random();
      p.put(place(round), bark, [0, 0, 0], { color: tone });
      if (isSplit) p.put(place(inMetres(new THREE.PlaneGeometry(long, r * 2.24).rotateZ(Math.PI / 2).rotateY(-Math.PI / 2), 'up')), STUFF.eiken(), [0, 0, 0], { color: '#c6ab84' });
      for (const s of [-1, 1]) {
        const cap = isSplit ? new THREE.CircleGeometry(r * 1.12, fine(18), 0, Math.PI) : new THREE.CircleGeometry(r * 0.98, fine(24));
        const { uv: at, position } = cap.attributes;
        // De jaarringen liggen om het midden van een plaatje van 25 cm.
        for (let k = 0; k < at!.count; k++) at!.setXY(k, position!.getX(k) + 0.125 + 0.25 * Math.floor(shift * 2), position!.getY(k) + 0.125);
        cap.rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2).rotateY(isSplit ? -Math.PI / 2 : 0).translate(0, (s * long) / 2, 0);
        p.put(place(cap), ends, [0, 0, 0], { color: tone });
      }
    }
  });
}

/** Een laag dressoir met twee deurtjes, en een oude radio erop. */
export function sideboard(p: Piece): void {
  const [w, h, d] = [0.84, 0.6, 0.42];
  const wood = STUFF.eiken();
  const tone = '#a88460';
  p.block(wood, [w, 0.028, d], [0, h - 0.028, 0], { color: tone, bevel: 0.007 });
  p.block(wood, [w - 0.03, h - 0.12, d - 0.03], [0, 0.09, -0.005], { color: '#7c6248', bevel: 0.003 });
  for (const s of [-1, 1]) {
    p.block(wood, [0.03, h - 0.115, d - 0.012], [s * (w / 2 - 0.018), 0.087, 0], { color: tone });
    p.put(shaker(0.37, h - 0.16, 0.05), wood, [s * 0.19, h / 2 + 0.03, d / 2 - 0.012], { color: tone });
    p.put(knob(0.013), STUFF.chroom(), [s * 0.036, h / 2 + 0.05, d / 2 - 0.002], { color: BRASS });
    // Schuine, taps toelopende pootjes.
    for (const z of [-1, 1]) p.put(turned([[0.011, 0], [0.013, 0.004], [0.02, 0.09]], 14), wood, [s * (w / 2 - 0.055), 0, z * (d / 2 - 0.055)], { turn: [z * -0.12, 0, s * 0.12], color: tone });
  }
  const back = -d / 2;
  p.put(soft(0.34, 0.2, 0.068, { round: 0.022, bulge: 0, step: 0.06 }), wood, [-0.14, h + 0.1, back + 0.038], { color: '#b98a66' });
  p.put(slab(0.19, 0.13, 0.004, 'flat', 0.002), STUFF.linnen(), [-0.2, h + 0.1, back + 0.073], { color: '#a08a64' });
  p.put(slab(0.1, 0.05, 0.004, 'flat', 0.002), STUFF.glad(), [-0.035, h + 0.14, back + 0.073], { color: '#e0cf9f' });
  for (const x of [-0.06, -0.01]) p.put(turned([[0.014, 0], [0.013, 0.012], [0, 0.013]], 20).rotateX(Math.PI / 2), STUFF.chroom(), [x, h + 0.07, back + 0.073], { color: BRASS });
  // Een stapeltje boeken, laag genoeg om overheen te stappen.
  ['#6f4a3c', '#40566a', '#8b7a4a'].forEach((color, i) => p.put(soft(0.16 - i * 0.014, 0.019, 0.22 - i * 0.02, { round: 0.004, bulge: 0, step: 0.1 }), STUFF.linnen(), [0.24, h + 0.01 + i * 0.0195, 0.03], { turn: [0, 0.2 - i * 0.22, 0], color }));
}

const SPINES = ['#b06a5a', '#7492aa', '#8aa07c', '#d0ab68', '#ebe0c6', '#8a7468', '#c09c7a', '#93809c', '#ddd2ba', '#6d8c88'] as const;

/** Een open boekenkast. Bovenop moet je kunnen zitten, dus daar staat niets. */
export function bookcase(p: Piece): void {
  const [w, h, d] = [0.6, 1.2, 0.42];
  const oak = STUFF.eiken();
  p.block(oak, [w, 0.028, d], [0, h - 0.028, 0], { color: OAK, bevel: 0.005 });
  p.block(oak, [w - 0.05, h - 0.03, 0.012], [0, 0, -d / 2 + 0.012], { color: '#a88b68' });
  for (const s of [-1, 1]) p.block(oak, [0.026, h - 0.028, d - 0.006], [s * (w / 2 - 0.013), 0, 0], { color: OAK });
  const shelves = [0.07, 0.445, 0.81];
  for (const y of shelves) p.block(oak, [w - 0.052, 0.022, d - 0.03], [0, y - 0.022, -0.004], { color: OAK });
  p.block(oak, [w - 0.052, 0.048, 0.014], [0, 0, d / 2 - 0.02], { color: OAK });
  shelves.forEach((y, i) => {
    const tallest = [0.32, 0.3, 0.3][i]!;
    // Op de middelste plank liggen er ook een paar plat, met een vaasje ernaast.
    if (i === 1) {
      books(p, STUFF.linnen(), 0.33, tallest, [-0.105, y, 0.13], 5, SPINES);
      for (let k = 0; k < 4; k++) p.put(soft(0.17 - k * 0.008, 0.024, 0.2, { round: 0.004, bulge: 0, step: 0.1 }), STUFF.linnen(), [0.165, y + 0.0125 + k * 0.025, 0.06], { turn: [0, 0.12 * wobble(k * 4, 0, 1), 0], color: SPINES[(k * 3 + 1) % SPINES.length]! });
      p.put(turned([[0, 0], [0.03, 0], [0.043, 0.03], [0.04, 0.065], [0.018, 0.09], [0.02, 0.1], [0.016, 0.1], [0, 0.085]], 24), STUFF.glad(), [0.16, y + 0.1, 0.07], { color: '#7f97a5' });
    } else books(p, STUFF.linnen(), w - 0.07, tallest, [0, y, 0.13], 11 + i * 7, SPINES);
  });
}

/** Een bank met losse kussens. Je kunt er van voren onder, dus de onderkant blijft vrij. */
export function sofa(p: Piece): void {
  const wool = STUFF.wol();
  const tone = new THREE.Color(PAINT.bank);
  const shade = (k: number) => ({ x, y, z }: THREE.Vector3) => tone.clone().multiplyScalar(k * (0.95 + 0.07 * wobble(x * 6, y * 9, z * 6)));
  // Het frame onder de zitting, met een bies.
  p.put(soft(1.56, 0.07, 0.68, { round: 0.02, bulge: 0, step: 0.1 }), wool, [0, 0.535, -0.05], { color: shade(0.72) });
  for (const s of [-1, 1]) {
    p.put(soft(0.755, 0.13, 0.7, { round: 0.045, bulge: 0.022, wrinkles: 0.004, step: 0.045, seed: s + 3 }), wool, [s * 0.38, 0.6, -0.075], { color: shade(1) });
    // Biezen langs de naden van het zitkussen.
    for (const y of [0.556, 0.644]) {
      const [a, b] = [0.366, 0.342];
      p.put(tube([[-a, y, -b + 0.03], [-a + 0.03, y, -b - 0.006], [0, y, -b - 0.014], [a - 0.03, y, -b - 0.006], [a, y, -b + 0.03]], 0.0055, 7, 30), wool, [s * 0.38, 0, -0.075], { color: shade(0.8) });
    }
    // De armleuning is van boven rond en loopt door tot de vloer.
    p.put(soft(0.145, 0.8, 0.84, { round: 0.066, bulge: 0.012, wrinkles: 0.003, step: 0.05, seed: s + 7 }), wool, [s * 0.83, 0.41, 0], { color: shade(0.94) });
    // Losse rugkussens.
    p.put(soft(0.74, 0.42, 0.11, { round: 0.05, bulge: 0.02, wrinkles: 0.004, step: 0.045, seed: s + 11 }), wool, [s * 0.375, 0.845, 0.282], { turn: [0.05, 0, 0], color: shade(1.04) });
  }
  p.put(soft(1.79, 1.03, 0.145, { round: 0.055, bulge: 0.008, wrinkles: 0.003, step: 0.07, seed: 2 }), wool, [0, 0.52, 0.355], { color: shade(0.9) });
  // Sierkussens in mosterd en gestreept linnen.
  p.put(soft(0.4, 0.31, 0.1, { round: 0.045, bulge: 0.03, wrinkles: 0.006, step: 0.03, seed: 5 }), STUFF.linnen(), [-0.52, 0.815, 0.18], { turn: [-0.2, 0.08, 0.08], color: PAINT.kussen });
  p.put(soft(0.4, 0.3, 0.1, { round: 0.045, bulge: 0.03, wrinkles: 0.006, step: 0.03, seed: 8 }), STUFF.linnen(), [0.52, 0.81, 0.18], { turn: [-0.2, -0.1, -0.06], color: ({ x }) => (((x + 5) * 9) % 1 < 0.4 ? '#7a8b8c' : '#ddd5c2') });
  throwOver(p);
}

/** Een geruite plaid over de armleuning. */
function throwOver(p: Piece): void {
  const [across, along] = [fine(26), fine(40)];
  const plaid = sheet(across, along, [0.44, 0.95], (u, v) => {
    // Van binnen omhoog, over de leuning, en buiten omlaag.
    const s = (v - 0.36) * 0.95;
    const r = 0.092;
    const turn = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, s / r));
    const down = Math.max(0, Math.abs(s) - (r * Math.PI) / 2);
    const fold = 0.007 * Math.sin(u * 19 + s * 3) * Math.min(1, down * 6);
    const out = r + 0.004 + fold;
    return [0.83 + Math.sin(turn) * out, 0.735 + Math.cos(turn) * r - down, -0.14 + (u - 0.5) * (0.4 + 0.08 * down) + 0.012 * wobble(s * 5, u * 3, 1)];
  });
  const { uv } = plaid.attributes;
  const tones = Array.from({ length: uv!.count }, (_, i) => {
    const [a, b] = [((uv!.getX(i) * 9) % 1) < 0.35, ((uv!.getY(i) * 9) % 1) < 0.35];
    return a && b ? '#6b3d33' : a || b ? '#a26a52' : '#d9ccb4';
  });
  let i = 0;
  p.put(plaid, STUFF.wol(), [0, 0, 0], { color: () => tones[i++]! });
}

/** Een gebreide poef: twaalf dikke banen die in het midden samenkomen. */
export function pouf(p: Piece): void {
  const [r, h] = [0.245, 0.32];
  const shape = sheet(fine(96), fine(34), [1.5, 0.8], (u, v) => {
    const angle = u * Math.PI * 2;
    const t = v * Math.PI;
    // Platter dan een bol, met een rechte zijkant.
    const [s, c] = [Math.sin(t), -Math.cos(t)];
    const wide = Math.sign(s) * Math.abs(s) ** 0.62, up = Math.sign(c) * Math.abs(c) ** 0.72;
    const rib = 1 - 0.045 * (1 - Math.abs(Math.sin(angle * 6))) ** 3;
    return [Math.sin(angle) * wide * r * rib, h / 2 + (up * h) / 2 - 0.012 * (1 - wide) * (c > 0 ? 1 : 0), Math.cos(angle) * wide * r * rib];
  });
  p.put(shape, STUFF.wol(), [0, 0, 0], { color: PAINT.kussen });
  p.put(turned([[0.02, 0], [0.018, 0.006], [0, 0.009]], 18), STUFF.wol(), [0, h - 0.012, 0], { color: '#9a7440' });
}

/** Een zwaar gordijn voor het raam. Je kunt erachter staan, dus het hangt tot vlak boven de vloer. */
export function livingCurtain(p: Piece, cloth: THREE.Material): void {
  const [x, from, to, top] = [6.75, -3, -1.15, 2.13];
  const middle = (from + to) / 2;
  const curtain = drape(to - from, top - 0.028, { folds: 13, depth: 0.036, seed: 4 });
  p.put(curtain, cloth, [x, top, middle], { turn: [0, Math.PI / 2, 0], color: ({ y }) => new THREE.Color(PAINT.gordijn).multiplyScalar(0.92 + 0.08 * Math.min(1, -y)) });
  const rod = STUFF.chroom();
  p.put(tube([[0, 0, -0.98], [0, 0, 0], [0, 0, 0.98]], 0.013, 12, 2), rod, [x, 2.158, middle], { color: '#4b4038' });
  for (const s of [-1, 1]) {
    p.put(new THREE.SphereGeometry(0.026, 18, 14), rod, [x, 2.158, middle + s * 0.985], { color: '#4b4038' });
    // De roede hangt aan twee dunne stangen aan het plafond.
    markLoose(p.put(drum(0.004, 0.004, ROOM_HEIGHT - 2.16, 8), rod, [x, (ROOM_HEIGHT + 2.16) / 2, middle + s * 0.8], { color: '#4b4038' }), 'cords');
  }
  for (let i = 0; i < 14; i++) p.put(new THREE.TorusGeometry(0.019, 0.0026, 8, 20), rod, [x, 2.15, from + 0.06 + (i / 13) * (to - from - 0.12)], { color: '#6b5c4e' });
}

/** Een gatenplant met grote glanzende bladeren, in een pot van terracotta. */
export function bigPlant(p: Piece): void {
  const pot = turned([[0, 0], [0.142, 0], [0.15, 0.008], [0.184, 0.325], [0.2, 0.33], [0.203, 0.336], [0.203, 0.392], [0.198, 0.4], [0.184, 0.4], [0.178, 0.36], [0, 0.355]], 44);
  p.put(pot, surface('terracotta', { vertexColors: true }), [0, 0, 0], { color: ({ y, x }) => new THREE.Color('#ffffff').multiplyScalar(0.86 + 0.14 * Math.min(1, y * 5) + 0.05 * wobble(x * 20, y * 20, 0)) });
  p.put(new THREE.CircleGeometry(0.182, 30).rotateX(-Math.PI / 2), surface('aarde'), [0, 0.366, 0]);
  const random = seededRandom(31);
  const leaves: THREE.BufferGeometry[] = [];
  const stems: THREE.BufferGeometry[] = [];
  /** Een blad van een meter lang, hartvormig en met inkepingen tussen de nerven. */
  const kinds = Array.from({ length: 5 }, (_, kind) => sheet(fine(12), fine(20), [1, 1], (u, v) => {
    const side = (u - 0.5) * 2;
    const outline = Math.sin(Math.PI * Math.min(1, v * 0.93 + 0.07) ** 0.72) ** 0.8;
    const nerves = Math.cos(v * 10 * Math.PI);
    const cut = Math.abs(side) > 0.35 && v > 0.16 ? 1 - 0.3 * Math.max(0, nerves) ** 6 * ((Math.abs(side) - 0.35) / 0.65) : 1;
    return [side * outline * cut * (0.42 + 0.02 * kind), 0.12 * side * side - (0.34 + 0.05 * kind) * v * v + 0.025 * nerves * Math.abs(side) + 0.02 * wobble(u * 5, v * 5, kind * 3), v];
  }));
  const count = fine(66);
  for (let i = 0; i < count; i++) {
    const share = i / count;
    const angle = i * 2.39996 + (random() - 0.5) * 0.5;
    // Onderaan steken de bladeren opzij, bovenaan staan ze rechter.
    const reach = (0.4 - 0.2 * share) * (0.62 + 0.38 * random());
    const tall = 0.5 + 0.7 * share ** 0.9 + (random() - 0.5) * 0.1;
    const size = 0.22 + 0.09 * random() - 0.06 * share;
    const tip = new THREE.Vector3(Math.sin(angle) * reach, tall, Math.cos(angle) * reach);
    const root = new THREE.Vector3(Math.sin(angle) * 0.03, 0.36 + share * 0.34, Math.cos(angle) * 0.03);
    stems.push(tube([root.toArray(), [tip.x * 0.42, root.y + (tall - root.y) * 0.78, tip.z * 0.42], tip.toArray()], 0.0042, 6, 8));
    const leaf = kinds[i % kinds.length]!.clone().scale(size, size, size);
    leaf.rotateX(-0.15 - 0.75 * random() + 0.35 * share).rotateZ((random() - 0.5) * 0.5).rotateY(angle + (random() - 0.5) * 0.6).translate(tip.x, tip.y, tip.z);
    leaves.push(leaf);
  }
  const green = join(leaves);
  markLoose(p.put(green, surface('blad', { vertexColors: true, side: THREE.DoubleSide, rough: 0.62, through: '#3f5a1c' }), [0, 0, 0], {
    color: ({ x, y, z }) => new THREE.Color('#5d7c48').multiplyScalar(0.82 + 0.3 * Math.min(1, Math.hypot(x, z) * 2.2) + 0.12 * wobble(x * 9, y * 9, z * 9)),
  }), 'leaves');
  markLoose(p.put(join(stems), STUFF.mat(), [0, 0, 0], { color: '#6f7f4c' }), 'leaves');
}

/** Het grote kleed voor de haard. */
export function rug(p: Piece): void {
  const [x, z, w, d] = [8.3, -3.65, 2.4, 1.1];
  const top = sheet(fine(70), fine(32), [w, d], (u, v) => {
    const edge = Math.min(u * w, (1 - u) * w, v * d, (1 - v) * d);
    return [(u - 0.5) * w, 0.004 + 0.008 * Math.min(1, edge * 60) + 0.003 * Math.max(0, wobble(u * 9, 2, v * 5)), (0.5 - v) * d];
  });
  p.put(top, surface('kleed', { patches: 0.05 }), [x, 0, z]);
  fringe(p, [x, z], w, d, '#cfc2a4');
}

/** Een paar lijsten aan de muur naast de deur, vlak genoeg om langs te lopen. */
export function livingWalls(p: Piece): void {
  const x = woonkamer.maxX - 0.002;
  const picture = new THREE.PlaneGeometry(0.44, 0.34);
  const { uv } = picture.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, 0.12 + uv!.getX(i) * 0.36, 0.08 + uv!.getY(i) * 0.28);
  p.put(picture.rotateY(-Math.PI / 2), surface('schilderij', { patches: 0 }), [x - 0.01, 1.5, -2]);
  frameAround(p, 0.44, 0.34, [x - 0.002, 1.5, -2], '#5a463a', -Math.PI / 2, 0.035);
}
