import * as THREE from 'three';
import { house, tableLegs } from '../maps/house';
import { closedDoorThings, kitchenThings } from '../maps/houseThings';
import { PAINT, windows } from './houseRooms';
import { architrave, barHandle, cupPull, fine, floorShade, join, knob, panelled, Piece, shaker, sheet, soft, STUFF, trim, tube, turned, wallFace, windowNiche, wobble, type Side } from './interior';
import { pendantLamp } from './lamps';
import { inMetres, slab } from './metric';
import { plain, surface } from './surface';
import { seededRandom } from './textures';
import { markLoose } from './things';

/** Zo heet het deel dat weg moet als de binnendeur open is. */
export const CLOSED_DOOR = 'dichte binnendeur';
/** En zo heet de hele keuken. */
export const KITCHEN = 'keuken';

const { front, wall, door, kitchen } = house;
const { minX, maxX, minZ, maxZ, height, counter, cupboards, fridge, table, chair, bin, innerDoor } = kitchen;

/** De muur tussen keuken en hal, gezien vanuit de keuken. Bij Hide & seek zit er een gat in. */
const KITCHEN_SIDE: Side = { axis: 'z', at: minZ, from: minX, to: maxX, inward: 1 };
const INNER_DOOR = { from: innerDoor.x - innerDoor.width / 2, to: innerDoor.x + innerDoor.width / 2, bottom: 0, top: innerDoor.height };

const WHITE = '#efece4';
const STEEL = '#c9c7c2';
const CHROME = '#e2e0dc';
const BRASS = '#b8935a';
const DARK = '#262524';

/** De muur naar de hal, met een plint en een lijst. */
export function kitchenWall(piece: Piece): void {
  piece.put(wallFace(KITCHEN_SIDE, 0, height, [INNER_DOOR]), STUFF.stuc(), [0, 0, 0], { color: PAINT.keuken });
  // Achter het aanrecht zijn geen plinten nodig.
  trim(piece, { ...KITCHEN_SIDE, to: maxX - counter.depth + 0.06 }, [INNER_DOOR], { height, casing: 0.07 });
  architrave(piece, KITCHEN_SIDE, INNER_DOOR, PAINT.wit);
}

/** De keuken achter de keukendeur. Maten komen uit de map, zodat je botst op wat je ziet. */
export function buildKitchen(): THREE.Group {
  const root = new THREE.Group();
  root.name = KITCHEN;
  const closed = new THREE.Group();
  closed.name = CLOSED_DOOR;
  root.add(closed);
  const make = (thing: ConstructorParameters<typeof Piece>[0], casts = false, parent = root) => {
    const piece = new Piece(thing, casts);
    parent.add(piece.root);
    return piece;
  };
  const known = (name: string) => [...kitchenThings, ...closedDoorThings].find((thing) => thing.name === name)!;

  buildShell(make({ name: 'keukenmuur' }));
  buildCounter(make({ name: 'aanrecht' }));
  buildCooker(make({ name: 'fornuis' }));
  buildCupboards(make({ name: 'bovenkastjes' }));
  buildFridge(make({ name: 'koelkast' }));
  buildTable(make({ name: 'eettafel' }, true));
  for (const place of kitchen.chairs) buildChair(make({ name: 'keukenstoel', ...place }, true));
  buildBin(make({ name: 'prullenbak', x: bin.x, z: bin.z }, true));
  buildClock(make({ name: 'klok', x: 9.62, z: maxZ - 0.02, turn: Math.PI }));

  buildPan(make(known('pan')));
  buildTap(make(known('kraan')));
  buildJars(make(known('potjes op het aanrecht')));
  buildFruit(make(known('fruitschaal'), true));
  buildShelf(make(known('plank met kopjes')));
  make(known('lamp boven de tafel')).take(pendantLamp({ drop: 0.9 }), [0, height, 0]);

  kitchenWall(make({ name: 'muur naar de hal' }, false, closed));
  buildInnerDoor(make({ name: 'binnendeur' }, false, closed), make(known('deurknop'), false, closed));
  return root;
}

/** Vloer, muren, plafond, plinten en het raam boven de tafel. */
function buildShell(p: Piece): void {
  const [length, width] = [maxX - minX, maxZ - minZ];
  const [midX, midZ] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const flat = (w: number, d: number, up: 1 | -1) => new THREE.PlaneGeometry(w, d).rotateX((-up * Math.PI) / 2);
  const onFloor = (geometry: THREE.BufferGeometry, x: number, z: number) => inMetres(geometry.translate(x, 0, z), 'flat');
  p.put(onFloor(flat(length, width, 1), midX, midZ), surface('keukenvloer', { rough: 0.8, patches: 0.06 }), [0, 0, 0]);
  p.put(inMetres(flat(length, width, -1)), STUFF.stuc(), [midX, height, midZ], { color: '#ebe7dc' });
  floorShade(p, kitchen);
  // De dorpel onder de keukendeur, uitgesleten in het midden.
  // Net onder en binnen die van het huis, want anders flikkeren ze door elkaar.
  p.put(slab(wall + 0.02, 0.024, door.width - door.post * 2 - 0.004, 'flat', 0.006), surface('hardsteen'), [front + wall / 2, -0.0045, door.z]);

  const way = { from: door.z - door.width / 2, to: door.z + door.width / 2, bottom: 0, top: door.height };
  const garden: Side = { axis: 'x', at: minX + 0.02, from: minZ, to: maxZ, inward: 1 };
  const sunny: Side = { axis: 'z', at: maxZ - 0.02, from: minX, to: maxX, inward: -1 };
  const back: Side = { axis: 'x', at: maxX, from: minZ, to: maxZ, inward: -1 };
  p.put(wallFace(garden, 0, height, [way]), STUFF.stuc(), [0, 0, 0], { color: PAINT.keuken });
  p.put(wallFace(sunny, 0, height, [windows.keuken]), STUFF.stuc(), [0, 0, 0], { color: PAINT.keuken });
  p.put(wallFace(back, 0, height, []), STUFF.stuc(), [0, 0, 0], { color: PAINT.keuken });
  trim(p, garden, [way], { height, casing: 0.075 });
  trim(p, sunny, [], { height });
  trim(p, back, [], { height, skirt: null });
  architrave(p, garden, way, PAINT.wit);
  // Tussen het kozijn van de deur en de muur.
  for (const [z, turn] of [[way.from + 0.002, 0], [way.to - 0.002, Math.PI]] as const) p.put(new THREE.PlaneGeometry(0.1, way.top).rotateY(turn), STUFF.verf(), [minX - 0.03, way.top / 2, z], { color: PAINT.wit });
  p.put(new THREE.PlaneGeometry(0.1, door.width).rotateX(Math.PI / 2).rotateY(0), STUFF.verf(), [minX - 0.03, way.top - 0.002, door.z], { color: PAINT.wit });

  windowNiche(p, sunny, windows.keuken, { columns: 2, bars: [2, 3] });
  // Kruiden op de vensterbank. Hun schaduw valt op de tafel.
  const random = seededRandom(71);
  const leaf = surface('blad', { vertexColors: true, side: THREE.DoubleSide, through: '#5c7a2a' });
  [[7.32, 0.055, '#b0663f'], [7.6, 0.048, '#d8d2c2'], [8.62, 0.06, '#b0663f']].forEach(([x, r, color], n) => {
    const [at, wide] = [x as number, r as number];
    const pot = turned([[0, 0], [wide * 0.72, 0], [wide * 0.76, 0.004], [wide * 0.95, wide * 1.45], [wide * 1.06, wide * 1.47], [wide * 1.08, wide * 1.8], [wide * 0.96, wide * 1.8], [wide * 0.9, wide * 1.55], [0, wide * 1.55]], 26);
    const sill = windows.keuken.bottom + 0.012;
    p.put(pot, n === 1 ? STUFF.glad() : STUFF.mat(), [at, sill, maxZ + 0.02], { color: color as string, casts: true });
    const leaves = Array.from({ length: fine(46) }, (_, i) => {
      const [angle, out, up] = [i * 2.4, Math.sqrt(random()) * wide * 1.35, wide * 1.6 + random() * wide * 2.4];
      const size = wide * (0.42 + random() * 0.3);
      return sheet(3, 4, [size * 5, size * 7], (u, v) => {
        const side = (u - 0.5) * 2 * Math.sin(Math.PI * Math.min(0.98, v * 0.9 + 0.08));
        return [side * size * 0.62, 0.3 * size * side * side - size * 0.55 * v * v, v * size * 1.7];
      }).rotateX(-0.35 - random() * 0.7).rotateY(angle + random()).translate(Math.sin(angle) * out, up, Math.cos(angle) * out);
    });
    markLoose(p.put(join(leaves), leaf, [at, sill, maxZ + 0.02], { color: ({ x: lx, y: ly }) => new THREE.Color(n === 1 ? '#8fa07c' : '#6f9440').offsetHSL(0.02 * Math.sin(lx * 300), 0, (ly - wide * 2) * 0.9), casts: true }), 'leaves');
  });

  // Een lichtknop en een stopcontact.
  const plate = (x: number, y: number, z: number, turn: number, isSocket: boolean) => {
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    p.put(slab(0.082, 0.082, 0.009, 'flat', 0.004), STUFF.glad(), [x, y, z], { turn: [0, turn, 0], color: WHITE });
    p.put(isSocket ? turned([[0.0195, 0.007], [0.021, 0.006], [0.021, 0]], 24).rotateX(Math.PI / 2) : slab(0.055, 0.055, 0.007, 'flat', 0.003), STUFF.glad(), [x + sin * 0.006, y, z + cos * 0.006], { turn: [isSocket ? 0 : 0.06, turn, 0], color: WHITE });
  };
  plate(INNER_DOOR.to + 0.17, 1.08, minZ + 0.003, 0, false);
  plate(minX + 0.023, 0.3, 4.2, Math.PI / 2, true);
}

