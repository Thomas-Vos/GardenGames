import * as THREE from 'three';
import type { GameMap } from '../maps/types';
import type { AnimalKind } from '../sim/animals';
import { cameraDistance } from '../sim/camera';
import { groundHeight } from '../sim/pigeon';
import { createAnimal } from './animals';
import type { AnimalModel, AnimalPose } from './animals/animal';
import { buildGarden, type GardenView } from './garden';
import { SKY_HORIZON, sky } from './textures';

const CAMERA_DISTANCE = 1.55;
const CAMERA_TARGET_HEIGHT = 0.4;
/** Zoveel meter staat de camera naast het dier, zodat je over zijn schouder kijkt. */
const SHOULDER_OFFSET = 0.36;
/** De camera staat net scheef: op deze afstand kijkt hij precies naar waar het dier heen wijst. */
const AIM_DISTANCE = 6;
/** Dichterbij dan dit is een dier onzichtbaar, anders kijk je er van binnen tegenaan. */
const HIDE_DISTANCE = 0.5;

/** Zonder `kind` is het een duif, zoals iedereen in de lobby. */
export type AnimalView = AnimalPose & { id: number; kind?: AnimalKind };

export interface ScreenPoint {
  x: number;
  y: number;
}

export class SceneView {
  readonly garden: GardenView;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.03, 90);
  private readonly animals = new Map<number, { kind: AnimalKind; model: AnimalModel }>();
  private distance = CAMERA_DISTANCE;
  private cameraLift = 0;
  /** Negatief is links van het dier, positief is rechts. */
  private shoulder = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly map: GameMap) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene.background = sky();
    this.scene.fog = new THREE.Fog(SKY_HORIZON, 12, 60);
    // Weinig licht van rondom en een sterke zon: dat geeft diepe schaduwen.
    this.scene.add(new THREE.HemisphereLight('#c3d6e8', '#8a8268', 2.3));
    const sun = new THREE.DirectionalLight('#ffebcb', 3.6);
    // Van rechtsvoor, zodat het bordje aan de schutting in de zon hangt.
    sun.position.set(4.4, 9.5, 6.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.015;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 1, far: 28 });
    this.scene.add(sun);

    this.garden = buildGarden();
    this.scene.add(this.garden.root);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    const { innerWidth: width, innerHeight: height } = window;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Zet elk dier op zijn plek. Nieuwe dieren landen, vertrokken dieren verdwijnen. */
  updateAnimals(poses: readonly AnimalView[], dt: number): void {
    const present = new Set<number>();
    for (const pose of poses) {
      const kind = pose.kind ?? 'pigeon';
      present.add(pose.id);
      let animal = this.animals.get(pose.id);
      if (!animal || animal.kind !== kind) {
        if (animal) this.scene.remove(animal.model.root);
        animal = { kind, model: createAnimal(kind) };
        this.animals.set(pose.id, animal);
        this.scene.add(animal.model.root);
      }
      animal.model.update(pose, groundHeight(pose.x, pose.z, pose.y, this.map), dt);
    }
    for (const [id, { model }] of this.animals) {
      if (present.has(id)) continue;
      this.scene.remove(model.root);
      this.animals.delete(id);
    }
  }

  /** Voor een andere tuin: iedereen landt opnieuw. */
  clearAnimals(): void {
    for (const { model } of this.animals.values()) this.scene.remove(model.root);
    this.animals.clear();
  }

  /** `side` is de schouder waar je overheen kijkt: -1 is links, 1 is rechts en 0 is recht erachter. */
  updateCamera(x: number, y: number, z: number, yaw: number, pitch: number, side: -1 | 0 | 1, dt: number): void {
    // Loopt iets achter op een sprong, zodat je het dier echt ziet opspringen.
    this.cameraLift += (y - this.cameraLift) * Math.min(1, dt * 7);
    const target = { x, y: CAMERA_TARGET_HEIGHT + this.cameraLift, z };
    // Eerst opzij, voor zover daar plek is, en dan pas naar achteren.
    this.shoulder += (side * SHOULDER_OFFSET - this.shoulder) * Math.min(1, dt * 10);
    const sign = Math.sign(this.shoulder);
    const aside = { x: Math.cos(yaw) * sign, y: 0, z: -Math.sin(yaw) * sign };
    const room = cameraDistance(this.map, target, aside, Math.abs(this.shoulder));
    this.shoulder = sign * room;
    target.x += aside.x * room;
    target.z += aside.z * room;
    const direction = {
      x: Math.sin(yaw) * Math.cos(pitch),
      y: Math.sin(pitch),
      z: Math.cos(yaw) * Math.cos(pitch),
    };
    const free = cameraDistance(this.map, target, direction, CAMERA_DISTANCE);
    // Direct naar voren bij een muur, rustig terug daarna.
    this.distance = free < this.distance ? free : this.distance + (free - this.distance) * Math.min(1, dt * 5);
    this.camera.position.set(
      target.x + direction.x * this.distance,
      target.y + direction.y * this.distance,
      target.z + direction.z * this.distance,
    );
    this.camera.rotation.set(-pitch, yaw + Math.atan(this.shoulder / AIM_DISTANCE), 0, 'YXZ');

    // Klem in een hoek zit de camera bijna in een dier. Dan zie je liever de tuin.
    const { position } = this.camera;
    for (const { root } of [...this.animals.values()].map(({ model }) => model)) {
      root.visible = Math.hypot(position.x - root.position.x, position.y - root.position.y - 0.2, position.z - root.position.z) > HIDE_DISTANCE;
    }
  }

  /** Plek op het scherm boven een dier, of null als dat achter de camera zit. */
  labelPoint(id: number): ScreenPoint | null {
    const model = this.animals.get(id)?.model;
    if (!model) return null;
    const point = model.root.position.clone();
    point.y += 0.52;
    point.project(this.camera);
    if (point.z > 1) return null;
    return { x: (point.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - point.y * 0.5) * this.canvas.clientHeight };
  }

  render(dt: number): void {
    this.scene.backgroundRotation.y += dt * 0.003;
    this.renderer.render(this.scene, this.camera);
  }
}
