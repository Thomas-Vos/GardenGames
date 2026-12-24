import * as THREE from 'three';
import { rooms } from '../maps/hideHouseThings';
import { PAINT, windows } from './houseRooms';
import { curtainRod, hung } from './indoorHall';
import { barHandle, fine, join, knob, panelled, shaker, sheet, soft, STUFF, tube, turned, wobble, type Piece, type Side } from './interior';
import { standingLamp } from './lamps';
import { inMetres } from './metric';
import { surface } from './surface';

const BRASS = '#b8935a';
const PINE = '#c8ab86';
const { slaapkamer } = rooms;

/** Een bed met een gewatteerd dekbed, een omgeslagen laken en een kussen. Eronder is het leeg. */
export function bed(p: Piece): void {
  const wood = STUFF.eiken();
  // Hoofdeinde met panelen en een ronde bovenrand.
  p.put(panelled(1.2, 0.96, { panels: [[0.5, 0.88]], columns: 3, thick: 0.045, stile: 0.08 }), wood, [0, 0, -0.965], { color: PINE });
  p.block(wood, [1.22, 0.045, 0.075], [0, 0.96, -0.94], { color: PINE, bevel: 0.016 });
  for (const s of [-1, 1]) {
    p.put(turned([[0.02, 0], [0.026, 0.01], [0.022, 0.05], [0.03, 0.09], [0.031, 0.42], [0.033, 0.44], [0.033, 0.56], [0.025, 0.575], [0.034, 0.6], [0.02, 0.625], [0, 0.628]], 22), wood, [s * 0.57, 0, 0.94], { color: PINE });
    p.block(wood, [0.028, 0.105, 1.86], [s * 0.584, 0.455, 0], { color: PINE });
  }
  p.block(wood, [1.12, 0.105, 0.028], [0, 0.455, 0.945], { color: PINE });
  // De lattenbodem, als je er van onderen tegenaan kijkt.
  for (let i = 0; i < 13; i++) p.block(wood, [1.12, 0.012, 0.07], [0, 0.492, -0.86 + i * 0.142], { color: '#d6bf9c' });
  p.put(soft(1.13, 0.1, 1.84, { round: 0.04, bulge: 0.004, step: 0.12 }), STUFF.linnen(), [0, 0.555, 0], { color: '#e4dfd3' });

  const linen = STUFF.linnen();
  // Het dekbed: gestikt in vakken, met een rand die opzij afhangt.
  const [w, from, to] = [1.2, -0.47, 0.955];
  const quilt = sheet(fine(72), fine(84), [w + 0.2, to - from], (u, v) => {
    const x = (u - 0.5) * 2;
    const z = from + (1 - v) * (to - from);
    const over = Math.max(0, Math.abs(x) - 0.88) / 0.12;
    const foot = Math.max(0, (z - to + 0.09) / 0.09);
    const puff = Math.abs(Math.sin(x * 3 * Math.PI) * Math.sin(((z - from) / (to - from)) * 6 * Math.PI)) ** 0.45;
    const crease = 0.008 * wobble(x * 5, 1, z * 6) + 0.006 * wobble(x * 13, 4, z * 11);
    const y = 0.634 + 0.02 * puff + crease - 0.155 * over ** 1.5 - 0.13 * foot ** 1.6;
    return [Math.sign(x) * (Math.min(Math.abs(x), 0.88) * 0.632 + 0.055 * Math.sin(Math.min(1, over) * 1.5) + 0.004 * wobble(z * 14, 3, 0) * over), y, z - 0.045 * Math.max(0, foot - 0.4)];
  });
  p.put(quilt, linen, [0, 0, 0], { color: ({ x, z }) => {
    const [a, b] = [((x + 5) * 5) % 1, ((z + 5) * 5) % 1];
    // Kleine streepjes op gewassen blauw.
    return new THREE.Color(PAINT.deken).multiplyScalar(a < 0.06 || b < 0.06 ? 1.32 : 0.98 + 0.05 * wobble(x * 9, z * 9, 0));
  } });
  // Het laken is over de rand omgeslagen.
  const fold = sheet(fine(48), fine(12), [1.3, 0.3], (u, v) => {
    const x = (u - 0.5) * 2;
    const over = Math.max(0, Math.abs(x) - 0.88) / 0.12;
    const z = -0.52 + (1 - v) * 0.26;
    const lip = 1 - Math.min(1, v / 0.12) ** 2;
    return [Math.sign(x) * (Math.min(Math.abs(x), 0.88) * 0.636 + 0.057 * Math.sin(Math.min(1, over) * 1.5)), 0.672 + 0.008 * wobble(x * 4, 2, z * 9) + 0.004 * wobble(x * 15, 2, z * 20) - 0.012 * lip - 0.155 * over ** 1.5, z];
  });
  p.put(fold, linen, [0, 0, 0], { color: '#ebe7dc' });
  p.put(sheet(fine(30), fine(12), [1.2, 0.5], (u, v) => [(u - 0.5) * 1.17, 0.611 + 0.005 * wobble(u * 9, 1, v * 6) - 0.05 * Math.max(0, Math.abs(u - 0.5) * 2 - 0.94) * 16, -0.93 + (1 - v) * 0.5]), linen, [0, 0, 0], { color: '#e6e1d5' });
  // Een kussen met een kuil waar net nog een hoofd lag.
  p.put(soft(0.78, 0.11, 0.36, { round: 0.052, bulge: 0.02, wrinkles: 0.006, step: 0.03, seed: 6, shape: (point) => {
    if (point.y > 0) point.y -= 0.035 * Math.exp(-((point.x - 0.06) ** 2) / 0.02 - point.z ** 2 / 0.012);
  } }), linen, [0, 0.668, -0.735], { turn: [0.1, 0.03, 0], color: '#efebe1' });
  // Een gehaakte sprei aan het voeteneind.
  const throw_ = sheet(fine(60), fine(20), [1.4, 0.45], (u, v) => {
    const x = (u - 0.5) * 2;
    const over = Math.max(0, Math.abs(x) - 0.86) / 0.14;
    const z = 0.5 + (1 - v) * 0.36 + 0.02 * wobble(x * 3, 1, 1);
    return [Math.sign(x) * (Math.min(Math.abs(x), 0.86) * 0.65 + 0.062 * Math.sin(Math.min(1, over) * 1.5)), 0.672 + 0.008 * wobble(x * 5, 1, z * 6) + 0.004 * wobble(x * 13, 4, z * 11) - 0.16 * over ** 1.5, z];
  });
  p.put(throw_, STUFF.wol(), [0, 0, 0], { color: ({ x, z }) => (Math.floor((x + 5) * 8.5) + Math.floor((z + 5) * 8.5)) % 3 === 0 ? '#c9b48a' : (Math.floor((x + 5) * 8.5) + Math.floor((z + 5) * 8.5)) % 3 === 1 ? '#a9735c' : '#ddd3bd' });
}

