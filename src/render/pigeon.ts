import * as THREE from 'three';
import { PECK_TIME, WALK_SPEED } from '../sim/pigeon';
import { feathers } from './textures';

const flat = (color: string, map?: THREE.Texture) =>
  new THREE.MeshLambertMaterial({ color, map: map ?? null, flatShading: true });

/** Alle duiven delen vormen en materialen en zien er precies hetzelfde uit. */
function createParts() {
  const feather = feathers();
  const leg = new THREE.CylinderGeometry(0.009, 0.009, 0.1, 4);
  leg.translate(0, -0.05, 0);
  const foot = new THREE.ConeGeometry(0.03, 0.06, 3);
  foot.rotateX(-Math.PI / 2);
  foot.scale(1, 0.25, 1);
  foot.translate(0, -0.095, -0.018);
  const wing = new THREE.IcosahedronGeometry(0.1, 1);
  wing.scale(0.22, 0.62, 1.35);
  wing.translate(0, -0.03, 0.035);
  const wingBar = new THREE.BoxGeometry(0.05, 0.075, 0.022);
  wingBar.translate(0, -0.035, 0.075);
  const beak = new THREE.ConeGeometry(0.016, 0.055, 4);
  beak.rotateX(-Math.PI / 2);
  return {
    body: new THREE.IcosahedronGeometry(0.115, 1).scale(0.88, 0.86, 1.4),
    tail: new THREE.BoxGeometry(0.09, 0.022, 0.15),
    tailTip: new THREE.BoxGeometry(0.094, 0.024, 0.035),
    neck: new THREE.CylinderGeometry(0.043, 0.075, 0.12, 7),
    head: new THREE.IcosahedronGeometry(0.052, 1),
    beak,
    cere: new THREE.BoxGeometry(0.022, 0.014, 0.018),
    eye: new THREE.OctahedronGeometry(0.0125),
    leg,
    foot,
    wing,
    wingBar,
    grey: flat('#c9d2de', feather),
    lightGrey: flat('#e3e9f0', feather),
    dark: flat('#3c4350'),
    green: flat('#4b8f74'),
    headGrey: flat('#66748a'),
    pink: flat('#e2796b'),
    black: flat('#2b2a2e'),
    white: flat('#f3efe8'),
    orange: flat('#f08a35'),
  };
}

let parts: ReturnType<typeof createParts> | null = null;

export interface PigeonPose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  pecks: number;
}

const LANDING_TIME = 1.3;
const LANDING_HEIGHT = 3.2;

export class PigeonModel {
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly wings: THREE.Group[] = [];
  private stride = 0;
  private walking = 0;
  private peckTime = 0;
  private lastPecks: number | null = null;
  private landing = LANDING_TIME;

  constructor() {
    const p = (parts ??= createParts());
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    this.root.add(this.tilt);
    this.tilt.position.y = 0.19;
    add(this.tilt, p.body, p.grey).rotation.x = 0.14;
    add(this.tilt, p.tail, p.grey, 0, -0.025, 0.2).rotation.x = 0.2;
    add(this.tilt, p.tailTip, p.dark, 0, -0.045, 0.275).rotation.x = 0.2;

    this.headGroup.position.set(0, 0.06, -0.1);
    this.tilt.add(this.headGroup);
    add(this.headGroup, p.neck, p.green, 0, 0.03, -0.012).rotation.x = -0.28;
    add(this.headGroup, p.head, p.headGrey, 0, 0.112, -0.042);
    add(this.headGroup, p.beak, p.black, 0, 0.1, -0.112);
    add(this.headGroup, p.cere, p.white, 0, 0.111, -0.093);
    for (const side of [-1, 1]) {
      add(this.headGroup, p.eye, p.orange, side * 0.045, 0.12, -0.06);

      const leg = new THREE.Group();
      leg.position.set(side * 0.042, 0.1, 0.01);
      add(leg, p.leg, p.pink);
      add(leg, p.foot, p.pink);
      this.legs.push(leg);
      this.root.add(leg);

      const wing = new THREE.Group();
      wing.position.set(side * 0.092, 0.03, 0);
      add(wing, p.wing, p.lightGrey);
      add(wing, p.wingBar, p.dark);
      this.wings.push(wing);
      this.tilt.add(wing);
    }
  }

  get height(): number {
    return this.root.position.y;
  }

  /** Laat de duif opnieuw uit de lucht komen, bijvoorbeeld in een andere tuin. */
  land(): void {
    this.landing = LANDING_TIME;
  }

  update(pose: PigeonPose, dt: number): void {
    this.landing = Math.max(0, this.landing - dt);
    const air = (this.landing / LANDING_TIME) ** 1.6;
    this.root.position.set(pose.x, air * LANDING_HEIGHT, pose.z);
    this.root.rotation.y = pose.yaw;

    if (this.lastPecks !== null && pose.pecks > this.lastPecks) this.peckTime = PECK_TIME;
    this.lastPecks = pose.pecks;
    this.peckTime = Math.max(0, this.peckTime - dt);
    const peck = Math.sin((this.peckTime / PECK_TIME) * Math.PI);

    const pace = Math.min(1, pose.speed / WALK_SPEED);
    this.walking += (pace - this.walking) * Math.min(1, dt * 12);
    this.stride += pose.speed * dt * 11;
    const swing = Math.sin(this.stride) * this.walking;
    this.legs[0]!.rotation.x = air > 0 ? 0.9 : swing * 0.65;
    this.legs[1]!.rotation.x = air > 0 ? 0.9 : -swing * 0.65;

    this.tilt.position.y = 0.19 + Math.abs(Math.cos(this.stride)) * 0.008 * this.walking;
    this.tilt.rotation.x = -peck * 0.75 + air * 0.35;
    // Een duif houdt zijn kop stil en trekt hem daarna met een schokje bij.
    const bob = Math.sin(this.stride * 2) * this.walking;
    this.headGroup.position.z = -0.1 - bob * 0.018;
    this.headGroup.rotation.x = -peck * 1.15 - air * 0.2;

    const flap = air > 0 ? 1.25 + Math.sin(this.landing * 42) * 0.75 : 0;
    this.wings[0]!.rotation.z = -flap;
    this.wings[1]!.rotation.z = flap;
  }
}