const COUNTER_FACE = maxX - counter.depth + 0.04;
const COOKER = { from: 2.04, to: 2.66 };
const SINK = { x: maxX - 0.36, z: minZ + 2.3, w: 0.4, d: 0.56 };

/** Zet een voorkant van een kastje neer: gebouwd langs x en kijkend naar +z, nu langs z en kijkend naar de kamer. */
const facing = (geometry: THREE.BufferGeometry) => geometry.rotateY(-Math.PI / 2);

function buildCounter(p: Piece): void {
  const top = counter.top;
  const body = (from: number, to: number) => {
    // De kast zelf is donkerder, dan zie je de kieren tussen de deurtjes.
    p.block(STUFF.verf(), [maxX - COUNTER_FACE - 0.022, top - 0.14, to - from], [(COUNTER_FACE + 0.022 + maxX) / 2, 0.1, (from + to) / 2], { color: '#59615a', bevel: 0.002 });
    p.block(STUFF.verf(), [0.02, 0.1, to - from], [COUNTER_FACE + 0.075, 0, (from + to) / 2], { color: '#474d46' });
  };
  body(minZ, COOKER.from);
  body(COOKER.to, counter.endZ);
  const salie = ({ y }: THREE.Vector3) => new THREE.Color(PAINT.salie).offsetHSL(0, 0, y * 0.012);
  const fronts: [from: number, to: number, bottom: number, top: number, pull: 'knob left' | 'knob right' | 'cup'][] = [
    [minZ + 0.03, 1.625, 0.12, 0.7, 'knob right'], [1.625, COOKER.from, 0.12, 0.7, 'knob left'], [minZ + 0.03, 1.625, 0.7, 0.862, 'cup'], [1.625, COOKER.from, 0.7, 0.862, 'cup'],
    [COOKER.to, 3.1, 0.12, 0.39, 'cup'], [COOKER.to, 3.1, 0.39, 0.64, 'cup'], [COOKER.to, 3.1, 0.64, 0.862, 'cup'],
    [3.1, 3.5, 0.12, 0.66, 'knob right'], [3.5, 3.9, 0.12, 0.66, 'knob left'],
    [3.9, counter.endZ - 0.01, 0.12, 0.7, 'knob left'], [3.9, counter.endZ - 0.01, 0.7, 0.862, 'cup'],
  ];
  for (const [from, to, bottom, high, pull] of fronts) {
    const [z, y, w, h] = [(from + to) / 2, (bottom + high) / 2, to - from - 0.005, high - bottom - 0.005];
    p.put(facing(shaker(w, h, h < 0.3 ? 0.04 : 0.055)), STUFF.verf(), [COUNTER_FACE + 0.01, y, z], { color: salie });
    if (pull === 'cup') p.put(facing(cupPull()), STUFF.chroom(), [COUNTER_FACE - 0.001, y + 0.006, z], { color: BRASS });
    else p.put(facing(knob(0.015)), STUFF.chroom(), [COUNTER_FACE, high - 0.1, z + (pull === 'knob right' ? 1 : -1) * (w / 2 - 0.032)], { color: BRASS });
  }

  // Het werkblad van eiken, met een uitsparing voor de spoelbak.
  const [thick, deep] = [0.04, counter.depth];
  const blad = (from: number, to: number, x0: number, x1: number) => p.block(STUFF.eiken(), [x1 - x0, thick, to - from], [(x0 + x1) / 2, top - thick, (from + to) / 2], { color: '#cbb08c', grain: 'long', bevel: 0.007 });
  blad(minZ, COOKER.from - 0.002, maxX - deep, maxX);
  blad(COOKER.to + 0.002, SINK.z - SINK.d / 2 - 0.03, maxX - deep, maxX);
  blad(SINK.z + SINK.d / 2 + 0.03, counter.endZ, maxX - deep, maxX);
  blad(SINK.z - SINK.d / 2 - 0.03, SINK.z + SINK.d / 2 + 0.03, SINK.x + SINK.w / 2 + 0.02, maxX);

  // Een keramieken spoelbak met een zichtbare voorkant.
  const glaze = STUFF.emaille();
  const [w, d, low] = [SINK.w + 0.04, SINK.d + 0.055, top - 0.24];
  const rim = 0.024;
  const x = SINK.x - 0.02;
  p.block(glaze, [w, 0.03, d], [x, low, SINK.z], { color: WHITE, bevel: 0.01 });
  for (const s of [-1, 1]) {
    p.block(glaze, [w, top - low - 0.003, rim], [x, low, SINK.z + (s * (d - rim)) / 2], { color: WHITE, bevel: 0.009 });
    p.block(glaze, [rim, top - low - 0.003, d], [x + (s * (w - rim)) / 2, low, SINK.z], { color: WHITE, bevel: 0.009 });
  }
  p.block(glaze, [0.03, top - low - 0.003, d], [COUNTER_FACE - 0.006, low, SINK.z], { color: WHITE, bevel: 0.012 });
  p.put(turned([[0.032, 0.004], [0.03, 0.001], [0.016, -0.002], [0, -0.002]].reverse() as [number, number][], 24), STUFF.chroom(), [x, low + 0.031, SINK.z], { color: CHROME });

  // De tegelwand, met een rail en wat er aan hangt.
  const [from, to] = [top, cupboards.bottom];
  p.put(inMetres(new THREE.PlaneGeometry(counter.endZ - minZ, to - from).rotateY(-Math.PI / 2).translate(maxX - 0.008, (from + to) / 2, (minZ + counter.endZ) / 2)), STUFF.tegel(), [0, 0, 0], { color: '#f3f0e6' });
  p.put(slab(0.008, 0.012, counter.endZ - minZ, 'flat', 0.003), STUFF.mat(), [maxX - 0.012, top + 0.004, (minZ + counter.endZ) / 2], { color: '#d9d4c6' });
  const railY = 1.5;
  p.put(tube([[0, 0, 2.95], [0, 0, 3.5], [0, 0, 4.05]], 0.0055, 8, 2), STUFF.chroom(), [maxX - 0.035, railY, 0], { color: BRASS });
  for (const z of [2.97, 4.03]) p.put(tube([[0, 0, 0], [0.03, 0, 0]], 0.006, 8, 2), STUFF.chroom(), [maxX - 0.036, railY, z], { color: BRASS });
  const hang = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number, color: string) => {
    p.put(tube([[0, 0.008, 0], [-0.007, 0, 0], [0, -0.012, 0]], 0.002, 6, 8), STUFF.chroom(), [maxX - 0.035, railY, z], { color: STEEL });
    p.put(geometry, material, [maxX - 0.03, railY - 0.01, z], { color });
  };
  const spoon = (bowl: number, long: number, flat: number) => join([
    tube([[0, 0, 0], [0, -long * 0.5, 0], [0, -long, 0]], 0.0055, 8, 4).scale(0.7, 1, 1),
    new THREE.SphereGeometry(bowl, 16, 12).scale(flat, 1.35, 1).translate(0, -long - bowl, 0),
  ]);
  hang(inMetres(spoon(0.026, 0.2, 0.3)), STUFF.eiken(), 3.08, '#bf9f7a');
  hang(inMetres(join([tube([[0, 0, 0], [0, -0.1, 0], [0, -0.21, 0]], 0.0055, 8, 4), slab(0.006, 0.085, 0.06, 'long', 0.002).translate(0, -0.24, 0)])), STUFF.eiken(), 3.17, '#a5754a');
  hang(spoon(0.036, 0.22, 0.45), STUFF.staal(), 3.27, STEEL);
  hang(join([tube([[0, 0, 0], [0, -0.14, 0]], 0.004, 8, 2), ...Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI;
    return tube([[0, -0.13, 0], [Math.cos(a) * 0.016, -0.18, Math.sin(a) * 0.024], [0, -0.245, 0], [-Math.cos(a) * 0.016, -0.18, -Math.sin(a) * 0.024], [0, -0.13, 0]], 0.0011, 4, 16);
  })]), STUFF.staal(), 3.38, STEEL);
  // Een theedoek over de rail, in losse plooien.
  const towel = sheet(fine(18), fine(22), [0.24, 0.42], (u, v) => {
    const drop = (1 - v) * 0.4;
    return [maxX - 0.041 - 0.006 * Math.sin(u * 13 + drop * 3) * Math.min(1, drop * 8), railY + 0.008 - drop, 3.78 + (u - 0.5) * (0.21 + drop * 0.05)];
  });
  p.put(towel, STUFF.linnen(), [0, 0, 0], { color: ({ y, z: at }) => (y < 1.16 && y > 1.145) || (y < 1.135 && y > 1.13) || Math.abs(at - 3.78) > 0.1 ? '#a14b3c' : '#ece6d8' });

  // Een snijplank met brood, plat genoeg om overheen te springen.
  p.block(STUFF.noten(), [0.24, 0.018, 0.36], [10.42, top, 2.88], { color: '#c9a27c', bevel: 0.006 });
  const crust = soft(0.11, 0.036, 0.2, { round: 0.017, bulge: 0.004, wrinkles: 0.003, step: 0.016, seed: 3 });
  p.put(crust, STUFF.mat(), [10.45, top + 0.038, 2.84], { turn: [0, 0.3, 0], color: ({ x: at, y, z }) => new THREE.Color('#a86a33').lerp(new THREE.Color('#dcae72'), 0.5 + 0.5 * wobble(at * 60, y * 40, z * 50)) });
  p.put(soft(0.1, 0.012, 0.075, { round: 0.006, bulge: 0.001, step: 0.02 }), STUFF.mat(), [10.38, top + 0.026, 3], { turn: [0, -0.4, 0], color: ({ x: at, z }) => (Math.hypot(at / 0.05, z / 0.0375) > 0.93 ? '#a86a33' : '#ead9b4') });
  p.put(join([slab(0.0015, 0.024, 0.16, 'flat', 0.0005).translate(0, 0, -0.08), slab(0.014, 0.024, 0.1, 'flat', 0.005).translate(0, 0, 0.05)]).rotateZ(Math.PI / 2), STUFF.staal(), [10.33, top + 0.026, 2.84], { turn: [0, 0.2, 0], color: ({ z }) => (z > -0.001 ? '#33302e' : '#d8d6d2') });
}

