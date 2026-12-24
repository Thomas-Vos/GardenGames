import * as THREE from 'three';
import { seededRandom } from './textures';

/** Zoveel korrels gooit een schuddende kip of gravend konijn per seconde op. Op een telefoon zijn het er minder. */
const RATE = { full: 70, light: 24 };
const MOST = { full: 160, light: 50 };
const GRAVITY = 4.2;
const COLORS = ['#d9bf8c', '#c6a873', '#e6d2a6'].map((color) => new THREE.Color(color));

interface Grain {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  size: number;
  floor: number;
  alive: boolean;
}

/** Zand dat opspat bij een zandbad of het graven. Eén vaste voorraad korrels voor alle dieren samen. */
export class SandSpray {
  readonly root: THREE.InstancedMesh;
  private readonly grains: Grain[];
  private readonly rate: number;
  private readonly random = seededRandom(311);
  private readonly place = new THREE.Object3D();
  private next = 0;
  private owed = 0;

  constructor(light: boolean) {
    const count = light ? MOST.light : MOST.full;
    this.rate = light ? RATE.light : RATE.full;
    this.root = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.012), new THREE.MeshStandardMaterial({ flatShading: true }), count);
    this.root.frustumCulled = false;
    this.root.visible = false;
    this.grains = Array.from({ length: count }, (_, i) => {
      this.root.setColorAt(i, COLORS[i % COLORS.length]!);
      return { position: new THREE.Vector3(), velocity: new THREE.Vector3(), size: 0, floor: 0, alive: false };
    });
  }

  /** Gooit zand op rond een kip. `strength` loopt van 0 tot 1. Met `yaw` graaft een konijn: van zijn voorpoten naar achteren. */
  throw(x: number, floor: number, z: number, strength: number, dt: number, yaw?: number): void {
    for (this.owed += this.rate * strength * dt; this.owed >= 1; this.owed--) {
      const grain = this.grains[this.next]!;
      this.next = (this.next + 1) % this.grains.length;
      const digging = yaw !== undefined;
      const angle = digging ? yaw + (this.random() - 0.5) * 1.1 : this.random() * Math.PI * 2;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const out = digging ? 0.7 + this.random() * 0.7 : 0.25 + this.random() * 0.55;
      const from = digging ? -0.13 : 0.1 + this.random() * 0.06;
      grain.position.set(x + sin * from, floor + 0.03 + this.random() * (digging ? 0.03 : 0.1), z + cos * from);
      grain.velocity.set(sin * out, 0.6 + this.random() * 0.75, cos * out);
      Object.assign(grain, { size: 0.5 + this.random() * 0.9, floor, alive: true });
    }
  }

  update(dt: number): void {
    const flying = this.grains.some(({ alive }) => alive);
    if (!flying && !this.root.visible) return;
    this.root.visible = flying;
    this.grains.forEach((grain, i) => {
      const { position, velocity, size, floor, alive } = grain;
      if (alive) {
        velocity.y -= GRAVITY * dt;
        position.addScaledVector(velocity, dt);
        grain.alive = position.y > floor;
      }
      this.place.position.copy(position);
      this.place.rotation.set(i, i * 2 + position.y * 20, 0);
      this.place.scale.setScalar(grain.alive ? size : 0);
      this.place.updateMatrix();
      this.root.setMatrixAt(i, this.place.matrix);
    });
    this.root.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const grain of this.grains) grain.alive = false;
  }
}
