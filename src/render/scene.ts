import * as THREE from 'three';
import type { GameMap } from '../maps/types';
import type { AnimalKind } from '../sim/animals';
import type { LeafSpot } from '../sim/petryk';
import { CameraRig } from '../sim/cameraRig';
import { groundHeight } from '../sim/pigeon';
import { digs, isBathing, restInSand, shakeAt } from '../sim/sandBath';
import { createAnimal, shapeAnimals } from './animals';
import { crowdAt } from './animals/closeUp';
import { plumageMaterial } from './animals/plumage';
import { runShare, type AnimalModel, type AnimalPose, type Slope } from './animals/animal';
import { createChild, type ChildView } from './child';
import { buildFalcon } from './falcon';
import { Fallen } from './fallen';
import { buildGarden, type GardenView } from './garden';
import { bakeGarden } from './bake';
import { withBones } from './bones';
import { bakeAgain, bakeFirst, bakeSome, isBaking, isBakingFirst } from './baker';
import { Daylight } from './daylight';
import { EXPOSURE } from './film';
import { buildHideHouse } from './hideHouse';
import { indoorsOf } from './houseRooms';
import { buildOrchard } from './orchard';
import { KITCHEN } from './kitchen';
import { createLeaf } from './leaf';
import { Reflections } from './mirror';
import { Motes } from './motes';
import { Post } from './post';
import { Puff } from './puff';
import { quality } from './quality';
import { isLighting, lightRooms, relightRooms, setRooms } from './rooms';
import { SandSpray } from './sandSpray';
import { drawsFloats } from './sky';
import { Sharpness } from './sharpness';
import { MOST_FEET, WORLD } from './surface';
import { buildYard } from './yard';

const FIELD_OF_VIEW = 62;
/** Zoveel graden wijder kijkt de camera op volle rensnelheid. */
const RUN_VIEW = 5;
/** Zoveel graden zie je in elk geval in de breedte, ook op een telefoon die je rechtop houdt. */
const MIN_WIDE_VIEW = 46;
/** Onder deze verhouding van breedte en hoogte is een scherm smal. */
const NARROW = 0.7;
/**
 * Met zoveel beeldpunten begint een groot of heel fijn scherm, en het rekt dat een beetje op. Is dat minder dan één
 * beeldpunt per pixel van de pagina, dan mag het tot de tweede grens, want daaronder wordt het echt vaag.
 */
const [MANY_PIXELS, MOST_PIXELS] = [3_000_000, 4_000_000];
/** Dichterbij dan dit is een dier onzichtbaar, anders kijk je er van binnen tegenaan. */
const HIDE_DISTANCE = 0.5;
/** Pas hierna zie je het weer, anders knippert het als de camera precies op de grens staat. */
const SHOW_DISTANCE = 0.56;

/** Zo lang duurt het voor het stof dicht genoeg is om het nieuwe dier neer te zetten. */
const SWAP_TIME = 0.16;
const GROW_TIME = 0.28;
/** Zoveel seconden na het begin staat het nieuwe dier er helemaal. */
export const CHANGE_TIME = SWAP_TIME + GROW_TIME;

/** Zo vaak per seconde knippert een dier dat net geraakt is. */
const BLINKS = 5;

/** Wie na een aanval opnieuw begint, komt van minder hoog en staat er dus sneller. */
const RESTART_TIME = 0.6;

/** Hierna zie je de tuin altijd, ook als er nog iets ontbreekt. */
const LONGEST_VEIL = 5;
/** Is alles wat in beeld is klaar, dan wacht de sluier nog zoveel seconden op de rest. Wat dan nog niet af is, volgt stukje bij beetje. */
const PATIENCE = 1.5;
/** Zoveel nieuwe materialen komen er achter de sluier per beeld bij. */
const NEW_PER_FRAME = 4;
/** En zoveel geven we er per beeld aan de browser om te vertalen. */
const TRANSLATED_PER_FRAME = 8;
/** En om de zoveel beelden daarna één van wat er buiten beeld staat. */
const LATER_EVERY = 3;

interface Animal {
  kind: AnimalKind;
  model: AnimalModel;
  /** Seconden sinds het veranderen begon, of null als het dier gewoon rondloopt. */
  changing: number | null;
  swapped: boolean;
  /** Hoe het dier er bij het vorige beeld bij stond. */
  pose: AnimalView;
  /** Seconden dat een kip of konijn al stilstaat in de zandbak. */
  rest: number;
}