/** Een breed emaillen fornuis met gietijzeren roosters, koperen knoppen en een ovendeur met een ruit. */
function buildCooker(p: Piece): void {
  const [z, w] = [(COOKER.from + COOKER.to) / 2, COOKER.to - COOKER.from - 0.012];
  const [face, top] = [COUNTER_FACE - 0.012, counter.top];
  const cream = '#e8e0cc';
  p.block(STUFF.emaille(), [maxX - face - 0.02, top - 0.09, w], [(face + maxX) / 2 + 0.01, 0.07, z], { color: cream, bevel: 0.012 });
  p.block(STUFF.mat(), [0.4, 0.07, w - 0.04], [maxX - 0.32, 0, z], { color: DARK });
  const plate = (bottom: number, high: number, color: string, out: number) => p.block(STUFF.emaille(), [0.024, high - bottom, w - 0.012], [face + 0.012 - out, bottom, z], { color, bevel: 0.009 });
  plate(0.09, 0.225, cream, 0.004);
  plate(0.235, 0.69, cream, 0.01);
  plate(0.7, 0.862, cream, 0.002);
  // De ruit van de oven, met een donkere rand.
  p.block(STUFF.staal(), [0.012, 0.25, w - 0.16], [face - 0.002, 0.3, z], { color: '#8b8884', bevel: 0.005 });
  p.block(plain('#0f0f10', 0.09, 0, { patches: 0 }), [0.006, 0.21, w - 0.2], [face - 0.009, 0.32, z], { bevel: 0.002 });
  const bar = (y: number) => p.put(facing(barHandle(w - 0.06, 0.042, 0.0095)), STUFF.chroom(), [face, y, z], { color: BRASS });
  bar(0.635);
  bar(0.185);
  // Een theedoek over de ovenstang.
  const [n, m] = [fine(20), fine(26)];
  const cloth = sheet(n, m, [0.2, 0.62], (u, v) => {
    const s = (v - 0.42) * 0.56;
    const over = Math.max(-1, Math.min(1, s / 0.016));
    const fold = 0.0045 * Math.sin(u * 15 + 1) * Math.min(1, Math.abs(s) * 9);
    return [face - 0.042 - 0.012 * over - fold * Math.sign(over), 0.647 - Math.max(0, Math.abs(s) - 0.012) + 0.01 * Math.sqrt(1 - over * over), z - 0.11 + (u - 0.5) * (0.17 + Math.abs(s) * 0.04)];
  });
  p.put(cloth, STUFF.linnen(), [0, 0, 0], { color: ({ y, z: at }) => (Math.floor((at + 9) * 42) % 2 ? 1 : 0) + (Math.floor(y * 42) % 2 ? 1 : 0) > 1 ? '#54748c' : Math.floor((at + 9) * 42) % 2 || Math.floor(y * 42) % 2 ? '#a3b4bb' : '#eae6da' });
  for (let i = 0; i < 6; i++) {
    const at: [number, number, number] = [face - 0.001, 0.782, z - w / 2 + 0.075 + (i * (w - 0.15)) / 5];
    p.put(facing(turned([[0.026, 0], [0.026, 0.004], [0.019, 0.006], [0.0175, 0.022], [0.0155, 0.0245], [0, 0.0245]], 24).rotateX(Math.PI / 2)), STUFF.chroom(), at, { color: BRASS });
    p.put(facing(slab(0.004, 0.022, 0.006, 'flat', 0.0015)), STUFF.mat(), [at[0] - 0.025, at[1], at[2]], { turn: [i * 0.9, 0, 0], color: DARK });
  }
  // De kookplaat: een lage bak met branders en roosters.
  p.block(STUFF.staal(), [maxX - face - 0.01, 0.028, w], [(face + maxX) / 2, top - 0.022, z], { color: '#b7b4ae', bevel: 0.008 });
  const iron = STUFF.gietijzer();
  for (const x of [maxX - 0.24, maxX - 0.49]) for (const s of [-1, 1]) {
    const at = z + s * 0.14;
    p.put(turned([[0, 0], [0.047, 0], [0.047, 0.006], [0.036, 0.009], [0.036, 0.013], [0, 0.0145]], 28), iron, [x, top + 0.005, at]);
    p.put(turned([[0.049, 0], [0.052, 0.003], [0.049, 0.005]], 28), STUFF.chroom(), [x, top + 0.006, at], { color: BRASS });
    if (x > maxX - 0.3 && s < 0) continue;
    for (let i = 0; i < 4; i++) p.put(slab(0.075, 0.009, 0.009, 'flat', 0.003).translate(0.068, 0, 0).rotateY((i * Math.PI) / 2), iron, [x, top + 0.024, at]);
  }
  for (const s of [-1, 1]) {
    for (const x of [maxX - 0.61, maxX - 0.12]) p.put(slab(0.011, 0.012, 0.268, 'flat', 0.003), iron, [x, top + 0.022, z + s * 0.14]);
    for (const out of [0.006, 0.274]) p.put(slab(0.49, 0.012, 0.011, 'flat', 0.003), iron, [maxX - 0.365, top + 0.022, z + s * out]);
  }
}

