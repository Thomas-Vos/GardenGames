import * as THREE from 'three';
import { rooms } from '../maps/hideHouseThings';
import { PAINT, windows } from './houseRooms';
import { against, drape, fine, join, panelled, soft, sheet, STUFF, turned, tube, wobble, type Piece, type Side } from './interior';
import { inMetres, slab } from './metric';
import { gardenGlass } from './panes';
import { plain, surface } from './surface';

const BRASS = '#b8935a';
const OAK = '#b99a78';
const { hal } = rooms;

/** Een spiegel. Je ziet er de kamer in, een beetje vaag. */
export const mirrorGlass = () => plain('#dfe4e2', 0.035, 1, { patches: 0 });

/** Voor de regenjas en de laarzen. */
const rubber = () => plain('#ffffff', 0.3, 0, { vertexColors: true, side: THREE.DoubleSide, patches: 0.08 });

/**
 * Een jas aan een haak, met plooien die naar de zoom toe wijder worden. Hangt met het midden op x = 0, is `w` breed langs z,
 * en de voorkant kijkt naar +x.
 */
function coat(p: Piece, z: number, color: string, material: THREE.Material, seed: number, isRain: boolean): void {
  const [hem, neck, half] = [0.1, 1.33, 0.168];
  const tone = new THREE.Color(color);
  const shaded = ({ x, y, z: at }: THREE.Vector3) => tone.clone().multiplyScalar(0.9 + 0.12 * wobble(x * 30, y * 6, at * 30));
  const body = sheet(fine(64), fine(26), [0.8, 1.2], (u, v) => {
    const angle = u * Math.PI * 2;
    // Van zoom naar kraag: recht naar beneden, en smal bij de schouders.
    const up = Math.max(0, (v - 0.86) / 0.14);
    const wide = half * (1.04 - 0.08 * v) * (1 - 0.72 * up ** 1.6);
    const deep = 0.046 * (1 - 0.35 * up);
    const fold = (0.25 + (1 - v) ** 0.8) * 0.013 * (Math.sin(angle * 9 + seed * 2 + 1.5 * wobble(v * 3, seed, 0)) + 0.5 * Math.sin(angle * 17 + seed));
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    // Een platte ovaal: bijna een rechthoek.
    const r = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3);
    return [c * r * deep + c * fold, hem + v * (neck - hem) + 0.008 * wobble(angle * 2, seed, 3) * (1 - v) - 0.015 * up * Math.abs(s), s * r * wide + s * fold];
  });
  p.put(body, material, [0, 0, z], { color: shaded });
  for (const side of [-1, 1]) {
    // De mouwen hangen slap langs de voorkant.
    const sleeve = sheet(fine(18), fine(24), [0.3, 0.62], (u, v) => {
      const angle = u * Math.PI * 2;
      const r = 0.036 + 0.01 * v + 0.004 * Math.sin(v * 24 + angle * 2 + seed) * (1 - v);
      const drop = 0.66 + 0.6 * v;
      return [0.036 + Math.cos(angle) * r * 0.62 + 0.01 * Math.sin(v * 5), drop, side * (0.122 - 0.05 * Math.max(0, v - 0.85) * 5) + Math.sin(angle) * r];
    });
    p.put(sleeve, material, [0, 0, z], { color: shaded });
    p.put(new THREE.CircleGeometry(0.03, fine(14)).rotateX(Math.PI / 2).scale(0.62, 1, 1), STUFF.mat(), [0.037, 0.667, z + side * 0.122], { color: '#1d1a18' });
    // Een zak met een klep.
    p.put(soft(0.012, 0.045, 0.11, { round: 0.005, bulge: 0.002, step: 0.03 }), material, [0.054, 0.56, z + side * 0.082], { color: shaded, turn: [side * 0.06, 0, 0] });
  }
  if (isRain) {
    // De capuchon van de regenjas.
    p.put(soft(0.07, 0.2, 0.2, { round: 0.034, bulge: 0.016, wrinkles: 0.008, step: 0.03, seed }), material, [0.028, 1.23, z], { color: shaded, turn: [0, 0, 0.12] });
  } else {
    const collar = tube([[0.03, 1.2, -0.05], [0.036, 1.29, -0.062], [-0.01, 1.335, -0.05], [-0.03, 1.342, 0], [-0.01, 1.335, 0.05], [0.036, 1.29, 0.062], [0.03, 1.2, 0.05]], 0.018, 8, 26).scale(1, 1, 1.1);
    p.put(collar, material, [0, 0, z], { color: tone.clone().multiplyScalar(0.82) });
  }
  // De sluiting: de ene kant ligt over de andere.
  p.put(slab(0.006, 1.06, 0.034, 'flat', 0.0025), material, [0.049, 0.66, z + 0.008], { color: tone.clone().multiplyScalar(0.94), turn: [0, 0, -0.004] });
  for (let i = 0; i < 5; i++) p.put(turned([[0.0095, 0], [0.0095, 0.003], [0.006, 0.004], [0, 0.0035]], 14).rotateZ(-Math.PI / 2), STUFF.glad(), [0.052, 1.08 - i * 0.16, z + 0.012], { color: isRain ? '#e8e2d2' : '#2b2420' });
}

