import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { yardLayout } from '../../maps/yardLayout';
import { bake } from '../bake';
import { pendantLamp } from '../lamps';
import type { Rect } from '../lawnMap';
import { drum, inMetres, slab } from '../metric';
import { buildWindow, clearGlass, windowFrame } from '../panes';
import type { Daylight, Indoors } from '../rooms';
import { plain, surface } from '../surface';
import { CREAM, GREEN, around, between, bluestone, block, cladding, concrete, creeper, darkWood, flat, group, heads, iron, isRich, nailHead, oldWood, paint, put, randomFrom, redBrick, timber, toned, wood, moss, zinc, type Cladding, type Hole } from './kit';
import { broom, clayPot, coil, hammer, handsaw, hook, jar, paintTin, rake, spade, trowel } from './tools';

const { start, smallShed, outbuilding, carport, bounds } = yardLayout;
const TURN = Math.PI / 2;

type Side = 'zuid' | 'oost' | 'noord' | 'west';
/**
 * Een kant van een gebouw als plat vlak: x loopt naar rechts als je ervoor staat, y omhoog en z naar je toe. Met `inward`
 * sta je binnen en kijk je naar de binnenkant van die muur.
 */
function side(parent: THREE.Object3D, name: string, { minX, maxX, minZ, maxZ }: Rect, which: Side, inward = false): THREE.Group {
  const outside = { zuid: [minX, maxZ, 0], oost: [maxX, maxZ, TURN], noord: [maxX, minZ, Math.PI], west: [minX, minZ, -TURN] } as const;
  const inside = { zuid: [maxX, maxZ, Math.PI], oost: [maxX, minZ, -TURN], noord: [minX, minZ, 0], west: [minX, maxZ, TURN] } as const;
  const [x, z, turn] = (inward ? inside : outside)[which];
  return group(parent, name, x, 0, z, turn);
}

/** Schuine en rechte balken van een rand om een plat dak: boeiboord, zinken druiprand en dakleer. */
function flatRoof(parent: THREE.Object3D, r: Rect, y: number, trim: THREE.Material, tall = 0.17): void {
  const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
  const [x, z] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2];
  put(parent, slab(w - 0.04, tall, d - 0.04, 'flat', 0.002), plain('#3b3d3e', 0.95, 0, { patches: 0.35 }), x, y + tall / 2 + 0.012, z);
  for (const end of [-1, 1]) {
    // De kleur telt alleen voor gebeitst hout; een geverfde rand heeft zijn kleur al.
    put(parent, toned(timber(w, tall, 0.026, 'long', 0.004), 0.45), trim, x, y + tall / 2, z + end * (d / 2 - 0.013));
    put(parent, toned(timber(0.026, tall, d - 0.05, 'long', 0.004), 0.45), trim, x + end * (w / 2 - 0.013), y + tall / 2, z);
    // Het zink is over de rand gevouwen en steekt een vinger breed uit.
    put(parent, slab(w + 0.03, 0.035, 0.05, 'flat', 0.004), zinc(), x, y + tall + 0.012, z + end * (d / 2 - 0.012));
    put(parent, slab(0.05, 0.035, d + 0.03, 'flat', 0.004), zinc(), x + end * (w / 2 - 0.012), y + tall + 0.012, z);
  }
}

/** Een regenpijp tegen de muur (z = 0): van de goot op hoogte `top` naar de grond, met beugels. */
export function downpipe(parent: THREE.Object3D, x: number, top: number, bottom: number, out: number, r = 0.034): void {
  const pipe = zinc();
  const z = r + 0.012;
  const bend = Math.min(0.3, top - 2.08);
  put(parent, drum(r, r, top - bend - bottom, 16), pipe, x, (top - bend + bottom) / 2, z);
  const run = Math.hypot(out - z, bend);
  put(parent, drum(r, r, run + 0.03, 16).rotateX(Math.atan2(out - z, bend)), pipe, x, top - bend / 2, (z + out) / 2);
  for (const y of [bottom + 0.06, top - bend]) put(parent, drum(r + 0.005, r + 0.005, 0.045, 16), pipe, x, y, z);
  for (let y = bottom + 0.45; y < top - bend - 0.1; y += 0.85) {
    put(parent, drum(r + 0.004, r + 0.004, 0.022, 16), iron(), x, y, z);
    put(parent, slab(0.02, 0.022, z, 'flat', 0.002), iron(), x, y, z / 2);
  }
}

/** Een halfronde goot langs x, met beugels eronder. Het midden van de bovenkant ligt op de plek zelf. */
export function gutter(parent: THREE.Object3D, long: number, x: number, y: number, z: number, r = 0.062): void {
  const half = drum(r, r, long, 14, true, Math.PI / 2, Math.PI).rotateZ(TURN).rotateX(-TURN);
  put(parent, half, surface('zink', { side: THREE.DoubleSide }), x, y, z);
  // De omgekrulde voorrand.
  put(parent, drum(0.009, 0.009, long, 8).rotateZ(TURN), zinc(), x, y + 0.003, z + r);
  for (let i = 0, n = Math.max(2, Math.round(long / 0.7)); i <= n; i++) {
    const arm = drum(r + 0.004, r + 0.004, 0.018, 12, true, Math.PI / 2, Math.PI).rotateZ(TURN).rotateX(-TURN);
    flat(put(parent, arm, surface('zink', { side: THREE.DoubleSide }), x + (i / n - 0.5) * (long - 0.1), y - 0.002, z));
  }
  for (const end of [-1, 1]) put(parent, new THREE.CircleGeometry(r, 14, Math.PI, Math.PI).rotateY(TURN), surface('zink', { side: THREE.DoubleSide }), x + (end * long) / 2, y, z);
}

