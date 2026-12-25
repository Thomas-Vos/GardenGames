import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { orchardLayout } from '../maps/orchard';
import { bake } from './bake';
import { beam, block, cord, piece, softBlock, straws, strawTone, toned, varied, type Point } from './craft';
import type { Spot } from './foliage';
import { wallLamp } from './lamps';
import { drum, inMetres } from './metric';
import { clearGlass, windowFrame } from './panes';
import { plants } from './plants';
import { quality } from './quality';
import type { Daylight, Indoors } from './rooms';
import { surface } from './surface';
import { seededRandom } from './textures';

export interface Barn {
  root: THREE.Group;
  /** De twee deuren. Ze draaien om de y-as naar buiten: -1 is links, 1 is rechts. */
  hinges: { hinge: THREE.Group; side: -1 | 1 }[];
}

const { bounds, shed } = orchardLayout;
const { door, wall } = shed;
/** Buitenmaten van de schuur. De voorkant is de achterrand van de tuin. */
const [LEFT, RIGHT, BACK, FRONT] = [shed.minX - wall, shed.maxX + wall, shed.minZ - wall, bounds.minZ];
const MIDDLE = (LEFT + RIGHT) / 2;
const EAVES = shed.height + 0.1;
/** Zoveel stijgt het dak per meter. */
const SLOPE = 0.62;
const RIDGE = EAVES + ((RIGHT - LEFT) / 2) * SLOPE;
/** Van de nok tot de goot, opzij gemeten, en hoe ver het dak voor en achter oversteekt. */
const RUN = (RIGHT - LEFT) / 2 + 0.3;
const OVER = 0.34;
/** Tot hier liggen er stenen, daarboven begint het hout. */
const FOOTING = 0.27;
const BOARD = 0.022;
const RED = '#8f3a2b';
const WHITE = '#e6e1d3';

/** Hoogte van het dak boven een plek langs de voorgevel. */
const roofAt = (x: number) => RIDGE - Math.abs(x - MIDDLE) * SLOPE;

interface Hole { from: number; to: number; bottom: number; top: number }
const WINDOWS: readonly Hole[] = [-2.93, 0.93].map((x) => ({ from: x - 0.41, to: x + 0.41, bottom: 1.02, top: 1.84 }));
const DOORWAY: Hole = { from: door.x - door.width / 2, to: door.x + door.width / 2, bottom: 0, top: door.height };

/** Van de buitenkant tot hier zitten de planken. Binnen valt daar het licht van de schuur op. */
const SHELL = BOARD * 2;
/**
 * Het licht binnen: door de ramen en de deur. Het wordt één keer uitgerekend, met de deuren open. Zolang ze dicht zijn staat
 * iedereen hier te wachten, en dan moet je elkaar ook goed kunnen zien.
 */
export const BARN_LIGHT: Indoors = {
  rooms: [{ min: [LEFT + SHELL, 0, BACK + SHELL], max: [RIGHT - SHELL, EAVES, FRONT - SHELL], wall: SHELL * 0.95, walls: '#a08468', floor: '#8d7455' }],
  daylight: [
    ...WINDOWS.map((hole): Daylight => ({ axis: 'z', at: FRONT - SHELL, ...hole, strength: 1.5, sunny: wall })),
    { axis: 'z', at: FRONT - SHELL, ...DOORWAY, strength: 1.1, shine: 0, sunny: wall },
  ],
  lamps: [],
  solids: [],
};

const old = (tint: THREE.ColorRepresentation) => surface('houtDonker', { tint, vertexColors: true, patches: 0.2 });
/** Kaal hout dat nooit regen ziet: bruin gebleven en stoffig. */
const inside = () => surface('houtOud', { tint: '#c9a57c', vertexColors: true, patches: 0.25 });
const timber = () => surface('houtOud', { tint: '#b98f66', vertexColors: true, patches: 0.25 });
const paint = (tint: THREE.ColorRepresentation) => surface('geverfdHout', { tint, vertexColors: true, grime: 0.35 });
const iron = () => surface('gietijzer');