/** Een ladekast van geverfd hout, met porseleinen knoppen. */
export function dresser(p: Piece): void {
  const [w, h, d] = [0.76, 1.2, 0.46];
  const lacquer = STUFF.verf();
  const paint = '#dcd9cd';
  p.block(lacquer, [d - 0.022, h - 0.12, w - 0.01], [0.011, 0.075, 0], { color: '#8a8880', bevel: 0.002 });
  p.block(STUFF.eiken(), [d + 0.012, 0.028, w + 0.014], [0, h - 0.028, 0], { color: PINE, bevel: 0.008 });
  for (const s of [-1, 1]) {
    p.block(lacquer, [d, h - 0.1, 0.03], [0, 0.072, s * (w / 2 - 0.013)], { color: paint });
    for (const x of [-1, 1]) p.put(turned([[0.014, 0], [0.019, 0.01], [0.024, 0.045], [0.018, 0.06], [0.026, 0.078]], 18), lacquer, [x * (d / 2 - 0.04), 0, s * (w / 2 - 0.045)], { color: paint });
  }
  p.block(lacquer, [d - 0.01, 0.035, w - 0.02], [0, 0.068, 0], { color: paint });
  const rows = [[0.108, 0.385], [0.39, 0.665], [0.67, 0.915], [0.92, 1.165]] as const;
  rows.forEach(([low, top], i) => {
    const each = i === 3 ? 2 : 1;
    for (let k = 0; k < each; k++) {
      const wide = (w - 0.066) / each;
      const z = each === 1 ? 0 : (k - 0.5) * wide;
      // Eén la staat op een kiertje.
      const out = i === 2 ? 0.026 : 0;
      p.put(shaker(wide - 0.006, top - low - 0.006, 0.034).rotateY(-Math.PI / 2), lacquer, [-d / 2 + 0.008 - out, (low + top) / 2, z], { color: paint });
      for (const s of each === 1 ? [-1, 1] : [0]) p.put(knob(0.0165).rotateY(-Math.PI / 2), STUFF.glad(), [-d / 2 - 0.002 - out, (low + top) / 2, z + s * 0.2], { color: '#ece7da' });
    }
  });
}

