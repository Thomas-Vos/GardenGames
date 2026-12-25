import * as THREE from 'three';
import { garden, layout } from '../maps/garden';
import { gardenThings } from '../maps/gardenThings';
import type { Thing } from '../maps/thing';
import { MODES, type GameMode } from '../sim/modes';
import { backShed, gardenGate } from './backShed';
import { bakeGarden } from './bake';
import { BowlGlow } from './bowlGlow';
import { codeBoard, feedingBowls } from './bowls';
import { lathe, shaded } from './joinery';
import { fence } from './fences';
import type { Spot } from './foliage';
import { bench, hammock, hydrangea, sandbox, standingTable, wickerChair } from './gardenFurniture';
import { buildHedge } from './hedge';
import { PAVEMENT, buildHouse } from './house';
import { CLOSED_DOOR, KITCHEN } from './kitchen';
import { lightLantern, stringLights } from './lamps';
import { Lawn } from './lawn';
import { areaOf, growsAround, type Rect } from './lawnMap';
import { drum, slab } from './metric';
import { outlook } from './outlook';
import { buildPlant, plants } from './plants';
import { quality } from './quality';
import { picnicRug, rugAreas } from './rug';
import { plain, surface } from './surface';
import * as tex from './textures';
import { seededRandom, type TextBoard } from './textures';
import { buildThing, markLoose } from './things';

const FENCE_HEIGHT = 1.9;
const FENCE_TINT = '#dabb9a';

/** De voet van de schuur met de poort, en die van de schutting. Daar ligt een randje aarde. */
const { minX: LEFT, maxX: RIGHT, minZ: BACK, maxZ: FRONT } = layout.bounds;
const FEET: readonly Rect[] = [{ minX: LEFT, maxX: RIGHT, minZ: BACK, maxZ: BACK + 0.09 }, { minX: LEFT, maxX: LEFT + 0.09, minZ: BACK, maxZ: FRONT }];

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

/** De tuin van de lobby, met alles wat stilstaat samengevoegd. Dat scheelt honderden keren tekenen. */
export function buildGarden(): GardenView {
  const view = buildGardenParts();
  if (!quality().post) dropSmallShadows(view.root);
  // De keuken wordt apart samengevoegd, zie src/render/scene.ts.
  bakeGarden(view.root, [view.root.getObjectByName(KITCHEN)!, ...view.bowlGlow.moving]);
  return view;
}

/** Een telefoon tekent geen schaduw van schroeven, haakjes en potjes: die is daar toch te vaag om te zien. */
function dropSmallShadows(root: THREE.Group): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part instanceof THREE.InstancedMesh) return;
    const geometry = part.geometry as THREE.BufferGeometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (geometry.boundingSphere!.radius < 0.17) part.castShadow = false;
  });
}

/** Elk voorwerp nog los en met zijn naam, zodat de tests kunnen zeggen wat er mis is. Plekken en maten komen uit de map. */
export function buildGardenParts(): GardenView {
  const root = new THREE.Group();
  const { bounds, bowls, lanterns } = layout;
  const { minX, maxX, minZ, maxZ } = bounds;
  const depth = maxZ - minZ;

  // --- Grond en gras ---
  root.add(new Lawn({
    bounds,
    terrain: garden.terrain,
    bare: [...rugAreas(), ...PAVEMENT.map((part) => areaOf(part)), ...FEET.map((part) => areaOf(part))],
    obstacles: garden.colliders.filter(growsAround),
    // Onder de franjes ligt het gras plat.
    patches: [{ area: { kind: 'box', x: layout.rug.x, z: layout.rug.z, halfW: layout.rug.width / 2 + 0.02, halfD: layout.rug.depth / 2 + 0.09 }, height: 0.02, soft: 0.05 }],
  }));

  // --- Schutting links, met lampjes. De palen staan in de map. ---
  const planks = fence({ length: depth, height: FENCE_HEIGHT, look: 'hout', tint: FENCE_TINT, posts: false, seed: 6 });
  planks.position.set(minX, 0, maxZ);
  planks.rotation.y = Math.PI / 2;
  root.add(planks);
  const hooks = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(minX + 0.1, FENCE_HEIGHT - 0.05, minZ + (i * depth) / 5));
  root.add(stringLights(hooks, { wall: new THREE.Vector3(-0.1, 0, 0) }));

  root.add(backShed(), gardenGate(), buildHouse(), weeds());

  // --- Heg aan de voorkant ---
  const hedge = buildHedge(minX - 0.15, maxX + 0.1, maxZ);
  // Los blad en bloemen, ook wat op de grond ligt. De heg zelf is solide door `hedge` in de map.
  hedge.traverse((part) => part instanceof THREE.InstancedMesh && markLoose(part, 'leaves'));
  root.add(hedge, outlook());

  // --- Voorwerpen uit de map ---
  root.add(hammock(), wickerChair(), standingTable(), bench(), hydrangea(), sandbox(), picnicRug(garden.terrain));
  const bowlGlow = new BowlGlow();
  const { root: dishes, texts } = feedingBowls(bowlGlow);
  const { root: code, text: sign } = codeBoard();
  root.add(dishes, code);
  layout.plants.forEach(({ x, z }, i) => {
    const { tub, leaves } = buildPlant(i);
    const plant = new THREE.Group().add(tub, leaves);
    plant.position.set(x, garden.terrain(x, z), z);
    root.add(plant);
  });
  const random = seededRandom(77);
  for (const { x, z } of gardenThings.filter(({ name }) => name === 'paal van de schutting')) root.add(fencePost(x, z, random));
  const [glow, wax] = [plain('#ffe2a0'), plain('#efe4cc')];
  const looks = { metal: plain('#26282a', 0.45, 0.7), glow, frame: wax };
  for (const thing of gardenThings.filter(({ name }) => name.startsWith('lantaarn'))) {
    const lantern = buildThing(thing as Thing<keyof typeof looks>, looks, garden.terrain(thing.x, thing.z));
    lightLantern(lantern, { flame: glow, wax }, thing.x);
    foldRoof(lantern);
    root.add(lantern);
  }
  if (!quality().post) root.add(softShadows([...Object.values(bowls), ...lanterns, layout.chair, layout.table, layout.flowerPot, ...layout.plants]));

  sign.write([{ text: 'KAMERCODE', size: 0.13 }, { text: '…', size: 0.36 }]);
  const modeBowls = Object.fromEntries(MODES.map(({ mode }) => [mode, texts[mode]])) as Record<GameMode, TextBoard>;
  for (const { mode, name } of MODES) modeBowls[mode].write([{ text: name, size: 0.3 }]);
  texts.animal.write([{ text: 'Dier', size: 0.38 }, { text: 'verander jezelf', size: 0.225 }]);
  texts.settings.write([{ text: 'Instellingen', size: 0.27 }]);
  texts.start.write([{ text: 'Start', size: 0.38 }]);

  return { root, sign, modeBowls, settingsBowl: texts.settings, startBowl: texts.start, bowlGlow, innerDoor: root.getObjectByName(CLOSED_DOOR)! };
}