/** Een deur van staande delen met klampen en een schoor. Kijkt naar +z; de scharnieren zitten links of rechts. */
function ledgedDoor(parent: THREE.Object3D, w: number, h: number, color: string, hinge: -1 | 1, seed: number): void {
  const random = randomFrom(seed);
  const skin = paint(color);
  const count = Math.round(w / 0.112);
  for (let i = 0; i < count; i++) {
    put(parent, timber(w / count - 0.003, h, 0.024, 'up', 0.005), skin, (i + 0.5) * (w / count) - w / 2, h / 2, between(random, -0.0012, 0.0012));
  }
  const ledge = (y: number) => put(parent, timber(w - 0.05, 0.115, 0.024, 'long', 0.006), skin, 0, y, -0.024);
  const [low, middle, high] = [0.24, h * 0.52, h - 0.24];
  [low, middle, high].forEach(ledge);
  for (const [from, to] of [[low, middle], [middle, high]] as const) {
    // De schoor drukt de deur omhoog vanaf het scharnier.
    const [rise, run] = [to - from - 0.115, w - 0.16];
    put(parent, timber(Math.hypot(rise, run) - 0.03, 0.09, 0.022, 'long', 0.005), skin, 0, (from + to) / 2, -0.0235).rotation.z = -hinge * Math.atan2(rise, run);
  }
  // Gehengen: smeedijzeren stroken met een punt, op elke klamp vastgeschroefd.
  for (const y of [low, high]) {
    const strap = new THREE.Shape([[0, -0.021], [0.36, -0.015], [0.41, -0.024], [0.445, 0], [0.41, 0.024], [0.36, 0.015], [0, 0.021]].map(([x, up]) => new THREE.Vector2(x! * (w / 0.74), up!)));
    const shape = new THREE.ExtrudeGeometry(strap, { depth: 0.005, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 });
    if (hinge > 0) shape.rotateY(Math.PI).translate(0, 0, 0.005);
    put(parent, shape, iron(), (hinge * w) / 2, y, 0.013);
    put(parent, drum(0.011, 0.011, 0.075, 10), iron(), (hinge * w) / 2, y, 0.014);
    put(parent, heads([0.05, 0.16, 0.27].map((off) => [-hinge * (off - w / 2), y, 0.0215] as const), 0.006), plain('#4a4c4d', 0.45, 0.8));
  }
}

/** Een ijzeren greep met een klink, en aan de binnenkant een schuif. */
function latch(parent: THREE.Object3D, x: number, y: number): void {
  put(parent, slab(0.034, 0.17, 0.004, 'flat', 0.001), iron(), x, y, 0.014);
  const grip = new THREE.TorusGeometry(0.046, 0.0065, 8, 14, Math.PI).rotateZ(-TURN);
  put(parent, grip, iron(), x, y, 0.015).scale.set(0.72, 1, 1);
  put(parent, slab(0.09, 0.016, 0.006, 'flat', 0.002), iron(), x + 0.012, y + 0.105, 0.017);
  put(parent, slab(0.22, 0.03, 0.012, 'flat', 0.003), iron(), x, y, -0.04);
}

/** Een raam dat je van twee kanten ziet: een kozijn, een betimmering door de dikte van de muur, en glas waar je doorheen kijkt. */
function openWindow(outside: THREE.Object3D, x: number, y: number, w: number, h: number, thick: number, bars: readonly [number, number], color: string): void {
  const frame = windowFrame({ width: w + 0.06, height: h + 0.06, bars, color, sill: false, proud: 0.05 });
  frame.position.set(x, y, 0.004);
  outside.add(frame);
  put(outside, slab(w + 0.18, 0.03, 0.09, 'long', 0.006), paint(color), x, y - h / 2 - 0.045, 0.045).rotation.x = 0.08;
  const lining = paint(color);
  for (const end of [-1, 1]) {
    put(outside, timber(0.02, h, thick, 'flat', 0.002), lining, x + end * (w / 2 + 0.01), y, -thick / 2);
    put(outside, timber(w + 0.04, 0.02, thick, 'long', 0.002), lining, x, y + end * (h / 2 + 0.01), -thick / 2);
  }
  // Zonder schaduw, anders komt er geen zon naar binnen.
  const glass = flat(put(outside, new THREE.PlaneGeometry(w - 0.06, h - 0.06), clearGlass({ dirt: 0.55 }), x, y, 0.012));
  glass.name = 'ruit';
  glass.receiveShadow = false;
}

export interface Door { hinge: THREE.Group; side: number }

/** De ramen van de lange schuur, per kant: midden langs de muur, hoogte, breed en hoog. */
const SHED_WINDOWS: Record<Side, readonly (readonly [at: number, y: number, w: number, h: number])[]> = {
  zuid: [[3.9 - start.minX, 1.5, 0.7, 0.62], [7.2 - start.minX, 1.5, 0.7, 0.62]], west: [[2.2, 1.5, 0.96, 0.66]], oost: [], noord: [],
};

/** Vanaf de buitenkant tot aan de planken binnen. */
const SHELL = 0.08;
/**
 * Het licht binnen in de lange schuur: door de ramen, van het peertje en door de deur. Het wordt maar één keer uitgerekend,
 * dus de deur telt altijd half mee, open of dicht.
 */
export const SHED_LIGHT: Indoors = {
  rooms: [{ min: [start.minX + SHELL, 0, start.minZ + SHELL], max: [start.maxX - SHELL, start.height, start.maxZ - SHELL], wall: SHELL * 0.95, walls: '#86735c', floor: '#80694d' }],
  daylight: [
    ...SHED_WINDOWS.zuid.map(([x, y, w, h]): Daylight => ({ axis: 'z', at: start.maxZ - SHELL, from: start.minX + x - w / 2, to: start.minX + x + w / 2, bottom: y - h / 2, top: y + h / 2, sunny: start.wall })),
    ...SHED_WINDOWS.west.map(([z, y, w, h]): Daylight => ({ axis: 'x', at: start.minX + SHELL, from: start.minZ + z - w / 2, to: start.minZ + z + w / 2, bottom: y - h / 2, top: y + h / 2 })),
    { axis: 'z', at: start.maxZ - SHELL, from: start.door.x - start.door.width / 2, to: start.door.x + start.door.width / 2, bottom: 0, top: start.door.height, strength: 0.5, shine: 0 },
  ],
  lamps: [{ at: [5.7, 1.95, -2.5], color: '#ffbe78', strength: 0.25 }],
  solids: [],
};