/** Een tuin voor een ronde, met een schuur waarvan de deur open kan. */
interface RoundGarden {
  root: THREE.Group;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** Hoe je de tuin van een ronde bouwt, op het id van de map. Alle andere maps gebruiken de lobbytuin. */
const ROUND_GARDENS = { orchard: buildOrchard, yard: buildYard, falcon: buildFalcon } satisfies Record<string, () => RoundGarden>;
const isRoundGarden = (id: string): id is keyof typeof ROUND_GARDENS => id in ROUND_GARDENS;

/** Zonder `kind` is het een duif. */
export type AnimalView = AnimalPose & { id: number; kind?: AnimalKind };

export interface ScreenPoint {
  x: number;
  y: number;
}

/** Een materiaal dat nog nooit getekend is, met alles wat ervan gemaakt is. */
interface Newcomer {
  material: THREE.Material;
  objects: THREE.Object3D[];
  /** Hoe ver de browser is met de shader. */
  state: 'nieuw' | 'bezig' | 'klaar';
}

export class SceneView {
  readonly garden: GardenView;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.03, 90);
  private readonly animals = new Map<number, Animal>();
  private readonly daylight: Daylight;
  private readonly reflections: Reflections;
  /** Nabewerking, alleen als de computer dat aankan. */
  private readonly post: Post | null;
  /** De tuinen die al gebouwd zijn, en die waar nu gespeeld wordt. */
  private readonly roundGardens = new Map<string, RoundGarden>();
  private roundGarden: RoundGarden | null = null;
  /** De kamers achter de binnendeur, alleen bij Hide & seek. */
  private hideHouse: THREE.Group | null = null;
  private child: ChildView | null = null;
  private childCalls = false;
  /** Het slablaadje als het los ligt. */
  private leaf: THREE.Mesh | null = null;
  private leafSpot: LeafSpot | null = null;
  private time = 0;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly spray: SandSpray;
  private readonly motes = new Motes();
  private puffs: Puff[] = [];
  private fallen: Fallen[] = [];
  /** Dieren die knipperen, en tot welk moment. */
  private readonly blinking = new Map<number, number>();
  private readonly rig = new CameraRig();
  private view = FIELD_OF_VIEW;
  private width = 0;
  private height = 0;
  private readonly sharpness = new Sharpness(window.devicePixelRatio, quality().steps, quality().slowFrame, quality().post);
  /** Telt beelden, want niet alles hoeft elk beeld opnieuw. */
  private frames = 0;
  /** Wanneer het vorige beeld begon, in milliseconden. */
  private drawnAt = performance.now();
  /** Zoveel seconden mag de sluier nog blijven. */
  private veil = 0;
  /** En zoveel daarvan voor wat niet in beeld is. */
  private patience = 0;
  /** Zijn de shaders van de nabewerking vertaald? */
  private isPostReady = false;
  /** Is van deze tuin al bekend wat er nog nooit getekend is? */
  private isSorted = false;
  /** Hoeveel er achter de sluier nog te doen was toen die ervoor kwam. Telt voor het balkje op het laadscherm. */
  private toDraw = 0;
  /** Materialen die nog nooit getekend zijn en wel in beeld. Die komen achter de sluier een paar tegelijk aan de beurt. */
  private unseen: Newcomer[] = [];
  /** Materialen buiten beeld. Die volgen als de sluier weg is. */
  private later: Newcomer[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private map: GameMap) {
    const { tier } = quality();
    // Met nabewerking worden de randen al eerder glad gemaakt.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !quality().post, powerPreference: 'high-performance' });
    const post = quality().post && drawsFloats(this.renderer);
    // Fouten in een shader opvragen betekent wachten op de videokaart. De tests en `npm run dev` letten er al op.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = post ? THREE.NoToneMapping : THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.daylight = new Daylight(this.renderer, this.scene);
    this.post = post ? new Post(this.renderer, this.daylight.sun) : null;
    void Promise.resolve(this.post?.prepare()).then(() => { this.isPostReady = true; });
    this.daylight.cover(map);
    this.reflections = new Reflections(this.renderer, this.scene);
    this.reflections.cover(map);

    this.spray = new SandSpray(tier === 'laag');
    this.motes.cover(map);
    this.scene.add(this.spray.root, this.motes.root);
    this.garden = buildGarden();
    const { root: garden, innerDoor } = this.garden;
    bakeGarden(garden.getObjectByName(KITCHEN) as THREE.Group, [innerDoor]);
    bakeGarden(innerDoor as THREE.Group, []);
    this.scene.add(this.garden.root);
    // Eén keer per beeld is genoeg, zie `render`. Anders gebeurt het voor elk spiegelbeeld opnieuw.
    this.scene.matrixWorldAutoUpdate = false;
    // Bestelt meteen de plaatjes voor de veren.
    plumageMaterial();
    setRooms(indoorsOf(map));
    canvas.addEventListener('webglcontextrestored', () => {
      bakeAgain();
      relightRooms();
    });
    this.unveil(false);
    this.sharpness.rest();
    this.resize();
  }

