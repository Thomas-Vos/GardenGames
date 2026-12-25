import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { doorLeaf, house } from '../maps/house';
import { layout } from '../maps/layout';
import { oldBrick, soldierCourse, soldierJoints } from './brickwork';
import { ivy } from './climbers';
import { craft, lathe, screwHead, shaded, type Craft } from './joinery';
import { earthMaterial, limb } from './foliage';
import { sunnyWindows } from './houseRooms';
import { buildKitchen } from './kitchen';
import { wallLamp } from './lamps';
import type { Rect } from './lawnMap';
import { drum, inMetres, slab } from './metric';
import { buildWindow, clearGlass, type WindowOptions } from './panes';
import { plants } from './plants';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

/**
 * Het huis naast de tuin: twee verdiepingen, een zolder onder een puntdak en een keukendeur op een kier. Alles wordt
 * getekend zoals je er recht voor staat: x loopt langs de gevel, y omhoog en z naar de tuin toe. Aan het eind draait het
 * geheel op zijn plek, en dan is x hier de z van de map.
 */

const { front, wall: WALL, minZ: LEFT, maxZ: RIGHT, depth: DEPTH, eaves: EAVES, ridge: RIDGE, door: DOOR } = house;
const MIDDLE = (LEFT + RIGHT) / 2;
const PITCH = Math.atan2(RIDGE - EAVES, (RIGHT - LEFT) / 2);
/** Hoe ver het dak over de gevel en over de zijmuren steekt. */
const OVER = { front: 0.4, side: 0.45 };
/** Lengte van het dakvlak, van de nok tot de goot. */
const SLOPE = ((RIGHT - LEFT) / 2 + OVER.side) / Math.cos(PITCH);
const GREEN = '#4f6f55';
const CREAM = '#ddd6c4';

const isRich = () => quality().detail > 0.5;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const cream = () => surface('geverfdHout', { tint: CREAM });
const green = () => surface('geverfdHout', { tint: GREEN });
const stone = () => surface('hardsteen', { tint: '#dfe0df' });
const zinc = () => surface('zink');
const iron = () => surface('gietijzer', { rough: 0.85 });

interface Opening {
  /** Midden en onderkant. */
  x: number;
  y: number;
  width: number;
  height: number;
  shutters?: boolean;
  look: Pick<WindowOptions, 'columns' | 'rows' | 'bars' | 'style' | 'seed' | 'curtains' | 'lit'>;
}

const WINDOWS: readonly Opening[] = [
  { x: -1, y: 1, width: 2.5, height: 1.5, look: { columns: 2, rows: 2, style: 'woonkamer', seed: 6, curtains: 0.28, lit: true } },
  { x: -3.1, y: 3.45, width: 1.2, height: 1.45, shutters: true, look: { columns: 2, bars: [1, 3], style: 'slaapkamer', seed: 12, curtains: 0.42 } },
  { x: 0.2, y: 3.45, width: 1.2, height: 1.45, shutters: true, look: { columns: 2, bars: [1, 3], style: 'slaapkamer', seed: 15, curtains: 0.24, lit: true } },
  { x: 3.5, y: 3.45, width: 1.2, height: 1.45, shutters: true, look: { columns: 2, bars: [1, 3], style: 'slaapkamer', seed: 19, curtains: 0.5 } },
  { x: 0.2, y: 6.2, width: 0.9, height: 1.1, look: { columns: 2, bars: [1, 2], style: 'slaapkamer', seed: 23, curtains: 0.2 } },
];

/** De stoep langs de gevel, in tegels van 30 cm. Bij de deur ligt een rij extra. In de maten van de map. */
const TILE = 0.3;
const { minZ: GARDEN_LEFT, maxZ: GARDEN_RIGHT } = layout.bounds;
export const PAVEMENT: readonly Rect[] = [
  { minX: front - TILE - 0.01, maxX: front, minZ: GARDEN_LEFT, maxZ: GARDEN_RIGHT },
  { minX: front - 2 * TILE - 0.01, maxX: front - TILE, minZ: DOOR.z - 0.9, maxZ: DOOR.z + 0.9 },
];

export function buildHouse(): THREE.Group {
  const root = new THREE.Group();
  const facade = new THREE.Group();
  facade.add(walls(), windows(), roof(), canopy(), doorway(), fittings(), pavement(), climbers());
  facade.position.x = front;
  facade.rotation.y = -Math.PI / 2;
  root.add(facade, buildKitchen());
  return root;
}

/** Een gat voor een raam, in een getekende muur. */
const gap = (from: number, to: number, bottom: number, top: number) => new THREE.Path([[from, bottom], [from, top], [to, top], [to, bottom]].map(([x, y]) => new THREE.Vector2(x, y)));
/** In de muren aan de zonkant zitten gaten, want daar schijnt de zon door de ramen de kamers in. */
const sunny = (axis: 'x' | 'z') => sunnyWindows.filter((window) => window.axis === axis);