/** De lange zwarte schuur waar elke ronde begint. Van binnen net zo af als van buiten. Geeft de twee deuren terug. */
export function startShed(root: THREE.Object3D): Door[] {
  const shed = group(root, 'lange schuur');
  const { door, wall, height } = start;
  const [w, d] = [start.maxX - start.minX, start.maxZ - start.minZ];
  const inner: Rect = { minX: start.minX + wall, maxX: start.maxX - wall, minZ: start.minZ + wall, maxZ: start.maxZ - wall };
  const black = darkWood();
  const trim = paint(CREAM);

  const opening: Hole = { left: door.x - door.width / 2 - start.minX, right: door.x + door.width / 2 - start.minX, low: 0, high: door.height };

  for (const [i, which] of (['zuid', 'west', 'noord', 'oost'] as const).entries()) {
    const long = which === 'zuid' || which === 'noord' ? w : d;
    const holes: Hole[] = [...SHED_WINDOWS[which].map(([x, y, wide, tall]) => ({ left: x - wide / 2, right: x + wide / 2, low: y - tall / 2, high: y + tall / 2 })), ...(which === 'zuid' ? [opening] : [])];
    const out = side(shed, 'lange schuur', start, which);
    // Zwart gebeitste rabatdelen op een gemetselde voet.
    const boards = cladding({ width: long, height: height - 0.09, way: 'along', each: 0.165, thick: 0.02, lap: 0.02, holes: holes.map((hole) => ({ ...hole, low: hole.low - 0.09, high: hole.high - 0.09 })), seed: 40 + i, tones: [0.34, 0.56], damp: 0.25, longest: 3.2 });
    put(out, boards, black, 0, 0.09, -0.016);
    for (const { left, right, low, high } of around(long, 0.1, holes)) put(out, toned(block(left, right, low, high, -0.05, 0.004), 0.7), redBrick());
    for (const { left, right, low, high } of around(long, height, holes)) put(out, new THREE.BoxGeometry(right - left, high - low, 0.03).translate((left + right) / 2, (low + high) / 2, -0.035), plain('#1c1a18', 1));
    for (const [x, y, wide, tall] of SHED_WINDOWS[which]) openWindow(out, x, y, wide, tall, wall, which === 'west' ? [3, 2] : [2, 2], CREAM);
    if (isRich()) {
      const rows = Math.round((height - 0.09) / 0.165);
      const spots = Array.from({ length: rows }, (_, row) => Array.from({ length: Math.round(long / 0.6) + 1 }, (__, k) => [0.06 + (k * (long - 0.12)) / Math.round(long / 0.6), 0.13 + (row * (height - 0.09)) / rows, 0.0215] as const)).flat()
        .filter(([x, y]) => !holes.some((hole) => x > hole.left - 0.03 && x < hole.right + 0.03 && y > hole.low - 0.03 && y < hole.high + 0.03));
      flat(put(out, heads(spots), nailHead()));
    }
    // Een lat op elke hoek.
    for (const end of [0, 1]) put(out, timber(0.09, height - 0.05, 0.022, 'up', 0.004), trim, end ? long - 0.033 : 0.033, (height + 0.05) / 2, 0.03);

    interior(side(shed, 'lange schuur', inner, which, true), which === 'zuid' || which === 'noord' ? inner.maxX - inner.minX : inner.maxZ - inner.minZ, holes.map((hole) => ({ ...hole, left: long - wall - hole.right, right: long - wall - hole.left })), 60 + i);
  }

  // --- Vloer van oude delen, met kieren ---
  const floor = cladding({ width: inner.maxZ - inner.minZ + 0.3, height: w - 0.1, way: 'up', each: 0.15, thick: 0.02, gap: 0.005, seed: 71, tones: [0.5, 0.86], damp: 0, longest: 2.8 });
  put(shed, floor.rotateX(-TURN).rotateY(TURN), wood(), start.minX + 0.05 + (w - 0.1), -0.003, inner.maxZ + 0.17).castShadow = false;
  flat(put(shed, new THREE.PlaneGeometry(w - 0.1, d - 0.1).rotateX(-TURN), plain('#14110f', 1), start.minX + w / 2, 0.004, start.minZ + d / 2));
  put(shed, slab(door.width + 0.02, 0.026, 0.24, 'long', 0.005), bluestone(), door.x, 0.008, start.maxZ - 0.06);

  // --- Balken en dakbeschot ---
  const roof: Rect = { minX: start.minX - start.eaves, maxX: bounds.maxX - 0.02, minZ: start.minZ - start.eaves, maxZ: start.maxZ + start.eaves };
  const deck = cladding({ width: roof.maxX - roof.minX - 0.04, height: roof.maxZ - roof.minZ - 0.04, way: 'along', each: 0.14, thick: 0.018, seed: 72, tones: [0.5, 0.75], damp: 0, longest: 3.4 });
  put(shed, deck.rotateX(TURN), oldWood(), roof.minX + 0.02, height + 0.018, roof.minZ + 0.02);
  for (let i = 0; i < 9; i++) {
    const x = start.minX + 0.12 + (i * (w - 0.24)) / 8;
    put(shed, toned(timber(0.062, 0.14, d - 0.12, 'long', 0.005), 0.55 + (i % 3) * 0.05), wood(), x, height - 0.07, start.minZ + d / 2);
  }
  flatRoof(shed, roof, height + 0.02, trim);
  const eaves = side(shed, 'lange schuur', { ...roof, minX: roof.minX }, 'west');
  gutter(eaves, roof.maxZ - roof.minZ - 0.04, (roof.maxZ - roof.minZ) / 2, height + 0.09, 0.07);
  downpipe(side(shed, 'lange schuur', start, 'west'), 0.14, height + 0.06, 0.05, start.eaves + 0.07);

  // --- Kozijn om de deuren ---
  const front = side(shed, 'lange schuur', start, 'zuid');
  for (const x of [opening.left - 0.05, opening.right + 0.05]) put(front, timber(0.1, door.height + 0.05, 0.05, 'up', 0.006), trim, x, (door.height + 0.05) / 2, 0.032);
  put(front, timber(door.width + 0.26, 0.11, 0.055, 'long', 0.006), trim, door.x - start.minX, door.height + 0.07, 0.035);
  put(front, timber(door.width + 0.34, 0.024, 0.085, 'long', 0.006), trim, door.x - start.minX, door.height + 0.137, 0.045);
  // Een hoefijzer boven de deur brengt geluk.
  const shoe = new THREE.TorusGeometry(0.052, 0.011, 6, 20, Math.PI * 1.45).rotateZ(-Math.PI * 0.225 + Math.PI).scale(0.95, 1.15, 0.45);
  put(front, shoe, iron(), door.x - start.minX, door.height + 0.265, 0.035);
  // Aan de muur bij de deur en langs het gazon hangt wat je elke dag gebruikt.
  spade(front, 1.12, 0.36).position.z = 0.022;
  hook(front, 1.12, 1.4, 0.055);
  const west = side(shed, 'lange schuur', start, 'west');
  rake(west, 1.24, 0.34).position.z = 0.022;
  broom(west, 0.86, 0.3).position.z = 0.022;
  for (const x of [1.24, 0.86]) hook(west, x, 1.72, 0.06);
  coil(west, 3.35, 1.62, 0.17, 0.011, surface('touw'), 6).position.z = 0.02;

  flat(furnish(group(shed, 'lange schuur'), inner));

  // --- Twee deuren die naar buiten openslaan ---
  return [-1, 1].map((hand) => {
    const hinge = new THREE.Group();
    hinge.position.set(hand < 0 ? door.x - door.width / 2 : door.x + door.width / 2, 0, start.maxZ - 0.04);
    const leaf = new THREE.Group();
    const wide = door.width / 2 - 0.006;
    leaf.position.set((-hand * wide) / 2, 0.03, 0);
    ledgedDoor(leaf, wide, door.height - 0.045, GREEN, hand as -1 | 1, 80 + hand);
    // De lat die over de kier valt, met daarop de klink.
    if (hand > 0) {
      put(leaf, timber(0.045, door.height - 0.05, 0.016, 'up', 0.005), paint(GREEN), -wide / 2 + 0.006, (door.height - 0.045) / 2, 0.02);
      latch(leaf, -wide / 2 + 0.075, 0.95);
    }
    hinge.add(leaf);
    const whole = bake(new THREE.Group().add(leaf));
    whole.traverse((part) => { part.castShadow = part.receiveShadow = true; });
    hinge.remove(leaf);
    hinge.add(whole);
    root.add(hinge);
    return { hinge, side: hand };
  });
}

