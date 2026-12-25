import * as THREE from 'three';
import { orchard, orchardLayout } from '../maps/orchard';
import { bakeGarden } from './bake';
import { buildBarn } from './barn';
import { ivy } from './climbers';
import { block, cord, piece, toned, varied, type Point } from './craft';
import { hayBales, logPile, picnicTable, vegetableBeds, wheelbarrow, windfall } from './farm';
import { fence } from './fences';
import type { Spot } from './foliage';
import { hedgeBlock } from './hedge';
import { Lawn } from './lawn';
import { areaOf, growsAround, type Area, type Rect } from './lawnMap';
import { drum } from './metric';
import { neighbourHouse } from './neighbours';
import { plants, type PlantKind } from './plants';
import { quality } from './quality';
import { scarecrow } from './scarecrow';
import { surface } from './surface';
import { contactShadow, seededRandom } from './textures';
import { markLoose } from './things';
import { farTrees, tree, type TreeKind } from './trees';
import { boulder, pond } from './water';

const FENCE_HEIGHT = 1.8;
/** Hoe ver de schuurdeuren opendraaien, en hoeveel seconden dat duurt. Bijna plat tegen de gevel, zodat niemand erdoorheen loopt. */
const DOOR_ANGLE = 2.92;
const DOOR_TIME = 0.8;