export function coatRack(p: Piece): void {
  // Van links naar rechts: een rode duffel, een blauwe winterjas en een gele regenjas.
  coat(p, -0.27, '#a56a5c', STUFF.wol(), 1, false);
  coat(p, 0.06, '#77879a', STUFF.wol(), 2, false);
  coat(p, 0.39, '#cdb06a', rubber(), 3, true);
  p.block(STUFF.eiken(), [0.045, 0.05, 1.05], [0, 1.39, 0.075], { color: OAK, bevel: 0.008 });
  p.put(turned([[0.026, 0], [0.024, 0.02], [0.022, 0.1], [0.024, 0.9], [0.022, 1.36], [0.03, 1.38], [0.03, 1.45], [0.02, 1.47], [0.03, 1.5], [0.022, 1.528], [0, 1.535]], 20), STUFF.eiken(), [0, 0, 0.575], { color: OAK });
  for (const turn of [0, Math.PI / 2]) p.put(slab(0.24, 0.028, 0.045, 'long', 0.008), STUFF.eiken(), [0, 0.014, 0.575], { turn: [0, turn, 0], color: OAK });
  for (const z of [-0.27, 0.06, 0.39]) p.put(tube([[0.02, 1.42, z], [0.055, 1.41, z], [0.075, 1.425, z], [0.078, 1.45, z]], 0.0065, 8, 12), STUFF.chroom(), [0, 0, 0], { color: BRASS });
}