function buildCupboards(p: Piece): void {
  const { bottom, top, depth } = cupboards;
  const face = maxX - depth;
  const h = top - bottom;
  const each = (counter.endZ - minZ) / 6;
  const hood = 1;
  const open = 3;
  const inside = '#e3decf';
  for (let i = 0; i < 6; i++) {
    const [from, to] = [minZ + i * each, minZ + (i + 1) * each];
    const z = (from + to) / 2;
    if (i === hood) continue;
    if (i === open) {
      // Een open kast met servies.
      for (const s of [-1, 1]) p.block(STUFF.verf(), [depth, h, 0.018], [face + depth / 2, bottom, z + s * (each / 2 - 0.009)], { color: PAINT.salie });
      for (const y of [bottom, bottom + 0.29, top - 0.02]) p.block(STUFF.verf(), [depth - 0.004, 0.02, each - 0.036], [face + depth / 2 + 0.002, y, z], { color: y === bottom + 0.29 ? inside : PAINT.salie });
      p.block(STUFF.verf(), [0.012, h, each], [maxX - 0.006, bottom, z], { color: inside });
      buildCrockery(p, face, bottom + 0.02, z);
      continue;
    }
    p.block(STUFF.verf(), [depth - 0.022, h, each - 0.002], [face + 0.022 + (depth - 0.022) / 2, bottom, z], { color: '#59615a', bevel: 0.002 });
    p.put(facing(shaker(each - 0.006, h - 0.006)), STUFF.verf(), [face + 0.01, bottom + h / 2, z], { color: PAINT.salie });
    p.put(facing(knob(0.015)), STUFF.chroom(), [face, bottom + 0.075, z + (i % 2 ? -1 : 1) * (each / 2 - 0.035)], { color: BRASS });
  }
  // De afzuigkap: een schuine kap van staal onder een koker.
  const z = minZ + (hood + 0.5) * each;
  const cap = new THREE.CylinderGeometry(0.17, each * 0.7, 0.26, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
  cap.computeVertexNormals();
  p.put(inMetres(cap.scale((depth - 0.01) / (each * 0.99), 1, 0.99)), STUFF.staal(), [face + depth / 2, bottom + 0.2, z], { color: STEEL });
  p.block(STUFF.staal(), [depth - 0.004, 0.07, each - 0.01], [face + depth / 2, bottom, z], { color: STEEL, bevel: 0.003 });
  p.block(STUFF.staal(), [0.16, h - 0.33, 0.22], [face + depth / 2 + 0.04, bottom + 0.33, z], { color: STEEL });
  p.block(STUFF.mat(), [depth - 0.05, 0.004, each - 0.06], [face + depth / 2, bottom - 0.002, z], { color: '#55534f' });
  // Een lijst bovenop.
  for (const [from, to] of [[minZ, minZ + hood * each], [minZ + (hood + 1) * each, counter.endZ]] as const) {
    p.block(STUFF.verf(), [depth + 0.02, 0.022, to - from], [maxX - depth / 2 - 0.01, top - 0.004, (from + to) / 2], { color: PAINT.salie, bevel: 0.006 });
  }
}

/** Borden, kommen en glazen op twee planken. `z` is het midden van de kast. */
function buildCrockery(p: Piece, face: number, low: number, z: number): void {
  const glazed = STUFF.glad();
  const plate = (r: number) => turned([[0, 0.002], [r * 0.55, 0], [r * 0.62, 0.003], [r, 0.014], [r * 0.99, 0.0165], [r * 0.64, 0.0065], [0, 0.005]], 28);
  const bowl = (r: number) => turned([[0, 0.003], [r * 0.45, 0], [r * 0.5, 0.005], [r * 0.85, r * 0.5], [r, r * 0.95], [r * 0.95, r * 0.95], [r * 0.78, r * 0.5], [0, 0.01]], 26);
  const mid = face + 0.18;
  for (let i = 0; i < 7; i++) p.put(plate(0.125), glazed, [mid, low + i * 0.0085, z - 0.13], { color: i % 3 === 1 ? '#c8d2d3' : WHITE });
  for (let i = 0; i < 4; i++) p.put(bowl(0.072), glazed, [mid - 0.03, low + i * 0.021, z + 0.11], { color: ['#7f97a5', WHITE, '#c79a5a', WHITE][i]! });
  const up = low + 0.29;
  for (let i = 0; i < 4; i++) p.put(cup(0.036, 0.08), glazed, [mid - 0.06 + (i % 2) * 0.1, up, z - 0.19 + i * 0.075], { turn: [0, i * 1.3, 0], color: ['#7f97a5', WHITE, '#a8583f', '#d8c08a'][i]! });
  p.put(turned([[0, 0], [0.05, 0], [0.066, 0.02], [0.072, 0.07], [0.05, 0.115], [0.036, 0.13], [0.042, 0.155], [0.037, 0.155], [0.03, 0.13], [0, 0.12]], 28), glazed, [mid - 0.03, up, z + 0.17], { color: '#dfe4e2' });
}

/** Een kopje met een oor. */
const cup = (r: number, h: number) => join([
  turned([[0, 0.002], [r * 0.62, 0], [r * 0.7, 0.004], [r * 0.95, h * 0.45], [r, h * 0.985], [r * 0.95, h], [r * 0.9, h * 0.97], [r * 0.84, h * 0.4], [r * 0.5, 0.007], [0, 0.007]], 24),
  tube([[r * 0.9, h * 0.82, 0], [r * 1.42, h * 0.8, 0], [r * 1.55, h * 0.5, 0], [r * 1.2, h * 0.24, 0], [r * 0.86, h * 0.22, 0]], r * 0.1, 8, 14),
]);

/** Een bolle koelkast uit de jaren vijftig, vol magneten. */
function buildFridge(p: Piece): void {
  const { depth, height: h, width, z } = fridge;
  const face = maxX - depth;
  const cream = '#dfe5da';
  const deep = depth - 0.06;
  p.put(soft(deep, h - 0.07, width - 0.01, { round: 0.045, bulge: 0, step: 0.2 }), STUFF.emaille(), [maxX - deep / 2, h / 2 + 0.025, z], { color: cream });
  for (const [bottom, top] of [[0.09, 1.235], [1.25, h - 0.015]] as const) {
    p.put(soft(0.075, top - bottom, width - 0.012, { round: 0.034, bulge: 0.004, step: 0.09 }), STUFF.emaille(), [face + 0.0415, (bottom + top) / 2, z], { color: cream });
  }
  p.block(STUFF.mat(), [0.02, 0.012, width - 0.05], [face + 0.05, 1.237, z], { color: '#55534f' });
  p.block(STUFF.mat(), [0.5, 0.09, width - 0.05], [maxX - 0.33, 0, z], { color: DARK });
  for (const [y, long] of [[1.4, 0.2], [1.02, 0.26]] as const) p.put(facing(barHandle(long, 0.04, 0.0085).rotateZ(Math.PI / 2)), STUFF.chroom(), [face - 0.001, y, z - width / 2 + 0.085], { color: CHROME });
  p.block(STUFF.chroom(), [0.006, 0.018, 0.13], [face - 0.002, 1.66, z + 0.14], { color: CHROME, bevel: 0.002 });
  // Tekeningen, een boodschappenlijstje en een ansichtkaart, elk onder een magneet.
  const paper = plain('#ffffff', 0.9, 0, { vertexColors: true, patches: 0.02, side: THREE.DoubleSide });
  const note = (y: number, at: number, w: number, tall: number, lean: number, color: (u: number, v: number) => string, magnet: string) => {
    const page = sheet(fine(24), fine(24), [w, tall], (u, v) => [-0.003 - 0.011 * (1 - v) ** 2 * (0.4 + 0.6 * u), (v - 1) * tall, (0.5 - u) * w]);
    p.put(page, paper, [face - 0.001, y, z + at], { turn: [lean, 0, 0], color: ({ y: py, z: pz }) => color(0.5 - pz / w, 1 + py / tall) });
    p.put(facing(turned([[0.011, 0], [0.011, 0.004], [0.008, 0.007], [0, 0.0075]], 16).rotateX(Math.PI / 2)), STUFF.glad(), [face - 0.003, y - 0.014, z + at], { color: magnet });
  };
  note(1.13, 0.1, 0.19, 0.25, 0.05, (u, v) => {
    // Een kindertekening: een huis in de zon.
    if (Math.hypot(u - 0.8, (v - 0.82) * 1.3) < 0.11) return '#e6b93a';
    if (v < 0.24) return '#7c9a4c';
    if (u > 0.2 && u < 0.62 && v < 0.55) return u > 0.36 && u < 0.46 && v < 0.42 ? '#4c6c88' : '#b5503c';
    if (v >= 0.55 && v < 0.76 - Math.abs(u - 0.41) * 0.9) return '#6b4632';
    return '#f0ebdd';
  }, '#a8402f');
  note(0.83, 0.17, 0.1, 0.17, -0.04, (u, v) => ((v * 9) % 1 < 0.24 && u > 0.12 && u < 0.5 + 0.35 * Math.abs(Math.sin(Math.floor(v * 9) * 7)) && v < 0.9 ? '#56606c' : '#f2ecd6'), '#3f6a86');
  note(1.19, -0.1, 0.13, 0.09, -0.06, (u, v) => (v > 0.45 ? '#9fbccb' : v > 0.38 ? '#d9cfa8' : Math.abs(u - 0.5) < 0.1 ? '#8c4a38' : '#5d7d95'), '#c79a3f');
  note(1.6, 0.02, 0.1, 0.1, 0.09, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.3 ? '#c06a4a' : '#e8dcc0'), '#5f7a4c');
}