  /** Wisselt van tuin. De grote tuin en de rest van het huis worden pas gebouwd als ze voor het eerst nodig zijn. */
  setMap(map: GameMap): void {
    if (map.id === this.map.id) return;
    this.map = map;
    const { id } = map;
    if (isRoundGarden(id) && !this.roundGardens.has(id)) {
      const built = ROUND_GARDENS[id]();
      this.roundGardens.set(id, built);
      this.scene.add(built.root);
    }
    this.roundGarden = this.roundGardens.get(id) ?? null;
    for (const other of this.roundGardens.values()) other.root.visible = other === this.roundGarden;
    this.garden.root.visible = !this.roundGarden;
    const inHouse = map.hide !== undefined;
    if (inHouse && !this.hideHouse) {
      this.hideHouse = buildHideHouse();
      bakeGarden(this.hideHouse, []);
      this.scene.add(this.hideHouse);
    }
    if (this.hideHouse) this.hideHouse.visible = inHouse;
    this.garden.innerDoor.visible = !inHouse;
    setRooms(indoorsOf(map));
    this.placeChild(map);
    this.showPetryk(null, false);
    this.daylight.cover(map);
    this.reflections.cover(map);
    this.motes.cover(map);
    this.unveil(false);
    this.sharpness.rest();
    this.clearAnimals();
  }

  /** Hoe ver de tuin klaar is, van 0 tot 1. Bij 1 kun je hem zien. */
  get ready(): number {
    if (this.veil <= 0) return 1;
    if (!this.isSorted) return 0;
    const left = this.unseen.length * 3 + this.later.length;
    this.toDraw = Math.max(this.toDraw, left);
    return 0.95 * (1 - left / Math.max(1, this.toDraw));
  }

  /** Een tuin waar de oppervlakken nog niet van klaar zijn, blijft even achter een sluier. */
  private unveil(ready: boolean): void {
    this.veil = ready ? 0 : LONGEST_VEIL;
    this.patience = PATIENCE;
    for (const { material } of this.unseen.splice(0)) material.visible = true;
    if (!ready) {
      this.isSorted = false;
      this.toDraw = 0;
      this.later = [];
    }
    this.canvas.classList.toggle('veiled', !ready);
  }

  /** Het kindje staat er alleen als er Petryk gespeeld wordt. */
  private placeChild({ petryk, terrain }: GameMap): void {
    if (petryk && !this.child) {
      this.child = createChild();
      this.scene.add(this.child.root);
    }
    if (!this.child) return;
    const { root } = this.child;
    root.visible = petryk !== undefined;
    if (!petryk) return;
    const { x, z, yaw } = petryk.child;
    root.position.set(x, terrain(x, z), z);
    root.rotation.y = yaw;
  }

  /** Waar het slablaadje los ligt, en of het kindje roept. */
  showPetryk(leaf: LeafSpot | null, childCalls: boolean): void {
    this.leafSpot = leaf;
    this.childCalls = childCalls;
    if (leaf && !this.leaf) {
      this.leaf = createLeaf();
      this.leaf.scale.setScalar(1.4);
      this.scene.add(this.leaf);
    }
    if (this.leaf) this.leaf.visible = leaf !== null;
  }