/** Zo diep liggen de planken achter de stijlen van de binnenmuur. */
const RECESS = 0.13;
/** Zoveel blijven die planken rond een raam achter de betimmering. Liggen ze gelijk, dan flikkert de rand. */
const BEHIND = 0.003;

/** Eén binnenmuur: planken, stijlen ervoor en een regel halverwege. */
function interior(parent: THREE.Group, long: number, holes: readonly Hole[], seed: number): void {
  const random = randomFrom(seed);
  const tall = start.height;
  const lining = cladding({ width: long + 0.24, height: tall, way: 'along', each: 0.17, thick: 0.018, gap: 0.004, holes: holes.map(({ left, right, low, high }) => ({ left: left + 0.12 - BEHIND, right: right + 0.12 + BEHIND, low: low - BEHIND, high: high + BEHIND })), seed, tones: [0.55, 0.88], damp: 0.35, longest: 3 } satisfies Cladding);
  put(parent, lining, oldWood(), -0.12, 0, -RECESS - 0.018).castShadow = false;
  const frame = wood();
  const beam = (w: number, h: number, x: number, y: number, tone: number, grain: 'long' | 'up') => put(parent, toned(timber(w, h, RECESS - 0.012, grain, 0.004), tone), frame, x, y, -RECESS / 2 - 0.004);
  const count = Math.round(long / 0.62);
  for (let i = 0; i <= count; i++) {
    const x = 0.03 + (i * (long - 0.06)) / count;
    const inHole = holes.find((hole) => x > hole.left - 0.05 && x < hole.right + 0.05);
    const tone = between(random, 0.6, 0.85);
    if (!inHole) beam(0.05, tall - 0.02, x, tall / 2, tone, 'up');
    else {
      if (inHole.low > 0.2) beam(0.05, inHole.low - 0.03, x, (inHole.low - 0.03) / 2, tone, 'up');
      beam(0.05, tall - inHole.high - 0.03, x, (tall + inHole.high + 0.03) / 2, tone, 'up');
    }
  }
  for (const { left, right, low, high } of holes) {
    for (const x of [left - 0.045, right + 0.045]) beam(0.05, tall - 0.02, x, tall / 2, 0.72, 'up');
    beam(right - left + 0.06, 0.05, (left + right) / 2, high + 0.045, 0.7, 'long');
    if (low > 0.2) beam(right - left + 0.06, 0.05, (left + right) / 2, low - 0.045, 0.7, 'long');
  }
  // Een regel halverwege en een plint, tussen de deuren en ramen door.
  for (const [y, tone] of [[0.045, 0.6], [1.02, 0.7]] as const) {
    for (const { left, right } of around(long, 0.05, holes.filter(({ low, high }) => y > low - 0.05 && y < high + 0.05).map((hole) => ({ ...hole, low: 0, high: 1 })))) beam(right - left, 0.05, (left + right) / 2, y, tone, 'long');
  }
}

