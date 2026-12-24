import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { layout } from '../maps/layout';
import { soldierCourse, soldierJoints } from './brickwork';
import { ivy } from './climbers';
import { board, craft, lathe, shaded } from './joinery';
import { earthMaterial, limb } from './foliage';
import { drum, inMetres, slab } from './metric';
import { buildWindow } from './panes';
import { plant, type PlantKind } from './plants';
import { quality } from './quality';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

/** De blauw geverfde schuur achter in de lobbytuin, met alles wat eraan hangt, en de poort ernaast. */

const { bounds: { minX, maxX, minZ } } = layout;
const GATE_WIDTH = 2.2;
const SHED = { right: maxX - GATE_WIDTH, height: 2.5, depth: 2.4 };
const isRich = () => quality().detail > 0.5;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const iron = () => surface('gietijzer', { rough: 0.85 });

let painted: THREE.MeshStandardMaterial | null = null;

/** Muurverf over dezelfde steen als die van het huis: één kleur, met de steen en de voeg eronder nog te zien, en hier en daar kaal. */
function paintedBrick(): THREE.MeshStandardMaterial {
  return (painted ??= surface('baksteenGrijs', {
    grime: 0.7,
    patches: 0.1,
    key: 'geverfde steen',
    extend: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        float stoneLight = dot( diffuseColor.rgb, vec3( 0.3, 0.5, 0.2 ) );
        float peeling = placeNoise( vPlace * vec3( 7.0, 11.0, 7.0 ) ) * 0.45 + placeNoise( vPlace * 23.0 ) * 0.33 + placeNoise( vPlace * vec3( 60.0, 90.0, 60.0 ) ) * 0.22;
        // Onderaan en op de hoge kanten van de steen slijt de verf het eerst.
        peeling += 0.09 * ( 1.0 - smoothstep( 0.0, 0.55, vPlace.y ) ) + 0.5 * ( stoneLight - 0.2 );
        float washed = placeNoise( vPlace * vec3( 2.6, 0.7, 2.6 ) );
        vec3 coat = mix( vec3( 0.118, 0.155, 0.18 ), vec3( 0.165, 0.206, 0.23 ), washed ) * ( 0.62 + 1.75 * stoneLight );
        diffuseColor.rgb = mix( coat, diffuseColor.rgb * vec3( 1.0, 0.94, 0.86 ), smoothstep( 0.655, 0.685, peeling ) );`);
    },
  }));
}

export function backShed(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'schuur';
  const width = SHED.right - minX;
  const middle = (SHED.right + minX) / 2;
  const walls = craft('muur van de schuur');
  walls.add(slab(width, SHED.height, SHED.depth, 'flat', 0.004), paintedBrick(), middle, SHED.height / 2, minZ - SHED.depth / 2);
  root.add(walls.root, roofEdge(), shedWindow(), wallRack(), tools(), insectHotel());

  // Een regenpijp van zink naast de poort.
  const pipe = craft('regenpijp van de schuur');
  const zinc = surface('zink');
  const at = SHED.right - 0.16;
  pipe.add(limb([v(at, 0.05, minZ + 0.045), v(at, 0.4, minZ + 0.045), v(at, 2.42, minZ + 0.045), v(at, 2.52, minZ + 0.06)], () => 0.036, isRich() ? 18 : 10, zinc), zinc);
  for (const y of [0.34, 1.32, 2.28]) pipe.add(drum(0.041, 0.041, 0.024, 18), zinc, at, y, minZ + 0.045);
  root.add(pipe.root);

  // Klimop in de hoek bij de schutting, tot over de dakrand.
  const corner = ivy({ width: 1.75, height: 2.45, seed: 4, coverage: 0.85 });
  corner.position.set(minX + 0.9, 0, minZ);
  const over = ivy({ width: 1.5, height: 0.4, seed: 9, coverage: 0.85, hanging: true });
  over.position.set(minX + 0.95, 2.29, minZ + 0.255);
  const side = ivy({ width: 0.9, height: 1.75, seed: 12, coverage: 0.75 });
  side.position.set(minX, 0, minZ + 0.5);
  side.rotation.y = Math.PI / 2;
  root.add(corner, over, side);
  return root;
}

/** Een houten boeiboord met een zinken kraal erop, en daarachter het dakleer. De maten staan ook in de map. */
function roofEdge(): THREE.Group {
  const { root, add } = craft('dak van de schuur');
  const [left, right] = [minX - 0.15, SHED.right + 0.15];
  const [width, front] = [right - left, minZ + 0.25];
  const random = seededRandom(31);
  const paint = surface('geverfdHout', { tint: '#4b5459' });
  const zinc = surface('zink');
  const parts = 4;
  for (let i = 0; i < parts; i++) {
    const [each, x] = [width / parts, left + ((i + 0.5) * width) / parts];
    add(slab(each - 0.004, 0.15, 0.024, 'long', 0.004), paint, x, 2.565, front - 0.014).rotation.z = (random() - 0.5) * 0.002;
    add(slab(each - 0.002, 0.034, 0.052, 'long', 0.007), zinc, x, 2.65, front - 0.016 + (random() - 0.5) * 0.002).rotation.set(0.06, 0, (random() - 0.5) * 0.002);
  }
  for (const z of [0.052, 0.155]) add(slab(width - 0.02, 0.014, 0.1, 'long', 0.003), paint, (left + right) / 2, 2.498, minZ + z);
  add(inMetres(new THREE.PlaneGeometry(width, SHED.depth + 0.4).rotateX(-Math.PI / 2)), surface('bitumen'), (left + right) / 2, 2.645, front - 0.04 - (SHED.depth + 0.4) / 2);
  // Het dak zelf, voor de schaduw.
  add(new THREE.BoxGeometry(width - 0.02, 0.1, SHED.depth + 0.3), plain('#2a2c2d', 1), (left + right) / 2, 2.56, front - 0.06 - (SHED.depth + 0.3) / 2);
  add(drum(0.05, 0.05, 0.4, 16), zinc, -4.1, 2.8, minZ - 1.1);
  return root;
}

function shedWindow(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'raam van de schuur';
  const [x, width, height, middle] = [-1, 1.9, 1.05, 1.45];
  const pane = buildWindow({ width, height, columns: 2, bars: [1, 2], style: 'schuur', seed: 5, curtains: 0, color: '#dfdccf', sash: '#d9d5c6', proud: 0.05 });
  pane.position.set(x, middle, minZ);
  pane.traverse((part) => { part.name = root.name; });
  root.add(pane);
  const lintel = craft('rollaag');
  lintel.add(soldierCourse(width + 0.2, seededRandom(7)), paintedBrick(), x, middle + height / 2, minZ);
  lintel.add(soldierJoints(width + 0.2), plain('#6d7f8b', 1), x, middle + height / 2, minZ);
  root.add(lintel.root);
  return root;
}

/** Een klein potje van terracotta: straal 8 cm, 13 cm hoog. */
const pot = () => lathe([[0.052, 0], [0.058, 0.002], [0.061, 0.01], [0.0735, 0.096], [0.0745, 0.099], [0.08, 0.1], [0.081, 0.104], [0.081, 0.126], [0.079, 0.13], [0.0735, 0.13], [0.0715, 0.126], [0.068, 0.09], [0.05, 0.03]], isRich() ? 32 : 14);

/** Het rek met kruiden: twee planken op ijzeren dragers. */
function wallRack(): THREE.Group {
  const { root, add } = craft('rek aan de muur');
  const random = seededRandom(17);
  const [x, z] = [2.6, minZ + 0.12];
  const wood = surface('houtOud', { vertexColors: true, grime: 0.35 });
  const clay = surface('terracotta', { vertexColors: true });
  const metal = iron();
  const herbs: Record<string, PlantKind> = { '1.6 0': 'basilicum', '1.6 1': 'tijm', '1.6 2': 'bieslook', '1.15 1': 'tijm' };
  for (const top of [1.15, 1.6]) {
    add(board(1.1, 0.034, 0.215, random, 0.12, 0.006), wood, x, top - 0.017, z).rotation.z = (random() - 0.5) * 0.006;
    for (const side of [-1, 1]) {
      const at = x + side * 0.37;
      add(slab(0.028, 0.17, 0.005, 'flat', 0.001), metal, at, top - 0.12, minZ + 0.004);
      add(slab(0.028, 0.005, 0.19, 'flat', 0.001), metal, at, top - 0.037, z - 0.012);
      add(limb([v(at, top - 0.18, minZ + 0.008), v(at, top - 0.1, minZ + 0.045), v(at, top - 0.045, minZ + 0.15)], () => 0.0045, 7, metal), metal);
    }
    for (const i of [0, 1, 2]) {
      const at = v(x - 0.35 + i * 0.35 + (random() - 0.5) * 0.03, top, z + 0.012);
      const [light, warm] = [0.72 + 0.4 * random(), random() * 0.12];
      const tinted = (shape: THREE.BufferGeometry) => shaded(shape, () => new THREE.Color(light, light * (1 - warm), light * (1 - warm * 1.6)));
      add(tinted(pot()), clay, at.x, at.y, at.z).rotation.y = random() * 6;
      const herb = herbs[`${top} ${i}`];
      if (!herb) {
        // Een leeg potje, met nog een in elkaar gezet.
        if (i === 0) add(tinted(pot()), clay, at.x, at.y + 0.028, at.z).rotation.set(0.02, 1, 0.03);
        continue;
      }
      add(inMetres(new THREE.CircleGeometry(0.07, 20).rotateX(-Math.PI / 2)), earthMaterial(), at.x, at.y + 0.115, at.z);
      const green = plant(herb, { seed: i + Math.round(top * 10), size: { basilicum: 0.85, tijm: 1, bieslook: 0.8 }[herb as 'basilicum' | 'tijm' | 'bieslook'] });
      green.position.set(at.x, at.y + 0.112, at.z + 0.012);
      root.add(green);
    }
  }
  return root;
}

/** Een schep, een hark en een bezem aan een lat met haken. */
function tools(): THREE.Group {
  const { root, add } = craft('gereedschap aan de muur');
  const random = seededRandom(63);
  const [wood, steel] = [surface('houtLicht', { tint: '#b79a74', rough: 1.2 }), surface('roest', { tint: '#8d8782', rough: 0.8 })];
  const [x, y] = [-2.84, 1.84];
  add(board(1.12, 0.075, 0.022, random, 0.1), surface('houtOud', { vertexColors: true, grime: 0.35 }), x, y, minZ + 0.012);
  const out = minZ + 0.052;
  /** Een steel die iets krom is, van boven naar beneden. */
  const handle = (at: number, from: number, to: number, r: number) => {
    const shape = limb([v(at, from, out), v(at + 0.003, (from + to) / 2, out + 0.004), v(at - 0.002, to, out)], () => r, isRich() ? 14 : 8, wood);
    add(shape, wood);
  };
  for (const at of [-0.4, -0.02, 0.4]) add(limb([v(x + at, y, minZ + 0.02), v(x + at, y + 0.006, out + 0.004), v(x + at, y + 0.026, out + 0.022)], () => 0.006, 8, iron()), iron());

  // De schep hangt aan zijn handvat.
  const spade = x - 0.4;
  handle(spade, 1.74, 0.92, 0.0165);
  add(limb([v(spade - 0.055, 1.83, out), v(spade + 0.055, 1.83, out)], () => 0.0145, 10, wood), wood);
  for (const side of [-1, 1]) add(limb([v(spade + side * 0.05, 1.83, out), v(spade + side * 0.032, 1.785, out), v(spade, 1.72, out)], () => 0.0085, 8, steel), steel);
  add(limb([v(spade, 0.99, out), v(spade, 0.86, out + 0.002)], (i) => (i ? 0.014 : 0.0195), 12, steel), steel);
  const blade = new THREE.PlaneGeometry(0.185, 0.29, 10, 8);
  const points = blade.attributes.position!;
  for (let i = 0; i < points.count; i++) {
    const [px, py] = [points.getX(i), points.getY(i)];
    const down = Math.max(0, -py - 0.05);
    points.setXYZ(i, px * (1 - down * 1.1), py - (1 - (px / 0.0925) ** 2) * 0.035 * Number(py < -0.1), -0.02 * (px / 0.0925) ** 2 + 0.05 * down);
  }
  blade.computeVertexNormals();
  add(inMetres(blade, 'flat', false), surface('roest', { tint: '#8d8782', rough: 0.8, side: THREE.DoubleSide }), spade, 0.735, out + 0.012);

  // De hark hangt met zijn tanden omhoog.
  const rake = x - 0.02;
  handle(rake, 1.86, 0.52, 0.0145);
  add(slab(0.36, 0.02, 0.016, 'long', 0.004), steel, rake, 1.875, out + 0.006);
  for (let i = 0; i < 13; i++) {
    const at = rake + (i - 6) * 0.028;
    add(limb([v(at, 1.875, out + 0.008), v(at, 1.9, out + 0.004), v(at, 1.938, out - 0.014)], (k) => 0.0036 - k * 0.001, 6, steel), steel);
  }

  // De bezem van berkentwijgen.
  const broom = x + 0.4;
  handle(broom, 1.8, 0.86, 0.0155);
  const bark = surface('schorsGlad', { tint: '#8a6a50' });
  const twigs = Array.from({ length: isRich() ? 90 : 26 }, () => {
    const [angle, far] = [random() * 6.28, Math.sqrt(random())];
    const [px, pz] = [Math.cos(angle) * far, Math.sin(angle) * far];
    const low = 0.4 + random() * 0.07;
    return limb([v(broom + px * 0.026, 0.95, out + pz * 0.022), v(broom + px * 0.036, 0.74, out + pz * 0.026), v(broom + px * 0.095 + (random() - 0.5) * 0.02, low, out + pz * 0.03)], (k) => 0.0028 - k * 0.0008, 3, bark);
  });
  add(mergeGeometries(twigs), bark);
  for (const at of [0.79, 0.88]) add(new THREE.TorusGeometry(0.031, 0.0032, 6, 20).rotateX(Math.PI / 2).scale(1.05, 1, 0.86), iron(), broom, at, out);
  return root;
}

/** Een insectenhotel: een huisje vol bamboe, stammetjes met gaten en dennenappels. */
function insectHotel(): THREE.Group {
  const { root, add } = craft('insectenhotel');
  const random = seededRandom(29);
  const wood = surface('houtOud', { vertexColors: true, grime: 0.35 });
  const [x, low, deep] = [0.92, 1.16, 0.085];
  const [wide, tall] = [0.32, 0.36];
  const front = minZ + deep;
  const middle = minZ + deep / 2;
  for (const side of [-1, 1]) {
    add(board(0.018, tall, deep, random, 0.2), wood, x + (side * wide) / 2, low + tall / 2, middle);
    add(board(0.25, 0.018, deep + 0.012, random, 0.2), wood, x + side * 0.098, low + tall + 0.076, middle + 0.004).rotation.z = -side * 0.72;
  }
  for (const y of [0, 0.125, 0.245, tall]) add(board(wide, 0.016, deep, random, 0.2), wood, x, low + y, middle);
  add(slab(wide, tall + 0.1, 0.008), plain('#2b2219', 1), x, low + tall / 2 + 0.05, minZ + 0.006);
  const [cane, hole] = [plain('#ffffff', 0.6, 0, { vertexColors: true }), plain('#120d09', 1)];
  /** Vult een vak met rietjes, zo dicht als ze passen. */
  const fill = (y: number, height: number, half: (up: number) => number, r: number) => {
    const [tubes, dark]: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
    for (let row = 0; row * r * 1.76 + r < height; row++) {
      const up = r + row * r * 1.76;
      for (let at = -half(up) + r + (row % 2) * r; at < half(up) - r * 0.8; at += r * 2.04) {
        const own = r * (0.72 + 0.26 * random());
        const z = front - 0.004 - random() * 0.012;
        const tone = new THREE.Color('#b99a63').multiplyScalar(0.6 + 0.6 * random());
        tubes.push(shaded(inMetres(new THREE.RingGeometry(own * 0.58, own, 12).translate(x + at, y + up, z), 'flat', false), () => tone), shaded(inMetres(new THREE.CylinderGeometry(own, own, 0.03, 12, 1, true).rotateX(Math.PI / 2).translate(x + at, y + up, z - 0.015), 'flat', false), () => tone));
        dark.push(new THREE.CircleGeometry(own * 0.6, 10).translate(x + at, y + up, z - 0.002));
      }
    }
    add(mergeGeometries(tubes), cane);
    add(mergeGeometries(dark), hole).castShadow = false;
  };
  const box = () => wide / 2 - 0.009;
  fill(low + 0.008, 0.11, box, 0.0095);
  fill(low + 0.253, 0.1, box, 0.0068);
  fill(low + tall + 0.008, 0.14, (up) => wide / 2 - 0.02 - up * 1.12, 0.0085);
  // Plakken hout met gaten van een boor.
  const holes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const r = 0.034 + random() * 0.004;
    const at = x + (i - 1.5) * 0.076;
    add(inMetres(new THREE.CircleGeometry(r, 22), 'flat', false), surface('kopshout'), at, low + 0.133 + r, front - 0.008);
    add(new THREE.CylinderGeometry(r, r, 0.04, 22, 1, true).rotateX(Math.PI / 2), surface('schorsGlad', { tint: '#8a6a50' }), at, low + 0.133 + r, front - 0.028);
    for (let k = 0; k < 7; k++) {
      const [angle, far] = [k * 2.4, Math.sqrt(k / 8) * r * 0.86];
      holes.push(new THREE.CircleGeometry(0.0022 + random() * 0.0016, 8).translate(at + Math.cos(angle) * far, low + 0.133 + r + Math.sin(angle) * far, front - 0.007));
    }
  }
  add(mergeGeometries(holes), hole).castShadow = false;
  return root;
}

/** De houten poort naast de schuur, met een schoor, lange scharnieren en een klink. */
export function gardenGate(): THREE.Group {
  const { root, add } = craft('poort');
  const random = seededRandom(19);
  const nudge = (size: number) => (random() - 0.5) * size;
  const middle = maxX - GATE_WIDTH / 2;
  const wood = surface('houtDonker', { vertexColors: true, grime: 0.6 });
  for (const side of [-1, 1]) {
    const x = middle + side * (GATE_WIDTH / 2 - 0.07);
    add(shaded(slab(0.135, 2.24, 0.135, 'up', 0.012), () => new THREE.Color(0.86, 0.84, 0.82)), wood, x, 1.1, minZ - 0.035).rotation.y = nudge(0.02);
    add(drum(0.02, 0.098, 0.035, 4).rotateY(Math.PI / 4), surface('zink'), x, 2.235, minZ - 0.035);
  }
  const [width, count] = [GATE_WIDTH - 0.29, 13];
  const each = width / count;
  for (let i = 0; i < count; i++) {
    const light = 0.78 + 0.34 * random();
    const plank = shaded(slab(each - 0.004 - random() * 0.004, 1.95, 0.022, 'up', 0.004), (_, y) => new THREE.Color(light, light * 0.98, light * 0.96).multiplyScalar(y < -0.7 ? 0.74 : 1));
    add(plank, wood, middle - width / 2 + (i + 0.5) * each, 1.03 + nudge(0.008), minZ - 0.03 - (i % 2) * 0.004).rotation.set(nudge(0.003), nudge(0.03), nudge(0.004));
  }
  add(new THREE.BoxGeometry(width, 1.9, 0.02), plain('#17120e', 1), middle, 1.02, minZ - 0.075);
  for (const y of [0.36, 1.68]) add(board(width - 0.02, 0.115, 0.03, random, 0.16), wood, middle, y, minZ - 0.003);
  add(board(Math.hypot(width - 0.12, 1.2) - 0.03, 0.105, 0.028, random, 0.16), wood, middle, 1.02, minZ - 0.004).rotation.z = -Math.atan2(1.2, width - 0.12);

  const metal = iron();
  const bolt = new THREE.SphereGeometry(0.009, 10, 4, 0, Math.PI * 2, 0, 1.3).rotateX(Math.PI / 2);
  for (const y of [0.36, 1.68]) {
    const right = middle + width / 2;
    // Een geheng: breed bij de paal en spits aan het eind.
    const strap = new THREE.Shape([[0, 0.024], [-0.4, 0.014], [-0.43, 0.022], [-0.465, 0], [-0.43, -0.022], [-0.4, -0.014], [0, -0.024]].map(([px, py]) => new THREE.Vector2(px, py)));
    add(inMetres(new THREE.ExtrudeGeometry(strap, { depth: 0.005, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1 })), metal, right + 0.02, y, minZ + 0.0125);
    add(drum(0.013, 0.013, 0.085, 12), metal, right + 0.022, y, minZ + 0.022);
    add(slab(0.075, 0.11, 0.006, 'flat', 0.001), metal, right + 0.075, y, minZ + 0.036);
    for (const at of [-0.05, -0.2, -0.36]) add(bolt, metal, right + at, y, minZ + 0.019);
    for (const at of [-0.035, 0.035]) add(bolt, metal, right + 0.085, y + at, minZ + 0.039);
  }
  // De klink: een plaat met een beugel, en een hendel voor je duim.
  const latch = craft('klink van de poort');
  const at = maxX - 1.85;
  latch.add(slab(0.05, 0.21, 0.005, 'flat', 0.0015), metal, at, 1.05, minZ - 0.012);
  latch.add(limb([v(at, 1.125, minZ - 0.008), v(at, 1.125, minZ + 0.03), v(at, 1.09, minZ + 0.042), v(at, 1.03, minZ + 0.042), v(at, 0.985, minZ + 0.03), v(at, 0.985, minZ - 0.008)], () => 0.0075, 10, metal), metal);
  latch.add(slab(0.032, 0.006, 0.042, 'flat', 0.002), metal, at, 1.142, minZ + 0.012).rotation.x = 0.2;
  latch.add(slab(0.2, 0.022, 0.007, 'flat', 0.002), metal, at - 0.075, 1.16, minZ - 0.012);
  root.add(latch.root);
  return root;
}