/** Klimop links bij de poort en rechts van de deur. De lijst van steen houdt hem half tegen, daarboven groeit hij verder. */
function climbers(): THREE.Group {
  const root = new THREE.Group();
  const grown = [[-4.72, 0.27, 1.3, 2.52, 21, 0.9], [-4.85, 2.92, 1, 1.75, 34, 0.78], [4.66, 0.27, 1.15, 2.42, 26, 0.88]] as const;
  for (const [x, y, width, height, seed, coverage] of grown) {
    const green = ivy({ width, height, seed, coverage });
    green.position.set(x, y, 0.004);
    // Op deze gevel komt nooit zon.
    green.traverse((part) => { part.castShadow = false; });
    root.add(green);
  }
  return root;
}

function walls(): THREE.Group {
  const { root, add } = craft('muren van het huis');
  const stones = oldBrick();
  const [doorLeft, doorRight] = [DOOR.z - DOOR.width / 2, DOOR.z + DOOR.width / 2];
  const outline = new THREE.Shape();
  outline.moveTo(LEFT, 0).lineTo(doorLeft, 0).lineTo(doorLeft, DOOR.height).lineTo(doorRight, DOOR.height).lineTo(doorRight, 0);
  outline.lineTo(RIGHT, 0).lineTo(RIGHT, EAVES).lineTo(MIDDLE, RIDGE).lineTo(LEFT, EAVES).closePath();
  for (const { x, y, width, height } of WINDOWS) {
    outline.holes.push(gap(x - width / 2, x + width / 2, y, y + height));
    // Achter het glas is het dicht, anders valt daar licht naar binnen.
    add(new THREE.BoxGeometry(width, height, 0.03), plain('#14110f', 1), x, y + height / 2, -WALL + 0.02);
  }
  add(inMetres(new THREE.ExtrudeGeometry(outline, { depth: WALL, bevelEnabled: false })), stones, 0, 0, -WALL);
  const rear = new THREE.Shape([[LEFT, 0], [RIGHT, 0], [RIGHT, EAVES], [MIDDLE, RIDGE], [LEFT, EAVES]].map(([x, y]) => new THREE.Vector2(x, y)));
  rear.holes.push(...sunny('x').map(({ from, to, bottom, top }) => gap(from, to, bottom, top)));
  add(inMetres(new THREE.ExtrudeGeometry(rear, { depth: WALL, bevelEnabled: false })), stones, 0, 0, -DEPTH);
  add(inMetres(new THREE.BoxGeometry(WALL, EAVES, DEPTH - WALL)), stones, LEFT + WALL / 2, EAVES / 2, -WALL - (DEPTH - WALL) / 2);
  // De zijmuur aan de zonkant, getekend vanaf de gevel het huis in.
  const side = new THREE.Shape([[WALL, 0], [DEPTH, 0], [DEPTH, EAVES], [WALL, EAVES]].map(([x, y]) => new THREE.Vector2(x, y)));
  side.holes.push(...sunny('z').map(({ from, to, bottom, top }) => gap(from - front, to - front, bottom, top)));
  add(inMetres(new THREE.ExtrudeGeometry(side, { depth: WALL, bevelEnabled: false }).rotateY(Math.PI / 2)), stones, RIGHT - WALL, 0, 0);

  // Een plint van cement, onderbroken door de deur, met een schuine bovenrand waar de regen afloopt.
  const plinth = surface('beton', { tint: '#9a958c', grime: 0.9, patches: 0.2 });
  for (const [from, to] of [[LEFT - 0.045, doorLeft], [doorRight, RIGHT + 0.045]] as const) {
    const profile = new THREE.Shape([[0, 0], [0.048, 0], [0.046, 0.255], [0.02, 0.287], [0, 0.29]].map(([z, y]) => new THREE.Vector2(z, y)));
    // Getekend van opzij, dan langs de gevel gelegd.
    add(inMetres(new THREE.ExtrudeGeometry(profile, { depth: to - from, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(to, 0, 0)), plinth);
  }

  // Een lijst van hardsteen tussen de verdiepingen, in stukken van ruim een meter.
  const random = seededRandom(41);
  const pieces = 9;
  const each = (RIGHT - LEFT + 0.1) / pieces;
  for (let i = 0; i < pieces; i++) {
    const x = LEFT - 0.05 + (i + 0.5) * each;
    add(slab(each - 0.005, 0.085, 0.17, 'flat', 0.008), stone(), x, 2.885, -0.005 + (random() - 0.5) * 0.003).rotation.set(0.03, 0, (random() - 0.5) * 0.002);
    add(slab(each - 0.005, 0.05, 0.13, 'flat', 0.006), stone(), x, 2.815, -0.015);
  }

  // Muurankers houden de balken van de vloer vast.
  for (const x of [-4.4, -1.45, 1.85, 4.85]) add(anchor(), iron(), x, 3.12, 0.012);
  for (const [x, y] of [[-1.7, 6.05], [2.1, 6.05]] as const) add(anchor(), iron(), x, y, 0.012);
  return root;
}

/** Een smeedijzeren muuranker: een staaf met omgekrulde punten en een spie erdoor. */
function anchor(): THREE.BufferGeometry {
  const bar = limb([v(-0.028, 0.21, 0), v(-0.03, 0.235, 0), v(-0.012, 0.252, 0), v(0.004, 0.235, 0), v(0.003, 0.19, 0), v(0, 0.05, 0.004), v(0, -0.05, 0.004), v(-0.003, -0.19, 0), v(-0.004, -0.235, 0), v(0.012, -0.252, 0), v(0.03, -0.235, 0), v(0.028, -0.21, 0)], () => 0.0095, 7, iron());
  return mergeGeometries([bar.toNonIndexed(), slab(0.075, 0.018, 0.034, 'flat', 0.003).translate(0, 0, 0.006)]);
}

function windows(): THREE.Group {
  const root = new THREE.Group();
  const { root: trims, add } = craft('ramen van het huis');
  root.add(trims);
  const random = seededRandom(14);
  for (const { x, y, width, height, shutters, look } of WINDOWS) {
    const pane = buildWindow({ width, height, ...look, color: CREAM, sash: y < 2 ? GREEN : CREAM, sill: false });
    // De ramen liggen terug in de muur, zoals het hoort bij baksteen.
    pane.position.set(x, y + height / 2, -0.1);
    root.add(pane);
    const lintel = width + 0.2;
    add(soldierCourse(lintel, random), oldBrick(), x, y + height, 0);
    add(soldierJoints(lintel), plain('#8b877e', 1), x, y + height, 0);
    // Een dorpel van hardsteen. Op de onderste kun je staan, dus die heeft de maat uit de map.
    const low = y < 2;
    const sill = low ? craft('vensterbank') : null;
    const [wide, deep] = low ? [width + 0.2, 0.3] : [width + 0.14, 0.25];
    const slabOfStone = slab(wide, 0.062, deep, 'flat', 0.007);
    (sill?.add ?? add)(slabOfStone, stone(), x, y - 0.034, low ? 0.02 : -0.045).rotation.x = low ? 0.02 : 0.05;
    if (sill) {
      root.add(sill.root);
      for (const at of [-0.95, 0.95]) sill.add(slab(0.09, 0.13, 0.1, 'flat', 0.012), stone(), x + at, y - 0.125, 0.045);
    }
    if (shutters) for (const side of [-1, 1]) root.add(shutter(x + side * (width / 2 + 0.31), y, height, side, random));
  }
  return root;
}

/** Een luik van drie planken met klampen, aan twee duimen in de muur. Het staat open, plat tegen de gevel. */
function shutter(x: number, y: number, height: number, side: number, random: () => number): THREE.Group {
  const { root, add } = craft('luik');
  const nudge = (size: number) => (random() - 0.5) * size;
  const paint = green();
  const width = 0.52;
  for (let i = 0; i < 3; i++) {
    add(slab(width / 3 - 0.004, height - 0.02 + nudge(0.008), 0.024, 'long', 0.005), paint, (i - 1) * (width / 3), height / 2 + nudge(0.004), 0.03 + nudge(0.002));
  }
  for (const at of [0.16, 0.84]) {
    add(slab(width - 0.05, 0.1, 0.022, 'long', 0.005), paint, 0, height * at, 0.052);
    // Het geheng loopt door tot voorbij het luik, naar de duim naast het raam.
    add(slab(width * 0.72, 0.026, 0.005, 'flat', 0.0015), iron(), -side * width * 0.16, height * at + 0.002, 0.0655);
    add(drum(0.009, 0.009, 0.06, 10), iron(), -side * (width / 2 + 0.012), height * at, 0.058);
    for (const bolt of [-0.02, -0.16, 0.12]) add(new THREE.SphereGeometry(0.006, 8, 4), iron(), side * bolt, height * at + 0.002, 0.068);
  }
  const brace = Math.atan2(height * 0.68 - 0.1, width - 0.05);
  add(slab(Math.hypot(height * 0.68 - 0.1, width - 0.05) - 0.06, 0.085, 0.02, 'long', 0.005), paint, 0, height / 2, 0.051).rotation.z = side * brace;
  // Een haakje houdt het luik open als het waait.
  add(limb([v(0, -0.045, 0.004), v(0, -0.02, 0.045), v(0, 0.022, 0.062)], () => 0.005, 6, iron()), iron(), side * 0.1, 0, 0);
  root.position.set(x, y, 0);
  root.rotation.y = side * nudge(0.016);
  return root;
}

/** Een holle dakpan die een stukje over de buurman en over de rij eronder ligt. v loopt omhoog over het dak, het midden ligt op nul. */
function pantile(): THREE.BufferGeometry {
  const [wide, long, thick] = [0.245, 0.365, 0.013];
  const steps = isRich() ? 16 : 8;
  /** Doorsnede: links een brede holte, rechts een rol. */
  const wave = (t: number) => 0.034 * Math.sin(Math.max(0, (t - 0.42) / 0.58) * Math.PI) - 0.012 * Math.sin(Math.min(1, t / 0.42) * Math.PI) + 0.012 * (1 - t);
  const outline = [
    ...Array.from({ length: steps + 1 }, (_, i) => new THREE.Vector2((i / steps - 0.5) * wide, wave(i / steps) + thick)),
    ...Array.from({ length: steps + 1 }, (_, i) => new THREE.Vector2((0.5 - i / steps) * wide, wave(1 - i / steps))),
  ];
  const shape = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: long, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -long / 2);
  const { uv, position } = shape.attributes;
  // Eén pan uit het plaatje: daar is hij 22 cm breed en 33 cm hoog.
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, (0.52 + (position!.getX(i) / wide) * 0.92) * 0.22, 0.02 + ((long / 2 - position!.getZ(i)) / long) * 0.29);
  return shape;
}

