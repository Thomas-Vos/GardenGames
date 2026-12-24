import * as THREE from 'three';
import { garden, layout } from '../maps/garden';
import { SAND_HEIGHT, bowlBoard, cloth, gardenThings, signBoard, type GardenLook } from '../maps/gardenThings';
import { MODES, type GameMode } from '../sim/modes';
import { isOver } from '../sim/shape';
import { buildHedge } from './hedge';
import { BowlGlow } from './bowlGlow';
import { buildHouse } from './house';
import { CLOSED_DOOR } from './kitchen';
import { PALETTE } from './palette';
import { buildPlant } from './plants';
import { featherShape } from './puff';
import { lumpy } from './shapes';
import * as tex from './textures';
import { buildThing, markLoose, type Looks } from './things';
import { TextBoard, seededRandom } from './textures';

const FENCE_HEIGHT = 1.9;
const SHED_HEIGHT = 2.5;

export interface GardenView {
  root: THREE.Group;
  sign: TextBoard;
  /** Bij elke gamemode hoort een voerbak. */
  modeBowls: Record<GameMode, TextBoard>;
  settingsBowl: TextBoard;
  startBowl: TextBoard;
  /** Laat zien bij welke voerbak je staat. */
  bowlGlow: BowlGlow;
  /** De dichte deur en muur tussen de keuken en de rest van het huis. */
  innerDoor: THREE.Object3D;
}

const lambert = (color: string, map?: THREE.Texture) =>
  new THREE.MeshStandardMaterial({ color, map: map ?? null, flatShading: true });

/** De felle zon maakt kleuren voller. Iets matter geverfd komt een kleur in beeld uit zoals hij bedoeld is. */
function painted(color: string): THREE.MeshStandardMaterial {
  const paint = lambert(color);
  const { h, s, l } = paint.color.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  paint.color.setHSL(h, s * 0.68, l * 0.92, THREE.SRGBColorSpace);
  return paint;
}

/** Zelfde texture, maar met een eigen herhaling per vlak. */
function tiled(texture: THREE.Texture, x: number, y: number): THREE.MeshStandardMaterial {
  const copy = texture.clone();
  copy.repeat.set(x, y);
  copy.needsUpdate = true;
  return lambert('#ffffff', copy);
}