export interface OrchardView {
  root: THREE.Group;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** De boomgaard, met alles wat stilstaat samengevoegd. Dat scheelt honderden keren tekenen. */
export function buildOrchard(): OrchardView {
  const { hinges, barn, ...view } = buildOrchardParts();
  // De schuur blijft een eigen geheel, dan wordt hij niet getekend als je hem de rug toekeert.
  bakeGarden(barn, hinges);
  barn.userData.apart = true;
  bakeGarden(view.root, hinges);
  return view;
}

/** De grote tuin waar elke ronde gespeeld wordt, met elk voorwerp nog los. Plekken komen uit de map, zodat je botst op wat je ziet. */
export function buildOrchardParts(): OrchardView & { barn: THREE.Group; hinges: THREE.Group[] } {
  const root = new THREE.Group();
  const layout = orchardLayout;
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const { terrain } = orchard;
  const { shed } = layout;
  const fine = quality().tier !== 'laag';
  const random = seededRandom(131);
  const between = (from: number, to: number) => from + random() * (to - from);
  const at = (x: number, z: number, lift = 0) => new THREE.Vector3(x, terrain(x, z) + lift, z);

  /** Tussen de bakken liggen houtsnippers, en de zonnebloemen staan in een strook aarde. */
  const chips: Rect = { minX: -8.98, maxX: -5.78, minZ: -5.35, maxZ: -0.45 };
  const border: Rect = { minX: maxX - 0.42, maxX, minZ: -6.2, maxZ: 6.6 };

  buildGround();
  buildFences();
  const barn = buildBarn();
  root.add(barn.root);
  buildTrees();
  buildPond();
  buildHedges();
  root.add(vegetableBeds(), scarecrow(), hayBales(), logPile(), wheelbarrow(), picnicTable());
  buildBorders();
  buildSurroundings();
  if (!quality().post) buildSpots();

  let wanted = 0;
  let opened = 0;
  return {
    root,
    barn: barn.root,
    hinges: barn.hinges.map(({ hinge }) => hinge),
    setDoor: (open) => (wanted = Number(open)),
    update: (dt) => {
      if (opened === wanted) return;
      opened = wanted > opened ? Math.min(1, opened + dt / DOOR_TIME) : Math.max(0, opened - dt / DOOR_TIME);
      const turn = (1 - Math.cos(opened * Math.PI)) / 2;
      for (const { hinge, side } of barn.hinges) hinge.rotation.y = side * turn * DOOR_ANGLE;
    },
  };

  /** Onder de banken en de kruiwagen groeit het gras gewoon door. Alleen waar ze de grond raken staat er niets. */
  function feet(): (Area & { height: number })[] {
    const { barrow, picnic } = layout;
    const [cos, sin] = [Math.cos(barrow.turn), Math.sin(barrow.turn)];
    const foot = (dx: number, dz: number, r: number) => ({ kind: 'circle' as const, x: barrow.x + dx * cos + dz * sin, z: barrow.z - dx * sin + dz * cos, r, height: 0.3 });
    const leg = (dx: number, dz: number, halfW: number, halfD: number) => ({ kind: 'box' as const, x: picnic.x + dx, z: picnic.z + dz, halfW, halfD, height: 0.4 });
    return [
      foot(-0.44, 0, 0.05), foot(0.21, 0.185, 0.03), foot(0.21, -0.185, 0.03),
      ...[-0.6, 0.6].flatMap((dx) => [leg(dx, 0, 0.04, 0.27), leg(dx, 0.78, 0.03, 0.115), leg(dx, -0.78, 0.03, 0.115)]),
    ];
  }

  /** Een stuk kale grond met een golvende rand die onder het gras doorloopt. Volgt de heuvels. */
  function groundSheet({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 }: Rect, material: THREE.Material, lift: number, wave: number): void {
    const [columns, rows] = [Math.round((x1 - x0) / 0.08), Math.round((z1 - z0) / 0.08)];
    const shape = new THREE.PlaneGeometry(x1 - x0, z1 - z0, columns, rows).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const { position, uv } = shape.attributes;
    for (let i = 0; i < position!.count; i++) {
      let [x, z] = [position!.getX(i), position!.getZ(i)];
      const share = 2 * Math.max(Math.abs((x - (x0 + x1) / 2) / (x1 - x0)), Math.abs((z - (z0 + z1) / 2) / (z1 - z0)));
      const bend = wave * share ** 6;
      x = Math.min(maxX, x + bend * (Math.sin(z * 4.3) + 0.6 * Math.sin(z * 9.7 + 1)));
      z += bend * (Math.sin(x * 3.9 + 2) + 0.6 * Math.sin(x * 8.9));
      // Aan de rand zakt het onder het gras.
      const rise = lift + 0.005 * Math.sin(x * 7.1) * Math.sin(z * 6.3) - (lift + 0.006) * share ** 14;
      position!.setXYZ(i, x, terrain(x, z) + rise, z);
      uv!.setXY(i, x, z);
    }
    shape.computeVertexNormals();
    piece(root, shape, material).castShadow = false;
  }

  function buildGround(): void {
    const { door } = shed;
    const track = [[door.x, minZ], [door.x - 0.05, minZ + 1], [door.x + 0.35, minZ + 2.3], [0.1, -4.4], [-0.6, -2.6]].map(([x, z]) => ({ x: x!, z: z! }));
    const inner = (rect: Rect) => areaOf(rect, -0.07);
    root.add(new Lawn({
      bounds: layout.bounds,
      terrain,
      bare: [{ kind: 'circle', x: layout.pond.x, z: layout.pond.z, r: layout.pond.radius + 0.12 }, inner(chips), inner(border)],
      obstacles: [...orchard.colliders.filter((thing) => growsAround(thing) && !(thing.x === layout.barrow.x || Math.abs(thing.x - layout.picnic.x) < 1)), ...feet()],
      patches: [
        // Uit de schuur loopt een spoor waar iedereen loopt.
        { area: { kind: 'line', points: track, width: 0.55 }, density: 0.5, height: 0.022, dryness: 0.45, soft: 0.8 },
        { area: { kind: 'circle', x: door.x, z: minZ, r: 0.75 }, density: 0.16, height: 0.02, dryness: 0.5, soft: 0.7 },
        // Onder de bomen komt de maaier niet dichtbij.
        ...layout.trees.flatMap(({ x, z, size }) => [
          { area: { kind: 'circle' as const, x, z, r: 0.95 * size }, height: 0.062, dryness: 0.12, density: 0.85, soft: 0.7 },
          { area: { kind: 'circle' as const, x, z, r: 0.42 * size }, density: 0.45, height: 0.05, soft: 0.3 },
        ]),
        // Bij de vijver is het altijd nat.
        { area: { kind: 'circle', x: layout.pond.x, z: layout.pond.z, r: layout.pond.radius + 0.35 }, height: 0.06, dryness: -0.5, soft: 0.5 },
        // Rond de hooibalen en de tafel staat het gras hoger en droger.
        { area: areaOf({ minX: 6.7, maxX: maxX - 0.3, minZ, maxZ: -6.6 }), height: 0.055, dryness: 0.4, soft: 0.6 },
        { area: areaOf({ minX: 4.6, maxX: 6.2, minZ: 5.5, maxZ: 7.1 }), height: 0.046, density: 0.72, soft: 0.6 },
        { area: { kind: 'circle', x: layout.barrow.x, z: layout.barrow.z, r: 0.4 }, height: 0.05, density: 0.7, soft: 0.4 },
      ],
      flora: {
        trees: layout.trees, leaves: 0.8, clover: 0.05,
        litter: layout.trees.map(({ x, z }) => ({ minX: x - 1.7, maxX: x + 1.7, minZ: z - 1.7, maxZ: z + 1.7, count: 70 })),
      },
      seed: 11,
    }));
    groundSheet(chips, surface('houtsnippers'), 0.014, 0.045);
    groundSheet(border, surface('aarde'), 0.016, 0.05);
  }

  function buildFences(): void {
    const place = (length: number, x: number, z: number, turn: number, seed: number) => {
      const panel = fence({ length, height: FENCE_HEIGHT, look: 'houtOud', tint: '#efe0cb', seed });
      panel.position.set(x, 0, z);
      panel.rotation.y = turn;
      root.add(panel);
    };
    const [left, right] = [shed.minX - shed.wall, shed.maxX + shed.wall];
    place(maxZ - minZ, minX, maxZ, Math.PI / 2, 1);
    place(maxZ - minZ, maxX, minZ, -Math.PI / 2, 2);
    place(maxX - minX, maxX, maxZ, Math.PI, 3);
    place(left - minX, minX, minZ, 0, 4);
    place(maxX - right, right, minZ, 0, 5);

    // Klimop die over de schutting groeit, vooral waar het schaduw is.
    for (const [x, z, turn, width, height, seed, coverage] of [
      [minX, 6.6, Math.PI / 2, 2.4, 1.75, 3, 0.7], [3.1, maxZ, Math.PI, 2.6, 1.7, 5, 0.65], [2.7, minZ, 0, 1.2, 1.7, 9, 0.65],
    ] as const) {
      const vines = ivy({ width, height, seed, coverage: coverage * (fine ? 0.9 : 0.45) });
      vines.position.set(x, 0, z);
      vines.rotation.y = turn;
      // De planken liggen een stukje achter de rand van de tuin.
      vines.translateZ(-0.012);
      // De zuidkant ligt zelf al in de schaduw.
      if (z === maxZ) vines.traverse((part) => { part.castShadow = false; });
      root.add(vines);
    }
    buildNestBox(-3.2);
    buildHose(-6.4);
  }

  /** Een vogelhuisje aan de linkerschutting. */
  function buildNestBox(z: number): void {
    const box = new THREE.Group();
    box.name = 'vogelhuisje';
    box.position.set(minX + 0.012, 1.42, z);
    box.rotation.y = Math.PI / 2;
    root.add(box);
    const wood = surface('houtOud', { vertexColors: true, tint: '#d9b98c' });
    piece(box, toned(block(0.15, 0.22, 0.09, 'up', 0.004), varied(random)), wood);
    for (const side of [-1, 1]) piece(box, toned(block(0.13, 0.012, 0.13, 'long', 0.003), varied(random)), wood, [side * 0.045, 0.125, 0.006]).rotation.z = -side * 0.62;
    piece(box, drum(0.017, 0.017, 0.004, 20).rotateX(Math.PI / 2), surface('gietijzer'), [0, 0.03, 0.0455]).castShadow = false;
    piece(box, drum(0.0045, 0.0045, 0.05, 8).rotateX(Math.PI / 2), wood, [0, -0.02, 0.06]);
  }

  /** Een kraantje met een opgerolde tuinslang ernaast, vlak bij de moestuin. */
  function buildHose(z: number): void {
    const place = (parent: THREE.Object3D) => {
      parent.position.set(minX + 0.03, 0.86, z);
      parent.rotation.y = Math.PI / 2;
      root.add(parent);
      return parent;
    };
    const coil = place(new THREE.Group());
    coil.name = 'tuinslang';
    const loops = Array.from({ length: 78 }, (_, i): Point => {
      const angle = (i / 13) * Math.PI * 2;
      const r = 0.165 + 0.012 * Math.sin(i * 0.61);
      return [Math.sin(angle) * r, Math.cos(angle) * r * 1.12 - 0.06, 0.025 + 0.028 * Math.abs(Math.sin(i * 0.37))];
    });
    piece(coil, cord([...loops, [0.2, -0.42, 0.035], [0.26, -0.78, 0.04], [0.42, -0.835, 0.05]], 0.0095, fine ? { sides: 7, steps: 330 } : { sides: 4, steps: 130 }), surface('verfMetaal', { tint: '#5d7a43', rough: 1.1 }));
    piece(coil, block(0.05, 0.14, 0.05, 'flat', 0.01), surface('roest'), [0, 0.05, 0.02]);
  }

  /** Planten zonder schaduw: laag groen maakt die nauwelijks buiten zijn eigen voet. */
  function low(kind: PlantKind, spots: readonly Spot[]): THREE.Group {
    const group = plants(kind, spots);
    group.traverse((part) => { part.castShadow = false; });
    return group;
  }

  function buildTrees(): void {
    layout.trees.forEach(({ x, z, size }, i) => {
      const own = tree({ kind: 'appel', seed: i + 1, size, fruit: fine ? 28 : 16, leaves: fine ? 0.7 : 0.6 });
      own.position.copy(at(x, z));
      // De helft van het blad geeft schaduw. Zo vallen er zonnevlekken op het gras, en vind je er een dier in terug.
      const [, second] = own.children.filter((part) => part instanceof THREE.InstancedMesh && part.count > 300);
      if (second) second.castShadow = false;
      root.add(own);
    });
    root.add(windfall(terrain));
  }

  function buildPond(): void {
    const { x, z, radius } = layout.pond;
    const pool = pond({ shape: 'round', radius, depthLook: 0.36, seed: 3 });
    pool.position.set(x, 0, z);
    root.add(pool);
    const stones = layout.stones.map((stone, i) => {
      const rock = boulder(stone.r, i);
      rock.position.set(stone.x, 0, stone.z);
      root.add(rock);
      return rock;
    });
    pool.mirror(...stones);
    const floats = (spots: readonly (readonly [number, number, number])[]) => spots.map(([dx, dz, size], i): Spot => ({ at: new THREE.Vector3(x + dx, 0.02, z + dz), spin: i * 1.9, size }));
    root.add(plants('waterlelie', floats([[-0.75, 0.55, 1], [0.75, -0.7, 1.1], [0.25, 1.15, 0.85]])), plants('lelieblad', floats([[-1.15, 0.1, 0.8], [1.15, -0.25, 0.9], [0.35, -1.2, 0.75]])));
    // Aan de kant van de hooibalen staat riet, met wat hoog gras tussen de stenen.
    root.add(plants('lisdodde', [[0.95, -1.62, 0.8], [1.35, -1.34, 0.72]].map(([dx, dz, size], i): Spot => ({ at: new THREE.Vector3(x + dx!, 0, z + dz!), spin: i * 2, size: size! }))));
    root.add(plants('riet', [[1.62, -1.02, 0.78]].map(([dx, dz, size]): Spot => ({ at: new THREE.Vector3(x + dx!, 0, z + dz!), size: size! }))));
    root.add(low('grasrand', Array.from({ length: 15 }, (_, i): Spot => {
      const angle = i * 0.42 + between(-0.12, 0.12);
      return { at: new THREE.Vector3(x + Math.sin(angle) * (radius + 0.1), 0, z + Math.cos(angle) * (radius + 0.1)), size: between(0.45, 0.72) };
    })));
  }

  function buildHedges(): void {
    layout.hedges.forEach(({ x, z, width, depth }, i) => {
      // Een heg langs z is dezelfde heg, een kwartslag gedraaid.
      const along = width > depth;
      const hedge = hedgeBlock({ width: Math.max(width, depth) - 0.04, height: layout.hedgeHeight - 0.02, depth: Math.min(width, depth) - 0.04, kind: i ? 'liguster' : 'beuk', leaves: 0.58, seed: i + 2 });
      hedge.traverse((part) => part instanceof THREE.InstancedMesh && markLoose(part, 'leaves'));
      hedge.position.copy(at(x, z));
      hedge.position.y = Math.min(0.03, hedge.position.y);
      hedge.rotation.y = along ? 0 : Math.PI / 2;
      root.add(hedge);
    });
  }

  /** Zonnebloemen in de zon, en wat er vanzelf groeit langs de voet van de schutting. */
  function buildBorders(): void {
    // De schutting staat tussen de zon en deze strook, dus hun eigen schaduw zie je niet.
    root.add(low('zonnebloem', Array.from({ length: 13 }, (_, i): Spot => {
      const z = -5.7 + i * 0.98 + between(-0.16, 0.16);
      return { at: at(maxX - 0.13 - between(0, 0.09), z), spin: -Math.PI / 2 + between(-0.55, 0.55), size: between(0.82, 1.22) };
    })));
    root.add(low('lavendel', Array.from({ length: 7 }, (_, i): Spot => ({ at: at(maxX - 0.24, -5.1 + i * 1.92 + between(-0.2, 0.2)), size: between(0.6, 0.78) }))));

    /** Plukken langs een lijn, met ongelijke gaten ertussen. */
    const amount = fine ? 1 : 0.6;
    const strip = (kind: PlantKind, count: number, sizes: readonly [number, number], spot: (share: number, out: number) => THREE.Vector3) =>
      root.add(low(kind, Array.from({ length: Math.ceil(count * amount) }, (_, i): Spot => ({ at: spot((i + between(0.05, 0.95)) / (count * amount), 0.05 + 0.13 * random() ** 2), spin: random() * 6.28, size: between(...sizes) }))));
    const west = (share: number, out: number) => at(minX + out, THREE.MathUtils.lerp(minZ + 0.2, maxZ - 0.2, share));
    const south = (share: number, out: number) => at(THREE.MathUtils.lerp(minX + 0.2, maxX - 0.2, share), maxZ - out);
    const northLeft = (share: number, out: number) => at(THREE.MathUtils.lerp(minX + 0.2, -4.1, share), minZ + out);
    const northRight = (share: number, out: number) => at(THREE.MathUtils.lerp(2.1, maxX - 0.2, share), minZ + out);
    const east = (share: number, out: number) => at(maxX - 0.1 - out * 1.6, THREE.MathUtils.lerp(border.minZ, border.maxZ, share));
    strip('grasrand', 24, [0.5, 1], west);
    strip('grasrand', 26, [0.5, 1.05], south);
    strip('grasrand', 9, [0.5, 1], northLeft);
    strip('grasrand', 10, [0.5, 0.95], northRight);
    strip('grasrand', 10, [0.4, 0.75], east);
    strip('ondergroei', 8, [0.5, 0.85], west);
    strip('ondergroei', 9, [0.5, 0.85], south);
    strip('varen', 4, [0.5, 0.75], (share, out) => south(0.05 + share * 0.45, out + 0.06));
    strip('vingerhoedskruid', 2, [0.75, 1], (share, out) => west(0.62 + share * 0.3, out + 0.04));
    // Naast de schuur en rond de schragen en palen.
    root.add(low('grasrand', [[-3.7, 0.08], [-2.3, 0.07], [-1.95, 0.09], [0.02, 0.09], [0.7, 0.07], [1.6, 0.1]].map(([x, out]): Spot => ({ at: at(x!, minZ + out!), size: between(0.45, 0.8) }))));
  }

  /** Buiten de tuin: huizen, hoge bomen, en verderop de polder met een rij bomen aan de horizon. */
  function buildSurroundings(): void {
    const house = (x: number, z: number, turn: number, options: Parameters<typeof neighbourHouse>[0]) => {
      const own = neighbourHouse(options);
      own.position.set(x, 0, z);
      own.rotation.y = turn;
      root.add(own);
    };
    house(-15.5, 19, 2.6, { width: 9, depth: 7, eaves: 4.6, rise: 3.4, seed: 3 });
    house(17, -21, -0.55, { width: 11, depth: 7.5, eaves: 3.2, rise: 4, boards: '#3f4a42', upstairsOnly: true, seed: 5 });
    if (fine) house(-19.5, -20, 0.6, { width: 8, depth: 6.5, eaves: 4.4, rise: 3.2, seed: 9 });

    root.add(farTrees([
      { kind: 'linde', x: -15.2, z: -7.8, size: 1.4 }, { kind: 'berk', x: -12.4, z: 8.2, size: 1.3 }, { kind: 'berk', x: -13.8, z: 10.1, size: 1.1 },
      { kind: 'linde', x: -4.8, z: 14.2, size: 1.35 }, { kind: 'linde', x: 6.4, z: 14.6, size: 1.45 }, { kind: 'berk', x: 1.4, z: 12.6, size: 1.2 },
      { kind: 'esdoorn', x: 15, z: 8.4, size: 1.3 }, { kind: 'linde', x: 14.8, z: -4, size: 1.3 },
      { kind: 'berk', x: 5.8, z: -13.4, size: 1.25 }, { kind: 'linde', x: -8.8, z: -16.4, size: 1.5 },
    ], 300));
    // Rijen bomen langs de sloten in de polder, met open lucht ertussen, en daarachter een lage bosrand.
    const distant: Parameters<typeof farTrees>[0][number][] = [];
    const line = (kind: TreeKind, count: number, from: readonly [number, number], to: readonly [number, number], size: number) => {
      for (let i = 0; i < count; i++) {
        const share = (i + between(-0.16, 0.16)) / (count - 1);
        distant.push({ kind, x: THREE.MathUtils.lerp(from[0], to[0], share), z: THREE.MathUtils.lerp(from[1], to[1], share), size: size * between(0.88, 1.12) });
      }
    };
    line('linde', 9, [-39, -6], [-27, 34], 1.7);
    line('esdoorn', 6, [6, 34], [36, 22], 1.75);
    line('berk', 5, [30, 12], [33, -14], 1.45);
    line('linde', 7, [-6, -37], [36, -30], 1.75);
    const far = fine ? 46 : 26;
    for (let i = 0; i < far; i++) {
      const angle = (i / far) * Math.PI * 2 + between(-0.05, 0.05);
      distant.push({ kind: i % 3 ? 'linde' : 'esdoorn', x: Math.sin(angle) * between(40, 44), z: Math.cos(angle) * between(40, 44), y: -1.6, size: between(0.75, 1.15) });
    }
    root.add(farTrees(distant, 90, false));
  }

  /** Zonder nabewerking is er geen omgevingsschaduw. Dan helpt een zachte vlek om de dingen op de grond te laten staan. */
  function buildSpots(): void {
    const material = new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.4, depthWrite: false });
    const spot = (x: number, z: number, w: number, d = w, turn = 0) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
      mesh.position.copy(at(x, z, 0.018));
      mesh.rotation.y = turn;
      root.add(mesh);
    };
    const { bed, bale, logs, barrow, picnic } = layout;
    for (const { x, z } of layout.trees) spot(x, z, 1.3);
    for (const { x, z } of layout.beds) spot(x, z, bed.width * 1.25, bed.depth * 1.6);
    for (const { x, z, width, depth } of layout.hedges) spot(x, z, width * 1.3, depth * 1.3);
    for (const { x, z, level } of layout.bales) if (!level) spot(x, z, bale.width * 1.4, bale.depth * 1.7);
    spot(layout.scarecrow.x, layout.scarecrow.z, 0.6);
    spot(logs.x, logs.z, logs.width * 1.3, logs.depth * 1.6);
    spot(barrow.x, barrow.z, 1.3, 0.8, barrow.turn);
    spot(picnic.x, picnic.z, picnic.width * 1.3, 2.4);
  }
}
