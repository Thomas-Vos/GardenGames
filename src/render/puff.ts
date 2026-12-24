import * as THREE from 'three';

const DUST_COUNT = 70;
const FEATHER_COUNT = 34;
const DUST_TIME = 1;
const FEATHER_TIME = 2.6;
/** Zo hoog blijft een veer boven de grond liggen. */
const FEATHER_LIFT = 0.012;

interface Bit {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
  size: number;
  /** Seconden dat dit stukje te zien is. */
  life: number;
}

const between = (from: number, to: number) => from + Math.random() * (to - from);

/** Een smalle veer met een knik in het midden, plat op de grond. */
export function featherShape(): THREE.BufferGeometry {
  const points = [
    [0, 0, -0.05], [0.013, 0.004, -0.012], [0.01, 0.003, 0.03], [0, 0, 0.055],
    [-0.01, 0.003, 0.03], [-0.013, 0.004, -0.012],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  geometry.setIndex([0, 3, 1, 1, 3, 2, 0, 5, 3, 5, 4, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

function createParts() {
  return {
    dust: new THREE.IcosahedronGeometry(0.05, 1),
    dustSkin: new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.42, depthWrite: false }),
    feather: featherShape(),
    featherSkin: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }),
  };
}
let parts: ReturnType<typeof createParts> | null = null;

const DUST_COLORS = ['#cdbd9c', '#b9a883', '#ddd0b4'].map((color) => new THREE.Color(color));
const FEATHER_COLORS = ['#f0ede6', '#aeb6c0', '#8b95a2', '#d8cdb8'].map((color) => new THREE.Color(color));

/** Een wolk van stof en veren waarin een dier in een ander dier verandert. */
export class Puff {
  readonly root = new THREE.Group();
  private readonly dust: THREE.InstancedMesh;
  private readonly feathers: THREE.InstancedMesh;
  private readonly dustBits: Bit[] = [];
  private readonly featherBits: Bit[] = [];
  private readonly place = new THREE.Object3D();
  private time = 0;

  /** `ground` geeft de hoogte van waar een veer op neerkomt. */
  constructor(x: number, y: number, z: number, private readonly ground: (x: number, z: number) => number) {
    this.root.position.set(x, y, z);
    const p = (parts ??= createParts());
    this.dust = new THREE.InstancedMesh(p.dust, p.dustSkin, DUST_COUNT);
    this.feathers = new THREE.InstancedMesh(p.feather, p.featherSkin, FEATHER_COUNT);
    this.feathers.castShadow = true;

    for (let i = 0; i < DUST_COUNT; i++) {
      const angle = between(0, Math.PI * 2);
      const out = between(0.1, 1.2);
      this.dustBits.push({
        position: new THREE.Vector3(Math.sin(angle) * 0.1, between(0.02, 0.4), Math.cos(angle) * 0.1),
        velocity: new THREE.Vector3(Math.sin(angle) * out, between(0.1, 0.8), Math.cos(angle) * out),
        rotation: new THREE.Euler(between(0, 6), between(0, 6), 0),
        spin: new THREE.Vector3(between(-1, 1), between(-1, 1), 0),
        size: between(0.6, 2),
        life: DUST_TIME * between(0.65, 1),
      });
      this.dust.setColorAt(i, DUST_COLORS[i % DUST_COLORS.length]!);
    }
    for (let i = 0; i < FEATHER_COUNT; i++) {
      const angle = between(0, Math.PI * 2);
      const out = between(0.3, 1.5);
      this.featherBits.push({
        position: new THREE.Vector3(Math.sin(angle) * 0.08, between(0.12, 0.35), Math.cos(angle) * 0.08),
        velocity: new THREE.Vector3(Math.sin(angle) * out, between(1, 2.9), Math.cos(angle) * out),
        rotation: new THREE.Euler(between(0, 6), between(0, 6), between(0, 6)),
        spin: new THREE.Vector3(between(-7, 7), between(-5, 5), between(-7, 7)),
        size: between(0.7, 1.35),
        life: FEATHER_TIME * between(0.7, 1),
      });
      this.feathers.setColorAt(i, FEATHER_COLORS[i % FEATHER_COLORS.length]!);
    }
    this.dust.frustumCulled = this.feathers.frustumCulled = false;
    this.root.add(this.dust, this.feathers);
    this.update(0);
  }

  /** Geeft false terug als alles verdwenen is. */
  update(dt: number): boolean {
    this.time += dt;
    this.dustBits.forEach((bit, i) => {
      bit.velocity.multiplyScalar(Math.exp(-dt * 3.2));
      this.move(bit, dt);
      // Groeit snel en lost dan langzaam op.
      const age = Math.min(1, this.time / bit.life);
      this.draw(this.dust, i, bit, bit.size * Math.sin(Math.PI * Math.sqrt(age)));
    });
    this.featherBits.forEach((bit, i) => {
      const drag = Math.exp(-dt * 2.6);
      bit.velocity.x *= drag;
      bit.velocity.z *= drag;
      // Een veer dwarrelt: hij valt nooit snel.
      bit.velocity.y = Math.max(-0.42, bit.velocity.y * drag - dt * 2.4);
      const { position } = this.root;
      const ground = this.ground(position.x + bit.position.x, position.z + bit.position.z) - position.y + FEATHER_LIFT;
      if (bit.position.y > ground) {
        bit.position.x += Math.sin(this.time * 5 + i) * 0.16 * dt;
        this.move(bit, dt);
        bit.spin.multiplyScalar(Math.exp(-dt * 0.9));
      }
      if (bit.position.y <= ground) {
        bit.position.y = ground;
        bit.rotation.set(0, bit.rotation.y, 0);
      }
      const left = Math.max(0, bit.life - this.time);
      this.draw(this.feathers, i, bit, bit.size * Math.min(1, left * 3));
    });
    this.dust.instanceMatrix.needsUpdate = this.feathers.instanceMatrix.needsUpdate = true;
    return this.time < FEATHER_TIME;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.dust.dispose();
    this.feathers.dispose();
  }

  private move({ position, velocity, rotation, spin }: Bit, dt: number): void {
    position.addScaledVector(velocity, dt);
    rotation.set(rotation.x + spin.x * dt, rotation.y + spin.y * dt, rotation.z + spin.z * dt);
  }

  private draw(mesh: THREE.InstancedMesh, index: number, { position, rotation }: Bit, size: number): void {
    this.place.position.copy(position);
    this.place.rotation.copy(rotation);
    this.place.scale.setScalar(Math.max(0, size));
    this.place.updateMatrix();
    mesh.setMatrixAt(index, this.place.matrix);
  }
}
