import * as THREE from 'three';
import type { GameMap } from '../maps/types';
import { cameraDistance } from '../sim/camera';
import { buildGarden, type GardenView } from './garden';
import { PigeonModel, type PigeonPose } from './pigeon';
import { seededRandom } from './textures';

const CAMERA_DISTANCE = 1.55;
const CAMERA_TARGET_HEIGHT = 0.4;

export interface ScreenPoint {
  x: number;
  y: number;
}

export class SceneView {
  readonly garden: GardenView;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.03, 90);
  private readonly pigeons = new Map<number, PigeonModel>();
  private readonly clouds = new THREE.Group();
  private distance = CAMERA_DISTANCE;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly map: GameMap) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = new THREE.Color('#8ecbf0');
    this.scene.fog = new THREE.Fog('#b5dcf2', 18, 55);
    this.scene.add(new THREE.HemisphereLight('#e6f3ff', '#b9b29c', 1.9));
    const sun = new THREE.DirectionalLight('#fff1d2', 2.5);
    // Van rechtsvoor, zodat het bordje aan de schutting in de zon hangt.
    sun.position.set(4, 11, 6.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.015;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 1, far: 28 });
    this.scene.add(sun);

    this.garden = buildGarden();
    this.scene.add(this.garden.root);
    this.addClouds();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private addClouds(): void {
    const material = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false });
    const puff = new THREE.IcosahedronGeometry(1, 0);
    const random = seededRandom(5);
    for (let i = 0; i < 9; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const part = new THREE.Mesh(puff, material);
        part.position.set(j * 1.3 - 2, random() * 0.5, random());
        part.scale.set(1.5, 0.6 + random() * 0.5, 1);
        cloud.add(part);
      }
      const angle = (i / 9) * Math.PI * 2;
      cloud.position.set(Math.sin(angle) * 42, 15 + random() * 11, Math.cos(angle) * 42);
      cloud.lookAt(0, cloud.position.y, 0);
      this.clouds.add(cloud);
    }
    this.scene.add(this.clouds);
  }

  private resize(): void {
    const { innerWidth: width, innerHeight: height } = window;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Zet elke duif op zijn plek. Nieuwe duiven landen, vertrokken duiven verdwijnen. */
  updatePigeons(poses: readonly (PigeonPose & { id: number })[], dt: number): void {
    const present = new Set<number>();
    for (const pose of poses) {
      present.add(pose.id);
      let model = this.pigeons.get(pose.id);
      if (!model) {
        model = new PigeonModel();
        this.pigeons.set(pose.id, model);
        this.scene.add(model.root);
      }
      model.update(pose, dt);
    }
    for (const [id, model] of this.pigeons) {
      if (present.has(id)) continue;
      this.scene.remove(model.root);
      this.pigeons.delete(id);
    }
  }

  /** Voor een andere tuin: iedereen landt opnieuw. */
  clearPigeons(): void {
    for (const model of this.pigeons.values()) this.scene.remove(model.root);
    this.pigeons.clear();
  }

  updateCamera(x: number, z: number, yaw: number, pitch: number, dt: number): void {
    const target = { x, y: CAMERA_TARGET_HEIGHT, z };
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
    this.camera.rotation.set(-pitch, yaw, 0, 'YXZ');
  }

  /** Plek op het scherm boven een duif, of null als die achter de camera zit. */
  labelPoint(id: number): ScreenPoint | null {
    const model = this.pigeons.get(id);
    if (!model) return null;
    const point = model.root.position.clone();
    point.y += 0.52;
    point.project(this.camera);
    if (point.z > 1) return null;
    return { x: (point.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - point.y * 0.5) * this.canvas.clientHeight };
  }

  render(dt: number): void {
    this.clouds.rotation.y += dt * 0.004;
    this.renderer.render(this.scene, this.camera);
  }
}