/** Een kledingkast. De ene deur is dicht, de andere staat open, en er hangen kleren in. */
export function wardrobe(p: Piece): void {
  const lacquer = STUFF.verf();
  const paint = '#8fa0a3';
  const inside = '#c9b89c';
  for (const s of [-1, 1]) p.block(lacquer, [0.64, 1.99, 0.034], [0, 0.01, s * 0.543], { color: paint });
  p.block(STUFF.eiken(), [0.6, 1.98, 0.008], [0, 0.01, -0.522], { color: inside });
  p.block(STUFF.eiken(), [0.6, 1.98, 0.008], [0, 0.01, 0.522], { color: inside });
  p.block(STUFF.eiken(), [0.01, 1.98, 1.06], [-0.296, 0.01, 0], { color: inside });
  p.block(lacquer, [0.65, 0.05, 1.14], [0, 2, 0], { color: paint, bevel: 0.01 });
  p.block(lacquer, [0.69, 0.03, 1.18], [0.005, 2.036, 0], { color: paint, bevel: 0.012 });
  const leaf = panelled(0.54, 1.97, { panels: [[0.16, 0.8], [0.93, 1.85]], columns: 1, thick: 0.036, stile: 0.085 });
  p.put(leaf.clone(), lacquer, [0.284, 0.022, -0.27], { turn: [0, Math.PI / 2, 0], color: paint });
  // De open deur, van beide kanten afgewerkt.
  const open = panelled(0.4, 1.97, { panels: [[0.16, 0.8], [0.93, 1.85]], columns: 1, thick: 0.017, stile: 0.075 });
  p.put(open.clone(), lacquer, [0.52, 0.022, 0.545], { color: paint });
  p.put(open, lacquer, [0.52, 0.022, 0.545], { turn: [0, Math.PI, 0], color: '#a9b4b2' });
  p.put(knob(0.017).rotateY(Math.PI / 2), STUFF.glad(), [0.319, 1.02, -0.045], { color: '#ece7da' });
  for (const s of [-1, 1]) p.put(knob(0.017).rotateY(s > 0 ? 0 : Math.PI), STUFF.glad(), [0.685, 1.02, 0.545 + s * 0.016], { color: '#ece7da' });
  p.put(tube([[0, 0, -0.52], [0, 0, 0], [0, 0, 0.52]], 0.0125, 12, 2), STUFF.chroom(), [0, 1.835, 0], { color: '#c9c5bb' });

  // Kleren aan houten hangers.
  const clothes: [z: number, color: string, isWool: boolean, long: number, stripe?: string][] = [
    [-0.4, '#4f6478', false, 0.84], [-0.27, '#d9d4c6', false, 0.8, '#8fa0ab'], [-0.15, '#8f4c40', true, 0.7], [0.0, '#c8b48c', false, 0.86], [0.12, '#5c6e4c', true, 0.72], [0.25, '#e0dace', false, 0.8, '#b98a76'], [0.38, '#4a4650', false, 0.85],
  ];
  clothes.forEach(([z, color, isWool, long, stripe], i) => {
    const garment = sheet(fine(44), fine(18), [0.8, long], (u, v) => {
      const angle = u * Math.PI * 2;
      const up = Math.max(0, (v - 0.86) / 0.14);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const wide = 0.178 * (1 - 0.8 * up ** 1.3) * (1 - 0.05 * (1 - v));
      const deep = 0.034 * (1 - 0.6 * up);
      const fold = (1 - v) * 0.013 * Math.sin(angle * 7 + i * 2);
      return [Math.sign(c) * Math.abs(c) ** 0.7 * wide, 1.775 - long * (1 - v) + 0.01 * wobble(angle, i, 2) * (1 - v), Math.sign(s) * Math.abs(s) ** 0.8 * deep + fold];
    });
    p.put(garment, isWool ? STUFF.wol() : STUFF.linnen(), [-0.02, 0, z], { turn: [0, 0.05 * wobble(i * 3, 0, 1), 0], color: ({ x }) => (stripe && ((x + 5) * 26) % 1 < 0.3 ? stripe : color) });
    p.put(tube([[-0.165, 1.712, 0], [-0.07, 1.768, 0], [0, 1.785, 0], [0.07, 1.768, 0], [0.165, 1.712, 0]], 0.007, 8, 16), STUFF.eiken(), [-0.02, 0, z], { color: '#b98f64' });
    p.put(tube([[0, 1.785, 0], [0, 1.81, 0], [0.014, 1.83, 0], [0.012, 1.85, 0], [-0.004, 1.854, 0], [-0.014, 1.845, 0]], 0.0018, 6, 14), STUFF.chroom(), [-0.02, 0, z], { color: '#c9c5bb' });
  });
}