/** Alles aan de muren van de schuur. Tussen de stijlen is het diep genoeg voor planken met potten en blikken. */
function furnish(shed: THREE.Group, inner: Rect): THREE.Group {
  const random = randomFrom(402);
  const board = (parent: THREE.Object3D, x: number, y: number, w: number, depth = 0.2, tone = 0.8) => {
    put(parent, toned(timber(w, 0.024, depth, 'long', 0.004), tone), wood(), x, y, depth / 2 - RECESS);
    for (const end of [-1, 1]) put(parent, slab(0.018, 0.12, depth * 0.8, 'flat', 0.003), iron(), x + end * (w / 2 - 0.12), y - 0.07, depth * 0.4 - RECESS);
  };
  const colors = ['#5d7a86', '#8b3a2e', '#d9c79a', '#4e6a4a', '#3b4757'];
  /** Zet een plank vol: potten, blikken en bloempotten in willekeurige volgorde. */
  const fill = (parent: THREE.Object3D, from: number, to: number, y: number) => {
    for (let x = from; x < to; x += between(random, 0.1, 0.17)) {
      const [pick, z] = [random(), between(random, -0.075, -0.02)];
      if (pick < 0.3) paintTin(parent, x, y, z, colors[Math.floor(random() * colors.length)]!, between(random, 0.75, 1.15));
      else if (pick < 0.62) jar(parent, x, y, z, between(random, 0.032, 0.045), between(random, 0.09, 0.14), ['#7d6a4a', '#9a948a', '#5b4a35', '#a98b55'][Math.floor(random() * 4)]!);
      else if (pick < 0.92) for (let k = 0, n = 1 + Math.floor(random() * 3); k < n; k++) clayPot(parent, x, y + k * 0.034, z, 0.72 + 0.02 * k);
      else put(parent, slab(0.12, 0.07, 0.1, 'flat', 0.002), surface('karton'), x, y + 0.035, z).rotation.y = between(random, -0.3, 0.3);
    }
  };

  // De achterwand: een smalle werkbank met een plank vol spullen erboven, en gereedschap aan haken.
  const back = side(shed, 'lange schuur', inner, 'noord', true);
  const bench = { from: 0.62, to: 2.95, y: 0.78 };
  const depth = RECESS + 0.085;
  for (const [i, z] of [0.036, 0.108, 0.18].entries()) put(back, toned(timber(bench.to - bench.from, 0.045, 0.069, 'long', 0.006), 0.72 + i * 0.05), wood(), (bench.from + bench.to) / 2, bench.y, z - RECESS);
  put(back, toned(timber(bench.to - bench.from - 0.1, 0.12, 0.026, 'long', 0.005), 0.66), wood(), (bench.from + bench.to) / 2, bench.y - 0.085, depth - RECESS - 0.025);
  for (const x of [bench.from + 0.06, (bench.from + bench.to) / 2, bench.to - 0.06]) put(back, toned(timber(0.07, bench.y - 0.02, 0.07, 'up', 0.006), 0.66), wood(), x, bench.y / 2, 0.035);
  board(back, (bench.from + bench.to) / 2, 0.3, bench.to - bench.from - 0.16, 0.19, 0.7);
  fill(back, bench.from + 0.2, bench.from + 1.1, 0.312);
  // Op de werkbank: potten, een kluwen touw en een bankschroef.
  const top = bench.y + 0.0225;
  clayPot(back, 0.82, top, -0.02, 1.1);
  clayPot(back, 0.98, top, -0.035, 0.85);
  clayPot(back, 1.16, top + 0.05, -0.02, 0.8, Math.PI / 2);
  put(back, new THREE.SphereGeometry(0.045, 16, 12), surface('touw'), 1.36, top + 0.043, -0.03);
  paintTin(back, 1.55, top, -0.04, '#5d7a86');
  put(back, slab(0.09, 0.055, 0.1, 'flat', 0.008), plain('#35506b', 0.5, 0.4), 2.62, top + 0.0275, -0.01);
  for (const x of [2.585, 2.665]) put(back, slab(0.024, 0.06, 0.12, 'flat', 0.005), plain('#35506b', 0.5, 0.4), x, top + 0.085, -0.01);
  put(back, drum(0.008, 0.008, 0.13, 8).rotateZ(TURN), plain('#8d9294', 0.35, 0.9), 2.74, top + 0.07, -0.01);
  put(back, drum(0.006, 0.006, 0.11, 8), plain('#8d9294', 0.35, 0.9), 2.795, top + 0.07, -0.01);
  board(back, 1.72, 1.52, 2.1, 0.2);
  fill(back, 0.82, 2.7, 1.532);
  // Een plank met haakjes tegen de muur, met klein gereedschap.
  put(back, toned(timber(2.05, 0.11, 0.02, 'long', 0.004), 0.95), wood(), 1.72, 1.31, 0.002);
  handsaw(back, 1.02, 1.2, -0.06).position.z = 0.012;
  hammer(back, 1.48, 1.02).position.z = 0.004;
  trowel(back, 1.68, 1.01, '#8b3a2e').position.z = 0.012;
  trowel(back, 1.82, 1.02, '#4e6a4a').position.z = 0.012;
  hammer(back, 1.98, 1.03, 0.05).position.z = 0.004;
  handsaw(back, 2.42, 1.16, 0.1).position.z = 0.012;
  for (const [i, x] of [3.35, 3.68, 4.02, 4.32].entries()) {
    (i % 2 ? rake : spade)(back, x, 0.32 - (i % 2) * 0.1);
    hook(back, x, 1.36 + (i % 2) * 0.32, 0.055);
  }

  // Tegen de zijmuur hangt de ladder op zijn kant, met touwen eronder.
  const east = side(shed, 'lange schuur', inner, 'oost', true);
  for (const y of [1.34, 1.7]) put(east, toned(timber(2.7, 0.07, 0.034, 'long', 0.008), 0.85), wood(), 2.1, y, 0.045);
  for (let i = 0; i < 9; i++) put(east, toned(drum(0.014, 0.014, 0.33, 10), 0.8), wood(), 0.95 + i * 0.29, 1.52, 0.045);
  for (const x of [1.15, 2.95]) for (const y of [1.3, 1.66]) hook(east, x, y, 0.075);
  coil(east, 0.72, 1.02, 0.15, 0.01, surface('touw'), 7);
  coil(east, 1.9, 1.02, 0.19, 0.012, plain('#3f5b39', 0.5), 7);
  broom(east, 3.55, 0.03);

  // Onder het raam aan de tuinkant een plank met opgekweekte plantjes in potten.
  const west = side(shed, 'lange schuur', inner, 'west', true);
  board(west, 3.8 - 2.2, 1.08, 1.05, 0.2);
  for (let i = 0; i < 6; i++) clayPot(west, 1.2 + i * 0.16, 1.092, -0.03, between(random, 0.62, 0.8));
  board(west, 3.15, 1.4, 0.9, 0.19);
  fill(west, 2.85, 3.5, 1.412);
  rake(west, 0.42, 0.06);

  // Boven de balken liggen latten en bamboestokken, en in het midden brandt een lamp.
  for (let i = 0; i < 7; i++) put(shed, toned(drum(0.011, 0.014, 3.3, 8).rotateZ(TURN), 0.9 + (i % 3) * 0.12), wood(), 5.4 + (i % 3) * 0.12, start.height - 0.152, -3.9 + i * 0.032).rotation.y = (i - 3) * 0.006;
  const lamp = pendantLamp({ drop: 0.17, radius: 0.13, height: 0.11, color: '#2f4038' });
  lamp.position.set(5.7, start.height, -2.5);
  shed.add(lamp);
  return shed;
}