function buildTable(p: Piece): void {
  const { x, z, width, depth, top, thickness } = table;
  const wood = STUFF.eiken();
  const tone = '#c4a480';
  // Vijf planken, met een kops stuk aan elk eind.
  const [ends, plank] = [0.09, depth / 5];
  for (let i = 0; i < 5; i++) p.block(wood, [width - ends * 2 - 0.002, thickness, plank - 0.0012], [x, top - thickness, z - depth / 2 + (i + 0.5) * plank], { color: new THREE.Color(tone).offsetHSL(0.006 * wobble(i * 3, 0, 1), 0, 0.02 * wobble(i * 5, 2, 0)), bevel: 0.0035 });
  for (const s of [-1, 1]) p.block(wood, [ends, thickness, depth], [x + (s * (width - ends)) / 2, top - thickness, z], { color: tone, bevel: 0.006 });
  const under = top - thickness;
  for (const s of [-1, 1]) {
    p.block(STUFF.verf(), [width - 0.2, 0.066, 0.022], [x, under - 0.066, z + s * (depth / 2 - 0.08)], { color: PAINT.wit });
    p.block(STUFF.verf(), [0.022, 0.066, depth - 0.2], [x + s * (width / 2 - 0.08), under - 0.066, z], { color: PAINT.wit });
  }
  for (const leg of tableLegs()) {
    // Vierkant bij het blad, daaronder gedraaid.
    p.block(STUFF.verf(), [0.076, 0.13, 0.076], [leg.x, under - 0.13, leg.z], { color: PAINT.wit });
    p.put(turned([[0.019, 0], [0.024, 0.006], [0.026, 0.03], [0.021, 0.05], [0.025, 0.07], [0.036, 0.36], [0.039, 0.46], [0.034, 0.5], [0.024, 0.515], [0.034, 0.535], [0.034, 0.55], [0.028, 0.56], [0.03, under - 0.13]], 20), STUFF.verf(), [leg.x, 0, leg.z], { color: PAINT.wit });
  }
  // Wat er na de lunch bleef liggen, allemaal laag.
  const y = top;
  p.put(sheet(fine(14), fine(10), [0.42, 0.3], (u, v) => [(u - 0.5) * 0.42, 0.0025 + 0.002 * (1 + wobble(u * 5, 0, v * 5)), (0.5 - v) * 0.3]), STUFF.linnen(), [x - 0.43, y, z + 0.14], { turn: [0, 0.06, 0], color: ({ x: at, z: az }) => (Math.abs(Math.abs(at) - 0.18) < 0.006 || Math.abs(Math.abs(az) - 0.12) < 0.006 ? '#6b8396' : '#d9d2bf') });
  p.put(turned([[0, 0.002], [0.055, 0], [0.062, 0.003], [0.1, 0.014], [0.099, 0.0165], [0.064, 0.0065], [0, 0.005]], 32), STUFF.glad(), [x - 0.42, y + 0.005, z + 0.13], { color: ({ x: at, z: az }) => (Math.abs(Math.hypot(at, az) - 0.092) < 0.004 ? '#5f7f98' : WHITE) });
  p.put(cup(0.036, 0.064), STUFF.glad(), [x - 0.58, y + 0.004, z + 0.01], { turn: [0, 2.4, 0], color: '#a8583f' });
  p.put(new THREE.CircleGeometry(0.032, fine(20)).rotateX(-Math.PI / 2), plain('#2c1a10', 0.12, 0, { patches: 0 }), [x - 0.58, y + 0.05, z + 0.01]);
  // De krant, opengevouwen en een beetje bol.
  const page = (side: 1 | -1) => sheet(fine(20), fine(26), [0.24, 0.33], (u, v) => [side * (side > 0 ? u : 1 - u) * 0.235, 0.004 + 0.012 * Math.sin(Math.PI * (side > 0 ? u : 1 - u) ** 0.7) + 0.0015 * wobble(u * 6, side, v * 4), (0.5 - v) * 0.33]);
  for (const side of [-1, 1] as const) {
    p.put(page(side), plain('#ffffff', 0.92, 0, { vertexColors: true, patches: 0.04, side: THREE.DoubleSide }), [x + 0.36, y, z - 0.14], { turn: [0, -0.24, 0], color: ({ x: at, z: az }) => {
      const [u, v] = [Math.abs(at) / 0.235, 0.5 - az / 0.33];
      if (u < 0.06 || u > 0.94 || v < 0.05 || v > 0.95) return '#ddd6c4';
      if (side < 0 && v > 0.56 && v < 0.86 && u < 0.62) return new THREE.Color('#8a8478').offsetHSL(0, 0, 0.12 * wobble(u * 9, v * 9, 1));
      return (v * 26) % 1 < 0.5 && (u * 3) % 1 > 0.08 ? '#a7a194' : '#ddd6c4';
    } });
  }
}

