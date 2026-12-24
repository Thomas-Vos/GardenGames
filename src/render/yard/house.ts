import * as THREE from 'three';
import { yardLayout } from '../../maps/yardLayout';
import { wallLamp } from '../lamps';
import { drum, inMetres, slab } from '../metric';
import { buildWindow, type WindowOptions } from '../panes';
import { plain, surface } from '../surface';
import { CREAM, GREEN, around, block, bluestone, creeper, flat, group, iron, isRich, oldWood, paint, put, timber, toned, yellowBrick, zinc, type Hole } from './kit';
import { downpipe, gutter, soldiers } from './sheds';
import { coil } from './tools';

const { house } = yardLayout;
/** Zo diep staan de kozijnen in de muur. */
const REVEAL = 0.09;
const OVERHANG = 0.35;

/** De gevel als plat vlak: x loopt langs de muur van de achterkant van de tuin naar de heg, y omhoog en z naar de tuin toe. */
const along = (z: number) => z - house.minZ;

/** Het grote huis van gele IJsselsteen, met een pannendak, een dakkapel en dakramen. Je kunt er niet in. */
export function buildHouse(root: THREE.Object3D): void {
  const { front, minZ, maxZ, depth, eaves, ridge, doors } = house;
  const long = maxZ - minZ;
  const face = group(root, 'huis', front, 0, minZ, -Math.PI / 2);
  const brick = yellowBrick();

  // --- Gevel, met de kozijnen een halve steen naar binnen ---
  const garden: Hole = { left: along(doors.z) - doors.width / 2, right: along(doors.z) + doors.width / 2, low: 0.14, high: 2.32 };
  const pane = (z: number, w: number, low: number, high: number): Hole => ({ left: along(z) - w / 2, right: along(z) + w / 2, low, high });
  const windows: readonly (readonly [Hole, Partial<WindowOptions>])[] = [
    [pane(0.7, 1.3, 1.05, 2.32), { columns: 2, bars: [1, 2], style: 'keuken', seed: 3, curtains: 0.12 }],
    [pane(5.7, 1.4, 1.05, 2.32), { columns: 2, bars: [1, 2], style: 'woonkamer', seed: 8, curtains: 0.28, lit: true }],
    [pane(9.4, 1.7, 1.05, 2.32), { columns: 2, bars: [1, 2], style: 'woonkamer', seed: 5, curtains: 0.3 }],
    [pane(12.2, 1, 1.05, 2.32), { bars: [1, 2], style: 'slaapkamer', seed: 6, curtains: 0.5 }],
    [pane(-5.9, 0.6, 1.4, 2.2), { style: 'slaapkamer', seed: 9, curtains: 0.8 }],
  ];
  const holes = [garden, ...windows.map(([hole]) => hole)];
  /** Vocht vanaf de grond, strepen onder de vensterbanken en een schone strook onder de goot. */
  const stain = ({ x, y }: THREE.Vector3) => {
    const wet = THREE.MathUtils.clamp(1 - y / 0.5, 0, 1);
    const run = holes.some((hole) => hole.low > 0.5 && x > hole.left - 0.1 && x < hole.right + 0.1 && y < hole.low) ? 0.15 : 0;
    return 1.02 - 0.26 * wet - run + 0.05 * Math.sin(x * 1.3) * Math.sin(y * 2.1 + x);
  };
  for (const { left, right, low, high } of around(long, eaves, holes)) {
    const [columns, rows] = [Math.max(1, Math.round((right - left) / 0.6)), Math.max(1, Math.round((high - low) / 0.3))];
    const shape = new THREE.PlaneGeometry(right - left, high - low, columns, rows).translate((left + right) / 2, (low + high) / 2, 0);
    put(face, toned(inMetres(shape), stain), brick).castShadow = false;
  }
  put(face, toned(block(0, long, 0, eaves, -depth, -0.17), 1), brick);
  for (const hole of holes) {
    for (const [x0, x1] of [[hole.left - 0.01, hole.left], [hole.right, hole.right + 0.01]] as const) put(face, toned(block(x0, x1, hole.low, hole.high, -0.17, -0.001), 0.82), brick);
    put(face, toned(block(hole.left, hole.right, hole.high, hole.high + 0.01, -0.17, -0.001), 0.6), brick);
    soldiers(face, 'baksteenGeel', (hole.left + hole.right) / 2, hole.high, hole.right - hole.left + 0.21, 0.004);
  }
  // De plint is gecementeerd en steekt iets uit.
  for (const { left, right } of around(long, 0.2, [{ ...garden, low: 0, high: 1 }])) {
    put(face, toned(slab(right - left, 0.26, 0.022, 'flat', 0.004), 0.62), surface('tegel', { vertexColors: true }), (left + right) / 2, 0.12, 0.006);
  }
  for (const [hole, options] of windows) {
    const [w, h] = [hole.right - hole.left, hole.high - hole.low];
    const frame = buildWindow({ width: w, height: h, color: CREAM, sash: GREEN, sill: false, proud: 0.055, ...options });
    frame.position.set((hole.left + hole.right) / 2, (hole.low + hole.high) / 2, -REVEAL);
    face.add(frame);
    put(face, slab(w + 0.14, 0.05, REVEAL + 0.07, 'flat', 0.007), bluestone(), (hole.left + hole.right) / 2, hole.low - 0.022, -REVEAL / 2 + 0.03).rotation.x = 0.07;
  }
  gardenDoors(face, garden);

  // --- Kleine dingen aan de muur ---
  const lamp = wallLamp();
  lamp.position.set(along(4.25), 2.09, 0.002);
  face.add(lamp);
  for (const z of [1.72, 4.62, 8]) {
    // Een rooster om de kruipruimte te luchten.
    put(face, slab(0.21, 0.1, 0.012, 'flat', 0.002), iron(), along(z), 0.4, 0.004);
    for (let i = 0; i < 4; i++) flat(put(face, slab(0.17, 0.007, 0.004, 'flat', 0.001), plain('#0c0c0c', 1), along(z), 0.37 + i * 0.02, 0.0115));
  }
  // De buitenkraan, met de tuinslang ernaast aan een haak.
  const brass = plain('#a88a4c', 0.35, 0.9, { patches: 0.3 });
  const tap = group(face, 'kraan', along(1.72), 0.62, 0);
  put(tap, drum(0.026, 0.026, 0.008, 16).rotateX(Math.PI / 2), brass, 0, 0, 0.004);
  put(tap, drum(0.011, 0.011, 0.06, 12).rotateX(Math.PI / 2), brass, 0, 0, 0.036);
  put(tap, drum(0.0095, 0.0095, 0.05, 12), brass, 0, -0.02, 0.066);
  put(tap, slab(0.052, 0.009, 0.012, 'flat', 0.003), brass, 0, 0.034, 0.05);
  put(tap, drum(0.005, 0.005, 0.03, 8), brass, 0, 0.018, 0.05);
  coil(face, along(1.72), 1.32, 0.16, 0.0085, plain('#3f5b39', 0.5), 6);

  // --- Klimop in de schaduw ---
  for (const [z, width, height, seed, coverage] of [[4.62, 0.72, 2.2, 6, 0.6], [7.75, 1.5, 2.7, 11, 0.66]] as const) {
    creeper(face, along(z), 0.02, 0.012, { width, height, seed, coverage });
  }

  buildRoof(face, long, eaves, ridge, depth);

  // De regenpijp komt in de regenton uit.
  const barrel = along(6.6);
  downpipe(face, barrel, eaves - 0.24, 1.09, OVERHANG + 0.05);
  put(face, drum(0.033, 0.033, 0.14, 14).rotateX(-0.62), zinc(), barrel, 1.045, 0.082);
}

