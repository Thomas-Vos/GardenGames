import * as THREE from 'three';
import { PECK_TIME, WALK_SPEED, wrapAngle } from '../sim/pigeon';
import { loft, merge, painted, type Ring } from './shapes';
import { contactShadow, feathers } from './textures';

const BACK = '#98a3b1';
const BELLY = '#7f8997';
const WING = '#a9b3bf';
const DARK = '#363b45';
const HEAD = '#56616f';
const GREEN = '#3f7463';
const PURPLE = '#6b5578';
const LEG = '#b0574c';

/** Van staartpunt naar borst. */
const BODY: Ring[] = [
  { y: -0.062, z: 0.315, w: 0.047, h: 0.006, color: DARK },
  { y: -0.054, z: 0.275, w: 0.045, h: 0.009, color: DARK },
  { y: -0.052, z: 0.268, w: 0.045, h: 0.01, color: BACK, under: BELLY },
  { y: -0.034, z: 0.2, w: 0.042, h: 0.02, color: BACK, under: BELLY },
  { y: -0.018, z: 0.14, w: 0.058, h: 0.048, color: '#b4bcc6', under: BELLY },
  { y: -0.006, z: 0.07, w: 0.084, h: 0.08, color: BACK, under: BELLY },
  { y: 0, z: 0, w: 0.1, h: 0.1, color: BACK, under: BELLY },
  { y: 0.012, z: -0.065, w: 0.098, h: 0.102, color: BACK, under: '#77808f' },
  { y: 0.03, z: -0.118, w: 0.078, h: 0.084, color: HEAD, under: PURPLE },
  { y: 0.044, z: -0.15, w: 0.046, h: 0.052, color: HEAD, under: PURPLE },
  { y: 0.05, z: -0.166, w: 0.012, h: 0.014, color: PURPLE },
];

/** Van de schouders via de nek naar de snavelpunt. */
const NECK_AND_HEAD: Ring[] = [
  { y: -0.05, z: 0.03, w: 0.074, h: 0.066, color: BACK, under: PURPLE },
  { y: -0.004, z: 0.012, w: 0.064, h: 0.06, color: GREEN, under: PURPLE },
  { y: 0.04, z: 0, w: 0.049, h: 0.049, color: GREEN, under: GREEN },
  { y: 0.08, z: -0.01, w: 0.038, h: 0.039, color: HEAD, under: GREEN },
  { y: 0.11, z: -0.024, w: 0.038, h: 0.039, color: HEAD },
  { y: 0.123, z: -0.048, w: 0.037, h: 0.035, color: HEAD },
  { y: 0.12, z: -0.074, w: 0.027, h: 0.027, color: HEAD },
  { y: 0.112, z: -0.09, w: 0.014, h: 0.014, color: HEAD },
  { y: 0.11, z: -0.093, w: 0.011, h: 0.01, color: '#2c2b2e' },
  { y: 0.099, z: -0.122, w: 0.003, h: 0.003, color: '#2c2b2e' },
];

/** Gevouwen vleugel: de punt ligt boven de staart, met twee donkere strepen. */
const wingRings = (side: number): Ring[] =>
  (
    [
      [0.255, -0.026, 0.004, 0.006, DARK],
      [0.2, -0.018, 0.011, 0.02, DARK],
      [0.158, -0.01, 0.015, 0.034, DARK],
      [0.152, -0.009, 0.015, 0.036, WING],
      [0.118, -0.006, 0.018, 0.046, WING],
      [0.114, -0.006, 0.018, 0.047, DARK],
      [0.092, -0.004, 0.019, 0.053, DARK],
      [0.088, -0.004, 0.019, 0.054, WING],
      [0.06, -0.002, 0.021, 0.061, WING],
      [0.056, -0.002, 0.021, 0.062, DARK],
      [0.036, 0, 0.022, 0.066, DARK],
      [0.032, 0, 0.022, 0.066, WING],
      [-0.03, 0.002, 0.022, 0.062, WING],
      [-0.075, 0.004, 0.016, 0.042, BACK],
      [-0.1, 0.004, 0.005, 0.014, BACK],
    ] as const
  ).map(([z, y, w, h, color]) => ({
    // Naar achteren toe steeds dichter tegen de staart aan.
    x: -side * (z > 0 ? 0.058 * (z / 0.255) ** 1.2 : 0.012 * (z / 0.1) ** 2),
    y,
    z,
    w,
    h,
    color,
  }));

function createLeg(): THREE.BufferGeometry {
  const thigh = new THREE.ConeGeometry(0.03, 0.065, 6).rotateX(Math.PI).translate(0, -0.012, 0);
  const shin = new THREE.CylinderGeometry(0.0065, 0.0075, 0.075, 5).translate(0, -0.058, 0);
  const toe = (angle: number, length: number) =>
    new THREE.ConeGeometry(0.0075, length, 4)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -length / 2)
      .rotateY(angle)
      .translate(0, -0.0915, 0);
  return merge(
    painted(thigh, BELLY),
    painted(shin, LEG),
    ...[toe(0, 0.055), toe(0.6, 0.048), toe(-0.6, 0.048), toe(Math.PI, 0.028)].map((part) => painted(part, LEG)),
  );
}