/** Een knopstoel: gedraaide poten met een zitting van biezen. */
function buildChair(p: Piece): void {
  const { size, seat, back } = chair;
  const wood = STUFF.eiken();
  const tone = '#a58468';
  const [at, r] = [size / 2 - 0.022, 0.0165];
  const leg = (h: number, isTall: boolean) => turned([
    [r * 0.72, 0], [r * 0.95, 0.02], [r, 0.1], [r * 0.82, 0.11], [r * 1.12, 0.122], [r * 0.82, 0.134], [r, 0.145], [r, 0.29], [r * 0.82, 0.3], [r * 1.12, 0.312], [r * 0.82, 0.324], [r, 0.335], [r, h - (isTall ? 0.045 : 0.012)],
    ...(isTall ? [[r * 0.6, h - 0.038], [r * 1.05, h - 0.022], [r * 0.9, h - 0.006], [0, h]] as const : [[r * 0.8, h - 0.003], [0, h]] as const),
  ], 14);
  for (const s of [-1, 1]) {
    p.put(leg(seat + 0.012, false), wood, [s * at, 0, at], { color: tone });
    p.put(leg(back, true), wood, [s * (at - 0.004), 0, -at], { color: tone });
  }
  const rung = (from: [number, number], to: [number, number], y: number, thick = 0.0095) => p.put(tube([[from[0], y, from[1]], [(from[0] + to[0]) / 2, y, (from[1] + to[1]) / 2], [to[0], y, to[1]]], thick, 10, 3), wood, [0, 0, 0], { color: tone });
  for (const y of [0.16, 0.3]) {
    rung([-at, at], [at, at], y);
    for (const s of [-1, 1]) rung([s * at, -at], [s * at, at], y - 0.035);
  }
  rung([-at, -at], [at, -at], 0.2);
  // Drie gebogen sporten in de rug, van onder naar boven breder.
  for (const [y, h] of [[0.6, 0.045], [0.73, 0.05], [0.865, 0.06]] as const) {
    const slat = new THREE.BoxGeometry(at * 2 - 0.02, h, 0.011, fine(14), 3, 1);
    const { position } = slat.attributes;
    for (let i = 0; i < position!.count; i++) {
      const u = position!.getX(i) / at;
      position!.setZ(i, position!.getZ(i) - 0.02 * (1 - u * u));
      if (position!.getY(i) > 0) position!.setY(i, position!.getY(i) + 0.01 * (1 - u * u));
    }
    slat.computeVertexNormals();
    p.put(inMetres(slat, 'long'), wood, [0, y, -at], { color: tone });
  }
  // De biezen lopen in vier driehoeken naar het midden toe en zakken daar een beetje door.
  const inner = size / 2 - 0.006;
  const rush = STUFF.riet();
  for (let i = 0; i < 4; i++) {
    const quarter = sheet(fine(12), fine(8), [1, 1], (u, v) => {
      const out = 1 - v;
      const side = (u - 0.5) * 2 * out;
      return [side * inner, seat - 0.012 - 0.018 * (1 - out * out) + 0.004 * Math.cos(Math.PI * side) * out - 0.03 * Math.max(0, out - 0.92) * 8, out * inner];
    });
    const { position, uv } = quarter.attributes;
    for (let k = 0; k < uv!.count; k++) uv!.setXY(k, position!.getX(k) * 1.6, position!.getZ(k) * 1.6);
    p.put(quarter.rotateY((i * Math.PI) / 2), rush, [0, 0, 0], { color: '#dcc493' });
  }
  p.put(soft(size - 0.03, 0.03, size - 0.03, { round: 0.014, bulge: 0, step: 0.1 }), STUFF.mat(), [0, seat - 0.045, 0], { color: '#8f7a52' });
}

