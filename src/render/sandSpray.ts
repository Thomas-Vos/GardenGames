import * as THREE from 'three';
import { Smoke, type Speck } from './smoke';
import { seededRandom } from './textures';

/** Zoveel korrels gooit een schuddende kip of gravend konijn per seconde op. Op een telefoon zijn het er minder. */
const RATE = { full: 170, light: 50 };
const MOST = { full: 380, light: 110 };
const GRAVITY = 4.2;
const COLORS = ['#d9bf8c', '#c6a873', '#e6d2a6'].map((color) => new THREE.Color(color));
/** Een op de zoveel is geen korrel maar een wolkje fijn stof, dat blijft hangen. */
const HAZE = 7;
const HAZE_TIME = 1.3;

interface Grain extends Speck {
  velocity: THREE.Vector3;
  isHaze: boolean;
  /** Seconden dat dit wolkje al hangt. */
  age: number;
  full: number;
  alive: boolean;
}

/** Zand dat opspat bij een zandbad of het graven. Eén vaste voorraad korrels voor alle dieren samen. */
export class SandSpray {
  readonly root: THREE.Object3D;
  private readonly smoke: Smoke;
  private readonly grains: Grain[];
  private readonly rate: number;
  private readonly random = seededRandom(311);
  private next = 0;
  private owed = 0;

  constructor(light: boolean) {
    const count = light ? MOST.light : MOST.full;
    this.rate = light ? RATE.light : RATE.full;
    this.smoke = new Smoke(count);
    this.root = this.smoke.mesh;
    this.root.visible = false;
    this.grains = Array.from({ length: count }, (_, i) => ({
      x: 0, y: 0, z: 0, size: 0, cover: 0, turn: i, ground: 0, color: COLORS[i % COLORS.length]!, velocity: new THREE.Vector3(), isHaze: i % HAZE === 0, age: 0, full: 0, alive: false,
    }));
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
      const { isHaze } = grain;
      Object.assign(grain, {
        x: x + sin * from, y: floor + 0.03 + this.random() * (digging ? 0.03 : 0.1), z: z + cos * from,
        full: isHaze ? 0.16 + this.random() * 0.16 : 0.007 + this.random() ** 3 * 0.014, ground: isHaze ? floor : floor - 1, age: 0, alive: true,
      });
      grain.velocity.set(sin * out, 0.6 + this.random() * 0.75, cos * out);
      if (isHaze) grain.velocity.multiplyScalar(0.6);
    }
  }

  update(dt: number): void {
    const flying = this.grains.some(({ alive }) => alive);
    if (!flying && !this.root.visible) return;
    this.root.visible = flying;
    this.grains.forEach((grain, i) => {
      const { velocity, isHaze, full } = grain;
      if (grain.alive) {
        grain.age += dt;
        if (isHaze) velocity.multiplyScalar(Math.exp(-dt * 3.5));
        else velocity.y -= GRAVITY * dt;
        grain.x += velocity.x * dt;
        grain.y += velocity.y * dt;
        grain.z += velocity.z * dt;
        grain.alive = isHaze ? grain.age < HAZE_TIME : grain.y > grain.ground + 1;
      }
      const age = Math.min(1, grain.age / HAZE_TIME);
      grain.size = !grain.alive ? 0 : isHaze ? full * (0.4 + 0.6 * Math.sqrt(age)) : full;
      grain.cover = isHaze ? Math.min(1, age * 8) * (1 - age) * 0.4 : 1;
      this.smoke.set(i, grain);
    });
    this.smoke.send();
  }

  clear(): void {
    for (const grain of this.grains) grain.alive = false;
  }
}
