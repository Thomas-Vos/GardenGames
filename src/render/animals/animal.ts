import * as THREE from 'three';
import { PECK_TIME, WALK_SPEED } from '../../sim/pigeon';
import { contactShadow } from '../textures';

export interface AnimalPose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  pecks: number;
}

/** Wat een dier op dit moment doet. Elk dier vertaalt dit naar zijn eigen beweging. */
export interface Motion {
  /** 1 is hoog in de lucht, 0 is geland. */
  air: number;
  /** Seconden tot de landing. */
  landing: number;
  /** 0 is kop omhoog, 1 is kop op de grond. */
  peck: number;
  /** 0 is stilstaan, 1 is lopen. */
  walking: number;
  /** Afgelegde meters. */
  distance: number;
}

const LANDING_TIME = 1.3;
const LANDING_HEIGHT = 3.2;

let shadowParts: { plane: THREE.PlaneGeometry; material: THREE.MeshBasicMaterial } | null = null;

function shadow() {
  return (shadowParts ??= {
    plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    material: new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.45, depthWrite: false }),
  });
}

/** Alles wat voor elk dier hetzelfde is: plek, landen, eten, looptempo en schaduw. */
export abstract class AnimalModel {
  readonly root = new THREE.Group();
  private readonly shadow: THREE.Mesh;
  private readonly motion: Motion = { air: 0, landing: LANDING_TIME, peck: 0, walking: 0, distance: 0 };
  private peckTime = 0;
  private lastPecks: number | null = null;

  constructor(private readonly shadowWidth: number, private readonly shadowLength: number) {
    const { plane, material } = shadow();
    this.shadow = new THREE.Mesh(plane, material);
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
    this.motion.landing = LANDING_TIME;
  }

  update(pose: AnimalPose, dt: number): void {
    const { motion } = this;
    motion.landing = Math.max(0, motion.landing - dt);
    motion.air = (motion.landing / LANDING_TIME) ** 1.6;
    this.root.position.set(pose.x, motion.air * LANDING_HEIGHT, pose.z);
    this.root.rotation.y = pose.yaw;
    // De schaduw blijft op de grond en wordt kleiner als het dier hoog zit.
    this.shadow.position.y = 0.006 - this.root.position.y;
    const size = Math.max(0.01, 1 - motion.air);
    this.shadow.scale.set(this.shadowWidth * size, 1, this.shadowLength * size);

    if (this.lastPecks !== null && pose.pecks > this.lastPecks) this.peckTime = PECK_TIME;
    this.lastPecks = pose.pecks;
    this.peckTime = Math.max(0, this.peckTime - dt);
    motion.peck = Math.sin((this.peckTime / PECK_TIME) * Math.PI);

    const pace = Math.min(1, pose.speed / WALK_SPEED);
    motion.walking += (pace - motion.walking) * Math.min(1, dt * 12);
    motion.distance += pose.speed * dt;
    this.animate(motion);
  }
}