export function hallBench(p: Piece): void {
  const oak = STUFF.eiken();
  p.block(oak, [1.1, 0.032, 0.42], [0, 0.45, 0], { color: OAK, bevel: 0.008 });
  p.block(oak, [1, 0.05, 0.022], [0, 0.402, 0.15], { color: OAK });
  for (const s of [-1, 1]) {
    // Een zijwang met een boogje eronder uit gezaagd.
    const shape = new THREE.Shape([new THREE.Vector2(-0.205, 0), new THREE.Vector2(-0.11, 0)]);
    shape.absarc(0, 0, 0.11, Math.PI, 0, true);
    shape.lineTo(0.205, 0);
    shape.lineTo(0.19, 0.45);
    shape.lineTo(-0.19, 0.45);
    const cheek = new THREE.ExtrudeGeometry(shape, { depth: 0.034, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.017).rotateY(Math.PI / 2);
    p.put(inMetres(cheek, 'up'), oak, [s * 0.525, 0, 0], { color: OAK });
  }
  // Een dun kussen met strepen en een bies.
  const stripes = ({ x }: THREE.Vector3) => (Math.abs(((x + 9) * 5) % 1 - 0.5) < 0.16 ? '#93705f' : '#d5ccb8');
  p.put(soft(1.02, 0.042, 0.37, { round: 0.018, bulge: 0.008, wrinkles: 0.002, step: 0.02, seed: 4 }), STUFF.linnen(), [0, 0.502, -0.005], { color: stripes });
}

/** Twee rubberlaarzen, een beetje scheef neergezet. */
export function boots(p: Piece): void {
  for (const s of [-1, 1]) {
    const turn: [number, number, number] = [0, s * 0.09, 0];
    const shaft = sheet(fine(26), fine(18), [0.35, 0.3], (u, v) => {
      const angle = u * Math.PI * 2;
      const up = v;
      const r = 0.044 + 0.011 * up + 0.0022 * Math.sin(up * 26 + angle) * (1 - up);
      return [Math.sin(angle) * r, 0.045 + up * 0.236 + 0.006 * Math.cos(angle) * up, 0.035 + Math.cos(angle) * r * 1.12 + 0.006 * (1 - up)];
    });
    p.put(shaft, rubber(), [s * 0.075, 0, 0], { color: ({ y }) => (y > 0.27 ? '#8c6a24' : '#c29b3c'), turn });
    const foot = soft(0.092, 0.085, 0.24, { round: 0.04, bulge: 0.004, step: 0.018, shape: (point) => {
      // De neus is lager en ronder dan de wreef.
      const front = Math.max(0, -point.z / 0.12);
      if (point.y > 0) point.y *= 1 - 0.38 * front;
      point.x *= 1 + 0.06 * front - 0.12 * Math.max(0, point.z / 0.12);
    } });
    p.put(foot, rubber(), [s * 0.075, 0.052, -0.012], { color: '#c29b3c', turn });
    p.put(soft(0.1, 0.02, 0.25, { round: 0.009, bulge: 0, step: 0.03, shape: (point) => (point.x *= Math.sqrt(Math.max(0.2, 1 - Math.max(0, Math.abs(point.z) / 0.125 - 0.55) ** 2 * 3.4))) }), STUFF.mat(), [s * 0.075, 0.011, -0.012], { color: '#6f5530', turn });
  }
}

/** Een verhuisdoos op zijn kant. De kleppen staan open. */
export function cardboardBox(p: Piece): void {
  const card = surface('karton', { side: THREE.DoubleSide });
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number, turn: [number, number, number] = [0, 0, 0]) => p.put(slab(w, h, d, 'flat', 0.0012), card, [x, y, z], { turn });
  const [half, h] = [0.296, 0.54];
  for (const s of [-1, 1]) wall(0.007, h, 0.6, s * half, h / 2, 0);
  wall(0.59, h, 0.007, 0, h / 2, -half);
  wall(0.59, 0.007, 0.6, 0, h - 0.004, 0);
  wall(0.59, 0.006, 0.59, 0, 0.004, 0);
  // De kleppen: opzij en boven teruggevouwen, onder plat op de vloer.
  for (const s of [-1, 1]) wall(0.007, h - 0.02, 0.26, s * (half + 0.028), h / 2, 0.172, [0, s * -0.2, 0]);
  wall(0.57, 0.007, 0.24, 0, h + 0.022, 0.186, [0.17, 0, 0]);
  wall(0.57, 0.006, 0.09, 0, 0.006, 0.338);
  // Plakband over de naad, en een stempel dat deze kant boven had moeten staan.
  const tape = '#b49a63';
  p.put(slab(0.6, 0.0015, 0.055, 'flat', 0.0005), STUFF.glad(), [0, h + 0.0002, -0.06], { color: tape });
  p.put(slab(0.055, 0.12, 0.0015, 'flat', 0.0005), STUFF.glad(), [0, h - 0.06, -half - 0.004], { color: tape });
  for (const s of [-1, 1]) for (const z of [-0.14, -0.06]) {
    const arrow = new THREE.Shape([[-0.006, -0.05], [0.006, -0.05], [0.006, 0.01], [0.022, 0.01], [0, 0.045], [-0.022, 0.01], [-0.006, 0.01]].map(([x, y]) => new THREE.Vector2(x, y)));
    p.put(new THREE.ShapeGeometry(arrow).rotateZ(Math.PI / 2).rotateY((s * Math.PI) / 2), STUFF.mat(), [s * (half + 0.0042), 0.36, z], { color: '#4b3a2b' });
  }
}

