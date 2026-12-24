import * as THREE from 'three';
import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { falconThings, groundPlants, type FalconLook } from '../maps/falconThings';
import { bakeGarden } from './bake';
import { buildHouse } from './falconHouse';
import { WILD_HEDGE, buildHedge } from './hedge';
import { Lawn } from './lawn';
import { areaOf, growsAround } from './lawnMap';
import { plants } from './plants';
import { box, lambert, lumpy } from './shapes';
import { falconStatue } from './statue';
import * as tex from './textures';
import { seededRandom } from './textures';
import { buildThing, markLoose, type Looks } from './things';
import { birdWater } from './water';

/** Lager dan een schutting, zodat je het bos erachter ziet. */
const FENCE_HEIGHT = 1.25;
/** Hoe ver de garagedeuren opendraaien, en hoeveel seconden dat duurt. */
const DOOR_ANGLE = 1.9;
const DOOR_TIME = 0.8;

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
const isIn = (r: Rect, x: number, z: number, margin = 0) => x > r.minX - margin && x < r.maxX + margin && z > r.minZ - margin && z < r.maxZ + margin;

export interface FalconView {
  root: THREE.Group;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** De Valkentuin, met alles wat stilstaat samengevoegd. Dat scheelt honderden keren tekenen. */
export function buildFalcon(): FalconView {
  const { hinges, ...view } = buildFalconParts();
  bakeGarden(view.root, hinges);
  return view;
}

/** Elk voorwerp nog los en met zijn naam, zodat de tests kunnen zeggen wat er mis is. Plekken en maten komen uit de map. */
export function buildFalconParts(): FalconView & { hinges: THREE.Group[] } {
  const root = new THREE.Group();
  const layout = falconLayout;
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const depth = maxZ - minZ;
  const { terrain } = falcon;
  const random = seededRandom(613);
  const { start, house, passage, terrace, apron, strip, beds, log } = layout;
  const { left, back, right } = house;

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  /** Een blok tussen twee hoeken. `scale` is hoeveel meter één herhaling van de texture is, opzij en omhoog. */
  const wall = (material: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, scale?: readonly [number, number]) => {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const shape = box(w, h, d);
    if (scale) {
      const uv = shape.attributes.uv!;
      const sides = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] as const;
      for (let i = 0; i < uv.count; i++) {
        const [across, up] = sides[Math.floor(i / 4)]!;
        uv.setXY(i, (uv.getX(i) * across) / scale[0], (uv.getY(i) * up) / scale[1]);
      }
    }
    return add(shape, material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  const tiled = (texture: THREE.Texture, x: number, y: number, color = '#ffffff') => {
    const copy = texture.clone();
    copy.repeat.set(x, y);
    copy.needsUpdate = true;
    return lambert(color, copy);
  };
  const flat = (mesh: THREE.Mesh) => {
    mesh.castShadow = false;
    return mesh;
  };

  const fenceTexture = tex.planks('fence');
  const boards = tex.planks('gate');
  const signBoards = tex.planks('sign');
  const leafTexture = tex.leaves();
  const grain = tex.fur();
  const looks: Looks<FalconLook> = {
    wood: lambert('#b9b2aa', fenceTexture),
    darkWood: lambert('#77706a', fenceTexture),
    plank: lambert('#ffffff', signBoards),
    bark: lambert('#8a7a6a', fenceTexture),
    white: lambert('#d8d2c2', grain),
    canvas: new THREE.MeshStandardMaterial({ color: '#e6dfcd', map: grain, flatShading: true, side: THREE.DoubleSide }),
    stone: lambert('#97938a', grain),
    metal: lambert('#3a3d40'),
    terracotta: lambert('#a8674c', grain),
    zinc: lambert('#8d979b', grain),
    leaf: lambert('#ffffff', leafTexture),
    soil: lambert('#4b3a2b', grain),
    flower: lambert('#d79aa8'),
    lilac: lambert('#a690c4'),
  };
  const { leaf, metal } = looks;
  const trim = lambert('#cfcabd', grain);
  const place = new THREE.Object3D();
  const tone = new THREE.Color();

  // --- Voorwerpen uit de map, met een donkere vlek eronder ---
  const spotMaterial = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.5, depthWrite: false });
  for (const thing of falconThings) {
    root.add(buildThing(thing, looks, terrain(thing.x, thing.z)));
    if (!thing.shadow) continue;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...thing.shadow).rotateX(-Math.PI / 2), spotMaterial);
    mesh.position.set(thing.x, terrain(thing.x, thing.z) + 0.024, thing.z);
    mesh.rotation.y = thing.turn ?? 0;
    root.add(mesh);
  }

  buildBirdBath();
  buildStatues();
  buildLog();
  buildGround();
  buildPlants();
  const hinges = buildHouse(root);
  buildBorders();
  buildForest();

  let wanted = 0;
  let opened = 0;
  return {
    root,
    hinges: hinges.map(({ hinge }) => hinge),
    setDoor: (open) => (wanted = Number(open)),
    update: (dt) => {
      if (opened === wanted) return;
      opened = wanted > opened ? Math.min(1, opened + dt / DOOR_TIME) : Math.max(0, opened - dt / DOOR_TIME);
      const turn = (1 - Math.cos(opened * Math.PI)) / 2;
      for (const { hinge, side } of hinges) hinge.rotation.y = side * turn * DOOR_ANGLE;
    },
  };

  /** Water in het vogelbad. De schaal zelf komt uit de map. */
  function buildBirdBath(): void {
    const { x, z } = falconThings.find(({ name }) => name === 'vogelbad')!;
    root.add(birdWater(new THREE.Vector3(x, terrain(x, z), z)));
  }

  /** De twee valken waar de tuin naar heet. */
  function buildStatues(): void {
    const carved = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, vertexColors: true, flatShading: true });
    const { stone: grey, wood } = layout.statues;
    for (const [name, { x, z, turn, size, head, lean, foot }, map, colors] of [
      ['stenen valk', grey, grain, { light: '#aeaca4', dark: '#6f706c', groove: '#33342f', grain: { width: 0.9, from: 0.4 } }],
      ['houten valk', wood, signBoards, { light: '#ffe9c6', dark: '#a87a50', groove: '#4d3524', grain: { width: 0.27, from: 0.125 } }],
    ] as const) {
      const mesh = add(falconStatue({ head, lean, ...colors }), carved(map), x, terrain(x, z) + foot, z);
      mesh.name = name;
      mesh.rotation.y = turn;
      mesh.scale.setScalar(size);
    }
  }

  /** De ronde stam om de botsvorm van de holle boomstam heen. */
  function buildLog(): void {
    const { x, z, turn, length, radius, hollow } = log;
    const trunk = new THREE.Group();
    trunk.name = 'holle boomstam';
    trunk.position.set(x, radius - 0.07, z);
    trunk.rotation.y = turn;
    root.add(trunk);
    // Onderaan open: daar loop je over de grond.
    const gap = 0.64;
    const arc = [gap - Math.PI / 2, 2 * (Math.PI - gap)] as const;
    const pipe = (r: number, material: THREE.Material) => add(new THREE.CylinderGeometry(r, r, length, 11, 1, true, ...arc).rotateZ(Math.PI / 2), material, 0, 0, 0, trunk);
    pipe(radius, looks.bark);
    pipe(hollow + 0.04, new THREE.MeshStandardMaterial({ color: '#5b4838', map: fenceTexture, flatShading: true, side: THREE.BackSide }));
    for (const end of [-1, 1]) add(new THREE.RingGeometry(hollow + 0.04, radius, 11, 1, ...arc).rotateY((end * Math.PI) / 2), looks.plank, (end * length) / 2, 0, 0, trunk);
    // Mos bovenop.
    for (let i = 0; i < 9; i++) markLoose(add(new THREE.IcosahedronGeometry(0.09, 0), leaf, (random() - 0.5) * (length - 0.3), radius - 0.02, (random() - 0.5) * 0.3, trunk), 'leaves').scale.set(1.3, 0.35, 1);
  }

  function buildGround(): void {
    /** Kale grond met een golvende rand, die de heuvels volgt. */
    const earth = (material: THREE.Material, y: number, rows: number, columns: number, spot: (u: number, v: number) => readonly [number, number]) => {
      const shape = new THREE.PlaneGeometry(1, 1, columns, rows);
      const { position, uv } = shape.attributes;
      const tones: number[] = [];
      for (let i = 0; i < position!.count; i++) {
        const [x, z] = spot((i % (columns + 1)) / columns, Math.floor(i / (columns + 1)) / rows);
        position!.setXYZ(i, x, terrain(x, z) + y, z);
        uv!.setXY(i, x * 0.8, z * 0.8);
        const patch = 0.9 + 0.12 * Math.sin(x * 1.9 + Math.sin(z * 1.3) * 2) * Math.cos(z * 1.1 - x * 0.6) + (random() - 0.5) * 0.16;
        tones.push(patch, patch * 0.98, patch * 0.95);
      }
      shape.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
      shape.computeVertexNormals();
      flat(add(shape, material, 0, 0, 0));
    };
    const bare = (color: string) => new THREE.MeshStandardMaterial({ color, map: grain, vertexColors: true, flatShading: true });
    earth(bare('#926650'), 0.012, 60, 20, (u, v) => {
      const z = strip.minZ + v * (strip.maxZ + 0.5 - strip.minZ);
      const past = Math.max(0, z - left.maxZ + 0.1);
      const from = strip.minX + past * 0.35;
      const to = strip.maxX - past ** 2 * 0.75 + (past ? Math.sin(z * 5) * 0.1 : 0);
      const x = from + u * (to - from);
      return [x, z + v ** 8 * Math.sin(x * 3.1) * 0.25];
    });
    const soil = bare('#5b4635');
    for (const bed of beds) {
      earth(soil, 0.009, 20, 6, (u, v) => {
        const wave = Math.sin(v * 17 + bed.minX) * 0.07;
        const [from, to] = [bed.minX + (bed.minX > left.maxX ? wave : 0), bed.maxX - wave];
        return [from + u * (to - from), bed.minZ + v * (bed.maxZ - bed.minZ)];
      });
    }

    // Het lichte pad: een slingerend lint over de heuvels.
    const curve = new THREE.CatmullRomCurve3(layout.path.points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const line = curve.getSpacedPoints(80);
    const [ribbon, tones, grains]: [number[], number[], number[]] = [[], [], []];
    const rows = line.map((p, i) => {
      const ahead = line[Math.min(line.length - 1, i + 1)]!.clone().sub(line[Math.max(0, i - 1)]!).normalize();
      return [-1, -0.4, 0.4, 1].map((side) => {
        const reach = side * (layout.path.width / 2 + (Math.abs(side) === 1 ? (random() - 0.5) * 0.08 : 0));
        const [x, z] = [p.x - ahead.z * reach, p.z + ahead.x * reach];
        return [x, terrain(x, z) + 0.017, z] as const;
      });
    });
    for (let i = 0; i < rows.length - 1; i++) {
      for (let s = 0; s < 3; s++) {
        const [a, b, c, d] = [rows[i]![s]!, rows[i]![s + 1]!, rows[i + 1]![s]!, rows[i + 1]![s + 1]!];
        const light = 0.86 + random() * 0.14;
        for (const corner of [a, c, b, b, c, d]) {
          ribbon.push(...corner);
          grains.push(corner[0] * 1.6, corner[2] * 1.6);
          tones.push(light, light, light);
        }
      }
    }
    const pathShape = new THREE.BufferGeometry();
    pathShape.setAttribute('position', new THREE.Float32BufferAttribute(ribbon, 3));
    pathShape.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
    pathShape.setAttribute('uv', new THREE.Float32BufferAttribute(grains, 2));
    pathShape.computeVertexNormals();
    flat(add(pathShape, new THREE.MeshStandardMaterial({ color: '#c2b89e', map: grain, vertexColors: true, flatShading: true, side: THREE.DoubleSide }), 0, 0, 0));

    // Tegels: licht op het terras en voor de garage, donker in de doorgang.
    const joint = lambert('#4b4943', grain);
    const lane = { minX: left.minX - 0.25, maxX: terrace.minX, minZ: passage.minZ, maxZ: passage.maxZ };
    const areas: readonly (readonly [Rect, number, string])[] = [[terrace, 0.5, '#c3b49c'], [apron, 0.6, '#b5afa2'], [lane, 0.4, '#8f8578']];
    const tiles = areas.flatMap(([area, size, color]) => {
      const [columns, lines] = [Math.round((area.maxX - area.minX) / size), Math.round((area.maxZ - area.minZ) / size)];
      const [stepX, stepZ] = [(area.maxX - area.minX) / columns, (area.maxZ - area.minZ) / lines];
      // Donkere voegen.
      flat(wall(joint, area.minX, area.maxX, -0.02, 0.006, area.minZ, area.maxZ));
      return Array.from({ length: columns * lines }, (_, i) => ({
        x: area.minX + ((i % columns) + 0.5) * stepX, z: area.minZ + (Math.floor(i / columns) + 0.5) * stepZ, w: stepX - 0.018, d: stepZ - 0.018, color,
      }));
    });
    const paving = new THREE.InstancedMesh(box(1, 0.03, 1), lambert('#ffffff', grain), tiles.length);
    tiles.forEach(({ x, z, w, d, color }, i) => {
      place.position.set(x, 0.001, z);
      place.rotation.set(0, 0, 0);
      place.scale.set(w, 1, d);
      place.updateMatrix();
      paving.setMatrixAt(i, place.matrix);
      paving.setColorAt(i, tone.set(color).multiplyScalar(0.84 + random() * 0.16));
    });
    paving.receiveShadow = true;
    root.add(paving);

    // Gras, niet door pad, tegels en voorwerpen heen. Op kale grond staat er hier en daar een spriet.
    const thin = { density: 0.1, height: 0.045, dryness: 0.35 };
    root.add(new Lawn({
      bounds: layout.bounds,
      terrain,
      bare: [...areas.map(([area]) => areaOf(area)), areaOf(start), { kind: 'line', points: line, width: layout.path.width }],
      obstacles: falcon.colliders.filter(growsAround),
      patches: [
        // De strook loopt schuin uit in het gras.
        { ...thin, area: areaOf({ ...strip, maxZ: left.maxZ }), soft: 0.3 },
        { ...thin, area: areaOf({ minX: strip.minX + 0.3, maxX: strip.maxX - 0.9, minZ: left.maxZ - 0.5, maxZ: strip.maxZ + 0.2 }), soft: 0.8 },
        ...beds.map((bed) => ({ ...thin, area: areaOf(bed), soft: 0.2 })),
      ],
      // Uit het bos waait dor blad aan, vooral op de strook.
      flora: { trees: layout.trees, litter: [{ ...strip, count: 340 }, { minX, maxX, minZ: maxZ - 1.6, maxZ: maxZ - 0.1, count: 90 }] },
      seed: 37,
    }));
  }

  function buildPlants(): void {
    // Hosta's en varens in de volle grond.
    (['hosta', 'varen'] as const).forEach((kind, which) => root.add(plants(kind, groundPlants.filter((_, i) => i % 2 === which)
      .map(({ x, z }, i) => ({ at: new THREE.Vector3(x, terrain(x, z), z), spin: i * 1.7 + which, size: 0.85 + (i % 3) * 0.12 })))));

    // Klimop tegen de muren van de patio.
    const vines: [x: number, y: number, z: number, turn: number][] = [];
    const climb = (count: number, from: number, to: number, at: (along: number) => readonly [number, number, number]) => {
      for (let i = 0; i < count; i++) {
        const share = random();
        // Naar de rand toe wordt de klimop lager.
        const top = 0.5 + 1.75 * Math.sin(share * Math.PI) ** 0.7;
        const [x, z, turn] = at(from + share * (to - from));
        vines.push([x, 0.05 + random() ** 0.8 * top, z, turn]);
      }
    };
    climb(330, -2.6, -0.1, (z) => [left.maxX + 0.02, z, Math.PI / 2]);
    climb(210, -1.9, -0.95, (x) => [x, back.maxZ + 0.02, 0]);
    climb(220, -1.05, 0.85, (z) => [right.minX - 0.02, z, -Math.PI / 2]);
    climb(280, -7.4, -5.2, (z) => [left.minX - 0.02, z, -Math.PI / 2]);
    const ivy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 0), leaf, vines.length);
    vines.forEach(([x, y, z, turn], i) => {
      place.position.set(x, y, z);
      place.rotation.set((random() - 0.5) * 0.8, turn + (random() - 0.5) * 0.6, random() * 3);
      place.scale.set(0.8 + random() * 0.7, 0.8 + random() * 0.7, 0.45);
      place.updateMatrix();
      ivy.setMatrixAt(i, place.matrix);
      ivy.setColorAt(i, tone.setScalar(0.8 + random() * 0.45));
    });
    ivy.receiveShadow = true;
    root.add(markLoose(ivy, 'leaves'));

    // Boomkruinen.
    const crown = lumpy(1.45, 3, 0.13);
    const crownLeaf = tiled(leafTexture, 5, 3);
    for (const { x, z, size } of layout.trees) {
      for (const [dx, y, dz, s] of [[0, 3.85, 0, 1], [0.95, 3.5, 0.4, 0.62], [-0.8, 3.4, -0.5, 0.55]] as const) {
        const ball = markLoose(add(crown, crownLeaf, x + dx * size, y * size + 0.1, z + dz * size), 'leaves');
        ball.scale.setScalar(size * s);
        ball.rotation.y = x + dx;
      }
    }
  }

  /** De rand van de tuin: een dichte bosheg aan de voorkant, en verder een houten hek met struikgewas erachter. */
  function buildBorders(): void {
    const forest = buildHedge(minX, maxX, maxZ, {
      ...WILD_HEDGE, height: 1.75, unevenness: 0.6, clearance: 0.16, shoots: 40, blossoms: 60, blossomColors: ['#f4ecd8', '#e8dfc4'], greens: ['#33452c', '#45583a', '#5b6f42', '#7e8c52'],
    });
    // Blaadjes, ook die op de grond liggen. De kern van de heg staat buiten de tuin.
    forest.traverse((object) => object instanceof THREE.InstancedMesh && markLoose(object, 'leaves'));
    root.add(forest);

    const fence = (x: number, z: number, length: number, turn: number) => {
      const g = new THREE.Group();
      g.name = 'hek';
      g.position.set(x, 0, z);
      g.rotation.y = turn;
      root.add(g);
      const panel = box(length, FENCE_HEIGHT, 0.08);
      const uv = panel.attributes.uv!;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * length) / 0.72);
      add(panel, looks.wood, 0, FENCE_HEIGHT / 2, -0.06, g);
      add(box(length + 0.1, 0.07, 0.16), looks.wood, 0, FENCE_HEIGHT + 0.03, -0.06, g);
      const posts = Math.max(1, Math.round(length / 2));
      for (let i = 0; i <= posts; i++) add(box(0.11, FENCE_HEIGHT + 0.14, 0.11), looks.wood, -length / 2 + (i * length) / posts, (FENCE_HEIGHT + 0.14) / 2, -0.03, g);
      return g;
    };
    fence(minX, 0, depth, Math.PI / 2);
    fence((minX + left.minX) / 2, minZ, left.minX - minX, 0);
    const gated = fence(maxX, (right.maxZ + maxZ) / 2, maxZ - right.maxZ, -Math.PI / 2);
    // Een dicht poortje naar de oprit.
    add(box(1, FENCE_HEIGHT + 0.12, 0.05), lambert('#9db3a4', boards), 0.1, (FENCE_HEIGHT + 0.12) / 2, 0, gated);
    for (const y of [0.3, 1]) add(box(0.94, 0.08, 0.03), trim, 0.1, y, 0.035, gated);
    add(box(0.14, 0.03, 0.05), metal, 0.45, 0.8, 0.05, gated);

    // Struikgewas achter het hek.
    const bushes: [number, number, number][] = [];
    /** Twee rijen, de achterste hoger. `out` is hoe ver het midden achter het hek staat: er steekt niets doorheen. */
    const thicket = (at: (along: number, out: number) => readonly [number, number], from: number, to: number) => {
      for (let along = from; along < to; along += 0.55) {
        for (const row of [0, 1]) {
          const r = 0.62 + row * 0.25 + random() * 0.25;
          bushes.push([...at(along + random() * 0.3, r * 1.2 + 0.15 + row * 0.7), r]);
        }
      }
    };
    thicket((z, out) => [minX - out, z], minZ - 0.6, maxZ + 1.5);
    thicket((x, out) => [x, minZ - out], minX, left.minX - 0.9);
    thicket((z, out) => [maxX + out, z], right.maxZ + 0.6, maxZ + 1.5);
    const undergrowth = new THREE.InstancedMesh(lumpy(1, 2, 0.12), tiled(leafTexture, 3, 2, '#c4cfb4'), bushes.length);
    bushes.forEach(([x, z, r], i) => {
      place.position.set(x, r * 0.55, z);
      place.rotation.set(0, random() * 6, 0);
      place.scale.set(r, r * (1 + random() * 0.35), r);
      place.updateMatrix();
      undergrowth.setMatrixAt(i, place.matrix);
      undergrowth.setColorAt(i, tone.setScalar(0.62 + random() * 0.38));
    });
    undergrowth.receiveShadow = true;
    root.add(undergrowth);
  }

  /** Dicht, donker bos rondom. Alleen decor: hier komt niemand, dus het maakt ook geen schaduw. */
  function buildForest(): void {
    const trees: { x: number; z: number; size: number }[] = [];
    const clearing = { minX: minX - 1.8, maxX: maxX + 1.8, minZ: back.minZ - 1.8, maxZ: maxZ + 1.9 };
    for (let attempt = 0; attempt < 4000 && trees.length < 150; attempt++) {
      // Dicht op de tuin staan ze het dichtst bij elkaar.
      const spread = 1 + random() ** 1.6 * 17;
      const angle = random() * Math.PI * 2;
      const [x, z] = [Math.sin(angle) * (10 + spread), Math.cos(angle) * (8.5 + spread)];
      if (isIn(clearing, x, z) || trees.some((other) => Math.hypot(other.x - x, other.z - z) < 1.9)) continue;
      trees.push({ x, z, size: 1.25 + random() * 0.75 });
    }
    // Een den is laag bij de grond al breed, dus die staat verder weg.
    const isPine = ({ x, z }: { x: number; z: number }, i: number) => i % 3 === 0 && !isIn(clearing, x, z, 1.3);
    const pines = trees.filter(isPine);
    const broad = trees.filter((tree, i) => !isPine(tree, i));
    const scatter = (geometry: THREE.BufferGeometry, material: THREE.Material, spots: readonly { x: number; y: number; z: number; size: number; tall?: number }[], shades: readonly [number, number]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
      spots.forEach(({ x, y, z, size, tall = 1 }, i) => {
        place.position.set(x, y, z);
        place.rotation.set(0, random() * 6, 0);
        place.scale.set(size, size * tall, size);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
        const light = shades[0] + random() * (shades[1] - shades[0]);
        mesh.setColorAt(i, tone.setRGB(light * (0.92 + random() * 0.16), light, light * 0.92));
      });
      root.add(mesh);
    };
    scatter(new THREE.CylinderGeometry(0.13, 0.22, 3.4, 6).translate(0, 1.6, 0), looks.bark, trees.map(({ x, z, size }) => ({ x, y: 0, z, size })), [0.6, 0.9]);
    const foliage = tiled(leafTexture, 4, 3);
    scatter(lumpy(1.45, 2, 0.14), foliage, broad.flatMap(({ x, z, size }) => [
      { x, y: 3.5 * size, z, size: size * 1.05, tall: 1.15 },
      { x: x + 0.8 * size, y: 2.7 * size, z: z + 0.5 * size, size: size * 0.65 },
      { x: x - 0.7 * size, y: 2.9 * size, z: z - 0.6 * size, size: size * 0.6 },
    ]), [0.52, 0.86]);
    scatter(new THREE.ConeGeometry(1.25, 1.9, 7), foliage, pines.flatMap(({ x, z, size }) => [0, 1, 2, 3].map((layer) => (
      { x, y: (1.5 + layer * 1.05) * size, z, size: size * (1 - layer * 0.21) }))), [0.4, 0.62]);
  }
}