/** Openslaande tuindeuren met een houten paneel onderin. */
function gardenDoors(face: THREE.Object3D, hole: Hole): void {
  const [w, h] = [hole.right - hole.left, hole.high - hole.low];
  const middle = (hole.left + hole.right) / 2;
  const doors = buildWindow({ width: w, height: h, columns: 2, bars: [1, 3], color: CREAM, sash: GREEN, sill: false, proud: 0.055, style: 'woonkamer', seed: 2, curtains: 0.22 });
  doors.position.set(middle, hole.low + h / 2, -REVEAL);
  face.add(doors);
  const leaf = (w - 0.194) / 2;
  for (const hand of [-1, 1]) {
    const x = middle + hand * (leaf / 2 + 0.035);
    put(face, timber(leaf - 0.09, 0.42, 0.02, 'long', 0.003), paint(GREEN), x, hole.low + 0.31, -REVEAL + 0.026);
    // Een verdiept vlak met een lijst eromheen.
    for (const up of [-1, 1]) put(face, timber(leaf - 0.2, 0.014, 0.012, 'long', 0.004), paint(GREEN), x, hole.low + 0.31 + up * 0.14, -REVEAL + 0.039);
    for (const end of [-1, 1]) put(face, timber(0.014, 0.29, 0.012, 'up', 0.004), paint(GREEN), x + end * (leaf / 2 - 0.1), hole.low + 0.31, -REVEAL + 0.039);
    // Kruk met een schild.
    const brass = plain('#a88a4c', 0.35, 0.9, { patches: 0.3 });
    put(face, slab(0.03, 0.17, 0.006, 'flat', 0.002), brass, middle + hand * 0.063, hole.low + 0.93, -REVEAL + 0.043);
    put(face, slab(0.1, 0.016, 0.014, 'flat', 0.005), brass, middle + hand * 0.103, hole.low + 0.96, -REVEAL + 0.075);
    put(face, drum(0.007, 0.007, 0.034, 8).rotateX(Math.PI / 2), brass, middle + hand * 0.063, hole.low + 0.96, -REVEAL + 0.06);
  }
  put(face, slab(w + 0.06, 0.05, 0.2, 'flat', 0.008), bluestone(), middle, hole.low - 0.024, -0.02).rotation.x = 0.03;
}

