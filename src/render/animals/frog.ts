import * as THREE from 'three';
import { loft, merge, painted } from '../shapes';
import { frogSkin } from '../textures';
import { AnimalModel, hopPhase, type Motion } from './animal';

const GREEN = '#61783b';
const LIGHT = '#7c8f4b';
const BELLY = '#c6c09a';
const DARK = '#4b5f30';
const HIP = { x: 0.055, y: 0.055, z: 0.085 };
const SHOULDER = { x: 0.066, y: 0.062, z: -0.055 };

function toes(y: number, z: number, length: number): THREE.BufferGeometry[] {
  return [-0.5, 0, 0.5].map((angle) =>
    painted(new THREE.ConeGeometry(0.0085, length, 4).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, 0, -length / 2).rotateY(angle).translate(0, y, z), LIGHT),
  );
}

/** Een ledemaat tussen twee punten. */
function limb(from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number, color: string): THREE.BufferGeometry {
  const length = from.distanceTo(to);
  const geometry = new THREE.CylinderGeometry(thin, thick, length, 6).translate(0, length / 2, 0);
  const direction = to.clone().sub(from).normalize();
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction));
  return painted(geometry.translate(from.x, from.y, from.z), color);
}

function hindLeg(side: number): THREE.BufferGeometry {
  const hip = new THREE.Vector3(0, 0, 0.01);
  const knee = new THREE.Vector3(side * 0.06, 0.018, -0.075);
  const heel = new THREE.Vector3(side * 0.045, -0.038, 0.035);
  const parts = [limb(hip, knee, 0.033, 0.02, GREEN), limb(knee, heel, 0.02, 0.012, DARK)];
  const foot = [painted(new THREE.BoxGeometry(0.018, 0.008, 0.075).translate(0, -0.05, 0), LIGHT), ...toes(-0.05, -0.03, 0.05)];
  for (const part of foot) parts.push(part.rotateY(-side * 0.35).translate(side * 0.05, 0, 0));
  return merge(...parts);
}

function frontLeg(side: number): THREE.BufferGeometry {
  const elbow = new THREE.Vector3(side * 0.034, -0.022, 0.008);
  const hand = new THREE.Vector3(side * 0.026, -0.056, -0.018);
  const parts = [limb(new THREE.Vector3(), elbow, 0.018, 0.013, GREEN), limb(elbow, hand, 0.013, 0.009, DARK)];
  for (const part of toes(-0.057, 0, 0.034)) parts.push(part.rotateY(side * 0.35).translate(hand.x, 0, hand.z));
  return merge(...parts);
}

function createParts() {
  const body = [
    loft(
      [
        { z: 0.135, y: 0.045, w: 0.02, h: 0.014, color: DARK },
        { z: 0.105, y: 0.054, w: 0.055, h: 0.034, color: GREEN, under: BELLY },
        { z: 0.045, y: 0.07, w: 0.083, h: 0.052, color: LIGHT, under: BELLY },
        { z: -0.02, y: 0.086, w: 0.088, h: 0.058, color: GREEN, under: BELLY },
        { z: -0.075, y: 0.096, w: 0.08, h: 0.05, color: GREEN, under: BELLY },
        { z: -0.115, y: 0.093, w: 0.062, h: 0.036, color: LIGHT, under: BELLY },
        { z: -0.14, y: 0.088, w: 0.032, h: 0.018, color: LIGHT, under: BELLY },
        { z: -0.148, y: 0.087, w: 0.01, h: 0.006, color: LIGHT },
      ],
      12, 2, 2,
    ),
  ];
  for (const side of [-1, 1]) {
    body.push(
      painted(new THREE.IcosahedronGeometry(0.027, 1).translate(side * 0.049, 0.135, -0.068), GREEN),
      painted(new THREE.IcosahedronGeometry(0.0195, 1).translate(side * 0.06, 0.14, -0.077), '#b99a3a'),
      painted(new THREE.IcosahedronGeometry(0.0115, 1).scale(0.8, 0.7, 1).translate(side * 0.071, 0.142, -0.084), '#131311'),
      painted(new THREE.OctahedronGeometry(0.0035, 0).translate(side * 0.013, 0.103, -0.137), DARK),
    );
  }
  return {
    body: merge(...body),
    hind: [hindLeg(-1), hindLeg(1)] as const,
    front: [frontLeg(-1), frontLeg(1)] as const,
    // Eén meter lang; de animatie maakt hem korter.
    tongue: merge(
      painted(new THREE.CylinderGeometry(0.009, 0.012, 1, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.5), '#c4606a'),
      painted(new THREE.IcosahedronGeometry(0.022, 1).scale(1, 0.8, 3).translate(0, 0, -1), '#d0707a'),
    ),
    skin: new THREE.MeshLambertMaterial({ map: frogSkin(), vertexColors: true, flatShading: true }),
  };
}

let parts: ReturnType<typeof createParts> | null = null;

export class FrogModel extends AnimalModel {
  private readonly body = new THREE.Group();
  private readonly hind: THREE.Group[] = [];
  private readonly front: THREE.Group[] = [];
  private readonly tongue: THREE.Group;

  constructor() {
    super(0.46, 0.5);
    const p = (parts ??= createParts());
    // Flink groter dan echt: een kikker mag niet veel moeilijker te raken zijn dan een kip.
    this.body.scale.setScalar(1.45);
    this.root.add(this.body);
    this.part(this.body, p.body, p.skin);
    this.tongue = this.joint(this.body, 0, 0.082, -0.135, p.tongue, p.skin);
    this.tongue.visible = false;
    [-1, 1].forEach((side, i) => {
      this.hind.push(this.joint(this.body, side * HIP.x, HIP.y, HIP.z, p.hind[i]!, p.skin));
      this.front.push(this.joint(this.body, side * SHOULDER.x, SHOULDER.y, SHOULDER.z, p.front[i]!, p.skin));
    });
  }

  protected mouth() {
    return { parent: this.body, at: [0, 0.082, -0.14] as const };
  }

  protected animate({ air, jump, peck, attack, walking, distance }: Readonly<Motion>): void {
    // Een aanval: de tong schiet naar voren.
    this.tongue.visible = attack > 0.02;
    this.tongue.scale.z = Math.max(0.01, attack * 0.32);
    // Sprongen met gestrekte achterpoten.
    const hop = hopPhase(distance, 1.5);
    const lift = Math.sin(hop * Math.PI) * walking;
    const lean = Math.cos(hop * Math.PI) * walking;
    const stretch = Math.max(air, jump);
    // Schuin staan duwt de poten omlaag, dus dan gaat het lijf iets omhoog.
    this.body.position.y = lift * 0.15 + Math.abs(lean) * 0.045 - peck * 0.012;
    this.body.rotation.x = lean * 0.35 - peck * 0.3 + stretch * 0.3;
    for (const leg of this.hind) leg.rotation.x = lift * 1.25 - lean * 0.3 + stretch * 1.1 + peck * 0.25;
    for (const leg of this.front) leg.rotation.x = lift * 0.7 - lean * 0.3 + stretch * 0.5 + peck * 0.25;
  }
}
