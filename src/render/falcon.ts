import * as THREE from 'three';
import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { falconThings, groundPlants, type FalconLook } from '../maps/falconThings';
import { isOver } from '../sim/shape';
import { bakeGarden } from './bake';
import { WILD_HEDGE, buildHedge } from './hedge';
import { buildPlant } from './plants';
import { box, lambert, lumpy } from './shapes';
import { falconStatue } from './statue';
import * as tex from './textures';
import { seededRandom } from './textures';
import { buildThing, markLoose, type Looks } from './things';

/** Lager dan een schutting, zodat je het bos erachter ziet. */
const FENCE_HEIGHT = 1.25;
/** Hoe ver de garagedeuren opendraaien, en hoeveel seconden dat duurt. */
const DOOR_ANGLE = 1.9;
const DOOR_TIME = 0.8;
/** Een plant uit een bak begint op deze hoogte. In de volle grond zakt hij zoveel. */
const TUB_SOIL = 0.36;
const ROOF_THICKNESS = 0.1;

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
type Point = readonly [x: number, y: number, z: number];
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
  const [width, depth] = [maxX - minX, maxZ - minZ];
  const { terrain } = falcon;
  const random = seededRandom(613);
  const { start, house, passage, terrace, apron, strip, beds, log } = layout;
  const { left, back, right, eaves, ridge, overhang } = house;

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

  const grass = tex.grass();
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
  const { stone, leaf, metal } = looks;
  const trim = lambert('#cfcabd', grain);
  const pane = lambert('#ffffff', tex.windowPane());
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

  buildStatues();
  buildLog();
  buildGround();
  buildPlants();
  buildHouse();
  const hinges = buildGarage();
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
    // Bosgrond buiten de tuin.
    flat(add(new THREE.PlaneGeometry(110, 110).rotateX(-Math.PI / 2), tiled(grass, 44, 44, '#9a8d6a'), 0, -0.03, 0));
    const lawn = new THREE.PlaneGeometry(width, depth, width * 5, depth * 5).rotateX(-Math.PI / 2);
    const points = lawn.attributes.position!;
    const colors: number[] = [];
    for (let i = 0; i < points.count; i++) {
      const [x, z] = [points.getX(i), points.getZ(i)];
      points.setY(i, terrain(x, z));
      const dry = 0.5 + 0.5 * Math.sin(x * 0.8 + Math.sin(z * 0.7) * 1.7) * Math.cos(z * 0.9 + x * 0.3);
      // Langs de bosrand groeit het gras in de schaduw.
      const edge = Math.min(1, 0.72 + 0.28 * Math.min(maxZ - z, x - minX, maxX - x));
      const light = (0.88 + random() * 0.08) * edge;
      colors.push(light * (0.88 + dry * 0.14), light, light * (0.95 - dry * 0.14));
    }
    lawn.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    lawn.computeVertexNormals();
    const lawnMaterial = tiled(grass, 7.6, 6);
    lawnMaterial.vertexColors = true;
    flat(add(lawn, lawnMaterial, 0, 0, 0));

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
    const onPath = (x: number, z: number) => line.some((p) => Math.hypot(p.x - x, p.z - z) < layout.path.width / 2 + 0.02);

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

    // Graspollen, niet door pad, tegels en voorwerpen heen. Op kale grond staat er hier en daar een.
    const onStrip = (x: number, z: number) => x < strip.maxX && z < strip.maxZ - 0.3 && x > strip.minX + Math.max(0, z - left.maxZ) * 0.4;
    const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.009, 0.12, 3).translate(0, 0.05, 0), lambert('#ffffff'), 7800);
    const blades = ['#5f6e42', '#70804d', '#4f5f33', '#86875a'].map((color) => new THREE.Color(color));
    const solid = falcon.colliders.filter((c) => c.base === undefined);
    const covered = (x: number, z: number) => areas.some(([area]) => isIn(area, x, z, 0.05)) || isIn(start, x, z, 0.05) || onPath(x, z) || solid.some((c) => isOver(c, x, z, 0.08));
    for (let i = 0; i < tufts.count; i += 6) {
      let [x, z, hidden] = [0, 0, true];
      for (let attempt = 0; hidden && attempt < 4; attempt++) {
        [x, z] = [minX + 0.1 + random() * (width - 0.2), minZ + 0.1 + random() * (depth - 0.2)];
        hidden = covered(x, z) || ((onStrip(x, z) || beds.some((bed) => isIn(bed, x, z))) && random() > 0.12);
      }
      for (let j = 0; j < 6; j++) {
        const [px, pz] = [x + (random() - 0.5) * 0.08, z + (random() - 0.5) * 0.08];
        place.position.set(px, hidden ? -1 : terrain(px, pz), pz);
        place.rotation.set((random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
        place.scale.setScalar(0.7 + random() * 0.9);
        place.updateMatrix();
        tufts.setMatrixAt(i + j, place.matrix);
        tufts.setColorAt(i + j, blades[Math.floor(random() * blades.length)]!);
      }
    }
    tufts.receiveShadow = true;
    root.add(markLoose(tufts, 'grass'));

    // Dor blad uit het bos, vooral op de strook.
    const litter = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide }), 420);
    const browns = ['#8a6f45', '#7a4d32', '#9a7a42', '#6b4a33'].map((color) => new THREE.Color(color));
    for (let i = 0; i < litter.count; i++) {
      const onEarth = i % 4 > 0;
      const x = onEarth ? strip.minX + 0.1 + random() ** 1.4 * (strip.maxX - strip.minX - 0.2) : minX + random() * width;
      const z = onEarth ? strip.minZ + random() * (strip.maxZ - strip.minZ) : maxZ - 0.1 - random() ** 2 * 3;
      place.position.set(x, solid.some((c) => isOver(c, x, z, 0.04)) ? -1 : terrain(x, z) + 0.026, z);
      place.rotation.set((random() - 0.5) * 0.5, random() * 6, (random() - 0.5) * 0.5);
      place.scale.set(0.6 + random() * 0.8, 1, 0.5 + random() * 0.5);
      place.updateMatrix();
      litter.setMatrixAt(i, place.matrix);
      litter.setColorAt(i, browns[i % browns.length]!);
    }
    litter.receiveShadow = true;
    root.add(markLoose(litter, 'leaves'));
  }

  function buildPlants(): void {
    // Hosta's en varens in de volle grond.
    [buildPlant(0), buildPlant(1)].forEach(({ leaves }, kind) => {
      const spots = groundPlants.filter((_, i) => i % 2 === kind);
      const mesh = new THREE.InstancedMesh(leaves.geometry, leaves.material, spots.length);
      mesh.castShadow = mesh.receiveShadow = true;
      if (leaves.customDepthMaterial) mesh.customDepthMaterial = leaves.customDepthMaterial;
      spots.forEach(({ x, z }, i) => {
        const size = 0.85 + (i % 3) * 0.12;
        place.position.set(x, terrain(x, z) - TUB_SOIL * size, z);
        place.rotation.set(0, i * 1.7 + kind, 0);
        place.scale.setScalar(size);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
      });
      root.add(markLoose(mesh, 'leaves'));
    });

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

  /** Het huis: één dak in U-vorm, met kilgoten waar de vleugels aan het achterhuis vastzitten. */
  function buildHouse(): void {
    const brick = lambert('#ffffff', tex.bricks('red'));
    const scale = [1.65, 1.65] as const;
    const cladding = lambert('#cbb7a4', boards);
    const middles = { left: (left.minX + left.maxX) / 2, right: (right.minX + right.maxX) / 2, back: (back.minZ + back.maxZ) / 2 };
    /** Hoe hoog een muur komt voordat hij het dak raakt. */
    const under = (half: number) => eaves + (overhang * (ridge - eaves)) / (half + overhang) - 0.06;
    const topLeft = under((left.maxX - left.minX) / 2);
    const topRight = under((right.maxX - right.minX) / 2);
    const topBack = under((back.maxZ - back.minZ) / 2);

    wall(brick, left.minX, left.maxX, 0, topLeft, back.maxZ, passage.minZ, scale);
    wall(brick, left.minX, left.maxX, 0, topLeft, passage.maxZ, left.maxZ, scale);
    wall(brick, left.minX, left.maxX, passage.height, topLeft, passage.minZ, passage.maxZ, scale);
    wall(brick, left.minX, right.maxX, 0, topBack, back.minZ, back.maxZ, scale);
    wall(brick, right.minX, right.maxX, 0, topRight, back.maxZ, start.minZ, scale);
    // Een houten balk om elke kant van de doorgang.
    for (const [x0, x1] of [[left.minX - 0.05, left.minX + 0.07], [left.maxX - 0.07, left.maxX + 0.05]] as const) {
      wall(looks.darkWood, x0, x1, passage.height - 0.02, passage.height + 0.18, passage.minZ - 0.16, passage.maxZ + 0.16, [0.72, 1.8]);
      for (const z of [passage.minZ, passage.maxZ]) wall(looks.darkWood, x0, x1, 0, passage.height, z - 0.05, z + 0.05, [0.72, 1.8]);
    }

    // Houten puntgevels.
    const gable = (r: { minX: number; maxX: number; maxZ: number }, top: number) => {
      const half = (r.maxX - r.minX) / 2;
      const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, ridge - top - 0.1)]);
      add(new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false }), cladding, (r.minX + r.maxX) / 2, top, r.maxZ - 0.2);
    };
    gable(left, topLeft);
    gable(right, topRight);

    // Het dak, vlak voor vlak. Eerst de goot, dan de nok erboven.
    const pans = new THREE.MeshStandardMaterial({ color: '#8fb4bd', map: tex.roofTiles(), flatShading: true });
    const cap = lambert('#4a4644');
    const slope = (gutter: readonly [Point, Point], top: readonly [Point, Point]) => {
      const [a, b, c, d] = [gutter[0], gutter[1], top[1], top[0]].map((p) => new THREE.Vector3(...p)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const along = b.clone().sub(a).normalize();
      const normal = along.clone().cross(d.clone().sub(a)).normalize();
      if (normal.y < 0) normal.negate();
      const up = normal.clone().cross(along);
      if (up.y < 0) up.negate();
      const sheet = (drop: number, material: THREE.Material, facing: number) => {
        const corners = [a, b, c, a, c, d].map((p) => p.clone().addScaledVector(normal, -drop));
        const face = corners[1]!.clone().sub(corners[0]!).cross(corners[2]!.clone().sub(corners[0]!));
        if (face.dot(normal) * facing < 0) for (const i of [0, 3]) [corners[i + 1], corners[i + 2]] = [corners[i + 2]!, corners[i + 1]!];
        const shape = new THREE.BufferGeometry().setFromPoints(corners);
        shape.setAttribute('uv', new THREE.Float32BufferAttribute(corners.flatMap((p) => [p.clone().sub(a).dot(along) / 1.6, p.clone().sub(a).dot(up) / 1.6]), 2));
        shape.computeVertexNormals();
        add(shape, material, 0, 0, 0);
      };
      sheet(0, pans, 1);
      sheet(ROOF_THICKNESS, trim, -1);
      beam(gutter[0], gutter[1], 0.11, metal, -0.05);
    };
    const [x0, x1, x2, x3] = [left.minX - overhang, left.maxX + overhang, right.minX - overhang, right.maxX + overhang];
    const [z0, z1] = [back.minZ - overhang, back.maxZ + overhang];
    const [endLeft, endRight] = [left.maxZ + overhang, right.maxZ + overhang];
    const low = (x: number, z: number): Point => [x, eaves, z];
    const high = (x: number, z: number): Point => [x, ridge, z];
    const [cornerLeft, cornerRight] = [high(middles.left, middles.back), high(middles.right, middles.back)];
    const [tipLeft, tipRight] = [high(middles.left, endLeft), high(middles.right, endRight)];
    slope([low(x0, z0), low(x0, endLeft)], [cornerLeft, tipLeft]);
    slope([low(x1, z1), low(x1, endLeft)], [cornerLeft, tipLeft]);
    slope([low(x0, z0), low(x3, z0)], [cornerLeft, cornerRight]);
    slope([low(x1, z1), low(x2, z1)], [cornerLeft, cornerRight]);
    slope([low(x2, z1), low(x2, endRight)], [cornerRight, tipRight]);
    slope([low(x3, z0), low(x3, endRight)], [cornerRight, tipRight]);
    for (const [from, to] of [[cornerLeft, tipLeft], [cornerLeft, cornerRight], [cornerRight, tipRight], [low(x0, z0), cornerLeft], [low(x3, z0), cornerRight]] as const) beam(from, to, 0.2, cap, 0.02);
    // Kilgoten, en witte windveren langs de puntgevels.
    for (const [from, to] of [[low(x1, z1), cornerLeft], [low(x2, z1), cornerRight]] as const) beam(from, to, 0.16, metal, -0.045);
    for (const [from, to] of [[low(x0, endLeft), tipLeft], [low(x1, endLeft), tipLeft], [low(x2, endRight), tipRight], [low(x3, endRight), tipRight]] as const) beam(from, to, 0.17, trim, -0.06);

    wall(brick, 2.3, 3, ridge - 0.6, ridge + 0.75, middles.back - 0.35, middles.back + 0.35, scale);
    wall(cap, 2.22, 3.08, ridge + 0.75, ridge + 0.84, middles.back - 0.43, middles.back + 0.43);

    // Ramen en deuren. `turn` wijst naar buiten.
    const opening = (x: number, z: number, turn: number, w: number, bottom: number, top: number, panes: number) => {
      const frame = new THREE.Group();
      frame.position.set(x, 0, z);
      frame.rotation.y = turn;
      root.add(frame);
      add(box(w, top - bottom, 0.05), trim, 0, (bottom + top) / 2, 0.02, frame);
      const each = (w - 0.08) / panes;
      for (let i = 0; i < panes; i++) add(new THREE.PlaneGeometry(each - 0.09, top - bottom - 0.18), pane, -w / 2 + 0.04 + (i + 0.5) * each, (bottom + top) / 2, 0.05, frame);
      if (bottom > 0.5) add(box(w + 0.12, 0.05, 0.09), stone, 0, bottom - 0.02, 0.045, frame);
    };
    const quarter = Math.PI / 2;
    opening(house.doors.x, back.maxZ, 0, house.doors.width, 0.14, 2.2, 3);
    opening(2.95, back.maxZ, 0, 1.2, 0.95, 2.1, 2);
    opening(left.maxX, 1, quarter, 1.3, 0.95, 2.1, 2);
    opening(right.minX, -2.1, -quarter, 1.1, 0.95, 2.1, 2);
    opening(left.minX, 1.3, -quarter, 1.2, 1, 2.1, 2);
    opening(left.minX, -1.3, -quarter, 1.2, 1, 2.1, 2);
    opening(middles.left, left.maxZ, 0, 1.6, 0.95, 2.15, 2);
    opening(middles.left, left.maxZ, 0, 0.7, 3.05, 3.7, 1);
    opening(middles.right, right.maxZ, 0, 1, 2.95, 3.7, 2);
    // Een plint, en regenpijpen op de hoeken.
    for (const [x, z] of [[left.minX - 0.04, left.maxZ - 0.12], [left.maxX + 0.04, left.maxZ - 0.12], [right.minX - 0.04, right.maxZ - 0.12]] as const) {
      add(new THREE.CylinderGeometry(0.035, 0.035, eaves, 6), looks.zinc, x, eaves / 2, z);
    }
    for (const [a, b, c, d] of [
      [left.minX - 0.025, left.minX, passage.maxZ + 0.06, left.maxZ], [left.minX - 0.025, left.minX, minZ, passage.minZ - 0.06],
      [left.maxX, left.maxX + 0.025, passage.maxZ + 0.06, left.maxZ], [right.minX - 0.025, right.minX, back.maxZ, right.maxZ],
      [left.minX, left.maxX, left.maxZ, left.maxZ + 0.025], [left.maxX, right.minX, back.maxZ, back.maxZ + 0.025],
    ] as const) wall(stone, a, b, 0, 0.2, c, d);
  }

  /** Een balk van het ene punt naar het andere. */
  function beam(from: Point, to: Point, thick: number, material: THREE.Material, lift: number): void {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const mesh = add(box(thick, thick * 0.8, a.distanceTo(b)), material, (a.x + b.x) / 2, (a.y + b.y) / 2 + lift, (a.z + b.z) / 2);
    mesh.lookAt(b.x, b.y + lift, b.z);
  }

  /** De garage in de rechtervleugel, waar elke ronde begint. */
  function buildGarage() {
    const brick = lambert('#ffffff', tex.bricks('red'));
    const { door } = start;
    const [doorLeft, doorRight] = [door.x - door.width / 2, door.x + door.width / 2];
    const inside = start.maxZ - start.wall;
    const top = eaves + 0.14;
    const bricks = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => wall(brick, x0, x1, y0, y1, z0, z1, [1.65, 1.65]);
    bricks(start.minX, start.minX + start.wall, 0, top, start.minZ, start.maxZ);
    bricks(start.maxX - start.wall, right.maxX, 0, top, start.minZ, start.maxZ);
    bricks(start.minX + start.wall, doorLeft, 0, top, inside, start.maxZ);
    bricks(doorRight, start.maxX - start.wall + 0.05, 0, top, inside, start.maxZ);
    bricks(doorLeft, doorRight, door.height, top, inside, start.maxZ);
    // Planken binnen: achterwand, vloer en zolder.
    const lining = lambert('#fff4e4', boards);
    wall(lining, start.minX + start.wall, start.maxX - start.wall, 0, start.height, start.minZ, start.minZ + start.wall, [1.1, 2.3]);
    flat(wall(lining, start.minX, start.maxX, -0.002, 0.018, start.minZ, start.maxZ, [1.1, 4.2]));
    wall(lining, start.minX + start.wall, start.maxX - start.wall, start.height, start.height + 0.1, start.minZ, inside, [1.1, 2.3]);

    for (const x of [doorLeft - 0.05, doorRight + 0.05]) wall(trim, x - 0.05, x + 0.05, 0, door.height + 0.1, start.maxZ, start.maxZ + 0.04);
    wall(trim, doorLeft - 0.1, doorRight + 0.1, door.height, door.height + 0.1, start.maxZ, start.maxZ + 0.04);
    // Twee deuren die naar buiten openslaan.
    const doorBoards = lambert('#9db3a4', boards);
    return [-1, 1].map((side) => {
      const hinge = new THREE.Group();
      hinge.position.set(side < 0 ? doorLeft : doorRight, 0, start.maxZ - 0.04);
      root.add(hinge);
      const w = door.width / 2 - 0.01;
      add(box(w, door.height - 0.03, 0.06), doorBoards, (-side * w) / 2, door.height / 2, 0, hinge);
      for (const y of [0.25, door.height - 0.25]) add(box(w - 0.04, 0.09, 0.03), trim, (-side * w) / 2, y, 0.045, hinge);
      add(box(0.03, 0.18, 0.04), metal, -side * (w - 0.07), 0.95, 0.07, hinge);
      return { hinge, side };
    });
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