/** Een bureautje met tekenspullen en een lampje. */
export function desk(p: Piece): void {
  const wood = STUFF.eiken();
  p.block(wood, [0.94, 0.03, 0.56], [0, 0.74, 0], { color: PINE, bevel: 0.007 });
  p.block(STUFF.verf(), [0.88, 0.06, 0.5], [-0.01, 0.68, 0], { color: '#dcd9cd' });
  p.put(shaker(0.42, 0.054, 0.012), STUFF.verf(), [-0.05, 0.71, -0.252], { turn: [0, Math.PI, 0], color: '#dcd9cd' });
  p.put(knob(0.012), STUFF.chroom(), [-0.05, 0.71, -0.262], { turn: [0, Math.PI, 0], color: BRASS });
  p.block(STUFF.verf(), [0.036, 0.74, 0.55], [0.45, 0, 0], { color: '#dcd9cd' });
  const lamp = standingLamp({ height: 0.4, shade: { top: 0.055, bottom: 0.1, height: 0.13 }, foot: 0.062, color: '#8c5a4a' });
  p.take(lamp, [-0.25, 0.77, 0.05]);
  // Een schetsboek met een half afgemaakte vogel, en een rij potloden.
  p.put(soft(0.3, 0.012, 0.22, { round: 0.003, bulge: 0, step: 0.1 }), STUFF.linnen(), [0.13, 0.776, -0.06], { turn: [0, 0.16, 0], color: '#4f5a50' });
  p.put(sheet(fine(48), fine(36), [0.28, 0.2], (u, v) => [(u - 0.5) * 0.285, 0.003 * Math.max(0, wobble(u * 5, 0, v * 4)) + 0.007 * u ** 4, (0.5 - v) * 0.205]), STUFF.mat(), [0.13, 0.7835, -0.06], { turn: [0, 0.16, 0], color: ({ x, z }) => {
    const [u, v] = [x / 0.14, z / 0.1];
    const body = Math.hypot((u + 0.05) / 0.42, (v - 0.12) / 0.36), head = Math.hypot((u - 0.36) / 0.17, (v + 0.32) / 0.22);
    if (Math.min(Math.abs(body - 1), Math.abs(head - 1)) < 0.1) return '#6b6a68';
    return body < 1 && u < 0.1 ? '#b7bfc6' : '#f0ece0';
  } });
  ['#a8402f', '#3f6a86', '#5f7a4c', '#c79a3f', '#7a4a6a'].forEach((color, i) => {
    const pencil = join([turned([[0, 0], [0.0012, 0.004], [0.0036, 0.02], [0.0036, 0.165 - i * 0.014], [0, 0.166 - i * 0.014]], 7)]).rotateZ(Math.PI / 2);
    p.put(pencil, STUFF.glad(), [0.38, 0.7745, 0.04 + i * 0.021], { turn: [0, 0.14 * wobble(i * 5, 1, 0), 0], color: ({ x }) => (x > -0.004 ? '#2a2622' : x > -0.02 ? '#d9b98a' : color) });
  });
  p.put(turned([[0.03, 0], [0.036, 0.004], [0.037, 0.062], [0.0345, 0.062], [0.033, 0.006], [0, 0.006]], 24), STUFF.glad(), [0.05, 0.771, 0.2], { color: '#7f97a5' });
}