/** Onkruid in de naad tussen een muur en het gras, waar de maaier niet bij kan. */
function weeds(): THREE.Group {
  const root = new THREE.Group();
  const random = seededRandom(205);
  const grown: Record<'grasrand' | 'ondergroei', Spot[]> = { grasrand: [], ondergroei: [] };
  for (const { minX, maxX, minZ, maxZ } of FEET) {
    const long = Math.max(maxX - minX, maxZ - minZ);
    for (let far = 0.1; far < long - 0.1; far += 0.1 + random() ** 2 * 0.62) {
      const t = far / long;
      const [x, z] = maxX - minX > maxZ - minZ ? [minX + long * t, minZ + 0.02 + random() * 0.05] : [minX + 0.02 + random() * 0.05, minZ + long * t];
      const kind = random() < 0.72 ? 'grasrand' : 'ondergroei';
      grown[kind].push({ at: new THREE.Vector3(x, garden.terrain(x, z), z), size: kind === 'grasrand' ? 0.4 + random() * 0.55 : 0.3 + random() * 0.35 });
    }
  }
  for (const kind of ['grasrand', 'ondergroei'] as const) root.add(plants(kind, grown[kind]));
  return root;
}

/** Een paal van de schutting, met een zinken dopje tegen de regen. */
function fencePost(x: number, z: number, random: () => number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'paal van de schutting';
  const light = 0.82 + 0.2 * random();
  const wood = new THREE.Mesh(shaded(slab(0.118, 2.08, 0.118, 'up', 0.009), (_, y) => new THREE.Color(light, light, light).multiplyScalar(y < -0.8 ? 0.72 : 1)), surface('hout', { tint: FENCE_TINT, vertexColors: true, grime: 0.35 }));
  wood.position.y = 1;
  const cap = new THREE.Mesh(drum(0.014, 0.089, 0.03, 4).rotateY(Math.PI / 4), surface('zink'));
  cap.position.y = 2.052;
  for (const part of [wood, cap]) part.castShadow = part.receiveShadow = true;
  root.add(wood, cap);
  root.position.set(x, 0, z);
  root.rotation.y = (random() - 0.5) * 0.03;
  return root;
}

/** Een dakje van gevouwen blik op een lantaarn, met een omgezette rand en een schoorsteentje. De botsvorm is een gladde punt. */
function foldRoof(lantern: THREE.Group): void {
  const [box, size] = [new THREE.Box3(), new THREE.Vector3()];
  // De punt is het enige brede stuk dat zo hoog komt.
  const old = lantern.children.find((part): part is THREE.Mesh => {
    if (!(part instanceof THREE.Mesh)) return false;
    part.updateMatrix();
    box.setFromBufferAttribute((part.geometry as THREE.BufferGeometry).attributes.position as THREE.BufferAttribute).applyMatrix4(part.matrix);
    return box.max.y > 0.45 && box.getSize(size).x > 0.2;
  })!;
  const roof = lathe([[0.2, 0.37], [0.227, 0.362], [0.23, 0.366], [0.226, 0.373], [0.205, 0.381], [0.13, 0.418], [0.066, 0.456], [0.043, 0.466], [0.04, 0.468], [0.04, 0.484], [0.054, 0.486], [0.054, 0.49], [0.024, 0.504], [0, 0.506]], 4).rotateY(Math.PI / 4).toNonIndexed();
  roof.computeVertexNormals();
  const sheet = new THREE.Mesh(roof, plain('#26282a', 0.45, 0.7, { side: THREE.DoubleSide }));
  sheet.castShadow = sheet.receiveShadow = true;
  sheet.name = old.name;
  old.removeFromParent();
  lantern.add(sheet);
}

/** Zonder nabewerking is er geen omgevingsschaduw. Een zachte donkere vlek laat dingen dan toch op de grond staan. */
function softShadows(spots: readonly { x: number; z: number }[]): THREE.Group {
  const root = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ map: tex.contactShadow(), transparent: true, opacity: 0.35, depthWrite: false });
  for (const { x, z } of spots) {
    const spot = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2), material);
    spot.position.set(x, garden.terrain(x, z) + 0.007, z);
    root.add(spot);
  }
  return root;
}