/** Een lijst van geprofileerd hout om een plaat. Kijkt naar +z, met het midden op de oorsprong. */
export function frameAround(p: Piece, w: number, h: number, [x, y, z]: readonly [number, number, number], color: string, turn = 0, wide = 0.06): void {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const bar = (long: number, dx: number, dy: number, roll: number) => {
    const shape = new THREE.Shape([[-long / 2 - wide, wide], [long / 2 + wide, wide], [long / 2, 0], [-long / 2, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
    const rail = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelSize: -0.008, bevelOffset: 0, bevelThickness: 0.009, bevelSegments: 3 });
    p.put(inMetres(rail, 'long').rotateZ(roll), STUFF.noten(), [x + cos * dx, y + dy, z - sin * dx], { turn: [0, turn, 0], color });
  };
  bar(w, 0, h / 2, 0);
  bar(w, 0, -h / 2, Math.PI);
  bar(h, w / 2, 0, -Math.PI / 2);
  bar(h, -w / 2, 0, Math.PI / 2);
}

export function painting(p: Piece): void {
  frameAround(p, 0.68, 0.43, [0, 1.475, 0.004], '#cfa873');
  const canvas = new THREE.PlaneGeometry(0.68, 0.43);
  const { uv } = canvas.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * 0.68, uv!.getY(i) * 0.43);
  p.put(canvas, surface('schilderij', { patches: 0 }), [0, 1.475, 0.01]);
}

/** Een plafonnière van melkglas. */
export function ceilingLamp(p: Piece, glow: THREE.Material, height: number): void {
  p.put(turned([[0, -0.088], [0.06, -0.085], [0.12, -0.07], [0.165, -0.042], [0.182, -0.014]], 36), glow, [0, height, 0]);
  p.put(turned([[0.182, -0.018], [0.198, -0.016], [0.2, -0.008], [0.196, 0]], 36), STUFF.chroom(), [0, height, 0], { color: BRASS });
}

/** De voordeur aan het eind van de gang, met glas en een bovenlicht. Hij is dicht: je kunt er niet door. */
export function frontDoor(p: Piece): void {
  const side: Side = { axis: 'x', at: hal.maxX, from: hal.minZ, to: hal.maxZ, inward: -1 };
  const { voordeur, bovenlicht } = windows;
  const middle = (voordeur.from + voordeur.to) / 2;
  const [w, h] = [0.84, 2.06];
  const green = '#4d5f56';
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, away: number, color = green) => {
    const { at, turn } = against(side, middle + x, y, away);
    p.put(geometry, material, at, { turn, color });
  };
  const lacquer = STUFF.verf();
  const [glass, tall] = [voordeur.to - voordeur.from, voordeur.top - voordeur.bottom];
  const stile = (w - glass) / 2;
  for (const s of [-1, 1]) put(slab(stile, h, 0.04, 'long', 0.003), lacquer, (s * (w - stile)) / 2, h / 2, 0.02);
  for (const [low, top] of [[0, 0.24], [0.84, voordeur.bottom], [voordeur.top, h]] as const) put(slab(glass, top - low, 0.04, 'long', 0.003), lacquer, 0, (low + top) / 2, 0.02);
  put(slab(glass, 0.6, 0.016, 'long', 0.001), lacquer, 0, 0.54, 0.01);
  put(slab(glass - 0.08, 0.52, 0.018, 'long', 0.008), lacquer, 0, 0.54, 0.018);
  // Smalle roeden, zoals in de jaren dertig.
  put(new THREE.PlaneGeometry(glass, tall), gardenGlass(), 0, voordeur.bottom + tall / 2, 0.008);
  for (const x of [-0.09, 0.09]) put(slab(0.014, tall, 0.024, 'long', 0.004), lacquer, x, voordeur.bottom + tall / 2, 0.016);
  put(slab(glass, 0.014, 0.024, 'long', 0.004), lacquer, 0, voordeur.top - 0.17, 0.016);
  // Het kozijn, met het bovenlicht.
  const white = PAINT.wit;
  const top = bovenlicht.top + 0.05;
  for (const s of [-1, 1]) put(slab(0.06, top, 0.06, 'long', 0.005), lacquer, s * (w / 2 + 0.032), top / 2, 0.02, white);
  for (const y of [h + 0.035, top]) put(slab(w + 0.12, 0.06, 0.06, 'long', 0.005), lacquer, 0, y, 0.021, white);
  put(new THREE.PlaneGeometry(w, bovenlicht.top - bovenlicht.bottom + 0.04), gardenGlass(), 0, (bovenlicht.top + bovenlicht.bottom) / 2, 0.006);
  // Brievenbus, klink en slot.
  const brass = STUFF.chroom();
  put(slab(0.27, 0.055, 0.008, 'flat', 0.003), brass, 0, 0.915, 0.043, BRASS);
  put(slab(0.23, 0.028, 0.006, 'flat', 0.002), brass, 0, 0.915, 0.049, '#a58150');
  put(slab(0.036, 0.21, 0.005, 'flat', 0.002), brass, -w / 2 + 0.065, 1.03, 0.042, BRASS);
  put(tube([[0, 0, 0], [0, 0, 0.036], [0.03, 0, 0.042], [0.1, -0.004, 0.04]], 0.0085, 10, 14), brass, -w / 2 + 0.065, 1.06, 0.042, BRASS);
  put(turned([[0.016, 0], [0.016, 0.006], [0, 0.007]], 18).rotateX(Math.PI / 2), brass, -w / 2 + 0.065, 1.32, 0.04, BRASS);
}