/** Een grote, versleten beer met een strik, een geborduurde neus en leren voetzolen. */
export function teddyBear(p: Piece): void {
  const plush = surface('pluche', { vertexColors: true });
  const brown = (k = 1) => ({ x, y, z }: THREE.Vector3) => new THREE.Color(PAINT.beer).multiplyScalar(k * (1.02 + 0.14 * wobble(x * 9, y * 9, z * 9)));
  const cream = '#cbb08a';
  /** Een bol die je in alle richtingen kunt rekken, met een beetje vulling die uitgezakt is. */
  const ball = (rx: number, ry: number, rz: number, sag = 0) => {
    const geometry = new THREE.IcosahedronGeometry(1, fine(rx > 0.15 ? 13 : 8));
    const { position, normal } = geometry.attributes;
    const out = new THREE.Vector3();
    for (let i = 0; i < position!.count; i++) {
      const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
      const lump = 1 + 0.022 * wobble(x * 3 + rx * 40, y * 3, z * 3);
      const low = 1 + sag * Math.max(0, -y);
      position!.setXYZ(i, x * rx * lump * low, y * ry * lump, z * rz * lump * low);
      // De bobbels zijn zo flauw dat de normaal van de gladde vorm klopt.
      out.set(x / rx, y / ry, z / rz).normalize();
      normal!.setXYZ(i, out.x, out.y, out.z);
    }
    return inMetres(geometry, 'flat', false);
  };
  p.put(ball(0.255, 0.29, 0.235, 0.08), plush, [0, 0.285, 0.01], { color: brown() });
  p.put(ball(0.165, 0.2, 0.06), plush, [0, 0.29, -0.178], { color: cream });
  p.put(ball(0.195, 0.182, 0.18), plush, [0, 0.665, 0], { color: brown(1.05) });
  p.put(ball(0.096, 0.076, 0.08), plush, [0, 0.605, -0.155], { color: cream });
  for (const s of [-1, 1]) {
    p.put(ball(0.072, 0.075, 0.035), plush, [s * 0.145, 0.825, 0.01], { turn: [0, s * -0.25, s * -0.3], color: brown() });
    p.put(ball(0.045, 0.047, 0.02), plush, [s * 0.146, 0.822, -0.02], { turn: [0, s * -0.25, s * -0.3], color: cream });
    // Poten die naar voren steken, met een zool.
    p.put(ball(0.09, 0.09, 0.13), plush, [s * 0.155, 0.095, -0.185], { turn: [0.1, s * 0.25, 0], color: brown(0.96) });
    p.put(ball(0.064, 0.07, 0.02), plush, [s * 0.183, 0.112, -0.302], { turn: [0.12, s * 0.25, 0], color: cream });
    // Armen die slap langs het lijf hangen.
    p.put(ball(0.062, 0.15, 0.068), plush, [s * 0.225, 0.37, -0.075], { turn: [-0.35, 0, s * 0.32], color: brown() });
    // Glazen ogen.
    p.put(new THREE.SphereGeometry(0.019, 18, 14), STUFF.glad(), [s * 0.068, 0.7, -0.164], { color: '#1b1210' });
  }
  p.put(ball(0.03, 0.02, 0.018), STUFF.wol(), [0, 0.638, -0.224], { color: '#2f211b' });
  for (const s of [-1, 1]) p.put(tube([[0, 0.622, -0.234], [0, 0.6, -0.236], [s * 0.022, 0.582, -0.231], [s * 0.042, 0.586, -0.22]], 0.0028, 6, 14), STUFF.mat(), [0, 0, 0], { color: '#2f211b' });
  // Een geruite strik onder de kin.
  const ribbon = ({ x, y }: THREE.Vector3) => (((x + 5) * 34) % 1 < 0.3 || ((y + 5) * 34) % 1 < 0.3 ? '#d8cfb8' : '#8e4a3c');
  for (const s of [-1, 1]) {
    p.put(soft(0.115, 0.082, 0.024, { round: 0.012, bulge: 0.009, wrinkles: 0.004, step: 0.014, shape: (point) => (point.y *= 0.42 + 0.58 * Math.min(1, Math.abs(point.x + s * 0.0575) / 0.075)) }), STUFF.linnen(), [s * 0.07, 0.508, -0.186], { turn: [0, s * -0.32, s * 0.12], color: ribbon });
    p.put(sheet(4, fine(12), [0.05, 0.13], (u, v) => [s * (0.022 + 0.035 * (1 - v)) + (u - 0.5) * 0.042, -0.125 * (1 - v), -0.012 - 0.012 * Math.sin((1 - v) * 4)]), STUFF.linnen(), [0, 0.5, -0.195], { color: ribbon });
  }
  p.put(soft(0.034, 0.038, 0.03, { round: 0.012, bulge: 0.003, step: 0.01 }), STUFF.linnen(), [0, 0.506, -0.196], { color: '#8e4a3c' });
}