/** Een rij pannen, elk met een eigen kleur en niet helemaal recht. `spots` zijn plekken op het dakvlak: opzij, omhoog. */
function pans(spots: readonly (readonly [across: number, up: number])[], random: () => number): THREE.BufferGeometry {
  const nudge = (size: number) => (random() - 0.5) * size;
  return mergeGeometries(spots.map(([across, up]) => {
    const light = 0.72 + 0.42 * random();
    const tone = new THREE.Color(light, light * (0.93 + 0.1 * random()), light * (0.9 + 0.1 * random()));
    // Elke pan leunt op de rij eronder, dus zijn voet ligt hoger dan zijn kop.
    return shaded(pantile().rotateX(0.042).rotateY(nudge(0.03)).rotateZ(nudge(0.02)).translate(across + nudge(0.006), nudge(0.004), -up + nudge(0.008)), () => tone);
  }));
}

function roof(): THREE.Group {
  const { root, add } = craft('dak van het huis');
  const random = seededRandom(52);
  const length = DEPTH + OVER.front * 2;
  const back = OVER.front - length / 2;
  const tiles = surface('dakpan');
  const loose = surface('dakpan', { vertexColors: true, relief: 0.12 });
  const [paint, metal] = [cream(), surface('zink', { side: THREE.DoubleSide })];
  const [cos, sin] = [Math.cos(PITCH), Math.sin(PITCH)];
  for (const side of [-1, 1]) {
    /** Legt een vorm op dit dakvlak. In die vorm loopt x langs de nok, -z omhoog en y van het dak af. `down` telt vanaf de nok. */
    const onRoof = (geometry: THREE.BufferGeometry, along: number, down: number, out: number): THREE.BufferGeometry => {
      const basis = new THREE.Matrix4().makeBasis(v(0, 0, -side), v(side * sin, cos, 0), v(side * cos, -sin, 0));
      return geometry.translate(0, out, down).applyMatrix4(basis).translate(MIDDLE, RIDGE, along);
    };
    // v loopt omhoog over het dak.
    add(onRoof(inMetres(new THREE.PlaneGeometry(length - 0.14, SLOPE)).rotateX(-Math.PI / 2), back - 0.05, SLOPE / 2, 0.075), tiles);
    // Onder het overstek zie je de planken en de koppen van de balken.
    add(onRoof(slab(length - 0.06, 0.03, SLOPE - 0.02, 'long'), back, SLOPE / 2, 0.03), paint);
    for (const down of [0.5, SLOPE * 0.36, SLOPE * 0.66, SLOPE * 0.92]) add(onRoof(slab(OVER.front - 0.05, 0.15, 0.09, 'long', 0.006), OVER.front / 2 - 0.02, down, -0.06), paint);
    // Een windveer langs de schuine rand, met een smalle lat erop.
    const verge = onRoof(slab(0.028, 0.215, SLOPE + 0.02, 'long', 0.005), OVER.front, SLOPE / 2, -0.02);
    add(verge, paint);
    add(onRoof(slab(0.022, 0.06, SLOPE + 0.03, 'long', 0.005), OVER.front + 0.022, SLOPE / 2, 0.06), paint);
    // Aan de rand liggen echte pannen. Daar zie je van onderen de trapjes die ze maken.
    const rows = Math.floor(SLOPE / 0.33);
    const spots = Array.from({ length: rows }, (_, i) => [side * 0, -(SLOPE - 0.13 - i * 0.33)] as const);
    add(onRoof(pans(spots, random), OVER.front - 0.075, 0, 0.066), loose);

    // Een halfronde goot van zink op beugels.
    const [edgeX, edgeY] = [MIDDLE + side * (SLOPE * cos + 0.05), RIDGE - SLOPE * sin + 0.005];
    const gutter = drum(0.068, 0.068, length, isRich() ? 18 : 8, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI);
    add(gutter, metal, edgeX, edgeY, back);
    add(new THREE.CircleGeometry(0.068, 18, Math.PI, Math.PI), metal, edgeX, edgeY, OVER.front);
    add(limb([v(edgeX + side * 0.068, edgeY, OVER.front), v(edgeX + side * 0.068, edgeY, OVER.front - length)], () => 0.009, 8, zinc()), zinc());
    for (let along = OVER.front - 0.25; along > OVER.front - length; along -= 0.7) add(new THREE.TorusGeometry(0.0715, 0.004, 5, 12, Math.PI).rotateZ(Math.PI), zinc(), edgeX, edgeY, along);
  }

  // Nokvorsten, elk een stukje over de vorige, met een piron op de kop.
  const caps = Math.round(length / 0.36);
  add(mergeGeometries(Array.from({ length: caps }, (_, i) => {
    const light = 0.62 + 0.3 * random();
    return shaded(drum(0.118, 0.132, 0.4, isRich() ? 16 : 8, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY((random() - 0.5) * 0.02).translate(MIDDLE, RIDGE + 0.05, OVER.front - 0.19 - i * (length / caps)), () => new THREE.Color(light, light * 0.95, light * 0.92));
  })), surface('dakpan', { vertexColors: true, relief: 0.12, side: THREE.DoubleSide }));
  add(lathe([[0.085, 0], [0.09, 0.02], [0.05, 0.05], [0.03, 0.1], [0.05, 0.16], [0.075, 0.21], [0.08, 0.26], [0.055, 0.31], [0.022, 0.35], [0.014, 0.42], [0, 0.47]], 20), zinc(), MIDDLE, RIDGE + 0.15, OVER.front - 0.1);

  add(slab(0.8, 2, 0.8, 'flat', 0.004), oldBrick(), MIDDLE + 1.7, RIDGE + 0.1, -3.2);
  add(slab(0.95, 0.1, 0.95, 'flat', 0.01), surface('beton', { tint: '#9a958c', grime: 0.9, patches: 0.2 }), MIDDLE + 1.7, RIDGE + 1.15, -3.2);
  for (const at of [-0.2, 0.2]) add(drum(0.1, 0.13, 0.4, 16), surface('terracotta'), MIDDLE + 1.7 + at, RIDGE + 1.4, -3.2);
  return root;
}

/** Het afdakje boven de deur: pannen op een houten bak, met twee gebogen schoren. */
function canopy(): THREE.Group {
  const { root, add } = craft('afdakje');
  const random = seededRandom(8);
  const paint = cream();
  const [tilt, wide] = [0.32, DOOR.width + 0.46];
  const deck = craft('afdakje');
  deck.add(slab(wide, 0.02, 0.7, 'long', 0.004), paint, 0, -0.03, -0.01);
  for (let i = 1; i < 5; i++) deck.add(slab(0.004, 0.006, 0.68, 'long', 0.001), plain('#6d675b', 1), (i / 5 - 0.5) * wide, -0.041, -0.01);
  for (const side of [-1, 1]) deck.add(slab(0.024, 0.115, 0.72, 'long', 0.004), paint, side * (wide / 2), -0.028, 0);
  deck.add(slab(wide + 0.03, 0.095, 0.022, 'long', 0.004), paint, 0, -0.034, 0.352);
  const columns = 7;
  const spots = Array.from({ length: columns * 2 }, (_, i) => [((i % columns) - (columns - 1) / 2) * 0.212, i < columns ? -0.2 : 0.11] as const);
  deck.add(pans(spots, random), surface('dakpan', { vertexColors: true, relief: 0.12 }), 0, 0.004, 0);
  // Lood dicht de naad met de muur af.
  deck.add(slab(wide + 0.02, 0.006, 0.14, 'flat', 0.002), plain('#777d82', 0.55, 0.5, { patches: 0.3 }), 0, 0.058, -0.32).rotation.x = -0.12;
  deck.root.position.set(DOOR.z, DOOR.height + 0.3, 0.33);
  deck.root.rotation.x = tilt;
  root.add(deck.root);
  add(slab(wide + 0.02, 0.1, 0.006, 'flat', 0.002), plain('#777d82', 0.55, 0.5, { patches: 0.3 }), DOOR.z, DOOR.height + 0.5, 0.005);

  for (const side of [-1, 1]) {
    const x = DOOR.z + side * (DOOR.width / 2 + 0.12);
    add(slab(0.055, 0.5, 0.045, 'long', 0.007), paint, x, 2.16, 0.022);
    add(slab(0.05, 0.05, 0.56, 'long', 0.006), paint, x, 2.305, 0.29).rotation.x = tilt;
    const curve = Array.from({ length: 9 }, (_, i) => {
      const angle = (i / 8) * (Math.PI / 2);
      return v(x, 1.985 + 0.25 * Math.sin(angle), 0.04 + 0.4 * (1 - Math.cos(angle)));
    });
    add(limb(curve, (_, angle) => 0.021 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)), 0.76), 8, paint), paint);
  }
  return root;
}