/** De kleine schuur waar het pad begint: grijze delen met latten over de naden, en een rode deur. */
export function tinyShed(root: THREE.Object3D): void {
  const shed = group(root, 'kleine schuur');
  const r: Rect = { ...smallShed };
  const { height } = smallShed;
  put(shed, new THREE.BoxGeometry(r.maxX - r.minX - 0.04, height, r.maxZ - r.minZ - 0.04).translate((r.minX + r.maxX) / 2, height / 2, (r.minZ + r.maxZ) / 2), plain('#1d1814', 1));
  const random = randomFrom(31);
  (['zuid', 'oost', 'west'] as const).forEach((which, i) => {
    const long = which === 'zuid' ? r.maxX - r.minX : r.maxZ - r.minZ;
    const wall = side(shed, 'kleine schuur', r, which);
    const each = 0.178;
    const count = Math.round(long / each);
    put(wall, cladding({ width: long, height: height - 0.12, way: 'up', each, thick: 0.02, gap: 0.008, seed: 20 + i, tones: [0.62, 0.95], damp: 0.9 }), oldWood(), 0, 0.12, -0.018);
    for (let k = 0; k <= count; k++) {
      const tone = between(random, 0.6, 0.92);
      put(wall, toned(timber(0.042, height - 0.13 - random() * 0.012, 0.016, 'up', 0.004), ({ y }) => tone * (1 - 0.4 * Math.max(0, 1 - (y + height / 2) / 0.5))), oldWood(), THREE.MathUtils.clamp((k * long) / count, 0.02, long - 0.02), height / 2 + 0.065, 0.011).rotation.z = between(random, -0.002, 0.002);
    }
    if (isRich()) flat(put(wall, heads(Array.from({ length: count + 1 }, (_, k) => [0.3, 1.15, 2.05].map((y) => [THREE.MathUtils.clamp((k * long) / count, 0.02, long - 0.02), y + random() * 0.02, 0.0205] as const)).flat()), nailHead()));
    // De voet ligt op een rij klinkers.
    put(wall, toned(block(0, long, 0, 0.12, -0.03, 0.012), 0.62), redBrick());
  });
  flatRoof(shed, { minX: r.minX - 0.12, maxX: r.maxX + 0.12, minZ: r.minZ, maxZ: r.maxZ + 0.14 }, height, darkWood());
  mossyEdge(shed, r.minX - 0.05, r.maxX + 0.05, height + 0.19, r.maxZ + 0.1, 5);

  const front = side(shed, 'kleine schuur', r, 'zuid');
  const at = -3.9 - r.minX;
  const casing = paint(CREAM);
  for (const end of [-1, 1]) put(front, timber(0.075, 1.94, 0.045, 'up', 0.006), casing, at + end * 0.512, 0.97, 0.024);
  put(front, timber(1.16, 0.085, 0.05, 'long', 0.006), casing, at, 1.955, 0.026);
  const door = group(front, 'kleine schuur', at, 0.05, 0.03);
  ledgedDoor(door, 0.945, 1.85, '#7a4034', 1, 33);
  latch(door, -0.38, 0.92);
  put(front, slab(1.2, 0.04, 0.16, 'flat', 0.006), bluestone(), at, 0.007, 0.06);
  const pane = buildWindow({ width: 0.72, height: 0.62, bars: [2, 2], style: 'schuur', seed: 12, curtains: 0, color: CREAM, sill: false, proud: 0.045 });
  pane.position.set(3.05, 1.42, 0.02);
  front.add(pane);
  put(front, timber(0.84, 0.026, 0.08, 'long', 0.006), casing, 3.05, 1.085, 0.045);
  // Naast de deur hangt een zinken teil, en een zeis zonder blad.
  const tub = tubOnWall(front, 0.62, 1.32, 0.27);
  tub.position.z = 0.02;
  hook(front, 0.62, 1.6, 0.07);
  const west = side(shed, 'kleine schuur', r, 'west');
  creeper(west, 1.2, 0.02, 0.01, { width: 1.1, height: 1.8, seed: 9, coverage: 0.6 });
  const east = side(shed, 'kleine schuur', r, 'oost');
  coil(east, 1.35, 1.55, 0.16, 0.011, surface('touw'), 5).position.z = 0.018;
  spade(east, 0.75, 0.42).position.z = 0.02;
  hook(east, 0.75, 1.46, 0.06);
}

/** Kussentjes mos op de rand van een dak, waar het vocht blijft staan. */
function mossyEdge(parent: THREE.Object3D, from: number, to: number, y: number, z: number, seed: number): void {
  const random = randomFrom(seed);
  const parts = Array.from({ length: Math.round((to - from) * 9) }, () => {
    const size = between(random, 0.02, 0.075) * between(random, 0.6, 1);
    return inMetres(new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, TURN).scale(size * between(random, 1, 1.7), size * 0.5, size), 'flat', true).translate(between(random, from, to), y, z + between(random, -0.05, 0.03));
  });
  flat(put(parent, mergeGeometries(parts), moss()));
}

/** Een zinken teil die aan een oor aan de muur hangt, met de holle kant naar de muur. */
function tubOnWall(parent: THREE.Object3D, x: number, y: number, r: number): THREE.Group {
  const root = group(parent, 'teil', x, y);
  put(root, drum(r * 0.84, r, 0.07, 32, true).rotateX(TURN), zinc(), 0, 0, 0.037);
  put(root, drum(r * 0.84, r * 0.84, 0.004, 32).rotateX(TURN), zinc(), 0, 0, 0.072);
  put(root, new THREE.TorusGeometry(r, 0.007, 8, 36), zinc(), 0, 0, 0.007);
  for (const ring of [0.42, 0.72]) put(root, new THREE.TorusGeometry(r * ring, 0.004, 6, 32), zinc(), 0, 0, 0.074);
  put(root, new THREE.TorusGeometry(0.035, 0.0055, 6, 12), iron(), 0, r + 0.014, 0.03);
  return root;
}