interface Leaf { side: Side; from: number; to: number; /** Aan welke kant de scharnieren zitten. */ hinge: 'from' | 'to' }

/** Een open binnendeur, plat tegen de muur geklapt. */
export function openLeaf(p: Piece, { side, from, to, hinge }: Leaf): void {
  const w = to - from;
  const flat = against(side, (from + to) / 2, 0.012, 0.012);
  p.put(panelled(w, 2, { thick: 0.034 }), STUFF.verf(), flat.at, { turn: flat.turn, color: PAINT.wit });
  const grip = against(side, hinge === 'from' ? to - 0.055 : from + 0.055, 1.02, 0.046);
  p.put(slab(0.034, 0.19, 0.004, 'flat', 0.0015), STUFF.chroom(), grip.at, { turn: grip.turn, color: BRASS });
  // Waar de klink heen wijst hangt af van hoe de muur staat.
  const right = side.axis === 'z' ? side.inward : -side.inward;
  const lever = tube([[0, 0, 0], [0, 0, 0.03], [0.02, 0, 0.037], [0.095, -0.004, 0.035]], 0.0078, 10, 14);
  if ((hinge === 'from' ? -1 : 1) * right < 0) lever.rotateZ(Math.PI);
  const at = against(side, hinge === 'from' ? to - 0.055 : from + 0.055, 1.045, 0.046);
  p.put(lever, STUFF.chroom(), at.at, { turn: at.turn, color: BRASS });
  for (const y of [0.28, 1.78]) {
    const pin = against(side, hinge === 'from' ? from + 0.002 : to - 0.002, y, 0.032);
    p.put(turned([[0.008, -0.045], [0.008, 0.045]], 12), STUFF.chroom(), pin.at, { color: BRASS });
  }
}

/** Een spiegel, foto's en een sleutelrekje aan de muren van de gang. */
export function hallWalls(p: Piece): void {
  // Tegenover het schilderij, boven het bankje.
  const [x, y] = [9.15, 1.42];
  p.put(new THREE.PlaneGeometry(0.5, 0.7).rotateY(Math.PI), mirrorGlass(), [x, y, hal.maxZ - 0.008]);
  frameAround(p, 0.5, 0.7, [x, y, hal.maxZ - 0.002], '#a8835a', Math.PI, 0.045);
  // Familiefoto's in dunne lijstjes.
  const photo = (at: number, up: number, w: number, h: number, tones: readonly [string, string, string]) => {
    const picture = new THREE.PlaneGeometry(w, h, 18, 18);
    p.put(picture, STUFF.mat(), [at, up, hal.minZ + 0.007], { color: ({ x: px, y: py }) => {
      const [u, v] = [px / w, py / h];
      if (Math.abs(u) > 0.36 || Math.abs(v) > 0.38) return '#ece7da';
      if (Math.hypot((u + 0.08) * 1.2, v - 0.06) < 0.09 || Math.hypot((u - 0.14) * 1.2, v - 0.0) < 0.075) return tones[2];
      return v < -0.08 && Math.abs(u) < 0.26 ? tones[1] : tones[0];
    } });
    frameAround(p, w, h, [at, up, hal.minZ + 0.001], '#5a463a', 0, 0.016);
  };
  photo(7.35, 1.5, 0.24, 0.3, ['#a9b5b0', '#6f5c50', '#d9b698']);
  photo(7.68, 1.6, 0.18, 0.18, ['#8f9c84', '#4d5a68', '#d3ab8c']);
  photo(7.7, 1.36, 0.22, 0.17, ['#c2b59c', '#7f4a40', '#dcb99c']);
  photo(8.05, 1.5, 0.22, 0.28, ['#98a7b2', '#574f4a', '#d6b094']);
  // Een plankje met haakjes voor de sleutels.
  p.put(slab(0.26, 0.07, 0.016, 'long', 0.004), STUFF.eiken(), [10.02, 1.35, hal.maxZ - 0.009], { color: OAK });
  for (let i = 0; i < 4; i++) p.put(tube([[0, 0, 0], [0, -0.004, -0.018], [0, 0.008, -0.026]], 0.0025, 6, 8), STUFF.chroom(), [9.935 + i * 0.057, 1.342, hal.maxZ - 0.016], { color: BRASS });
  p.put(join([new THREE.TorusGeometry(0.012, 0.0016, 6, 18).translate(0, -0.012, 0), slab(0.008, 0.05, 0.002, 'flat', 0.0005).translate(0.002, -0.048, 0), slab(0.007, 0.044, 0.002, 'flat', 0.0005).rotateZ(0.3).translate(0.014, -0.043, 0.003)]), STUFF.chroom(), [9.992, 1.34, hal.maxZ - 0.036], { color: '#c9c5bb' });
}