/** Een pedaalemmer met een bol deksel. */
function buildBin(p: Piece): void {
  const { r, height: h } = bin;
  p.put(turned([[0, 0], [r * 0.9, 0], [r * 0.93, 0.004], [r * 0.93, 0.03], [r * 0.9, 0.034], [r * 0.9, h - 0.13]], 40), STUFF.staal(), [0, 0, 0], { color: ({ y }) => (y < 0.032 ? DARK : '#b9b7b2') });
  p.put(turned([[r * 0.9, h - 0.13], [r * 0.95, h - 0.128], [r * 0.95, h - 0.108], [r * 0.93, h - 0.104]], 40), STUFF.mat(), [0, 0, 0], { color: DARK });
  p.put(turned([[r * 0.93, h - 0.104], [r * 0.93, h - 0.07], [r * 0.86, h - 0.035], [r * 0.6, h - 0.01], [r * 0.3, h - 0.001], [0, h]], 40), STUFF.staal(), [0, 0, 0], { color: '#cfcdc8' });
  p.put(slab(0.07, 0.014, 0.07, 'flat', 0.005), STUFF.mat(), [0.09, 0.022, -0.17], { turn: [0.1, 2.65, 0], color: DARK });
}

function buildClock(p: Piece): void {
  const y = 1.95;
  p.put(turned([[0, 0], [0.165, 0], [0.17, 0.006], [0.17, 0.028], [0.163, 0.035], [0.152, 0.033], [0.149, 0.02]], 48).rotateX(Math.PI / 2), STUFF.eiken(), [0, y, 0], { color: '#93755a' });
  p.put(new THREE.CircleGeometry(0.15, 48), STUFF.glad(), [0, y, 0.019], { color: '#ece5d2' });
  for (let i = 0; i < 60; i++) {
    const isHour = i % 5 === 0;
    const angle = (i / 60) * Math.PI * 2;
    if (!isHour && quality60(i)) continue;
    p.put(new THREE.PlaneGeometry(isHour ? 0.006 : 0.0022, isHour ? 0.022 : 0.008).translate(0, isHour ? 0.126 : 0.133, 0).rotateZ(angle), STUFF.mat(), [0, y, 0.0195], { color: DARK });
  }
  // Tien voor vier.
  for (const [long, wide, angle] of [[0.075, 0.009, -2.0], [0.115, 0.006, 1.05]] as const) p.put(slab(wide, long, 0.002, 'flat', 0.0006).translate(0, long / 2 - 0.014, 0).rotateZ(angle), STUFF.mat(), [0, y, 0.0235], { color: DARK });
  p.put(knob(0.005), STUFF.chroom(), [0, y, 0.022], { color: BRASS });
}
/** Op een telefoon zijn de minuutstreepjes te klein om te zien. */
const quality60 = (i: number) => fine(4) < 4 && i % 5 !== 0;

function buildPan(p: Piece): void {
  const red = STUFF.emaille();
  const color = '#a3402f';
  const shift = 0.012;
  p.put(turned([[0, 0], [0.108, 0], [0.12, 0.006], [0.127, 0.03], [0.13, 0.135], [0.134, 0.139], [0.13, 0.143]], 40), red, [0, 0.028 - shift, 0], { color: ({ y }) => new THREE.Color(color).multiplyScalar(0.72 + Math.min(0.28, y * 2.4)) });
  p.put(turned([[0.134, 0], [0.135, 0.005], [0.122, 0.012], [0.07, 0.026], [0.02, 0.031], [0, 0.031]], 40), red, [0, 0.171 - shift, 0], { color });
  p.put(turned([[0.009, 0], [0.007, 0.01], [0.017, 0.018], [0.019, 0.025], [0.012, 0.031], [0, 0.032]], 20), STUFF.chroom(), [0, 0.2 - shift, 0], { color: BRASS });
  for (const s of [-1, 1]) p.put(tube([[-0.036, 0, 0.126], [-0.03, 0.004, 0.153], [0, 0.005, 0.162], [0.03, 0.004, 0.153], [0.036, 0, 0.126]], 0.0075, 10, 20), red, [0, 0.142 - shift, 0], { turn: [0, (s * Math.PI) / 2, 0], color });
}

function buildTap(p: Piece): void {
  const chrome = STUFF.chroom();
  p.put(turned([[0.027, 0], [0.027, 0.005], [0.02, 0.01], [0.0165, 0.03], [0.0165, 0.055], [0.012, 0.062], [0.012, 0.075]], 24), chrome, [0, 0, 0], { color: CHROME });
  p.put(tube([[0, 0.06, 0], [0, 0.16, 0], [-0.004, 0.225, 0], [-0.04, 0.262, 0], [-0.1, 0.27, 0], [-0.155, 0.255, 0], [-0.176, 0.222, 0], [-0.178, 0.2, 0]], 0.0105, 14, 40), chrome, [0, 0, 0], { color: CHROME });
  p.put(turned([[0.0135, 0], [0.0135, 0.018], [0.011, 0.02]], 16), chrome, [-0.178, 0.186, 0], { color: CHROME });
  // Twee kruisknoppen.
  for (const s of [-1, 1]) {
    p.put(turned([[0.021, 0], [0.021, 0.004], [0.012, 0.01], [0.01, 0.034], [0, 0.036]], 20), chrome, [0.005, 0, s * 0.085], { color: CHROME });
    for (const turn of [0.4, 0.4 + Math.PI / 2]) p.put(tube([[-0.022, 0, 0], [0, 0, 0], [0.022, 0, 0]], 0.0045, 8, 3), chrome, [0.005, 0.042, s * 0.085], { turn: [0, turn, 0], color: CHROME });
    p.put(turned([[0.01, 0], [0.01, 0.004], [0, 0.0055]], 14), STUFF.glad(), [0.005, 0.045, s * 0.085], { color: s < 0 ? '#b5584a' : '#5d83a3' });
  }
}