function createHead(): THREE.BufferGeometry {
  const details = [painted(new THREE.BoxGeometry(0.016, 0.009, 0.014).translate(0, 0.123, -0.094), '#d8d4cb')];
  for (const side of [-1, 1]) {
    details.push(
      painted(new THREE.OctahedronGeometry(0.0085, 1).translate(side * 0.0315, 0.127, -0.058), '#c8702c'),
      painted(new THREE.OctahedronGeometry(0.0048, 1).translate(side * 0.0375, 0.1275, -0.0595), '#141315'),
    );
  }
  return merge(loft(NECK_AND_HEAD, 10, 2, 2), ...details);
}

/** Alle duiven delen vormen en materialen en zien er precies hetzelfde uit. */
function createParts() {
  return {
    body: loft(BODY, 12, 2, 3),
    head: createHead(),
    wings: [loft(wingRings(-1), 6, 1, 3), loft(wingRings(1), 6, 1, 3)] as const,
    leg: createLeg(),
    skin: new THREE.MeshLambertMaterial({ map: feathers(), vertexColors: true, flatShading: true }),
    shadow: new THREE.PlaneGeometry(0.34, 0.5).rotateX(-Math.PI / 2),
    shadowMaterial: new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.45, depthWrite: false }),
  };
}
let parts: ReturnType<typeof createParts> | null = null;

export interface PigeonPose {
  x: number;
  z: number;
  y: number;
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
  private readonly shadow: THREE.Mesh;
  private stride = 0;
  private walking = 0;
  private peckTime = 0;
  private lastPecks: number | null = null;
  private landing = LANDING_TIME;
  private hop = 0;
  private lastYaw: number | null = null;
  private flapTime = 0;

  constructor() {
    const p = (parts ??= createParts());
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(geometry, p.skin);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    };

    this.root.add(this.tilt);
    add(this.tilt, p.body);
    this.headGroup.position.set(0, 0.06, -0.1);
    this.tilt.add(this.headGroup);
    add(this.headGroup, p.head);

    this.shadow = new THREE.Mesh(p.shadow, p.shadowMaterial);
    this.root.add(this.shadow);

    [-1, 1].forEach((side, i) => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.042, 0.1, 0.01);
      add(leg, p.leg);
      this.legs.push(leg);
      this.root.add(leg);

      const wing = new THREE.Group();
      wing.position.set(side * 0.088, 0.03, 0);
      add(wing, p.wings[i]!);
      this.wings.push(wing);
      this.tilt.add(wing);
    });
  }
  get height(): number {
    return this.root.position.y;
  }

  /** Laat de duif opnieuw uit de lucht komen, bijvoorbeeld in een andere tuin. */
  land(): void {
    this.landing = LANDING_TIME;
  }

  /** `floor` is de hoogte van wat er onder de duif zit. */
  update(pose: PigeonPose, floor: number, dt: number): void {
    this.landing = Math.max(0, this.landing - dt);
    const air = (this.landing / LANDING_TIME) ** 1.6;
    this.root.position.set(pose.x, pose.y + air * LANDING_HEIGHT, pose.z);
    this.root.rotation.y = pose.yaw;
    // De schaduw blijft op de grond en wordt kleiner als de duif hoog zit.
    const above = this.root.position.y - floor;
    this.shadow.position.y = 0.006 - above;
    this.shadow.scale.setScalar(Math.max(0.01, 1 - above / LANDING_HEIGHT));

    this.hop += (Number(pose.y - floor > 0.03) - this.hop) * Math.min(1, dt * 18);
    this.flapTime += dt;

    if (this.lastPecks !== null && pose.pecks > this.lastPecks) this.peckTime = PECK_TIME;
    this.lastPecks = pose.pecks;
    this.peckTime = Math.max(0, this.peckTime - dt);
    const peck = Math.sin((this.peckTime / PECK_TIME) * Math.PI);

    // Op de plek draaien gaat met kleine pasjes.
    const turned = this.lastYaw === null || dt === 0 ? 0 : Math.abs(wrapAngle(pose.yaw - this.lastYaw)) / dt;
    this.lastYaw = pose.yaw;
    const pace = Math.min(1, Math.max(Math.abs(pose.speed) / WALK_SPEED, Math.min(0.5, turned / 5)));
    this.walking += (pace - this.walking) * Math.min(1, dt * 12);
    this.stride += (pose.speed + (Math.abs(pose.speed) < 0.2 ? Math.min(1, turned * 0.25) : 0)) * dt * 11;
    const swing = Math.sin(this.stride) * this.walking;
    const tuck = air > 0 ? 1 : this.hop;
    this.legs[0]!.rotation.x = 0.9 * tuck + swing * 0.65 * (1 - tuck);
    this.legs[1]!.rotation.x = 0.9 * tuck - swing * 0.65 * (1 - tuck);

    this.tilt.position.y = 0.19 + Math.abs(Math.cos(this.stride)) * 0.008 * this.walking;
    this.tilt.rotation.x = -peck * 0.75 + air * 0.35 + this.hop * 0.18;
    // Een duif houdt zijn kop stil en trekt hem daarna met een schokje bij.
    const bob = Math.sin(this.stride * 2) * this.walking;
    this.headGroup.position.z = -0.1 - bob * 0.018;
    this.headGroup.rotation.x = -peck * 1.15 - air * 0.2;

    const flap = tuck * (1.25 + Math.sin(this.flapTime * 42) * 0.75);
    this.wings[0]!.rotation.z = -flap;
    this.wings[1]!.rotation.z = flap;
  }
}