/** Een langharig kleedje naast het bed. */
export function bedsideRug(p: Piece): void {
  const [x, z, w, d] = [11.55, -2.3, 0.9, 1.4];
  p.put(sheet(fine(30), fine(40), [w, d], (u, v) => {
    const edge = Math.min(u * w, (1 - u) * w, v * d, (1 - v) * d);
    return [(u - 0.5) * w, 0.002 + 0.018 * Math.min(1, edge * 45) + 0.003 * wobble(u * 11, 1, v * 14), (0.5 - v) * d];
  }), surface('tapijt', { vertexColors: true }), [x, 0, z], { color: ({ x: at, z: along }) => {
    const ring = Math.max(Math.abs(at) / 0.45, Math.abs(along) / 0.7);
    return ring > 0.86 && ring < 0.9 ? '#8a9690' : '#d9d2c1';
  } });
}

/** Gordijnen, een roede en een radiator onder het raam. */
export function bedroomWindows(p: Piece): void {
  const north: Side = { axis: 'z', at: slaapkamer.minZ, from: slaapkamer.minX, to: slaapkamer.maxX, inward: 1 };
  const east: Side = { axis: 'x', at: slaapkamer.maxX, from: slaapkamer.minZ, to: slaapkamer.maxZ, inward: -1 };
  const cloth = surface('linnen', { vertexColors: true, side: THREE.DoubleSide, through: '#8f8672' });
  const { tuinkant, slaapkamer: sunny } = windows;
  const middle = (tuinkant.from + tuinkant.to) / 2;
  curtainRod(p, north, middle, 2.22, 1.62, 0.055);
  for (const s of [-1, 1]) hung(p, north, middle + s * 0.66, 2.21, 0.3, 1.4, '#d8cdb4', cloth, 5, 3 + s, 0.055);
  const bright = (sunny.from + sunny.to) / 2;
  curtainRod(p, east, bright, 2.36, 1.6, 0.055);
  for (const s of [-1, 1]) hung(p, east, bright + s * 0.71, 2.35, 0.2, 1.5, '#d8cdb4', cloth, 4, 7 + s, 0.055);
  // Een ledenradiator van gietijzer, wit geschilderd.
  const count = 13;
  for (let i = 0; i < count; i++) {
    const x = middle + (i - (count - 1) / 2) * 0.062;
    p.put(join([-0.026, 0, 0.026].map((z) => tube([[0, 0, z * 0.6], [0, 0.05, z], [0, 0.3, z], [0, 0.55, z], [0, 0.6, z * 0.6]], 0.0125, 8, 14))), STUFF.emaille(), [x, 0.12, slaapkamer.minZ + 0.052], { color: '#e6e2d6' });
  }
  for (const y of [0.155, 0.685]) p.put(tube([[-0.4, 0, 0], [0, 0, 0], [0.4, 0, 0]], 0.018, 12, 2), STUFF.emaille(), [middle, y, slaapkamer.minZ + 0.052], { color: '#e6e2d6' });
  p.put(barHandle(0.05, 0.02, 0.012), STUFF.chroom(), [middle + 0.44, 0.685, slaapkamer.minZ + 0.035], { color: '#c9c5bb' });
}