/** Het kozijn met zijn stenen neuten, de drempel, de mat en de boerendeur die op een kier staat. */
function doorway(): THREE.Group {
  const root = new THREE.Group();
  const { root: trims, add } = craft('kozijn van de deur');
  const paint = cream();
  const { post, width, height, z: x } = DOOR;
  for (const side of [-1, 1]) {
    const at = x + side * (width / 2 - post / 2);
    add(slab(post, height - 0.13, 0.17, 'long', 0.006), paint, at, 0.13 + (height - 0.13) / 2, -0.105);
    // De voet van een houten stijl rot weg, dus daar zit steen.
    add(slab(post + 0.006, 0.13, 0.176, 'flat', 0.006), stone(), at, 0.065, -0.105);
    add(slab(0.018, height - post, 0.03, 'long', 0.004), paint, at - side * (post / 2 + 0.006), (height - post) / 2, -0.185);
  }
  add(slab(width - 2 * post, post, 0.17, 'long', 0.006), paint, x, height - post / 2, -0.105);
  const random = seededRandom(33);
  add(soldierCourse(width + 0.2, random), oldBrick(), x, height, 0);
  add(soldierJoints(width + 0.2), plain('#8b877e', 1), x, height, 0);
  add(slab(width - 2 * post, 0.03, 0.24, 'flat', 0.006), stone(), x, -0.005, -0.12);
  root.add(trims, doormat(), doorOf());
  return root;
}