/** Een loper van geweven wol, met franje aan de korte kanten. */
export function runner(p: Piece, [x, z]: readonly [number, number], length: number, width: number, colors: readonly string[]): void {
  const wool = STUFF.wol();
  /** De strepen lopen in de lengte, van het midden naar de rand. */
  const stripes = [2, 2, 2, 1, 2, 2, 0, 0, 1, 0, 0, 2, 3, 3, 2, 1, 0, 0, 0, 1];
  const top = sheet(fine(50), 80, [length, width], (u, v) => [(u - 0.5) * length, 0.009 + 0.0022 * wobble(u * length * 4, 1, v * 3), (0.5 - v) * width]);
  p.put(top, wool, [x, 0, z], { color: ({ z: across }) => colors[stripes[Math.min(stripes.length - 1, Math.floor((Math.abs(across) / (width / 2)) * stripes.length))]!]! });
  fringe(p, [x, z], length, width, colors[1]!);
}

/** Franje aan de twee korte kanten van een kleed, die langs z lopen. */
export function fringe(p: Piece, [x, z]: readonly [number, number], length: number, width: number, color: string): void {
  const strands: THREE.BufferGeometry[] = [];
  const count = fine(Math.round(width / 0.016));
  for (const s of [-1, 1]) for (let i = 0; i < count; i++) {
    const at = (i / (count - 1) - 0.5) * (width - 0.012);
    const sway = 0.014 * wobble(i * 1.7, s, 3);
    strands.push(tube([[s * (length / 2 - 0.004), 0.008, at], [s * (length / 2 + 0.025), 0.005, at + sway * 0.4], [s * (length / 2 + 0.058 + sway * 0.4), 0.003, at + sway]], 0.0026, 4, 4));
  }
  p.put(join(strands), STUFF.mat(), [x, 0, z], { color });
}

/** Een klein gordijn of een doek aan een muur, zie `drape`. */
export const hung = (p: Piece, side: Side, along: number, top: number, width: number, height: number, color: string, material: THREE.Material, folds: number, seed: number, away = 0.045): void => {
  const { at, turn } = against(side, along, top, away);
  p.put(drape(width, height, { folds, depth: 0.026, seed }), material, at, { turn, color });
};

/** Een roede met twee knoppen. */
export const curtainRod = (p: Piece, side: Side, along: number, y: number, length: number, away = 0.05): void => {
  const { at, turn } = against(side, along, y, away);
  p.put(tube([[-length / 2, 0, 0], [0, 0, 0], [length / 2, 0, 0]], 0.009, 10, 2), STUFF.chroom(), at, { turn, color: BRASS });
  for (const s of [-1, 1]) p.put(tube([[s * (length / 2 - 0.06), 0, -away], [s * (length / 2 - 0.06), 0, 0]], 0.006, 8, 2), STUFF.chroom(), at, { turn, color: BRASS });
  for (const s of [-1, 1]) {
    const end = against(side, along + (s * length) / 2, y, away);
    p.put(new THREE.SphereGeometry(0.016, 14, 10), STUFF.chroom(), end.at, { color: BRASS });
  }
};