/** Het bijgebouw van oude rode steen. */
export function brickBarn(root: THREE.Object3D): void {
  const barn = group(root, 'bijgebouw');
  const r: Rect = outbuilding;
  const { height } = outbuilding;
  const brick = redBrick();
  const long = r.maxZ - r.minZ;
  // Vanaf de tuin gezien loopt x hier van de heg naar de overkapping.
  const east = side(barn, 'bijgebouw', r, 'oost');
  const toX = (z: number) => r.maxZ - z;
  const door: Hole = { left: toX(2), right: toX(1.1), low: 0, high: 2 };
  const light: Hole = { left: toX(5.4), right: toX(3.7), low: 1.08, high: 2.05 };
  /** Donkerder waar het vocht optrekt en onder de vensterbank uitloopt. */
  const stain = ({ x, y }: THREE.Vector3) => {
    const wet = THREE.MathUtils.clamp(1 - y / 0.45, 0, 1);
    const run = x > light.left - 0.12 && x < light.right + 0.12 && y < light.low ? 0.16 * (y / light.low) : 0;
    return 0.98 - 0.22 * wet - run;
  };
  for (const { left, right, low, high } of around(long, height, [door, light])) {
    // In stukjes, zodat de vlekken kunnen verlopen.
    const [columns, rows] = [Math.max(1, Math.round((right - left) / 0.5)), Math.max(1, Math.round((high - low) / 0.25))];
    const face = new THREE.PlaneGeometry(right - left, high - low, columns, rows).translate((left + right) / 2, (low + high) / 2, 0);
    put(east, toned(inMetres(face), stain), brick).castShadow = false;
  }
  put(barn, toned(block(r.minX, r.maxX - 0.16, 0, height, r.minZ, r.maxZ), 0.95), brick);
  // De neggen: de dikte van de muur rond deur en raam.
  for (const hole of [door, light]) {
    for (const x of [hole.left, hole.right]) put(east, toned(block(x - (x === hole.left ? 0.01 : 0), x + (x === hole.left ? 0 : 0.01), hole.low, hole.high, -0.16, -0.001), 0.8), brick);
    put(east, toned(block(hole.left, hole.right, hole.high, hole.high + 0.01, -0.16, -0.001), 0.6), brick);
    soldiers(east, 'baksteenRood', (hole.left + hole.right) / 2, hole.high, hole.right - hole.left + 0.2, 0.004);
  }
  const frame = CREAM;
  const pane = buildWindow({ width: 1.7, height: 0.97, columns: 2, bars: [2, 2], style: 'schuur', seed: 21, curtains: 0, color: frame, sill: false, proud: 0.05 });
  pane.position.set((light.left + light.right) / 2, (light.low + light.high) / 2, -0.09);
  east.add(pane);
  put(east, slab(1.84, 0.055, 0.2, 'flat', 0.007), bluestone(), (light.left + light.right) / 2, light.low - 0.024, -0.04).rotation.x = 0.06;
  const leaf = group(east, 'bijgebouw', (door.left + door.right) / 2, 0.04, -0.07);
  ledgedDoor(leaf, 0.78, 1.9, GREEN, -1, 91);
  latch(leaf, 0.31, 0.95);
  for (const x of [door.left + 0.03, door.right - 0.03]) put(east, timber(0.06, 1.98, 0.07, 'up', 0.006), paint(frame), x, 0.99, -0.07);
  put(east, timber(0.9, 0.07, 0.07, 'long', 0.006), paint(frame), (door.left + door.right) / 2, 1.965, -0.07);
  put(east, slab(1.0, 0.05, 0.2, 'flat', 0.008), bluestone(), (door.left + door.right) / 2, 0.02, -0.02);

  // Een uitgemetselde rand bovenaan, en muurankers om de balken vast te houden.
  for (const [y0, y1, out] of [[2.38, 2.44, 0.03], [2.51, 2.63, 0.05]] as const) {
    put(east, toned(block(-0.02, long + 0.03, y0, y1, -0.02, out), 0.92), brick);
  }
  for (const x of [toX(0.72), toX(2.9), toX(6.2)]) anchor(east, x, 1.72);
  flatRoof(barn, { ...r, minX: r.minX, maxX: r.maxX + 0.12, minZ: r.minZ - 0.1, maxZ: r.maxZ + 0.1 }, height - 0.06, paint(frame), 0.2);
  gutter(east, long + 0.1, long / 2, height + 0.05, 0.19);
  downpipe(east, long - 0.16, height, 0.05, 0.19);
  creeper(east, 1, 0.02, 0.004, { width: 1.5, height: 2, seed: 4, coverage: 0.68 });

  // Aan de kant van de overkapping hangt een teil aan de muur.
  const north = side(barn, 'bijgebouw', r, 'noord');
  tubOnWall(north, 1.05, 1.42, 0.3);
  hook(north, 1.05, 1.73, 0.05);
  rake(north, 0.36, 0.3, 1.5);
  hook(north, 0.36, 1.68, 0.05);
  coil(north, 1.75, 1.6, 0.18, 0.012, plain('#3f5b39', 0.5), 6);
}

/** Een rollaag: stenen op hun kant boven een deur of raam. */
export function soldiers(parent: THREE.Object3D, name: 'baksteenRood' | 'baksteenGeel', x: number, y: number, w: number, z: number): void {
  const count = Math.round(w / 0.0605);
  const [tall, wide] = [0.205, w / count];
  const random = randomFrom(Math.round(x * 97 + w * 13));
  put(parent, slab(w, tall + 0.008, 0.02, 'flat', 0.001), plain('#8d8778', 1), x, y + tall / 2, z - 0.013);
  const stones = Array.from({ length: count }, (_, i) => {
    const stone = isRich() ? slab(wide - 0.0095, tall, 0.02, 'flat', 0.004) : new THREE.BoxGeometry(wide - 0.0095, tall, 0.02).toNonIndexed();
    // Elke steen laat het gave midden van een baksteen uit het plaatje zien, een kwartslag gedraaid.
    const [column, row] = [Math.floor(random() * 7), Math.floor(random() * 16)];
    const { position, uv } = stone.attributes;
    for (let k = 0; k < position!.count; k++) uv!.setXY(k, 0.03 + column * 0.21 + (position!.getY(k) / tall + 0.5) * 0.15, (row + 0.5) * 0.0625 + position!.getX(k) * 0.8);
    return toned(stone, between(random, 0.68, 1.05)).translate((i + 0.5) * wide - w / 2, between(random, -0.001, 0.001), between(random, -0.002, 0.001));
  });
  put(parent, mergeGeometries(stones), surface(name, { vertexColors: true, grime: 0.6 }), x, y + tall / 2, z).castShadow = false;
}