/** Voorraadpotten met een deksel. */
function buildJars(p: Piece): void {
  [['#cdbb8c', 0.15], ['#a0674c', 0.18], ['#8fa3ae', 0.21]].forEach(([color, tall], i) => {
    const [h, z, r] = [tall as number, -i * 0.15, 0.057];
    p.put(turned([[0, 0], [r * 0.9, 0], [r, 0.008], [r * 1.02, h * 0.4], [r * 0.96, h - 0.038], [r * 0.84, h - 0.026], [r * 0.84, h - 0.022]], 32), STUFF.glad(), [0, 0, z], { color: ({ y }) => (y < 0.012 ? '#e6dcc4' : new THREE.Color(color as string).offsetHSL(0, 0, 0.02 * wobble(y * 90, i, 0))) });
    p.put(turned([[r * 0.88, 0], [r * 0.9, 0.006], [r * 0.6, 0.014], [0, 0.016]], 32), STUFF.eiken(), [0, h - 0.022, z], { color: '#bf9f7a' });
    p.put(turned([[0.007, 0], [0.012, 0.01], [0.008, 0.017], [0, 0.018]], 16), STUFF.eiken(), [0, h - 0.008, z], { color: '#bf9f7a' });
    // Een etiketje.
    p.put(new THREE.CylinderGeometry(r * 1.026, r * 1.026, 0.038, 16, 1, true, -Math.PI / 2 - 0.42, 0.84), STUFF.mat(), [0, h * 0.42, z], { color: ({ y }) => (Math.abs(y) < 0.003 ? '#5b5148' : '#efe8d4') });
  });
}

function buildFruit(p: Piece): void {
  const bowl = turned([[0, 0.004], [0.06, 0], [0.066, 0.006], [0.062, 0.012], [0.11, 0.03], [0.15, 0.055], [0.168, 0.078], [0.166, 0.082], [0.16, 0.08], [0.142, 0.06], [0.1, 0.036], [0, 0.02]], 44);
  p.put(bowl, STUFF.glad(), [0, 0, 0], { color: ({ x, y, z }) => (y > 0.072 || Math.abs(Math.sin(Math.atan2(x, z) * 9)) * 0.02 > Math.abs(y - 0.052) ? '#6985a0' : WHITE) });
  const random = seededRandom(23);
  const skin = plain('#ffffff', 0.38, 0, { vertexColors: true, patches: 0.1 });
  /** Een appel is hol bij het steeltje. */
  const apple = (r: number, x: number, y: number, z: number, from: string, to: string) => {
    const lean: [number, number, number] = [(random() - 0.5) * 1.1, random() * 6, (random() - 0.5) * 1.1];
    const [green, red] = [new THREE.Color(from), new THREE.Color(to)];
    const body = turned([[0, -0.8], [0.22, -0.88], [0.55, -0.78], [0.86, -0.4], [1, 0.1], [0.93, 0.52], [0.66, 0.83], [0.35, 0.88], [0.14, 0.78], [0, 0.64]].map(([a, b]) => [a! * r, b! * r] as const), 28);
    p.put(body, skin, [x, y, z], { turn: lean, color: (at) => green.clone().lerp(red, THREE.MathUtils.smoothstep(at.x / r + 0.5 * wobble(at.x * 120, at.y * 30, at.z * 120) + at.y / r * 0.3, -0.7, 0.35)) });
    const stem = tube([[0, r * 0.62, 0], [r * 0.03, r * 0.9, 0], [r * 0.14, r * 1.14, 0]], 0.0016, 5, 4).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...lean)));
    p.put(stem, STUFF.mat(), [x, y, z], { color: '#4f3a26' });
  };
  const citrus = (r: number, x: number, y: number, z: number, color: string) => {
    const ball = new THREE.SphereGeometry(r, 28, 20);
    const { position } = ball.attributes;
    for (let i = 0; i < position!.count; i++) {
      const up = position!.getY(i) / r;
      const push = 1 + 0.004 * wobble(position!.getX(i) * 900, position!.getY(i) * 900, position!.getZ(i) * 900) + 0.05 * Math.max(0, Math.abs(up) - 0.93) * 6;
      position!.setXYZ(i, position!.getX(i) * push, position!.getY(i) * push * 0.96, position!.getZ(i) * push);
    }
    ball.computeVertexNormals();
    p.put(ball, skin, [x, y, z], { turn: [0.5, 0.3, 0.7], color });
  };
  apple(0.047, -0.075, 0.082, 0.03, '#b9a548', '#9c2f24');
  apple(0.045, 0.02, 0.083, -0.082, '#8fa04a', '#a99a45');
  apple(0.044, 0.0, 0.13, 0.0, '#b9a548', '#8e2a22');
  citrus(0.045, 0.078, 0.084, 0.0, '#d98a2b');
  citrus(0.043, 0.022, 0.08, 0.082, '#dc9330');
  citrus(0.036, -0.062, 0.078, -0.062, '#d9bf3f');
}

function buildShelf(p: Piece): void {
  p.block(STUFF.eiken(), [0.9, 0.032, 0.155], [0, 1.385, 0], { color: '#bf9f7a', bevel: 0.005 });
  // Twee gebogen ijzeren steunen onder de plank.
  for (const x of [-0.34, 0.34]) {
    p.put(tube([[x, 1.24, -0.072], [x, 1.33, -0.066], [x, 1.37, -0.03], [x, 1.378, 0.05]], 0.0065, 8, 16), STUFF.mat(), [0, 0, 0], { color: DARK });
    p.put(slab(0.018, 0.15, 0.006, 'flat', 0.002), STUFF.mat(), [x, 1.31, -0.077], { color: DARK });
  }
  ['#ece8dd', '#7f97a5', '#ece8dd', '#b0664a'].forEach((color, i) => {
    p.put(cup(0.044, 0.09), STUFF.glad(), [-0.32 + i * 0.21, 1.417, 0.01], { turn: [0, [0.5, -0.4, 0.9, 0.2][i]!, 0], color: ({ y }) => (y > 0.083 && i % 2 === 0 ? '#5f7f98' : color) });
  });
}

/** De dichte deur naar de hal, met een koperen knop. */
function buildInnerDoor(p: Piece, handle: Piece): void {
  p.put(panelled(innerDoor.width - 0.012, innerDoor.height - 0.008, { thick: 0.028 }), STUFF.verf(), [innerDoor.x, 0.005, minZ - 0.008], { color: '#dcd6c6' });
  handle.put(turned([[0.026, 0], [0.026, 0.004], [0.012, 0.009], [0.009, 0.03], [0.02, 0.038], [0.027, 0.05], [0.024, 0.062], [0.012, 0.069], [0, 0.07]], 28).rotateX(Math.PI / 2), STUFF.chroom(), [0, 1, -0.06], { color: BRASS });
  handle.put(slab(0.036, 0.15, 0.004, 'flat', 0.0015), STUFF.chroom(), [0, 0.98, -0.059], { color: BRASS });
}