function doormat(): THREE.Group {
  const { root, add } = craft('deurmat');
  const { width, depth } = DOOR.mat;
  const mat = surface('wol', { tint: '#8a6538', relief: 1.5 });
  add(slab(width - 0.012, 0.012, depth - 0.012, 'flat', 0.005), mat, 0, 0.017, 0);
  // Een donkere rand met twee ingeverfde lijnen.
  const dye = surface('wol', { tint: '#40301f', relief: 1.5 });
  for (const inset of [0.035, 0.062]) {
    for (const side of [-1, 1]) {
      add(slab(width - 2 * inset, 0.003, 0.012, 'flat', 0.001), dye, 0, 0.0232, side * (depth / 2 - inset));
      add(slab(0.012, 0.003, depth - 2 * inset, 'flat', 0.001), dye, side * (width / 2 - inset), 0.0232, 0);
    }
  }
  for (const part of root.children) part.castShadow = false;
  root.position.set(DOOR.z, 0, depth / 2 + 0.05);
  root.rotation.y = 0.045;
  return root;
}

/** Een boerendeur: onder planken en boven ruitjes, in twee helften die los van elkaar open kunnen. Nu zitten ze aan elkaar vast. */
function doorOf(): THREE.Group {
  const leaf = craft('keukendeur');
  // Achter de deur is het licht, en dan oogt dezelfde verf veel feller dan op de luiken.
  const paint = surface('geverfdHout', { tint: '#36432f' });
  const { length: w } = doorLeaf;
  const top = DOOR.height - DOOR.post - 0.012;
  const [thick, stile, split] = [0.046, 0.105, 1.02];
  /** Een raamwerk van stijlen en dorpels, met de hoek op nul. */
  const frame = ({ add }: Craft, low: number, high: number, under: number, over: number) => {
    for (const x of [-stile / 2, -w + stile / 2]) add(slab(stile, high - low, thick, 'long', 0.005), paint, x, (low + high) / 2, 0);
    add(slab(w - 2 * stile, under, thick - 0.001, 'long', 0.005), paint, -w / 2, low + under / 2, 0);
    add(slab(w - 2 * stile, over, thick - 0.001, 'long', 0.005), paint, -w / 2, high - over / 2, 0);
  };
  frame(leaf, 0.018, split - 0.005, 0.17, 0.09);
  frame(leaf, split + 0.004, top, 0.1, 0.105);
  const { add } = leaf;
  const inner = w - 2 * stile;
  for (let i = 0; i < 5; i++) add(slab(inner / 5 - 0.003, split - 0.27, 0.022, 'long', 0.005), paint, -stile - ((i + 0.5) * inner) / 5, (0.188 + split - 0.095) / 2, 0);
  // Veer en groef: door de naden kijk je niet heen.
  add(slab(inner, split - 0.27, 0.006, 'long', 0.001), paint, -w / 2, (0.188 + split - 0.095) / 2, 0);
  // Een waterdorpel over de naad tussen de twee helften, en een onderaan. Aan de binnenkant ligt op de naad een smal richeltje.
  for (const y of [split - 0.012, 0.075]) add(slab(w - 0.012, 0.034, 0.036, 'long', 0.009), paint, -w / 2, y, thick / 2 + 0.013).rotation.x = 0.25;
  add(slab(w - 0.05, 0.022, 0.05, 'long', 0.006), paint, -w / 2, split - 0.008, -thick / 2 - 0.022);
  add(slab(w - 0.07, 0.03, 0.02, 'long', 0.006), paint, -w / 2, split - 0.032, -thick / 2 - 0.009);

  // Zes ruitjes, met glas waar je doorheen kijkt.
  const [low, high] = [split + 0.104, top - 0.105];
  for (let i = 1; i < 3; i++) add(slab(inner, 0.022, 0.03, 'long', 0.005), paint, -w / 2, THREE.MathUtils.lerp(low, high, i / 3), 0);
  add(slab(0.022, high - low, 0.0302, 'long', 0.005), paint, -w / 2, (low + high) / 2, 0);
  const pane = add(new THREE.PlaneGeometry(inner, high - low), clearGlass({ dirt: 0.25 }), -w / 2, (low + high) / 2, 0);
  pane.castShadow = pane.receiveShadow = false;

  const [brass, black] = [plain('#8f7748', 0.4, 0.85, { patches: 0.25 }), iron()];
  for (const face of [-1, 1]) {
    // Een kruk op een schild, met een sleutelgat.
    const at = -w + 0.055;
    const out = (z: number) => face * (thick / 2 + z);
    add(slab(0.036, 0.19, 0.005, 'flat', 0.002), brass, at, 0.9, out(0.0025));
    add(limb([v(at, 0.945, out(0)), v(at, 0.945, out(0.042)), v(at + 0.012, 0.945, out(0.05)), v(at + 0.055, 0.943, out(0.05)), v(at + 0.11, 0.938, out(0.046))], (i) => (i < 2 ? 0.0085 : 0.0078), 12, brass), brass);
    add(new THREE.CircleGeometry(0.005, 12).rotateY(face > 0 ? 0 : Math.PI), plain('#0d0b09', 1), at, 0.855, out(0.0056)).castShadow = false;
    add(slab(0.017, 0.13, 0.012, 'flat', 0.003), black, at + 0.002, split + 0.01, out(0.006));
  }
  for (const y of [0.24, split - 0.14, split + 0.16, top - 0.16]) {
    for (const face of [-1, 1]) {
      add(slab(0.33, 0.036, 0.005, 'flat', 0.0015), black, -0.16, y, face * (thick / 2 + 0.0025));
      for (const x of [-0.05, -0.17, -0.29]) add(new THREE.SphereGeometry(0.0065, 8, 4), black, x, y, face * (thick / 2 + 0.005));
    }
    add(drum(0.0105, 0.0105, 0.06, 10), black, 0.004, y, thick / 2 + 0.004);
  }
  leaf.root.position.set(doorLeaf.z, 0, front - doorLeaf.x);
  leaf.root.rotation.y = -DOOR.angle;
  return leaf.root;
}