/** Hoe hoog een dakpan op deze plek is: links een brede holte, rechts een rol. Past op het plaatje `dakpan`. */
function pantile(x: number): number {
  const hollow = (0.3 * (x - 0.36) ** 2) / 0.13;
  const roll = 1.15 * Math.cos(THREE.MathUtils.clamp((x - 0.83) / 0.23, -1.3, 1.3) * (Math.PI / 2)) - 0.15;
  return Math.max(hollow, roll);
}
const PAN = { wide: 0.22, tall: 0.33, wave: 0.042, step: 0.024 };

/** Een stuk van het dakvlak aan de tuinkant met echte golven, want je kijkt er schuin langs omhoog. Op een telefoon is het vlak. */
function tiledSlope(from: number, long: number, slope: number): THREE.BufferGeometry {
  if (!isRich()) return inMetres(new THREE.PlaneGeometry(long, slope).rotateX(-Math.PI / 2).translate(from + long / 2, PAN.wave, -slope / 2), 'flat');
  const spots = [0, 0.42, 0.72, 0.9];
  const columns = Math.ceil(long / PAN.wide);
  const across = Array.from({ length: columns }, (_, i) => spots.map((x) => from + (i + x) * PAN.wide)).flat().concat(from + columns * PAN.wide);
  const rows = Math.ceil(slope / PAN.tall);
  const [positions, uvs, index]: [number[], number[], number[]] = [[], [], []];
  for (let row = 0; row < rows; row++) {
    // Elke rij heeft een eigen onderkant, die op de rij eronder ligt.
    for (const [up, lift] of [[0, PAN.step], [1, 0]] as const) {
      for (const x of across) {
        const s = Math.min(slope, (row + up) * PAN.tall);
        // Geen rij ligt kaarsrecht.
        const sag = 0.006 * Math.sin(x * 2.3 + row) + 0.004 * Math.sin(x * 9.1 + row * 2.7);
        positions.push(x, lift + PAN.wave * pantile((x / PAN.wide) % 1) + sag, -s - (up ? 0 : sag * 0.8));
        uvs.push(x, s);
      }
    }
  }
  const n = across.length;
  for (let line = 0; line < rows * 2 - 1; line++) {
    for (let i = 0; i < n - 1; i++) {
      const [a, b, c, d] = [line * n + i, line * n + i + 1, (line + 1) * n + i, (line + 1) * n + i + 1];
      index.push(a, b, c, b, d, c);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shape.setIndex(index);
  const separate = shape.toNonIndexed();
  separate.computeVertexNormals();
  return separate;
}

function buildRoof(face: THREE.Object3D, long: number, eaves: number, ridge: number, depth: number): void {
  const { rise, half } = { rise: ridge - eaves, half: depth / 2 };
  const pitch = Math.atan2(rise, half);
  const slope = (half + OVERHANG) / Math.cos(pitch);
  const roof = group(face, 'dak');
  const trim = paint(CREAM);
  const tiles = surface('dakpan', { relief: 0.55 });
  /** Een vlak dat op het dak ligt: x langs de goot, -z langs het dak omhoog vanaf de goot, y eruit. */
  const plane = group(roof, 'dak', 0, ridge - (half + OVERHANG) * Math.tan(pitch) + 0.05, OVERHANG);
  plane.rotation.x = pitch;
  // In drie stukken, want van dichtbij zie je er hooguit één.
  const part = Math.ceil((long + 0.5) / 3 / PAN.wide) * PAN.wide;
  for (let i = 0; i < 3; i++) flat(put(plane, tiledSlope(i * part, Math.min(part, long + 0.5 - i * part), slope), tiles, -0.25, 0.012, 0)).userData.apart = true;
  // Het dakbeschot, en de achterkant van het huis die niemand ziet.
  put(plane, timber(long + 0.46, 0.05, slope, 'long'), oldWood(), long / 2, -0.03, -slope / 2 + 0.01);
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, eaves), new THREE.Vector2(-depth, eaves), new THREE.Vector2(-half, ridge)]), { depth: long, bevelEnabled: false }).rotateY(-Math.PI / 2);
  put(roof, toned(inMetres(gable.translate(long, 0, 0)), 0.98), yellowBrick());
  const back = put(roof, inMetres(new THREE.PlaneGeometry(long + 0.5, slope)), tiles, long / 2, ridge - (half / 2) * Math.tan(pitch), -half - half / 2);
  back.rotation.set(Math.PI / 2 - pitch, Math.PI, 0, 'YXZ');

  // Boeiboord, dakgoot en de planken onder het overstek.
  const low = plane.position.y;
  put(roof, timber(long + 0.5, 0.2, 0.026, 'long', 0.004), trim, long / 2, low - 0.075, OVERHANG - 0.03);
  put(roof, timber(long + 0.46, 0.02, OVERHANG, 'long', 0.003), trim, long / 2, low - 0.165, OVERHANG / 2 - 0.02);
  gutter(roof, long + 0.5, long / 2, low - 0.005, OVERHANG + 0.055, 0.072);
  // Nokvorsten, elk een stukje over de vorige, in een bed van specie.
  const caps = Math.round((long + 0.5) / 0.37);
  put(roof, slab(long + 0.4, 0.09, 0.2, 'flat', 0.02), plain('#7d776b', 1), long / 2, ridge + 0.07, -half);
  for (let i = 0; i < caps; i++) {
    const x = -0.25 + ((i + 0.5) * (long + 0.5)) / caps;
    flat(put(roof, drum(0.125, 0.14, 0.41, isRich() ? 14 : 6, true, Math.PI, Math.PI).rotateZ(Math.PI / 2 + 0.014).rotateX(Math.PI), surface('dakpan', { relief: 0.15, side: THREE.DoubleSide }), x, ridge + 0.1, -half));
  }
  for (const end of [-0.23, long + 0.23]) put(plane, timber(0.03, 0.2, slope, 'long', 0.004), trim, end, -0.02, -slope / 2);

  const lead = plain('#6d7276', 0.55, 0.35, { patches: 0.3 });
  // --- Dakramen ---
  for (const z of [-6.2, 7.6, 10.4]) {
    const at = 4.05;
    flat(put(plane, slab(0.98, 0.012, 1.36, 'flat', 0.003), lead, along(z), 0.058, -at));
    const light = buildWindow({ width: 0.78, height: 1.12, color: '#45484a', sill: false, proud: 0.05, style: 'slaapkamer', seed: Math.round(z + 20), curtains: 0.12 });
    light.rotation.x = -Math.PI / 2;
    light.position.set(along(z), 0.068, -at);
    plane.add(light);
  }

  // --- Dakkapel: zinken wangen, een geschilderde voorkant met drie ramen en een plat dak ---
  const [left, right, near, bottom, top] = [along(0.9), along(5.1), -1.3, eaves + 0.62, eaves + 2.45];
  const [middle, wide] = [(left + right) / 2, right - left];
  put(roof, inMetres(new THREE.BoxGeometry(wide, top - bottom + 0.6, 3.4)), zinc(), middle, (top + bottom) / 2 - 0.3, near - 1.7);
  const skin = group(roof, 'dakkapel', left, bottom, near);
  put(skin, slab(wide + 0.02, top - bottom, 0.03, 'flat', 0.003), trim, wide / 2, (top - bottom) / 2, 0.01);
  const lights = buildWindow({ width: wide - 0.44, height: 1.28, columns: 3, bars: [1, 1], color: CREAM, sash: GREEN, sill: false, proud: 0.06, style: 'slaapkamer', seed: 17, curtains: 0.35 });
  lights.position.set(wide / 2, 0.98, 0.026);
  skin.add(lights);
  put(skin, timber(wide - 0.3, 0.03, 0.11, 'long', 0.006), trim, wide / 2, 0.325, 0.065);
  put(skin, slab(wide + 0.3, 0.012, 0.36, 'flat', 0.004), lead, wide / 2, 0.035, 0.15).rotation.x = pitch;
  put(roof, slab(wide + 0.44, 0.2, 3.5, 'flat', 0.004), trim, middle, top + 0.1, near - 1.52);
  put(roof, slab(wide + 0.5, 0.04, 3.56, 'flat', 0.006), zinc(), middle, top + 0.215, near - 1.52);

  // --- Schoorsteen met lood om de voet en twee potten ---
  const [x, z] = [along(8.6), -half + 0.1];
  put(roof, toned(block(x - 0.42, x + 0.42, ridge - 0.7, ridge + 1.02, z - 0.32, z + 0.32), ({ y }) => 0.95 - 0.35 * THREE.MathUtils.clamp((y - ridge - 0.6) / 0.42, 0, 1)), yellowBrick());
  put(roof, toned(block(x - 0.46, x + 0.46, ridge + 0.82, ridge + 0.89, z - 0.36, z + 0.36), 0.6), yellowBrick());
  put(roof, toned(slab(0.98, 0.07, 0.78, 'flat', 0.01), 0.6), surface('tegel', { vertexColors: true }), x, ridge + 1.05, z);
  put(roof, slab(0.92, 0.34, 0.72, 'flat', 0.012), lead, x, ridge - 0.2, z);
  for (const off of [-0.2, 0.2]) {
    put(roof, drum(0.09, 0.115, 0.34, isRich() ? 18 : 8), surface('terracotta'), x + off, ridge + 1.25, z);
    put(roof, drum(0.1, 0.1, 0.03, isRich() ? 18 : 8), surface('terracotta'), x + off, ridge + 1.41, z);
  }
}