export function buildGarden(): GardenView {
  const root = new THREE.Group();
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const random = seededRandom(97);

  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    x: number, y: number, z: number,
    parent: THREE.Object3D = root,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  /** Legt een vorm over de glooiingen van het gras. De vorm staat al op zijn plek in de tuin. */
  const drape = (shape: THREE.BufferGeometry, lift = 0) => {
    const points = shape.attributes.position!;
    for (let i = 0; i < points.count; i++) {
      points.setY(i, points.getY(i) + garden.terrain(points.getX(i), points.getZ(i)) + lift);
    }
    shape.computeVertexNormals();
    shape.computeBoundingSphere();
    return shape;
  };
  const group = (x: number, z: number, rotation = 0) => {
    const g = new THREE.Group();
    g.position.set(x, garden.terrain(x, z), z);
    g.rotation.y = rotation;
    root.add(g);
    return g;
  };

  const grassTexture = tex.grass();
  const fenceTexture = tex.planks('fence');
  const gateTexture = tex.planks('gate');
  const signWood = lambert('#ffffff', tex.planks('sign'));
  const shedTexture = tex.bricks('shed');
  const leafTexture = tex.leaves();
  const leaf = lambert('#ffffff', leafTexture);
  const crownLeaf = tiled(leafTexture, 5, 3);
  const wood = lambert('#b9b2aa', fenceTexture);
  const darkWood = lambert('#77706a', fenceTexture);
  const metal = lambert('#2f3236');
  const frame = lambert('#cfcbc0');
  const glass = new THREE.MeshPhongMaterial({ color: '#1d2830', specular: '#8fa6b8', shininess: 90 });
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe2a0' });
  const looks: Looks<GardenLook> = {
    wood, darkWood, signWood, metal, frame, glass, glow, leaf,
    terracotta: lambert('#97604a'),
    planter: lambert('#6b7076'),
    wicker: lambert('#ffffff', tex.wicker()),
    cushion: lambert('#bfb193'),
    seeds: lambert('#ffffff', tex.seeds()),
    steel: painted(PALETTE.steel),
    sage: painted(PALETTE.sage),
    purple: painted(PALETTE.purple),
    mustard: painted(PALETTE.mustard),
    pink: painted(PALETTE.pink),
    orange: painted(PALETTE.orange),
    red: painted(PALETTE.terracotta),
    roof: lambert('#3a4046'),
    sand: lambert('#ffffff', tex.sand()),
  };

  // Donkere randen waar iets de grond raakt; die geven voorwerpen gewicht.
  const spotMaterial = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.55, depthWrite: false });
  const spot = (x: number, z: number, w: number, d = w) => {
    const plane = new THREE.PlaneGeometry(w, d, 12, 12).rotateX(-Math.PI / 2).translate(x, 0, z);
    root.add(new THREE.Mesh(drape(plane, 0.007), spotMaterial));
  };
  const edgeMaterial = new THREE.MeshBasicMaterial({ map: tex.wallShadow(), transparent: true, opacity: 0.5, depthWrite: false });
  /** Rand langs een muur; `turn` draait hem van de achterwand naar een andere kant. */
  const edge = (x: number, z: number, length: number, turn: number, reach = 0.55) => {
    const plane = new THREE.PlaneGeometry(length, reach, Math.ceil(length * 8), 6)
      .rotateX(-Math.PI / 2).translate(0, 0, reach / 2).rotateY(turn).translate(x, 0, z);
    root.add(new THREE.Mesh(drape(plane, 0.006), edgeMaterial));
  };
  edge(0, minZ, width, 0);
  edge(minX, 0, depth, Math.PI / 2);
  edge(maxX, 0, depth, -Math.PI / 2);
  edge(0, maxZ, width, Math.PI, 0.8);

  // --- Grond ---
  const outside = add(new THREE.PlaneGeometry(80, 80), tiled(grassTexture, 32, 32), 0, -0.02, 0);
  outside.rotation.x = -Math.PI / 2;
  // Droge en donkere plekken, zodat de herhaling van de texture niet opvalt.
  const lawnShape = new THREE.PlaneGeometry(width, depth, width * 10, depth * 10).rotateX(-Math.PI / 2);
  // Grove vlekken licht en donker: de grond heeft veel meer punten dan er vlekken zijn.
  const patches = Array.from({ length: 31 }, () => Array.from({ length: 37 }, () => random()));
  const patch = (column: number, row: number) => {
    const [c, r] = [Math.min(35, Math.floor(column)), Math.min(29, Math.floor(row))];
    const across = (y: number) => THREE.MathUtils.lerp(patches[y]![c]!, patches[y]![c + 1]!, column - c);
    return THREE.MathUtils.lerp(across(r), across(r + 1), row - r);
  };
  const lawnColors: number[] = [];
  for (let i = 0; i < lawnShape.attributes.position!.count; i++) {
    const x = lawnShape.attributes.position!.getX(i);
    const z = lawnShape.attributes.position!.getZ(i);
    const y = -z;
    const dry = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(y * 0.7) * 1.7) * Math.cos(y * 1.1 - x * 0.4);
    const light = 0.86 + patch(((x - minX) / width) * 36, ((z - minZ) / depth) * 30) * 0.14;
    lawnColors.push(light * (0.88 + dry * 0.12), light, light * (0.95 - dry * 0.12));
  }
  lawnShape.setAttribute('color', new THREE.Float32BufferAttribute(lawnColors, 3));
  const lawnMaterial = tiled(grassTexture, 5, 4.2);
  lawnMaterial.vertexColors = true;
  const lawn = add(drape(lawnShape), lawnMaterial, 0, 0, 0);
  outside.castShadow = lawn.castShadow = false;

  // Graspollen, laag genoeg om eroverheen te kijken.
  const blade = new THREE.ConeGeometry(0.008, 0.1, 3);
  blade.translate(0, 0.045, 0);
  const tufts = new THREE.InstancedMesh(blade, lambert('#ffffff'), 4200);
  const bladeColors = ['#5f6e42', '#70804d', '#4f5f33', '#86875a'].map((color) => new THREE.Color(color));
  const place = new THREE.Object3D();
  /** Geen gras door het kleed, de voerbakken, potten en andere voorwerpen op de grond. */
  const isCovered = (x: number, z: number) => {
    const { rug } = layout;
    if (Math.abs(x - rug.x) < rug.width / 2 + 0.1 && Math.abs(z - rug.z) < rug.depth / 2 + 0.1) return true;
    const { front, door } = layout.house;
    if (x > front - door.mat.depth - 0.2 && Math.abs(z - door.z) < door.mat.width / 2 + 0.15) return true;
    // Ruimte voor de breedte van een pol, die ook nog schuin kan staan.
    const margin = 0.1;
    return garden.colliders.some((c) => c.base === undefined && isOver(c, x, z, margin));
  };
  for (let i = 0; i < tufts.count; i += 6) {
    const x = minX + 0.1 + random() * (width - 0.2);
    const z = minZ + 0.1 + random() * (depth - 0.2);
    const hidden = isCovered(x, z);
    for (let j = 0; j < 6; j++) {
      place.position.set(x + (random() - 0.5) * 0.07, 0, z + (random() - 0.5) * 0.07);
      place.position.y = hidden ? -1 : garden.terrain(place.position.x, place.position.z);
      place.rotation.set((random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
      place.scale.setScalar(0.7 + random() * 0.8);
      place.updateMatrix();
      tufts.setMatrixAt(i + j, place.matrix);
      tufts.setColorAt(i + j, bladeColors[Math.floor(random() * bladeColors.length)]!);
    }
  }
  tufts.receiveShadow = true;
  root.add(markLoose(tufts, 'grass'));

  // --- Schutting links, met lampjes ---
  const fence = tiled(fenceTexture, depth / 0.72, 1);
  add(box(0.1, FENCE_HEIGHT, depth), fence, minX - 0.05, FENCE_HEIGHT / 2, 0);
  add(box(0.18, 0.07, depth + 0.1), wood, minX - 0.05, FENCE_HEIGHT + 0.03, 0);
  const bulb = new THREE.IcosahedronGeometry(0.04, 0);
  const cord: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 8;
    const sag = Math.sin((t % 1) * Math.PI) * 0.26;
    const point = new THREE.Vector3(minX + 0.1, FENCE_HEIGHT - 0.05 - sag, minZ + (i * depth) / 40);
    cord.push(point);
    if (i % 2) markLoose(add(bulb, glow, point.x, point.y - 0.05, point.z), 'cords').castShadow = false;
  }
  root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cord), new THREE.LineBasicMaterial({ color: '#2d2a26' })));

  // --- Schuur en poort achteraan ---
  const gateWidth = 2.2;
  const shedWidth = width - gateWidth;
  const shedX = minX + shedWidth / 2;
  add(box(shedWidth, SHED_HEIGHT, 2.4), tiled(shedTexture, 6, 1.8), shedX, SHED_HEIGHT / 2, minZ - 1.2);
  const gateX = maxX - gateWidth / 2;
  add(box(gateWidth - 0.24, 2, 0.09), tiled(gateTexture, 3, 1), gateX, 1.02, minZ - 0.05);
  for (const side of [-1, 1]) add(box(0.14, 2.25, 0.14), darkWood, gateX + side * (gateWidth / 2 - 0.07), 1.12, minZ - 0.03);
  for (const y of [0.4, 1.65]) add(box(gateWidth - 0.3, 0.12, 0.05), darkWood, gateX, y, minZ + 0.02);

  // --- Huis rechts ---
  root.add(buildHouse());

  // --- Heg aan de voorkant ---
  const hedge = buildHedge(minX - 0.15, maxX + 0.1, maxZ);
  // Los blad en bloemen, ook wat op de grond ligt. De heg zelf is solide door `hedge` in de map.
  hedge.traverse((part) => part instanceof THREE.InstancedMesh && markLoose(part, 'leaves'));
  root.add(hedge);

  // --- Buiten de tuin ---
  const roofTexture = tex.roofTiles();
  const greenWood = tiled(fenceTexture, 6, 1);
  greenWood.color.set('#7fa793');
  const facades = { red: tex.facade('red'), yellow: tex.facade('yellow'), house: tex.facade('house') };
  /** Rijtjeshuis met een zadeldak. De nok loopt over de breedte. */
  const house = (x: number, z: number, w: number, h: number, turn: number, tone: keyof typeof facades | 'green') => {
    const d = 5;
    const g = group(x, z, turn);
    const wall = tone === 'green' ? greenWood : tiled(facades[tone], Math.round(w / 4.5), h / 5);
    add(box(w, h, d), wall, 0, h / 2, 0, g);
    const slope = Math.hypot(d / 2 + 0.3, 2);
    for (const side of [-1, 1]) {
      const roof = add(box(w + 0.4, 0.14, slope), tiled(roofTexture, w / 1.6, slope / 1.6), 0, h + 0.95, side * (d / 4 + 0.05), g);
      roof.rotation.x = side * Math.atan2(2, d / 2 + 0.3);
    }
    const gable = new THREE.CylinderGeometry(1, 1, w - 0.02, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
    gable.computeBoundingBox();
    const size = gable.boundingBox!.getSize(new THREE.Vector3());
    gable.translate(0, -gable.boundingBox!.min.y, 0).scale(1, 1.8 / size.y, d / size.z);
    add(gable, tone === 'green' ? wall : lambert('#8a8378'), 0, h, 0, g);
    add(box(0.6, 1.3, 0.6), lambert('#7a5a4c'), w * 0.3, h + 2, 0, g);
    if (tone !== 'green') return;
    for (const wx of [-1.1, 1.1]) {
      add(box(0.9, 1.1, 0.1), frame, wx, 3.7, d / 2 + 0.02, g);
      add(box(0.74, 0.94, 0.1), glass, wx, 3.7, d / 2 + 0.04, g);
    }
  };
  house(-8.6, -11.5, 5, 4.6, 0, 'green');
  house(0.5, -19, 9, 5.2, 0, 'red');
  house(11, -20, 9, 5.6, 0, 'yellow');
  house(-14, -21, 9, 5.4, 0, 'house');
  house(-19, -8, 9, 5.2, Math.PI / 2, 'yellow');
  house(-19, 3, 9, 5.6, Math.PI / 2, 'red');
  house(-18, 14, 9, 5.2, Math.PI / 2, 'house');
  house(-6, 20, 9, 5.4, Math.PI, 'red');
  house(5, 20, 9, 5.2, Math.PI, 'yellow');
  const trunk = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 6);
  const crown = lumpy(1.7, 4, 0.13);
  for (const [x, z, s] of [[-9.5, -3, 1], [-10, 4, 1.25], [3.4, -10, 1.15], [7, -12, 1.4], [-3, 11, 1.2], [4, 10.5, 1]] as const) {
    add(trunk, darkWood, x, 1.3 * s, z).scale.setScalar(s);
    const top = add(crown, crownLeaf, x, 3.7 * s, z);
    top.scale.setScalar(s);
    top.rotation.y = x * 2;
  }

  // --- Voorwerpen uit de map: beeld en botsvorm komen uit dezelfde beschrijving ---
  const bowlGlow = new BowlGlow();
  for (const thing of gardenThings) {
    const built = buildThing(thing, looks, garden.terrain(thing.x, thing.z));
    root.add(built);
    for (const [id, { x, z }] of Object.entries(layout.bowls)) if (thing.x === x && thing.z === z) bowlGlow.add(id, built);
    if (thing.shadow) spot(thing.x, thing.z, thing.shadow[0] * (thing.size ?? 1), thing.shadow[1] * (thing.size ?? 1));
  }

  // Wat veren die de kippen in het zand lieten liggen, plat genoeg om overheen te lopen.
  const { sandbox } = layout;
  const pit = group(sandbox.x, sandbox.z, sandbox.turn);
  const plume = featherShape();
  const plumes = ['#f0ede6', '#9a603c', '#3b3b42'].map((color) => new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }));
  [[-0.58, 0.3, 0.6], [-0.3, -0.38, 2.4], [0.18, 0.36, 4], [0.62, -0.14, 1.2], [0.4, -0.42, 5.2]].forEach(([x, z, angle], i) => {
    add(plume, plumes[i % plumes.length]!, x!, SAND_HEIGHT + 0.003, z!, pit).rotation.y = angle!;
  });

  // Het doek van de hangmat, met dezelfde ronding als de stukken waar je op staat.
  const { hammock } = layout;
  const clothShape = new THREE.PlaneGeometry(2, 2, 12, 4);
  const points = clothShape.attributes.position!;
  for (let i = 0; i < points.count; i++) {
    const [along, across] = [points.getX(i), points.getY(i)];
    points.setXYZ(i, (along * cloth.length) / 2, cloth.height(along) + across ** 2 * cloth.rim(along), across * cloth.halfWidth(along));
  }
  clothShape.computeVertexNormals();
  add(clothShape, new THREE.MeshStandardMaterial({ map: tex.stripes(), side: THREE.DoubleSide, flatShading: true }), hammock.x, 0, hammock.z);

  // Losse bladeren en bloemen buigen mee, dus die botsen niet.
  layout.plants.forEach(({ x, z }, i) => {
    const plant = buildPlant(i);
    group(x, z).add(plant.tub, markLoose(plant.leaves, 'leaves'));
  });
  const pot = group(layout.flowerPot.x, layout.flowerPot.z);
  const petal = new THREE.IcosahedronGeometry(0.075, 0);
  const pinks = [lambert('#c77a97'), lambert('#b25c80'), lambert('#d3a0b3')];
  for (let i = 0; i < 22; i++) {
    const up = 0.1 + random() * 0.9;
    const angle = i * 2.4;
    const r = Math.sqrt(1 - up * up) * 0.37;
    markLoose(add(petal, pinks[i % 3]!, Math.sin(angle) * r, 0.66 + up * 0.36, Math.cos(angle) * r, pot), 'leaves');
  }

  // --- Kleed ---
  const { rug } = layout;
  // Een smalle schaduw eromheen, zodat het kleed op het gras ligt.
  for (const side of [-1, 1]) {
    edge(rug.x, rug.z + (side * rug.depth) / 2, rug.width, side > 0 ? 0 : Math.PI, 0.16);
    edge(rug.x + (side * rug.width) / 2, rug.z, rug.depth, (side * Math.PI) / 2, 0.16);
  }
  const rugTexture = tex.rug();
  rugTexture.repeat.set(rug.width / 0.9, rug.depth / 0.9);
  // Bijna gelijk met het gras, anders zakken poten erin weg.
  const rugShape = new THREE.BoxGeometry(rug.width, 0.012, rug.depth, 32, 1, 20).translate(rug.x, 0, rug.z);
  add(drape(rugShape, 0.001), lambert('#ffffff', rugTexture), 0, 0, 0).castShadow = false;
  for (let i = 0; i <= 20; i++) {
    for (const side of [-1, 1]) {
      const fringe = box(0.02, 0.008, 0.09).translate(rug.x - rug.width / 2 + (i * rug.width) / 20, 0, rug.z + side * (rug.depth / 2 + 0.04));
      add(drape(fringe, 0.003), frame, 0, 0, 0).castShadow = false;
    }
  }

  // --- Tekst en schroeven op het bord met de kamercode ---
  const sign = new TextBoard(512, 320, PALETTE.parchment, PALETTE.espresso);
  const boardFront = layout.sign.x + signBoard.thickness;
  const board = add(new THREE.PlaneGeometry(1.18, 0.7375), new THREE.MeshStandardMaterial({ map: sign.texture }), boardFront + 0.003, signBoard.middle, layout.sign.z);
  board.rotation.y = Math.PI / 2;
  board.castShadow = false;
  // Vier schroeven, door het bord heen in de paal van de schutting.
  const screw = new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8).rotateX(Math.PI / 2);
  for (const y of [-0.31, 0.31]) {
    for (const z of [-0.035, 0.035]) add(screw, metal, boardFront + 0.005, signBoard.middle + y, layout.sign.z + z).rotation.y = Math.PI / 2;
  }

  // --- Tekst en schroeven op de bordjes achter de voerbakken ---
  const bowlText = (id: keyof typeof layout.bowls) => {
    const at: { x: number; z: number; turn: number; size?: number } = layout.bowls[id];
    const text = new TextBoard(384, 224, PALETTE.parchment, PALETTE.espresso);
    const g = group(at.x, at.z, at.turn);
    bowlGlow.addText(id, g);
    g.scale.setScalar(at.size ?? 1);
    for (const x of [-0.24, 0.24]) {
      for (const y of [0.355, 0.645]) add(screw, metal, x, y, bowlBoard.front + 0.005, g);
    }
    // Start heeft een dikkere rand dan de rest.
    const plate = id === 'start' ? 0.93 : 1;
    const face = add(new THREE.PlaneGeometry(0.62 * plate, 0.3617 * plate), new THREE.MeshStandardMaterial({ map: text.texture }), 0, 0.5, bowlBoard.front + 0.003, g);
    face.castShadow = false;
    return text;
  };
  const modeBowls = Object.fromEntries(MODES.map(({ mode }) => [mode, bowlText(mode)])) as Record<GameMode, TextBoard>;
  const animalBowl = bowlText('animal');
  const settingsBowl = bowlText('settings');
  const startBowl = bowlText('start');

  sign.write([{ text: 'KAMERCODE', size: 0.13 }, { text: '…', size: 0.36 }]);
  for (const { mode, name } of MODES) modeBowls[mode].write([{ text: name, size: 0.3 }]);
  animalBowl.write([{ text: 'Dier', size: 0.38 }, { text: 'verander jezelf', size: 0.225 }]);
  settingsBowl.write([{ text: 'Instellingen', size: 0.27 }]);
  startBowl.write([{ text: 'Start', size: 0.38 }]);

  return { root, sign, modeBowls, settingsBowl, startBowl, bowlGlow, innerDoor: root.getObjectByName(CLOSED_DOOR)! };
}