/** Wat er verder aan de gevel hangt: een lamp, een huisnummer, een regenpijp en een kraan met de tuinslang. */
function fittings(): THREE.Group {
  const root = new THREE.Group();
  const lamp = wallLamp();
  lamp.name = 'lamp bij de deur';
  lamp.position.set(DOOR.z - DOOR.width / 2 - 0.35, 1.64, 0);
  root.add(lamp);

  const { root: trims, add } = craft('huisnummer');
  root.add(trims);
  const [x, y] = [DOOR.z + DOOR.width / 2 + 0.24, 1.72];
  add(slab(0.13, 0.13, 0.006, 'flat', 0.003), plain('#1e3a63', 0.16, 0, { patches: 0.1 }), x, y, 0.006);
  const enamel = plain('#efe9da', 0.18);
  const seven = new THREE.Shape([[-0.032, 0.042], [0.032, 0.042], [0.032, 0.031], [-0.002, -0.042], [-0.015, -0.042], [0.018, 0.029], [-0.032, 0.029]].map(([a, b]) => new THREE.Vector2(a, b)));
  add(new THREE.ShapeGeometry(seven), enamel, x, y, 0.0096);
  for (const side of [-1, 1]) {
    add(slab(0.118, 0.003, 0.0008, 'flat', 0), enamel, x, y + side * 0.057, 0.0095);
    add(slab(0.003, 0.118, 0.0008, 'flat', 0), enamel, x + side * 0.057, y, 0.0095);
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) add(screwHead(0.0035, a + b), plain('#8d8378', 0.42, 0.75, { vertexColors: true }), x + a * 0.05, y + b * 0.05, 0.0092);

  const pipe = craft('regenpijp');
  const metal = zinc();
  const [at, gutterX, gutterY] = [RIGHT - 0.35, MIDDLE + SLOPE * Math.cos(PITCH) + 0.05, RIDGE - SLOPE * Math.sin(PITCH)];
  pipe.add(limb([v(at, 0.02, 0.07), v(at, 0.5, 0.062), v(at, 2.6, 0.062), v(at, 4.5, 0.062), v(at + 0.06, 4.62, 0.09), v(gutterX - 0.06, gutterY - 0.2, OVER.front - 0.17), v(gutterX, gutterY - 0.12, OVER.front - 0.14), v(gutterX, gutterY - 0.03, OVER.front - 0.14)], () => 0.04, isRich() ? 20 : 10, metal), metal);
  // Bij de lijst tussen de verdiepingen loopt hij er net voorlangs, en onderaan zit een stuk van gietijzer.
  pipe.add(drum(0.048, 0.05, 0.75, 20), iron(), at, 0.375, 0.062);
  for (const y0 of [0.76, 1.9, 3.2, 4.4]) pipe.add(drum(0.0455, 0.0455, 0.028, 20), metal, at, y0, 0.062);
  root.add(pipe.root);

  const tap = craft('buitenkraan');
  const brass = plain('#9c8352', 0.36, 0.9, { patches: 0.25 });
  const tapX = 1.42;
  tap.add(limb([v(tapX, 0.56, 0), v(tapX, 0.56, 0.05), v(tapX, 0.553, 0.075), v(tapX, 0.52, 0.082), v(tapX, 0.49, 0.082)], (i) => (i > 2 ? 0.0105 : 0.0125), 12, brass), brass);
  tap.add(drum(0.006, 0.0075, 0.045, 10), brass, tapX, 0.59, 0.045);
  tap.add(slab(0.062, 0.008, 0.012, 'flat', 0.003), plain('#8d2f28', 0.4), tapX, 0.614, 0.045).rotation.y = 0.5;
  tap.add(drum(0.021, 0.021, 0.006, 16).rotateX(Math.PI / 2), brass, tapX, 0.56, 0.003);
  // De slang hangt in lussen over een haak en komt weer bij de kraan uit.
  const rubber = plain('#4d6b3c', 0.5, 0, { patches: 0.15 });
  const [coilX, coilY] = [tapX + 0.03, 0.93];
  const turns = isRich() ? 260 : 110;
  const hose = Array.from({ length: turns }, (_, i) => {
    const t = i / (turns - 1);
    const angle = t * Math.PI * 2 * 7 + Math.PI / 2;
    const r = 0.135 + 0.014 * Math.sin(t * 23) + 0.008 * Math.sin(t * 61);
    return v(coilX + Math.cos(angle) * r * 0.92, coilY + Math.sin(angle) * r * 1.15 - 0.03, 0.022 + 0.05 * Math.abs(((t * 2.6) % 1) - 0.5) * 2 + 0.004 * Math.sin(t * 90));
  });
  const last = hose.at(-1)!;
  const tail = [last, v(last.x - 0.035, last.y - 0.14, 0.07), v(tapX - 0.115, 0.56, 0.075), v(tapX - 0.085, 0.42, 0.08), v(tapX - 0.025, 0.385, 0.082), v(tapX, 0.43, 0.082), v(tapX, 0.485, 0.082)];
  hose.push(...new THREE.CatmullRomCurve3(tail).getPoints(isRich() ? 36 : 14).slice(1));
  tap.add(limb(hose, () => 0.0085, isRich() ? 8 : 5, rubber), rubber);
  tap.add(slab(0.11, 0.016, 0.075, 'flat', 0.005), iron(), coilX, coilY + 0.105, 0.037);
  tap.add(slab(0.11, 0.045, 0.006, 'flat', 0.002), iron(), coilX, coilY + 0.118, 0.077);
  root.add(tap.root);

  // Een roostertje houdt de vloer binnen droog.
  const grille = craft('rooster');
  for (const gx of [-3.6, 0.55]) {
    grille.add(slab(0.21, 0.1, 0.012, 'flat', 0.003), iron(), gx, 0.17, 0.05);
    for (let i = 0; i < 9; i++) grille.add(slab(0.009, 0.066, 0.002, 'flat', 0), plain('#080706', 1), gx - 0.08 + i * 0.02, 0.17, 0.0565).castShadow = false;
  }
  root.add(grille.root);
  return root;
}

