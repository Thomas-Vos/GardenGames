import * as THREE from 'three';
import type { GameMap } from '../maps/types';
import type { AnimalKind } from '../sim/animals';
import type { LeafSpot } from '../sim/petryk';
import { CameraRig } from '../sim/cameraRig';
import { groundHeight } from '../sim/pigeon';
import { digs, isBathing, restInSand, shakeAt } from '../sim/sandBath';
import { createAnimal } from './animals';
import { runShare, type AnimalModel, type AnimalPose, type Slope } from './animals/animal';
import { createChild, type ChildView } from './child';
import { buildFalcon } from './falcon';
import { Fallen } from './fallen';
import { buildGarden, type GardenView } from './garden';
import { bake } from './bake';
import { buildHideHouse } from './hideHouse';
import { buildOrchard } from './orchard';
import { createLeaf } from './leaf';
import { Puff } from './puff';
import { SandSpray } from './sandSpray';
import { Sharpness } from './sharpness';
import { SKY_HORIZON, sky } from './textures';
import { buildYard } from './yard';

const FIELD_OF_VIEW = 62;
/** Zoveel graden wijder kijkt de camera op volle rensnelheid. */
const RUN_VIEW = 5;
/** Zoveel graden zie je in elk geval in de breedte, ook op een telefoon die je rechtop houdt. */
const MIN_WIDE_VIEW = 46;
/** Onder deze verhouding van breedte en hoogte is een scherm smal. */
const NARROW = 0.7;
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

/** Hoe ver de zon rond het midden van een map schaduw geeft. */
const SHADOW_AREA = {
  garden: { left: -9, right: 9.5, top: 8, bottom: -9, near: 1, far: 28 },
  /** Ook over de kamers achterin, anders schijnt de zon daar dwars door het dak. */
  house: { left: -9, right: 14.5, top: 8, bottom: -10, near: -4, far: 28 },
  orchard: { left: -14, right: 14, top: 12, bottom: -11, near: -6, far: 32 },
  yard: { left: -15, right: 15, top: 13, bottom: -12, near: -6, far: 34 },
  falcon: { left: -14, right: 14, top: 12, bottom: -12, near: -6, far: 34 },
};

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

export class SceneView {
  readonly garden: GardenView;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.03, 90);
  private readonly animals = new Map<number, Animal>();
  private readonly sun = new THREE.DirectionalLight('#ffebcb', 3.6);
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
  private puffs: Puff[] = [];
  private fallen: Fallen[] = [];
  /** Dieren die knipperen, en tot welk moment. */
  private readonly blinking = new Map<number, number>();
  private readonly rig = new CameraRig();
  private view = FIELD_OF_VIEW;
  private width = 0;
  private height = 0;
  /** Alleen op een telefoon of tablet, die zijn minder snel. */
  private readonly sharpness = matchMedia('(pointer: coarse)').matches ? new Sharpness(window.devicePixelRatio) : null;

  constructor(private readonly canvas: HTMLCanvasElement, private map: GameMap) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(this.sharpness?.ratio ?? Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene.background = sky();
    this.scene.fog = new THREE.Fog(SKY_HORIZON, 12, 60);
    // Weinig licht van rondom en een sterke zon: dat geeft diepe schaduwen.
    this.scene.add(new THREE.HemisphereLight('#c3d6e8', '#8a8268', 2.3));
    const { sun } = this;
    // Van rechtsvoor, zodat het bordje aan de schutting in de zon hangt.
    sun.position.set(4.4, 9.5, 6.3);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(this.sharpness ? 1024 : 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.015;
    Object.assign(sun.shadow.camera, SHADOW_AREA.garden);
    this.scene.add(sun);

    this.spray = new SandSpray(this.sharpness !== null);
    this.scene.add(this.spray.root);
    this.garden = buildGarden();
    this.scene.add(this.garden.root);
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
      this.hideHouse = bake(buildHideHouse());
      this.scene.add(this.hideHouse);
    }
    if (this.hideHouse) this.hideHouse.visible = inHouse;
    this.garden.innerDoor.visible = !inHouse;
    this.placeChild(map);
    this.showPetryk(null, false);
    const { camera } = this.sun.shadow;
    Object.assign(camera, isRoundGarden(id) ? SHADOW_AREA[id] : inHouse ? SHADOW_AREA.house : SHADOW_AREA.garden);
    camera.updateProjectionMatrix();
    this.clearAnimals();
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

  /** Volgt de maat van het canvas zelf. Op een telefoon verandert die ook als de adresbalk verdwijnt. */
  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === this.width && height === this.height) return;
    [this.width, this.height] = [width, height];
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

  render(dt: number): void {
    this.resize();
    if (this.sharpness?.frame(dt)) this.renderer.setPixelRatio(this.sharpness.ratio);
    this.roundGarden?.update(dt);
    this.time += dt;
    if (this.child?.root.visible) this.child.update(dt, this.childCalls);
    if (this.leaf && this.leafSpot) {
      // Zweeft net boven het gras en draait rond, zodat het opvalt.
      const { x, y, z } = this.leafSpot;
      this.leaf.position.set(x, y + 0.05 + Math.sin(this.time * 2.5) * 0.025, z);
      this.leaf.rotation.set(-0.45, this.time * 1.2, 0, 'YXZ');
    }
    this.scene.backgroundRotation.y += dt * 0.003;
    this.renderer.render(this.scene, this.camera);
  }
}