/** De schuur van de boomgaard: rode planken met kieren, een pannendak en van binnen balken en stro. Hier begint elke ronde. */
export function buildBarn(): Barn {
  const root = new THREE.Group();
  root.name = 'schuur';
  const random = seededRandom(3911);
  const between = (from: number, to: number) => from + random() * (to - from);
  const fine = quality().tier !== 'laag';

  buildWalls();
  buildFooting();
  buildFacade();
  buildRoof();
  shaded(buildFrame);
  shaded(buildFloor);
  shaded(buildStores);
  return { root, hinges: buildDoors() };

  /** Binnen geven alleen de wanden en het dak schaduw. Van de rest zou je het verschil niet zien. */
  function shaded(build: () => void): void {
    const known = root.children.length;
    build();
    for (const part of root.children.slice(known)) part.traverse((object) => { object.castShadow = false; });
  }

  /**
   * Een wand van staande planken van verschillende breedte, langs +x en met de buitenkant op z = 0. Door de kieren valt licht.
   * Van binnen is het hout niet geverfd.
   */
  function boards(from: number, to: number, bottom: number, top: (x: number) => number, holes: readonly Hole[] = []): THREE.Group {
    const group = new THREE.Group();
    const [outer, inner]: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
    const edges = [from, ...[MIDDLE, ...holes.flatMap((hole) => [hole.from, hole.to])].filter((x) => x > from + 0.05 && x < to - 0.05), to].sort((a, b) => a - b);
    for (let e = 1; e < edges.length; e++) {
      const [start, end] = [edges[e - 1]!, edges[e]!];
      const count = Math.max(1, Math.round((end - start) / 0.158));
      const widths = Array.from({ length: count }, () => between(0.8, 1.25));
      const share = (end - start) / widths.reduce((sum, w) => sum + w, 0);
      let x0 = start;
      for (const own of widths) {
        const wide = own * share;
        const x = x0 + wide / 2;
        x0 += wide;
        // De meeste kieren zijn smal, een enkele is wijd.
        const gap = 0.003 + 0.013 * random() ** 3;
        const cuts = holes.filter((hole) => hole.from < x && hole.to > x);
        const spans = [[bottom, cuts[0]?.bottom ?? top(x)], ...(cuts[0] ? [[cuts[0].top, top(x)]] : [])] as [number, number][];
        const tone = varied(random, 0.14);
        const lean = (top(x + 0.01) - top(x - 0.01)) / 0.02;
        for (const [low, high] of spans) {
          if (high - low < 0.04) continue;
          const [tall, middle] = [high - low, (low + high) / 2];
          const turn = between(-0.012, 0.012);
          const slanted = high === top(x) ? lean : 0;
          const shape = (deep: number, soft: number) => {
            const plank = soft ? block(wide - gap, tall, deep, 'up', soft) : inMetres(new THREE.BoxGeometry(wide - gap, tall, deep), 'up');
            const { position } = plank.attributes;
            for (let i = 0; i < position!.count; i++) if (position!.getY(i) > 0) position!.setY(i, position!.getY(i) + slanted * position!.getX(i));
            return plank.rotateY(turn);
          };
          outer.push(toned(shape(BOARD, 0.003).translate(x, middle, -BOARD / 2 - random() * 0.006), (_, y) => tone.clone().multiplyScalar(0.72 + 0.28 * THREE.MathUtils.smoothstep(y - bottom, -0.1, 0.5))));
          inner.push(toned(shape(0.006, 0).translate(x, middle, -BOARD - 0.0095), varied(random, 0.22)));
        }
      }
    }
    piece(group, mergeGeometries(outer), paint(RED));
    piece(group, mergeGeometries(inner), inside()).castShadow = false;
    return group;
  }

  function buildWalls(): void {
    const front = boards(LEFT, RIGHT, FOOTING - 0.03, () => EAVES - 0.02, [WINDOWS[0]!, DOORWAY, WINDOWS[1]!]);
    front.position.z = FRONT;
    // De punt van de gevel hangt een stukje over de planken eronder.
    const hatch: Hole = { from: MIDDLE - 0.36, to: MIDDLE + 0.36, bottom: 2.72, top: 3.5 };
    const peak = boards(LEFT, RIGHT, EAVES - 0.06, (x) => roofAt(x) - 0.03, [hatch]);
    peak.position.z = FRONT + 0.028;
    const deep = FRONT - BACK;
    const sides = [-1, 1].map((side) => {
      const plain = boards(0, deep, 0, () => EAVES);
      plain.rotation.y = (side * Math.PI) / 2;
      plain.position.set(side < 0 ? LEFT : RIGHT, 0, side < 0 ? BACK : FRONT);
      return plain;
    });
    const back = boards(LEFT, RIGHT, 0, (x) => roofAt(x) - 0.03);
    back.scale.z = -1;
    back.position.z = BACK;
    root.add(front, peak, back, ...sides);
    buildHatch(hatch);
  }

  /** Het luik waardoor vroeger het hooi naar binnen ging, met een balk erboven om te hijsen. */
  function buildHatch({ from, to, bottom, top }: Hole): void {
    const [wide, tall, z] = [to - from, top - bottom, FRONT + 0.024];
    for (let i = 0; i < 5; i++) {
      const [x, y] = [from + ((i + 0.5) * wide) / 5, (bottom + top) / 2];
      piece(root, toned(block(wide / 5 - 0.005, tall, 0.022, 'up', 0.003), varied(random, 0.12)), paint(RED), [x, y, z]);
      // Van binnen is het nooit geverfd.
      piece(root, toned(block(wide / 5 - 0.005, tall, 0.006, 'up', 0), varied(random, 0.2)), inside(), [x, y, z - 0.0145]).castShadow = false;
    }
    const white = paint(WHITE);
    for (const y of [bottom - 0.04, top + 0.04]) piece(root, toned(block(wide + 0.18, 0.085, 0.03, 'long', 0.004), varied(random, 0.05)), white, [MIDDLE, y, z + 0.018]);
    for (const x of [from - 0.045, to + 0.045]) piece(root, toned(block(0.085, tall, 0.03, 'up', 0.004), varied(random, 0.05)), white, [x, (bottom + top) / 2, z + 0.017]);
    beam(root, white, [from + 0.04, bottom + 0.05, z + 0.02], [to - 0.04, top - 0.05, z + 0.02], 0.018, 0.075, varied(random, 0.05));
    for (const y of [bottom + 0.14, top - 0.14]) piece(root, block(0.3, 0.03, 0.005, 'flat', 0.002), iron(), [from + 0.13, y, z + 0.03]);
    beam(root, timber(), [MIDDLE, top + 0.2, FRONT - 0.3], [MIDDLE, top + 0.2, FRONT + 0.31], 0.1, 0.12, varied(random));
    piece(root, cord([[0, 0.05, 0], [0, 0, 0], [0.028, -0.03, 0], [0, -0.062, 0], [-0.026, -0.04, 0]], 0.006, { sides: 7 }), iron(), [MIDDLE, top + 0.11, FRONT + 0.25]);
  }

  /** Een voet van veldkeien met cement ertussen. */
  function buildFooting(): void {
    const stone = surface('kei', { vertexColors: true, grime: 0.5 });
    for (const [from, to] of [[LEFT, DOORWAY.from - 0.05], [DOORWAY.to + 0.05, RIGHT]] as const) {
      const long = to - from;
      piece(root, block(long, FOOTING - 0.01, 0.16), surface('beton', { grime: 0.6, tint: '#cfc6b8' }), [(from + to) / 2, (FOOTING - 0.01) / 2, FRONT - 0.06]);
      let x = from;
      while (x < to - 0.02) {
        const wide = Math.min(between(0.17, 0.36), to - x);
        const split = random() < 0.55 ? between(0.4, 0.6) : 1;
        for (const [low, high] of split === 1 ? [[0, 1]] as const : [[0, split], [split, 1]] as const) {
          const [tall, seed] = [(high - low) * FOOTING - 0.012, random() * 9];
          const rock = softBlock([wide - 0.014, tall, 0.09], fine ? [7, 5, 3] : [3, 2, 1], 0.028, (p) => {
            const bump = 0.007 * Math.sin(p.x * 31 + seed) * Math.cos(p.y * 37 + seed * 2) + 0.004 * Math.sin(p.x * 67 + p.y * 53 + seed);
            if (p.z > 0) p.z += bump - 0.004;
          });
          const tone = varied(random, 0.24);
          piece(root, toned(rock, tone), stone, [x + wide / 2, low * FOOTING + tall / 2 + 0.004, FRONT + 0.0]);
        }
        x += wide;
      }
      // Een plank die het regenwater over de stenen heen leidt.
      piece(root, toned(block(long, 0.028, 0.075, 'long', 0.005), varied(random, 0.08)), paint(WHITE), [(from + to) / 2, FOOTING + 0.004, FRONT + 0.025]).rotation.x = 0.16;
    }
    piece(root, block(door.width + 0.24, 0.05, 0.34, 'flat', 0.012), surface('hardsteen', { grime: 0.3 }), [door.x, -0.013, FRONT + 0.11]);
  }

  /** Witte lijsten, ramen met bloembakken, een lamp en een hoefijzer. */
  function buildFacade(): void {
    const white = paint(WHITE);
    const strip = (w: number, h: number, x: number, y: number, z = FRONT + 0.013) => piece(root, toned(block(w, h, 0.026, 'long', 0.004), varied(random, 0.06)), white, [x, y, z]);
    for (const x of [LEFT + 0.058, RIGHT - 0.058]) strip(0.12, EAVES - FOOTING - 0.02, x, (EAVES + FOOTING) / 2);
    for (const x of [DOORWAY.from - 0.055, DOORWAY.to + 0.055]) strip(0.11, door.height + 0.11, x, (door.height + 0.11) / 2);
    strip(door.width, 0.11, door.x, door.height + 0.055);
    piece(root, toned(block(door.width + 0.34, 0.03, 0.085, 'long', 0.005), varied(random, 0.06)), white, [door.x, door.height + 0.127, FRONT + 0.035]).rotation.x = 0.12;
    strip(RIGHT - LEFT, 0.1, MIDDLE, EAVES - 0.09, FRONT + 0.012);

    WINDOWS.forEach(({ from, to, bottom, top }, i) => {
      const [x, y] = [(from + to) / 2, (bottom + top) / 2];
      const frame = windowFrame({ width: to - from + 0.03, height: top - bottom + 0.03, bars: [2, 2], color: WHITE, sill: false, proud: 0.05 });
      frame.position.set(x, y, FRONT - 0.02);
      root.add(frame);
      const glass = piece(root, new THREE.PlaneGeometry(to - from - 0.16, top - bottom - 0.16), clearGlass({ dirt: 0.75 }), [x, y, FRONT - 0.008]);
      glass.castShadow = false;
      // Een bloembak onder het raam.
      const box = old('#c8b59b');
      const at = [x, bottom - 0.12, FRONT + 0.05] as const;
      piece(root, toned(block(0.76, 0.13, 0.016, 'long', 0.004), varied(random)), box, [at[0], at[1], at[2] + 0.036]);
      for (const side of [-1, 1]) piece(root, toned(block(0.016, 0.13, 0.07, 'long', 0.004), varied(random)), box, [at[0] + side * 0.372, at[1], at[2] - 0.006]);
      piece(root, block(0.73, 0.1, 0.066), surface('aarde'), [at[0], at[1] - 0.005, at[2] - 0.006]);
      const flowers = plants('geranium', Array.from({ length: 3 }, (_, n): Spot => ({ at: new THREE.Vector3(x - 0.24 + n * 0.24, at[1] + 0.02, at[2] + 0.005), spin: n * 2.1 + i, size: between(0.8, 0.95) })));
      flowers.traverse((part) => { part.castShadow = false; });
      root.add(flowers);
    });

    const lamp = wallLamp();
    lamp.position.set(door.x, door.height + 0.42, FRONT + 0.028);
    root.add(lamp);
    const shoe = Array.from({ length: 9 }, (_, i): Point => {
      const angle = -0.75 + (i / 8) * (Math.PI + 1.5);
      return [Math.cos(angle) * 0.052, -Math.sin(angle) * 0.062, 0];
    });
    piece(root, cord(shoe, 0.0085, { sides: 6, steps: 30 }).scale(1, 1, 0.55), surface('roest'), [DOORWAY.to + 0.33, 1.62, FRONT + 0.006]);
  }

  /** Eén dakvlak van golvende pannen: `long` is van goot tot nok. De golven liggen precies op die van het plaatje. */
  function tiles(wide: number, long: number): THREE.BufferGeometry {
    const [each, step] = [0.22, 0.33];
    if (!fine) return inMetres(new THREE.PlaneGeometry(wide, long).translate(wide / 2, long / 2, 0.02));
    const profile = [0, 0.14, 0.36, 0.54, 0.64, 0.73, 0.83, 0.92].map((x) => {
      const [hollow, roll] = [(0.3 * (x - 0.36) ** 2) / 0.13, 1.15 * Math.cos(THREE.MathUtils.clamp((x - 0.83) / 0.23, -1.3, 1.3) * Math.PI / 2) - 0.15];
      return [x, Math.max(hollow, roll) * 0.044] as const;
    });
    const columns = Math.round(wide / each);
    const line = Array.from({ length: columns }, (_, c) => profile.map(([x, high]) => [(c + x) * each, high] as const)).flat();
    line.push([columns * each, line[0]![1]]);
    const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
    const count = line.length;
    const rows = Math.ceil(long / step);
    for (let row = 0; row < rows; row++) {
      const slip = Array.from({ length: columns + 1 }, () => between(-0.007, 0.007));
      const [low, high] = [row * step, Math.min(long, (row + 1) * step + 0.004)];
      // De onderrand van elke rij ligt op de rij eronder: eerst de dikte van de pan, dan het vlak.
      for (const [y, lift] of [[low, -0.004], [low, 0.017], [high, 0]] as const) {
        line.forEach(([x, up], i) => {
          const at = y + (y === high ? 0 : slip[Math.floor(i / profile.length)]!);
          position.push(x, at, up + lift);
          uv.push(x, at);
        });
      }
      for (const layer of [0, 1]) for (let i = 0; i < count - 1; i++) {
        const a = (row * 3 + layer) * count + i;
        index.push(a, a + 1, a + count, a + 1, a + count + 1, a + count);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    const sharp = geometry.toNonIndexed();
    sharp.computeVertexNormals();
    return sharp;
  }

  function buildRoof(): void {
    const [z0, z1] = [BACK - 0.2, FRONT + OVER];
    const deep = z1 - z0;
    const long = Math.hypot(RUN, RUN * SLOPE);
    const [cos, sin] = [RUN / long, (RUN * SLOPE) / long];
    const white = paint(WHITE);
    for (const side of [-1, 1] as const) {
      const [up, out] = [new THREE.Vector3(-side * cos, sin, 0), new THREE.Vector3(side * sin, cos, 0)];
      const place = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -side), up, out).setPosition(MIDDLE + side * RUN, RIDGE - RUN * SLOPE, side < 0 ? z0 : z1);
      piece(root, tiles(deep, long + 0.02).translate(0, 0, 0.035).applyMatrix4(place), surface('dakpan', { relief: fine ? 0.45 : 1 })).castShadow = false;
      // De planken waar de pannen op liggen. Van binnen zie je ze tussen de balken.
      const count = Math.round(long / 0.19);
      const sheet = Array.from({ length: count }, (_, i) => toned(block(deep - 0.02, long / count - 0.003, 0.02, 'long', 0.002).translate(deep / 2, ((i + 0.5) * long) / count, 0.004), varied(random, 0.2)));
      piece(root, mergeGeometries(sheet).applyMatrix4(place), inside());
      const edge = (z: number) => beam(root, white, [MIDDLE + side * (RUN + 0.02), RIDGE - (RUN + 0.02) * SLOPE + 0.02, z], [MIDDLE - side * 0.01, RIDGE + 0.02, z], 0.024, 0.18, varied(random, 0.05));
      edge(z1 + 0.012);
      edge(z0 - 0.012);
      const gutter = drum(0.055, 0.055, deep, 14, true, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
      piece(root, gutter, surface('zink', { side: THREE.DoubleSide }), [MIDDLE + side * (RUN + 0.055), RIDGE - RUN * SLOPE + 0.025, (z0 + z1) / 2]);
    }
    const caps = Math.round(deep / 0.36);
    for (let i = 0; i < caps; i++) {
      const cap = drum(0.108, 0.122, 0.4, fine ? 14 : 7, true, Math.PI, Math.PI).rotateZ(Math.PI / 2 + 0.014).rotateX(Math.PI).rotateY(Math.PI / 2 + between(-0.02, 0.02));
      piece(root, cap, surface('dakpan', { side: THREE.DoubleSide, relief: 0.15 }), [MIDDLE + between(-0.006, 0.006), RIDGE + 0.055, z0 + ((i + 0.5) * deep) / caps]);
    }
    // Een regenpijp van de goot naar de hoek.
    const zinc = surface('zink');
    const [x, z] = [RIGHT - 0.06, FRONT + 0.055];
    piece(root, cord([[RIGHT + 0.35, EAVES - 0.2, z + 0.02], [RIGHT + 0.34, EAVES - 0.265, z + 0.006], [x + 0.03, EAVES - 0.46, z], [x, EAVES - 0.56, z], [x, 1.2, z], [x, 0.14, z], [x, 0.09, z + 0.006]], 0.034, { sides: 14, steps: 60, tension: 0.2 }), zinc);
    for (const y of [0.5, 1.5]) piece(root, drum(0.04, 0.04, 0.025, 16), zinc, [x, y, z]);
  }

  /** Stijlen, regels en schoren waar de planken aan vastzitten, en de balken onder het dak. */
  function buildFrame(): void {
    const wood = timber();
    const stick = (from: Point, to: Point, wide: number, thick = wide) => beam(root, wood, from, to, wide, thick, varied(random, 0.2));
    const [front, back, west, east] = [FRONT - 0.1, BACK + 0.1, LEFT + 0.1, RIGHT - 0.1];
    for (const x of [west, WINDOWS[0]!.from - 0.07, WINDOWS[0]!.to + 0.07, DOORWAY.from - 0.07, DOORWAY.to + 0.07, WINDOWS[1]!.from - 0.07, WINDOWS[1]!.to + 0.07, east]) stick([x, 0, front], [x, EAVES, front], 0.11, 0.1);
    for (const { from, to, bottom, top } of WINDOWS) for (const y of [bottom - 0.05, top + 0.05]) stick([from - 0.03, y, front], [to + 0.03, y, front], 0.09, 0.08);
    stick([DOORWAY.from - 0.1, door.height + 0.07, front], [DOORWAY.to + 0.1, door.height + 0.07, front], 0.1, 0.13);
    for (const side of [-1, 1]) stick([door.x + side * 0.95, 1.1, front], [door.x + side * 1.35, 0.35, front], 0.07, 0.08);
    for (let i = 0; i <= 4; i++) {
      const x = west + ((east - west) * i) / 4;
      stick([x, 0, back], [x, EAVES, back], 0.11, 0.1);
      if (i < 4) stick([x + 0.05, i % 2 ? 0.3 : 1.05, back - 0.01], [x + 1.4, i % 2 ? 1.05 : 0.3, back - 0.01], 0.06, 0.08);
    }
    for (const y of [1.12, 2.26]) stick([west, y, back], [east, y, back], 0.09, 0.09);
    for (const x of [west, east]) {
      for (let i = 1; i < 4; i++) stick([x, 0, back + ((front - back) * i) / 4], [x, EAVES, back + ((front - back) * i) / 4], 0.1, 0.1);
      for (const y of [1.12, EAVES - 0.05]) stick([x, y, back], [x, y, front], 0.09, 0.1);
    }

    // Alles hierboven hangt hoger dan je kunt springen.
    for (const z of [FRONT - 0.95, FRONT - 1.8, FRONT - 2.65]) {
      stick([LEFT + 0.05, EAVES + 0.06, z], [RIGHT - 0.05, EAVES + 0.06, z], 0.13, 0.16);
      stick([MIDDLE, EAVES + 0.12, z], [MIDDLE, RIDGE - 0.12, z], 0.11);
      for (const side of [-1, 1]) stick([MIDDLE + side * 0.06, EAVES + 0.35, z], [MIDDLE + side * 1.15, RIDGE - 1.15 * SLOPE - 0.13, z], 0.08, 0.09);
    }
    stick([MIDDLE, RIDGE - 0.14, BACK + 0.05], [MIDDLE, RIDGE - 0.14, FRONT + OVER - 0.02], 0.09, 0.15);
    const count = 7;
    for (let i = 0; i < count; i++) {
      const z = BACK + 0.12 + (i * (FRONT - BACK - 0.24)) / (count - 1);
      for (const side of [-1, 1]) stick([MIDDLE + side * (RUN - 0.03), RIDGE - (RUN - 0.03) * SLOPE - 0.055, z], [MIDDLE + side * 0.03, RIDGE - 0.075, z], 0.06, 0.1);
    }
  }

  /** Een versleten plankenvloer met stro, het meeste langs de wanden. */
  function buildFloor(): void {
    const wood = surface('houtOud', { tint: '#dcb88c', vertexColors: true, patches: 0.3 });
    const [z0, z1] = [BACK + 0.05, FRONT - 0.05];
    const rows = 16;
    const planks: THREE.BufferGeometry[] = [];
    for (let row = 0; row < rows; row++) {
      const each = (z1 - z0) / rows;
      const cuts = [LEFT + 0.05, between(-2.6, 0.4), RIGHT - 0.05];
      for (let i = 0; i < 2; i++) {
        const [from, to] = [cuts[i]!, cuts[i + 1]!];
        planks.push(toned(block(to - from - 0.004, 0.03, each - 0.006, 'long', 0.005).rotateX(between(-0.006, 0.006)).translate((from + to) / 2, -0.0145 + between(-0.0015, 0.0015), z0 + (row + 0.5) * each), varied(random, 0.2)));
      }
    }
    piece(root, mergeGeometries(planks), wood).castShadow = false;

    const spots: Spot[] = [];
    const lay = (x: number, z: number, high: number) => spots.push({
      at: new THREE.Vector3(x, 0.004 + random() * high, z), grow: new THREE.Vector3(between(-1, 1), between(-0.02, 0.12), between(-1, 1)).normalize(),
      face: new THREE.Vector3(0, 1, 0), size: between(0.45, 1.5), tint: strawTone(random, 0.95),
    });
    for (let i = 0; i < 1300; i++) {
      // Naar de wanden toe geveegd; waar iedereen loopt ligt minder.
      const edge = random() < 0.6;
      const [u, v] = [random(), random()];
      const x = edge && random() < 0.5 ? (random() < 0.5 ? shed.minX + 0.5 * u * u : shed.maxX - 0.5 * u * u) : shed.minX + u * (shed.maxX - shed.minX);
      const z = edge ? (random() < 0.65 ? shed.minZ + 0.6 * v * v : shed.maxZ - 0.4 * v * v) : shed.minZ + v * (shed.maxZ - shed.minZ + 0.2);
      lay(x, z, edge ? 0.025 : 0.008);
    }
    // Wat er met de poten mee naar buiten gaat.
    for (let i = 0; i < 160; i++) lay(door.x + between(-0.8, 0.8), FRONT + 0.05 + 1.5 * random() ** 2, 0.012);
    root.add(straws(spots, false));
  }

  /** Wat er tegen de wanden staat en hangt: gereedschap, potten op een plank, een ladder, touw, en hooi op de zolder. */
  function buildStores(): void {
    const wood = surface('houtOud', { tint: '#c4ad8f', vertexColors: true });
    const metal = iron();
    const wallAt = BACK + 0.19;
    const handle = (x: number, low: number, high: number, r = 0.015) => piece(root, toned(cord([[x, low, wallAt], [x + 0.006, (low + high) / 2, wallAt + 0.008], [x - 0.004, high, wallAt]], r, { sides: 9 }), varied(random)), wood);
    // Een spade, een hooivork en een hark aan spijkers.
    handle(-0.15, 0.78, 1.78);
    piece(root, cord([[-0.21, 1.8, wallAt], [-0.15, 1.78, wallAt], [-0.09, 1.8, wallAt]], 0.013, { sides: 8 }), wood);
    piece(root, softBlock([0.19, 0.29, 0.016], [6, 6, 1], 0.006, (p) => { p.z += 1.6 * p.x * p.x; p.x *= 1 - 0.25 * Math.max(0, -p.y); }), metal, [-0.15, 0.64, wallAt - 0.01]);
    handle(0.34, 0.86, 1.98, 0.014);
    for (const dx of [-0.075, -0.025, 0.025, 0.075]) piece(root, cord([[0.34, 0.88, wallAt], [0.34 + dx, 0.8, wallAt + 0.012], [0.34 + dx * 1.15, 0.62, wallAt + 0.02], [0.34 + dx * 1.1, 0.47, wallAt - 0.01]], 0.0052, { sides: 6 }), metal);
    handle(0.86, 0.6, 1.98, 0.014);
    piece(root, toned(block(0.52, 0.04, 0.034, 'long', 0.006), varied(random)), wood, [0.86, 0.58, wallAt]);
    for (let i = 0; i < 11; i++) piece(root, toned(drum(0.0055, 0.004, 0.075, 7), varied(random)), wood, [0.86 - 0.24 + i * 0.048, 0.53, wallAt]);

    // Planken met bloempotten, blikken en jampotten.
    const clay = surface('terracotta', { vertexColors: true });
    for (const y of [0.92, 1.42]) {
      piece(root, toned(block(1.75, 0.028, 0.19, 'long', 0.004), varied(random)), wood, [-2.65, y, BACK + 0.15]);
      for (const x of [-3.35, -1.95]) beam(root, wood, [x, y - 0.17, BACK + 0.08], [x, y - 0.02, BACK + 0.22], 0.035, 0.03, varied(random));
      for (let x = -3.42; x < -1.9;) {
        const r = between(0.045, 0.075);
        const kind = random();
        const at: Point = [x + r, y + 0.014, BACK + 0.155];
        if (kind < 0.55) {
          const stack = 1 + Math.floor(random() * 3);
          for (let i = 0; i < stack; i++) {
            piece(root, toned(drum(r, r * 0.72, r * 1.7, 20), varied(random)), clay, [at[0], at[1] + r * 0.85 + i * r * 0.5, at[2]]);
            piece(root, toned(drum(r * 1.12, r * 1.08, r * 0.42, 20), varied(random)), clay, [at[0], at[1] + r * 1.55 + i * r * 0.5, at[2]]);
          }
        } else if (kind < 0.8) piece(root, drum(r * 0.8, r * 0.8, r * 2.1, 20), surface(random() < 0.5 ? 'zink' : 'roest'), [at[0], at[1] + r * 1.05, at[2]]);
        else {
          piece(root, drum(r * 0.72, r * 0.72, r * 1.8, 18), clearGlass({ dirt: 0.8 }), [at[0], at[1] + r * 0.9, at[2]]).castShadow = false;
          piece(root, drum(r * 0.75, r * 0.75, r * 0.3, 18), surface('roest'), [at[0], at[1] + r * 1.95, at[2]]);
        }
        x += r * 2 + between(0.02, 0.12);
      }
    }

    // Een ladder aan de linkerwand, en een bos touw aan de rechterwand.
    for (const y of [1.42, 1.78]) beam(root, wood, [LEFT + 0.18, y, BACK + 0.45], [LEFT + 0.18, y + 0.01, FRONT - 0.5], 0.03, 0.06, varied(random));
    for (let i = 0; i < 8; i++) piece(root, toned(drum(0.014, 0.014, 0.36, 9), varied(random)), wood, [LEFT + 0.18, 1.6, BACK + 0.65 + i * 0.3]);
    const loops = Array.from({ length: 64 }, (_, i): Point => {
      const angle = (i / 14) * Math.PI * 2;
      return [RIGHT - 0.19 + 0.02 * Math.sin(i * 1.3), 1.42 - 0.17 * Math.cos(angle) - 0.03, FRONT - 1.2 + 0.12 * Math.sin(angle) + 0.006 * Math.sin(i * 0.9)];
    });
    piece(root, cord(loops, 0.0085, { sides: 6, steps: 260 }), surface('touw'));

    // Hooi op de zolder, dat over de rand hangt.
    const loft = Array.from({ length: 6 }, (_, i) => toned(block(RIGHT - LEFT - 0.2, 0.025, 0.186, 'long', 0.003).translate(MIDDLE, EAVES + 0.155, BACK + 0.15 + i * 0.19), varied(random, 0.2)));
    piece(root, mergeGeometries(loft), inside());
    const [high, deep] = [EAVES + 0.17, BACK + 0.62];
    /** Een lange, slordige berg: hoog tegen de achterwand, met neuzen die over de rand komen. */
    const heap = softBlock([RIGHT - LEFT - 0.3, 0.72, 1.12], fine ? [90, 12, 18] : [24, 4, 5], 0.2, (p) => {
      const lump = Math.sin(p.x * 3.1 + 1) * 0.5 + Math.sin(p.x * 7.3 + p.y * 4) * 0.3 + Math.sin(p.x * 17 + p.z * 13 + p.y * 9) * 0.14;
      if (p.z > 0) p.z += (0.16 * lump + 0.03 * Math.sin(p.y * 31 + p.x * 23)) * (0.5 + p.y + 0.36);
      if (p.y > 0) p.y += 0.16 * lump * Math.cos(p.z * 2) + 0.02 * Math.sin(p.x * 29 + p.z * 37) - 0.25 * Math.max(0, p.z);
    });
    piece(root, toned(heap, (x, y) => new THREE.Color(1.05, 0.98, 0.82).multiplyScalar(0.86 + 0.1 * Math.sin(x * 13 + y * 19))), surface('stro', { vertexColors: true, relief: 1.1 }), [MIDDLE, high + 0.36, deep]);
    const hay: Spot[] = [];
    for (let n = 0; n < 700; n++) {
      const x = between(LEFT + 0.25, RIGHT - 0.25);
      hay.push({
        at: new THREE.Vector3(x, high + 0.62 * random() ** 1.6, deep + 0.5 + 0.09 * Math.sin((x - MIDDLE) * 3.1 + 1) + between(-0.05, 0.05)),
        grow: new THREE.Vector3(between(-1, 1), between(-1.3, 0.5), between(0.1, 0.9)).normalize(), spin: random() * 6, size: between(0.7, 1.9), tint: strawTone(random, 0.95),
      });
    }
    root.add(straws(hay));
  }

  /** Twee deuren die naar buiten openslaan, met een schoor en lange gehengen. Ze draaien plat tegen de gevel aan. */
  function buildDoors(): Barn['hinges'] {
    return ([-1, 1] as const).map((side) => {
      const leaf = new THREE.Group();
      const wide = door.width / 2 - 0.008;
      const [low, high] = [0.03, door.height - 0.02];
      const tall = high - low;
      /** Van het scharnier naar het midden van de deuropening is steeds de plus-kant. */
      const at = (across: number) => -side * across;
      const count = 5;
      for (let i = 0; i < count; i++) {
        const [x, gap] = [at(((i + 0.5) * wide) / count), between(0.003, 0.008)];
        const tone = varied(random, 0.12);
        piece(leaf, toned(block(wide / count - gap, tall - random() * 0.01, 0.024, 'up', 0.003), (_, y) => tone.clone().multiplyScalar(0.74 + 0.26 * THREE.MathUtils.smoothstep(y, -tall / 2 - 0.1, -tall / 2 + 0.5))), paint(RED), [x, low + tall / 2, -0.062]);
        piece(leaf, toned(block(wide / count - gap, tall, 0.006, 'up', 0.001), varied(random, 0.2)), inside(), [x, low + tall / 2, -0.078]);
      }
      const white = paint(WHITE);
      const ledges = [0.27, high - 0.24];
      for (const y of ledges) piece(leaf, toned(block(wide - 0.03, 0.115, 0.024, 'long', 0.005), varied(random, 0.06)), white, [at(wide / 2), y, -0.038]);
      beam(leaf, white, [at(0.07), ledges[0]! + 0.075, -0.039], [at(wide - 0.07), ledges[1]! - 0.075, -0.039], 0.022, 0.1, varied(random, 0.06));
      const metal = iron();
      for (const y of ledges) {
        // Een geheng: breed bij de deurstijl, smal naar de punt.
        const strap = block(0.5, 0.042, 0.005, 'flat', 0.002);
        const { position } = strap.attributes;
        for (let i = 0; i < position!.count; i++) position!.setY(i, position!.getY(i) * (0.72 - 0.56 * -side * position!.getX(i)));
        piece(leaf, strap, metal, [at(0.25), y, -0.023]);
        piece(leaf, drum(0.02, 0.02, 0.005, 14).rotateX(Math.PI / 2), metal, [at(0.505), y, -0.023]);
        for (const x of [0.07, 0.2, 0.34, 0.505]) piece(leaf, new THREE.SphereGeometry(0.0085, 10, 6).scale(1, 1, 0.6), metal, [at(x), y, -0.02]);
        piece(leaf, drum(0.011, 0.011, 0.07, 12), metal, [at(0.004), y, -0.018]);
      }
      if (side < 0) {
        piece(leaf, cord([[at(wide - 0.055), 0.88, -0.05], [at(wide - 0.055), 0.89, -0.012], [at(wide - 0.055), 0.95, -0.004], [at(wide - 0.055), 1.01, -0.012], [at(wide - 0.055), 1.02, -0.05]], 0.007, { sides: 8 }), metal);
        piece(leaf, block(0.2, 0.03, 0.007, 'flat', 0.002), metal, [at(wide - 0.045), 1.09, -0.042]);
      } else piece(leaf, block(0.03, 0.06, 0.022, 'flat', 0.003), metal, [at(wide - 0.05), 1.09, -0.042]);

      const hinge = new THREE.Group();
      hinge.name = 'schuurdeur';
      const whole = bake(leaf);
      whole.traverse((part) => { part.castShadow = true; });
      hinge.add(whole);
      hinge.position.set(side < 0 ? DOORWAY.from + 0.002 : DOORWAY.to - 0.002, 0, FRONT + 0.045);
      root.add(hinge);
      return { hinge, side };
    });
  }
}