/** De stoep langs de gevel: betontegels die elk een beetje verzakt zijn, met onkruid in de naden. */
function pavement(): THREE.Group {
  const root = new THREE.Group();
  const { root: ground, add } = craft('stoep');
  root.add(ground);
  const random = seededRandom(66);
  const nudge = (size: number) => (random() - 0.5) * size;
  const tiles: THREE.BufferGeometry[] = [];
  const weeds: { at: THREE.Vector3; size: number }[] = [];
  PAVEMENT.forEach(({ minX, maxX, minZ, maxZ }, row) => {
    add(new THREE.PlaneGeometry(maxZ - minZ, maxX - minX).rotateX(-Math.PI / 2), earthMaterial(), (minZ + maxZ) / 2, 0.0035, front - (minX + maxX) / 2);
    const count = Math.round((maxZ - minZ) / TILE);
    const each = (maxZ - minZ) / count;
    for (let i = 0; i < count; i++) {
      const [light, warm] = [0.74 + 0.3 * random(), nudge(0.06)];
      const tone = new THREE.Color(light * (1 + warm), light, light * (1 - warm));
      const [x, z] = [minZ + (i + 0.5) * each, front - (minX + maxX) / 2];
      tiles.push(shaded(slab(each - 0.007, 0.045, TILE - 0.007, 'flat', 0.005).rotateX(nudge(0.016)).rotateZ(nudge(0.016)).rotateY(nudge(0.012)).translate(x, -0.013 + nudge(0.004), z), () => tone));
      // Voor de deur wordt te veel gelopen.
      if (Math.abs(x - DOOR.z) < 0.75) continue;
      if (random() < 0.42) weeds.push({ at: v(x + each / 2, 0.004, z + nudge(TILE * 0.9)), size: 0.3 + 0.3 * random() });
      if (row === 0 && random() < 0.35) weeds.push({ at: v(x + nudge(each), 0.004, z - TILE / 2 + 0.045), size: 0.35 + 0.4 * random() });
    }
  });
  add(mergeGeometries(tiles), surface('beton', { vertexColors: true, patches: 0.2 }));
  for (const part of ground.children) part.castShadow = false;
  root.add(plants('grasrand', weeds));
  return root;
}