  /** Laat een dier knipperen, omdat het net geraakt is. */
  blink(id: number, seconds: number): void {
    this.blinking.set(id, this.time + seconds);
  }

  private isBlinkedOut(id: number): boolean {
    const left = (this.blinking.get(id) ?? 0) - this.time;
    if (left <= 0) this.blinking.delete(id);
    return left > 0 && !this.calm.matches && (left * BLINKS) % 1 > 0.55;
  }

  /** De voerbak waar je nu bij staat, of null. */
  showNearBowl(id: string | null, dt: number): void {
    this.garden.bowlGlow.update(id, dt, this.calm.matches);
  }

  setShedDoor(open: boolean): void {
    this.roundGarden?.setDoor(open);
  }

  /**
   * Volgt de maat van het canvas zelf. Op een telefoon verandert die ook als de adresbalk verdwijnt, en op een computer
   * verandert de scherpte van het scherm als je het venster naar een ander scherm sleept.
   */
  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const page = Math.max(1, width * height);
    this.sharpness.deviceRatio = window.devicePixelRatio;
    this.sharpness.most = Math.max(Math.sqrt(MANY_PIXELS / page), Math.min(1, Math.sqrt(MOST_PIXELS / page)));
    const finest = Math.min(this.sharpness.deviceRatio, this.sharpness.most);
    if (this.post) this.post.share = this.sharpness.ratio / finest;
    const ratio = this.post ? finest : this.sharpness.ratio;
    if (width === this.width && height === this.height && ratio === this.renderer.getPixelRatio()) return;
    [this.width, this.height] = [width, height];
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.applyView();
  }

  /** Op een smal scherm kijkt de camera hoger en lager, anders zie je opzij bijna niets. */
  private applyView(): void {
    const half = THREE.MathUtils.degToRad(MIN_WIDE_VIEW + this.view - FIELD_OF_VIEW) / 2;
    const tall = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(half) / this.camera.aspect));
    this.camera.fov = Math.max(this.view, tall);
    this.camera.updateProjectionMatrix();
  }

  /** Zet elk dier op zijn plek. Nieuwe dieren landen, vertrokken dieren verdwijnen. */
  updateAnimals(poses: readonly AnimalView[], dt: number): void {
    const present = new Set<number>();
    for (const pose of poses) {
      const kind = pose.kind ?? 'pigeon';
      present.add(pose.id);
      let animal = this.animals.get(pose.id);
      const inLobby = this.map.id === 'garden';
      // In een ronde betekent een ander levensgetal alleen dat het dier is verplaatst.
      const restarts = inLobby && animal !== undefined && animal.pose.life !== pose.life;
      if (animal && restarts) {
        // Dit dier valt om waar je het net nog zag. De speler gaat verder met een nieuw dier.
        this.fallen.push(new Fallen(animal.model, animal.pose, groundHeight(animal.pose.x, animal.pose.z, animal.pose.y, this.map)));
        animal = undefined;
      }
      if (!animal) {
        animal = { kind, model: createAnimal(kind), changing: null, swapped: false, pose, rest: 0 };
        this.animals.set(pose.id, animal);
        // In een ronde landt niemand: iedereen staat er al.
        if (!inLobby) animal.model.settle();
        else if (restarts) animal.model.land(RESTART_TIME);
        this.scene.add(animal.model.root);
      } else if (animal.kind !== kind) {
        Object.assign(animal, { kind, changing: 0, swapped: false });
        this.puff(pose);
      }
      if (animal.changing !== null) this.change(animal, dt);
      const floor = groundHeight(pose.x, pose.z, pose.y, this.map);
      animal.rest = restInSand(animal.rest, kind, animal.pose, pose, floor, this.map, dt);
      // Wie liever weinig beweging ziet, krijgt een kip die alleen rustig gaat liggen.
      const shake = this.calm.matches ? 0 : shakeAt(animal.rest);
      animal.model.bathe(isBathing(animal.rest), shake);
      animal.model.calm = this.calm.matches;
      if (shake > 0) this.spray.throw(pose.x, floor, pose.z, shake, dt, digs(kind) ? pose.yaw : undefined);
      animal.model.update(pose, floor, dt, this.slope(pose.x, pose.z, floor));
      animal.pose = pose;
    }
    this.pressGrass(poses);
    this.spray.update(dt);
    this.fallen = this.fallen.filter((fallen) => {
      if (fallen.update(dt)) this.puff(fallen.pose);
      if (fallen.isGone) this.scene.remove(fallen.model.root);
      return !fallen.isGone;
    });
    this.puffs = this.puffs.filter((puff) => {
      const visible = puff.update(dt);
      if (!visible) puff.dispose();
      return visible;
    });
    for (const [id, { model }] of this.animals) {
      if (present.has(id)) continue;
      this.scene.remove(model.root);
      this.animals.delete(id);
    }
  }

  /** Vertelt de shaders waar dieren staan, zodat het gras daar platgaat. De dichtstbijzijnde tellen het eerst. */
  private pressGrass(poses: readonly AnimalView[]): void {
    const { x, z } = this.camera.position;
    const near = poses.length > MOST_FEET ? [...poses].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)) : poses;
    WORLD.feet.value.forEach((spot, i) => {
      const pose = near[i];
      if (pose) spot.set(pose.x, pose.y, pose.z, pose.dead ? 0.26 : 0.15);
      else spot.set(0, -99, 0, 0);
    });
  }

  /** Een wolk van stof en veren op de plek van een dier. */
  private puff({ x, y, z }: AnimalView): void {
    const puff = new Puff(x, y, z, (atX, atZ) => groundHeight(atX, atZ, y + 0.2, this.map));
    this.puffs.push(puff);
    this.scene.add(puff.root);
  }

  /** Hoe scheef het gras is. Boven op een voorwerp sta je altijd recht. */
  private slope(x: number, z: number, floor: number): Slope {
    const { terrain } = this.map;
    if (floor > terrain(x, z)) return { x: 0, z: 0 };
    const reach = 0.12;
    return {
      x: (terrain(x + reach, z) - terrain(x - reach, z)) / (2 * reach),
      z: (terrain(x, z + reach) - terrain(x, z - reach)) / (2 * reach),
    };
  }

  /** Het oude dier krimpt in het stof, het nieuwe springt eruit tevoorschijn. */
  private change(animal: Animal, dt: number): void {
    animal.changing! += dt;
    const time = animal.changing!;
    if (!animal.swapped && time >= SWAP_TIME) {
      const model = createAnimal(animal.kind);
      model.takeOver(animal.model);
      this.scene.remove(animal.model.root);
      this.scene.add(model.root);
      animal.model = model;
      animal.swapped = true;
    }
    const grown = Math.min(1, Math.max(0, (time - SWAP_TIME) / GROW_TIME));
    // Schiet even door de volle grootte heen, dat geeft een veerkrachtig effect.
    const size = animal.swapped ? 0.4 + 0.6 * (grown + Math.sin(grown * Math.PI) * 0.25) : 1 - 0.6 * (time / SWAP_TIME);
    animal.model.root.scale.setScalar(size);
    if (grown === 1) animal.changing = null;
  }

  /** Voor een andere tuin: iedereen landt opnieuw. */
  clearAnimals(): void {
    for (const { model } of this.animals.values()) this.scene.remove(model.root);
    this.animals.clear();
    this.blinking.clear();
    for (const { model } of this.fallen) this.scene.remove(model.root);
    this.fallen = [];
    for (const puff of this.puffs) puff.dispose();
    this.puffs = [];
    this.spray.clear();
  }

  /** Voor als je ineens ergens anders staat: de camera komt niet rustig bij, maar is er meteen. */
  jumpCamera(y: number): void {
    this.rig.jump(y);
  }

  /** `side` is de schouder waar je overheen kijkt: -1 is links, 1 is rechts en 0 is recht erachter. */
  updateCamera(x: number, y: number, z: number, yaw: number, pitch: number, side: -1 | 0 | 1, dt: number): void {
    // Op een smal scherm minder opzij, anders loopt je dier bijna uit beeld.
    const share = Math.min(1, this.camera.aspect / NARROW);
    this.rig.update(this.map, { x, y, z }, yaw, pitch, side * share, dt);
    const { position } = this.camera;
    position.copy(this.rig.position);
    this.camera.rotation.set(this.rig.pitch, this.rig.yaw, 0, 'YXZ');

    // Klem in een hoek zit de camera bijna in een dier. Dan zie je liever de tuin.
    for (const { model: { root } } of [...this.animals.values(), ...this.fallen]) {
      const distance = Math.hypot(position.x - root.position.x, position.y - root.position.y - 0.2, position.z - root.position.z);
      root.visible = distance > (root.visible ? HIDE_DISTANCE : SHOW_DISTANCE);
    }
    crowdAt([...this.animals.values()].map(({ model: { root } }) => root.position.distanceTo(position)), dt);
    for (const id of [...this.blinking.keys()]) {
      const root = this.animals.get(id)?.model.root;
      if (root && this.isBlinkedOut(id)) root.visible = false;
    }
  }

  /** Waar de camera staat en waar hij heen kijkt, ook om vanaf daar te luisteren. */
  get viewpoint(): { x: number; y: number; z: number; yaw: number } {
    const { x, y, z } = this.camera.position;
    return { x, y, z, yaw: this.camera.rotation.y };
  }

  /** Kijkt iets wijder als je rent, wat sneller aanvoelt. Niet voor wie beweging in zijn systeem heeft uitgezet. */
  updateFieldOfView(speed: number, dt: number): void {
    const wanted = FIELD_OF_VIEW + (this.calm.matches ? 0 : RUN_VIEW * runShare(speed));
    if (Math.abs(wanted - this.view) < 0.01) return;
    this.view += (wanted - this.view) * Math.min(1, dt * 5);
    this.applyView();
  }

  /** Plek op het scherm boven een dier, of null als dat achter de camera zit. */
  labelPoint(id: number): ScreenPoint | null {
    const model = this.animals.get(id)?.model;
    if (!model) return null;
    const { x, y, z } = model.root.position;
    return this.screenPoint(x, y + 0.58, z);
  }

  /** Waar een plek in de wereld op het scherm staat, of null als die achter de camera zit. */
  screenPoint(x: number, y: number, z: number): ScreenPoint | null {
    const point = new THREE.Vector3(x, y, z).project(this.camera);
    if (point.z > 1) return null;
    return { x: (point.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - point.y * 0.5) * this.canvas.clientHeight };
  }

  /**
   * Zet op een rij wat er nog nooit getekend is. De videokaart maakt een materiaal pas echt klaar als hij het voor het eerst
   * tekent. Voor een hele tuin ineens duurt dat seconden, en al die tijd reageert ook het menu niet. Daarom een paar per
   * beeld: eerst wat je ziet, en de rest als de sluier weg is.
   */
  private sortNewcomers(): void {
    this.isSorted = true;
    this.camera.updateMatrixWorld();
    this.scene.updateMatrixWorld();
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const all = new Map<THREE.Material, Newcomer>();
    const seen = new Set<Newcomer>();
    this.scene.traverseVisible((object) => {
      const { material } = object as Partial<THREE.Mesh>;
      for (const one of Array.isArray(material) ? material : material ? [material] : []) if (one.visible) {
        const newcomer = all.get(one) ?? { material: one, objects: [], state: 'nieuw' };
        all.set(one, newcomer);
        newcomer.objects.push(object);
        if (!object.frustumCulled || view.intersectsObject(object)) seen.add(newcomer);
      }
    });
    this.unseen = [...seen];
    this.later = [...all.values()].filter((newcomer) => !seen.has(newcomer));
    bakeFirst(new Set(this.unseen.flatMap(({ material }) => Object.values(material).filter((value) => value instanceof THREE.Texture))));
    for (const { material } of this.unseen) material.visible = false;
  }

  /** Laat de browser een paar shaders vertalen. Wie eerder tekent, wacht op elke shader apart, en dan staat de hele pagina stil. */
  private translateSome(): void {
    const next = [...this.unseen, ...this.later].filter(({ state }) => state === 'nieuw').slice(0, TRANSLATED_PER_FRAME);
    const translate = () => {
      for (const newcomer of next) {
        newcomer.state = 'bezig';
        void Promise.all(newcomer.objects.map((object) => this.renderer.compileAsync(object, this.camera, this.scene))).then(() => { newcomer.state = 'klaar'; });
      }
    };
    if (this.post) this.post.within(translate);
    else translate();
  }

  /** Haalt er een paar uit de rij die de browser vertaald heeft. */
  private takeReady(from: Newcomer[], count: number): Newcomer[] {
    const ready = from.filter(({ state }) => state === 'klaar').slice(0, count);
    for (const newcomer of ready) from.splice(from.indexOf(newcomer), 1);
    return ready;
  }

  /** Tekent één keer wat buiten beeld staat. Anders hapert het als je je voor het eerst omdraait. */
  private drawLater(newcomers: readonly Newcomer[]): () => void {
    const culled = newcomers.flatMap(({ objects }) => objects).filter(({ frustumCulled }) => frustumCulled);
    for (const object of culled) object.frustumCulled = false;
    return () => { for (const object of culled) object.frustumCulled = true; };
  }

  /** Met `hurry` wordt er nergens op gewacht: dan is dit beeld meteen af, hoe lang het ook duurt. */
  render(dt: number, hurry = false): void {
    const now = performance.now();
    if (dt > 0) this.sharpness.watch((now - this.drawnAt) / 1000);
    this.drawnAt = now;
    // Achter de sluier merk je niet dat het maken van oppervlakken een beeld kost.
    bakeSome(this.veil > 0 ? 14 : 2, this.veil > 0);
    shapeAnimals(this.veil > 0 ? 10 : 2);
    lightRooms(this.renderer, WORLD.sunDirection.value, WORLD.sunColor.value, hurry);
    if (hurry) this.unveil(true);
    /** Wat er voor het eerst getekend wordt terwijl het buiten beeld staat. */
    let extra: Newcomer[] = [];
    let isReady = true;
    if (this.veil > 0) {
      this.veil -= dt;
      if (!this.isSorted) this.sortNewcomers();
      const fresh = this.isPostReady ? this.takeReady(this.unseen, NEW_PER_FRAME) : [];
      for (const { material } of fresh) material.visible = true;
      this.translateSome();
      isReady = this.isPostReady && this.unseen.length === 0 && !isBakingFirst() && !isLighting();
      if (isReady) {
        extra = this.takeReady(this.later, NEW_PER_FRAME);
        this.patience -= dt;
        isReady = this.patience <= 0 || (this.later.length === 0 && !isBaking());
      }
      // Achter de sluier heeft tekenen alleen zin als er iets nieuws bij komt.
      if (this.veil > 0 && !isReady && fresh.length + extra.length === 0) return;
      if (this.veil <= 0 || (isReady && !this.reflections.isMissing)) this.unveil(true);
    } else if (this.frames % LATER_EVERY === 0) extra = this.takeReady(this.later, 1);
    const restore = this.drawLater(extra);
    // Zolang er nog dingen buiten beeld bij komen, zegt het tempo niets.
    if (this.later.length === 0 && !isBaking() && this.sharpness.frame(dt)) this.post?.use(this.sharpness.step);
    this.resize();
    // Het spiegelbeeld in de vijver mag op een snel scherm om het andere beeld. De schaduw niet: een dier dat loopt krijgt
    // dan steeds een beeld lang de schaduw van waar het net was, en dat knippert.
    const mirrors = hurry || !this.sharpness.isSwift || this.frames % 2 === 0;
    this.frames++;
    this.roundGarden?.update(dt);
    this.time += dt;
    WORLD.time.value = this.time;
    if (this.child?.root.visible) this.child.update(dt, this.childCalls);
    if (this.leaf && this.leafSpot) {
      // Zweeft net boven het gras en draait rond, zodat het opvalt.
      const { x, y, z } = this.leafSpot;
      this.leaf.position.set(x, y + 0.05 + Math.sin(this.time * 2.5) * 0.025, z);
      this.leaf.rotation.set(-0.45, this.time * 1.2, 0, 'YXZ');
    }
    this.daylight.update();
    this.motes.update(this.time, this.canvas.height * (this.post?.share ?? 1), this.calm.matches);
    this.scene.updateMatrixWorld();
    const moving = [...[...this.animals.values(), ...this.fallen].map(({ model }) => model.root), ...(this.child ? [this.child.root] : [])];
    withBones(this.renderer, moving, () => {
      this.reflections.update(this.camera, dt, this.motes.root, isReady ? this.later.map(({ material }) => material) : null, mirrors);
      if (this.post) this.post.render(this.scene, this.camera);
      else this.renderer.render(this.scene, this.camera);
    });
    restore();
  }
}
