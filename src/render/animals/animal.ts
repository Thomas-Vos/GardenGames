import * as THREE from 'three';
import { PECK_TIME, RUN_SPEED, WALK_SPEED, wrapAngle } from '../../sim/pigeon';
import { contactShadow } from '../textures';

export interface AnimalPose {
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Negatief als het dier achteruit loopt. */
  speed: number;
  pecks: number;
}

/** Wat een dier op dit moment doet. Elk dier vertaalt dit naar zijn eigen beweging. */
export interface Motion {
  /** Bij binnenkomst: 1 is hoog in de lucht, 0 is geland. */
  air: number;
  /** 1 tijdens een sprong, 0 met de poten op de grond. */
  jump: number;
  /** 1 zolang het dier om wat voor reden dan ook in de lucht is. */
  flying: number;
  /** Loopt altijd door, voor bewegingen zoals klapperende vleugels. */
  time: number;
  /** 0 is kop omhoog, 1 is kop op de grond. */
  peck: number;
  /** Hoe groot de passen zijn: 0 is stilstaan of springen, 1 is lopen, en bij rennen iets meer dan 1. */
  walking: number;
  /** Afgelegde meters, bij rennen minder omdat de passen dan groter zijn. Loopt terug bij achteruit lopen en kan dus onder nul komen. */
  distance: number;
}

/** Hoeveel de grond stijgt per meter naar rechts (x) en naar voren op de map (z). */
export interface Slope {
  x: number;
  z: number;
}

const FLAT: Slope = { x: 0, z: 0 };

/** Zoveel groter zijn de passen van een dier dat op volle snelheid rent. */
const RUN_STRIDE = 1.25;

/** 0 bij lopen of stilstaan, 1 op volle rensnelheid. */
export const runShare = (speed: number) => THREE.MathUtils.clamp((Math.abs(speed) - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1);

/** Hoe groot de passen zijn vergeleken met lopen. */
export const strideScale = (speed: number) => 1 + (RUN_STRIDE - 1) * runShare(speed);

const LANDING_TIME = 1.3;
const LANDING_HEIGHT = 3.2;

let shadowParts: { plane: THREE.PlaneGeometry; material: THREE.MeshBasicMaterial } | null = null;

function shadow() {
  return (shadowParts ??= {
    plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    material: new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.45, depthWrite: false }),
  });
}

/** Hoe ver een dier in zijn huppel is, van 0 tot 1. Klopt ook bij achteruit lopen. */
export const hopPhase = (distance: number, hopsPerMetre: number) => THREE.MathUtils.euclideanModulo(distance * hopsPerMetre, 1);

/** Alles wat voor elk dier hetzelfde is: plek, landen, eten, looptempo en schaduw. */
export abstract class AnimalModel {
  readonly root = new THREE.Group();
  private readonly shadow: THREE.Mesh;
  private readonly motion: Motion = { air: 0, jump: 0, flying: 0, time: 0, peck: 0, walking: 0, distance: 0 };
  private landing = LANDING_TIME;
  private pace = 0;
  private lastYaw: number | null = null;
  private peckTime = 0;
  private lastPecks: number | null = null;

  constructor(private readonly shadowWidth: number, private readonly shadowLength: number) {
    const { plane, material } = shadow();
    this.shadow = new THREE.Mesh(plane, material);
    // Eerst draaien en dan pas kantelen, zodat het dier in zijn eigen looprichting meehelt.
    this.root.rotation.order = 'YXZ';
    this.root.add(this.shadow);
  }

  protected abstract animate(motion: Readonly<Motion>): void;

  protected part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }

  /** Een draaipunt met een vorm eraan, zoals een poot aan een heup. */
  protected joint(parent: THREE.Object3D, x: number, y: number, z: number, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    this.part(group, geometry, material);
    parent.add(group);
    return group;
  }

  get height(): number {
    return this.root.position.y;
  }

  /** Laat het dier opnieuw uit de lucht komen, bijvoorbeeld in een andere tuin. */
  land(): void {
    this.landing = LANDING_TIME;
  }

  /** Gaat verder waar het vorige dier was, als een speler in een ander dier verandert. */
  takeOver(previous: AnimalModel): void {
    this.landing = previous.landing;
    this.lastYaw = previous.lastYaw;
    this.lastPecks = previous.lastPecks;
    this.motion.distance = previous.motion.distance;
    this.root.rotation.copy(previous.root.rotation);
  }

  /** `floor` is de hoogte van wat er onder het dier zit, `slope` hoe scheef dat is. */
  update(pose: AnimalPose, floor: number, dt: number, slope = FLAT): void {
    const { motion } = this;
    this.landing = Math.max(0, this.landing - dt);
    motion.time += dt;
    motion.air = (this.landing / LANDING_TIME) ** 1.6;
    motion.jump += (Number(pose.y - floor > 0.03) - motion.jump) * Math.min(1, dt * 18);
    motion.flying = motion.air > 0 ? 1 : motion.jump;
    this.root.position.set(pose.x, pose.y + motion.air * LANDING_HEIGHT, pose.z);
    this.root.rotation.y = pose.yaw;
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    const follow = Math.min(1, dt * 14);
    this.root.rotation.x += (Math.atan(-slope.x * sin - slope.z * cos) - this.root.rotation.x) * follow;
    this.root.rotation.z += (Math.atan(slope.x * cos - slope.z * sin) - this.root.rotation.z) * follow;
    // De schaduw blijft op de grond en wordt kleiner als het dier hoog zit.
    const above = this.root.position.y - floor;
    this.shadow.position.y = 0.006 - above;
    const size = Math.max(0.01, 1 - above / LANDING_HEIGHT);
    this.shadow.scale.set(this.shadowWidth * size, 1, this.shadowLength * size);

    if (this.lastPecks !== null && pose.pecks > this.lastPecks) this.peckTime = PECK_TIME;
    this.lastPecks = pose.pecks;
    this.peckTime = Math.max(0, this.peckTime - dt);
    motion.peck = Math.sin((this.peckTime / PECK_TIME) * Math.PI);

    // Op de plek draaien gaat met kleine pasjes.
    const turned = this.lastYaw === null || dt === 0 ? 0 : Math.abs(wrapAngle(pose.yaw - this.lastYaw)) / dt;
    this.lastYaw = pose.yaw;
    const stride = strideScale(pose.speed);
    const pace = Math.max(Math.min(1, Math.abs(pose.speed) / WALK_SPEED) * stride, Math.min(0.5, turned / 5));
    this.pace += (pace - this.pace) * Math.min(1, dt * 12);
    motion.walking = this.pace * (1 - motion.flying);
    motion.distance += (pose.speed / stride + (Math.abs(pose.speed) < 0.2 ? Math.min(1, turned * 0.25) : 0)) * dt;
    this.animate(motion);
  }
}