/** Een smeedijzeren muuranker in de vorm van een S. */
function anchor(parent: THREE.Object3D, x: number, y: number): void {
  const curve = new THREE.CatmullRomCurve3([[0.055, 0.3], [0.03, 0.345], [-0.02, 0.33], [-0.012, 0.25], [0, 0.12], [0, 0], [0, -0.12], [0.012, -0.25], [0.02, -0.33], [-0.03, -0.345], [-0.055, -0.3]].map(([px, py]) => new THREE.Vector3(px, py, 0.016)));
  put(parent, new THREE.TubeGeometry(curve, 34, 0.0105, 6, false), iron(), x, y, 0);
  put(parent, slab(0.05, 0.05, 0.02, 'flat', 0.004), iron(), x, y, 0.014);
}

/** De overkapping: palen uit de map, balken erop en golfplaten met mos. */
export function carportRoof(root: THREE.Object3D): void {
  const shelter = group(root, 'overkapping');
  const { minX, maxX, minZ, maxZ, height } = carport;
  const random = randomFrom(77);
  const beam = (w: number, h: number, d: number, x: number, y: number, z: number, tone: number) => put(shelter, toned(timber(w, h, d, 'long', 0.007), tone), wood(), x, y, z);
  const middle = (minX + maxX) / 2;
  // De palen staan op betonnen poeren.
  for (const [x, z] of [[middle + 1.2, (minZ + maxZ) / 2 - 1.6], [middle + 1.2, (minZ + maxZ) / 2 + 0.1], [middle - 1.2, (minZ + maxZ) / 2 - 1.6]] as const) {
    const tone = between(random, 0.72, 0.9);
    put(shelter, toned(timber(0.118, height - 0.09, 0.118, 'up', 0.009), ({ y }) => tone * (1 - 0.35 * Math.max(0, 1 - (y + height / 2) / 0.4))), wood(), x, height / 2 + 0.045, z).rotation.y = between(random, -0.02, 0.02);
    put(shelter, toned(drum(0.075, 0.088, 0.1, 4).rotateY(Math.PI / 4), 0.7), concrete(), x, 0.05, z);
    put(shelter, slab(0.13, 0.07, 0.006, 'flat', 0.001), zinc(), x, 0.14, z + 0.063);
  }
  const [front, half] = [(minZ + maxZ) / 2 - 1.6, (minZ + maxZ) / 2 + 0.1];
  for (const [z, tone] of [[front, 0.78], [half, 0.7]] as const) beam(maxX - minX + 0.02, 0.15, 0.075, middle, height + 0.075, z, tone);
  beam(maxX - minX, 0.13, 0.06, middle, height + 0.085, maxZ - 0.03, 0.66);
  const rows = 5;
  for (let i = 0; i < rows; i++) beam(0.055, 0.095, maxZ - minZ + 0.1, minX + 0.1 + (i * (maxX - minX - 0.16)) / (rows - 1), height + 0.197, (minZ + maxZ) / 2, between(random, 0.62, 0.8));

  // Golfplaat: vijf golven per baan, met mos en strepen van de regen in de laagtes.
  const [pitch, deep] = [0.146, 0.021];
  const waves = Math.round((maxX - minX + 0.24) / pitch);
  const [w, d] = [waves * pitch, maxZ - minZ + 0.2];
  const steps = waves * (isRich() ? 8 : 6);
  const sheet = (y: number, up: boolean) => {
    const shape = new THREE.PlaneGeometry(w, d, steps, isRich() ? 6 : 3).rotateX(up ? -TURN : TURN);
    const { position, uv } = shape.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [x, z] = [position!.getX(i), position!.getZ(i)];
      position!.setY(i, y + deep * Math.cos((x / pitch) * Math.PI * 2) + 0.012 * Math.sin(z * 1.4 + x * 0.7));
      uv!.setXY(i, x, z);
    }
    shape.computeVertexNormals();
    const moss = new THREE.Color();
    return toned(shape, ({ x, z }) => {
      const low = 0.5 - 0.5 * Math.cos((x / pitch) * Math.PI * 2);
      const green = low * THREE.MathUtils.clamp(0.55 + 0.6 * Math.sin(z * 2.7 + Math.floor(x / pitch) * 1.9), 0, 1);
      return moss.setRGB(0.66 - 0.32 * green, 0.67 - 0.2 * green, 0.64 - 0.42 * green).multiplyScalar(up ? 1 : 0.8);
    });
  };
  const roof = group(shelter, 'overkapping', middle + 0.05, height + 0.27, (minZ + maxZ) / 2 - 0.05);
  roof.rotation.x = -0.022;
  // De onderkant geeft de schaduw: die kijkt van de zon af.
  flat(put(roof, sheet(0.0045, true), concrete()));
  put(roof, sheet(-0.0045, false), concrete());
  // De dikte van de plaat, die je aan de voorkant ziet.
  const lip: number[] = [];
  for (let i = 0; i < steps; i++) {
    const [a, b] = [(i / steps - 0.5) * w, ((i + 1) / steps - 0.5) * w];
    const [ya, yb] = [a, b].map((x) => deep * Math.cos((x / pitch) * Math.PI * 2) + 0.012 * Math.sin((-d / 2) * 1.4 + x * 0.7)) as [number, number];
    lip.push(a, ya - 0.0045, -d / 2, a, ya + 0.0045, -d / 2, b, yb - 0.0045, -d / 2, a, ya + 0.0045, -d / 2, b, yb + 0.0045, -d / 2, b, yb - 0.0045, -d / 2);
  }
  const edge = new THREE.BufferGeometry();
  edge.setAttribute('position', new THREE.Float32BufferAttribute(lip, 3));
  edge.computeVertexNormals();
  flat(put(roof, toned(inMetres(edge), 0.5), concrete()));
}
