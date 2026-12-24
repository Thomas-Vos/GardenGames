import * as THREE from 'three';
import { loft, lumpy, merge, painted, type Ring } from '../shapes';
import { fur } from '../textures';
import { AnimalModel, hopPhase, type Motion } from './animal';

interface Coat {
  /** Achterlijf, schouders en kop. */
  rump: string;
  shoulders: string;
  head: string;
  belly: string;
  muzzle: string;
  ear: string;
  feet: string;
  eye: string;
  lop?: boolean;
}

const COATS = {
  brown: { rump: '#8a7156', shoulders: '#8f775c', head: '#8c745a', belly: '#c9bda9', muzzle: '#b8a68c', ear: '#80684e', feet: '#a08a6e', eye: '#17120f' },
  white: { rump: '#dcd8d0', shoulders: '#e0dcd4', head: '#e0dcd4', belly: '#e6e3dc', muzzle: '#e6e3dc', ear: '#d6d1c8', feet: '#dedad2', eye: '#7a2f33' },
  dutch: { rump: '#35322f', shoulders: '#dedad2', head: '#35322f', belly: '#dedad2', muzzle: '#dedad2', ear: '#302d2b', feet: '#dedad2', eye: '#120f0e' },
  lop: { rump: '#8c8a88', shoulders: '#949290', head: '#8e8c8a', belly: '#c4c1bc', muzzle: '#b2afaa', ear: '#787674', feet: '#a5a29e', eye: '#141212', lop: true },
} satisfies Record<string, Coat>;

export type RabbitCoat = keyof typeof COATS;

const INNER_EAR = '#c79c92';
const HIP = { x: 0.078, y: 0.1, z: 0.11 };
const SHOULDER = { x: 0.042, y: 0.12, z: -0.1 };
/** Zoveel van het opzij kijken doet een konijn met zijn lijf. */
const TWIST = 0.15;
const NECK = { y: 0.18, z: -0.125 };
/** Hier zit een oor aan de kop vast: aan de binnenkant bij een hangoor. */
const EAR = { x: 0.024, y: 0.06, z: 0.008 };
const LOP_EAR = { x: 0.04, y: 0.076, z: 0 };

function bodyShape(coat: Coat): THREE.BufferGeometry {
  const { rump, shoulders, belly } = coat;
  const rings: Ring[] = [
    { z: 0.205, y: 0.125, w: 0.02, h: 0.02, color: rump },
    { z: 0.185, y: 0.13, w: 0.068, h: 0.07, color: rump, under: belly },
    { z: 0.13, y: 0.145, w: 0.102, h: 0.112, color: rump, under: belly },
    { z: 0.05, y: 0.152, w: 0.106, h: 0.118, color: rump, under: belly },
    { z: 0, y: 0.148, w: 0.1, h: 0.108, color: rump, under: belly },
    { z: -0.01, y: 0.147, w: 0.098, h: 0.105, color: shoulders, under: belly },
    { z: -0.07, y: 0.142, w: 0.084, h: 0.09, color: shoulders, under: belly },
    { z: -0.125, y: 0.15, w: 0.064, h: 0.072, color: shoulders, under: belly },
    { z: -0.165, y: 0.162, w: 0.03, h: 0.036, color: shoulders, under: belly },
  ];
  return merge(loft(rings, 12, 3, 4), painted(lumpy(0.036, 1, 0.08).translate(0, 0.155, 0.215), belly));
}

/** Een oor, met het draaipunt op nul. */
function earShape(coat: Coat, side: number): THREE.BufferGeometry {
  const { x, y, z } = coat.lop ? LOP_EAR : EAR;
  const rings: Ring[] = coat.lop
    ? [
        { x: side * 0.03, y: 0.078, z: 0, w: 0.012, h: 0.014, color: INNER_EAR, under: coat.ear },
        { x: side * 0.056, y: 0.07, z: 0, w: 0.013, h: 0.022, color: coat.ear },
        { x: side * 0.07, y: 0.03, z: -0.004, w: 0.009, h: 0.03, color: coat.ear },
        { x: side * 0.074, y: -0.02, z: -0.008, w: 0.009, h: 0.033, color: coat.ear },
        { x: side * 0.072, y: -0.06, z: -0.01, w: 0.007, h: 0.022, color: coat.ear },
        { x: side * 0.07, y: -0.078, z: -0.01, w: 0.003, h: 0.006, color: coat.ear },
      ]
    : [
        { x: side * 0.024, y: 0.06, z: 0.008, w: 0.013, h: 0.01, color: coat.ear, under: INNER_EAR },
        { x: side * 0.029, y: 0.1, z: 0.018, w: 0.023, h: 0.01, color: coat.ear, under: INNER_EAR },
        { x: side * 0.035, y: 0.15, z: 0.032, w: 0.025, h: 0.008, color: coat.ear, under: INNER_EAR },
        { x: side * 0.039, y: 0.19, z: 0.046, w: 0.018, h: 0.006, color: coat.ear, under: INNER_EAR },
        { x: side * 0.041, y: 0.215, z: 0.055, w: 0.004, h: 0.003, color: coat.ear },
      ];
  return loft(rings, 6, 1, 2).translate(-side * x, -y, -z);
}

function headShape(coat: Coat): THREE.BufferGeometry {
  const { head, muzzle } = coat;
  const rings: Ring[] = [
    { z: 0.05, y: 0, w: 0.036, h: 0.04, color: head, under: muzzle },
    { z: 0.012, y: 0.024, w: 0.054, h: 0.057, color: head, under: muzzle },
    { z: -0.034, y: 0.026, w: 0.053, h: 0.055, color: head, under: muzzle },
    { z: -0.076, y: 0.012, w: 0.039, h: 0.041, color: head, under: muzzle },
    { z: -0.102, y: 0.003, w: 0.025, h: 0.026, color: muzzle },
    { z: -0.112, y: 0.002, w: 0.009, h: 0.01, color: muzzle },
  ];
  const parts = [
    loft(rings, 10, 2, 2),
    painted(new THREE.OctahedronGeometry(0.009, 0).scale(1.2, 0.8, 0.7).translate(0, 0.013, -0.111), '#a8736c'),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      painted(new THREE.OctahedronGeometry(0.0125, 1).translate(side * 0.046, 0.038, -0.042), coat.eye),
      painted(new THREE.OctahedronGeometry(0.0035, 0).translate(side * 0.056, 0.043, -0.047), '#f2efe8'),
    );
  }
  return merge(...parts);
}

function createParts(coat: Coat) {
  const thigh = new THREE.IcosahedronGeometry(0.07, 1).scale(0.5, 0.95, 1.05).translate(0, 0, -0.01);
  const foot = new THREE.IcosahedronGeometry(0.02, 1).scale(1.1, 0.8, 3.6).translate(0.004, -0.082, -0.04);
  const arm = new THREE.CylinderGeometry(0.02, 0.014, 0.1, 6).translate(0, -0.058, 0);
  const paw = new THREE.IcosahedronGeometry(0.017, 1).scale(1, 0.7, 1.6).translate(0, -0.106, -0.012);
  return {
    body: bodyShape(coat),
    head: headShape(coat),
    ears: [earShape(coat, -1), earShape(coat, 1)] as const,
    hind: merge(painted(thigh, coat.rump), painted(foot, coat.feet)),
    front: merge(painted(arm, coat.shoulders), painted(paw, coat.feet)),
  };
}

const cache = new Map<RabbitCoat, ReturnType<typeof createParts>>();
let skin: THREE.MeshStandardMaterial | null = null;

export class RabbitModel extends AnimalModel {
  private readonly body = new THREE.Group();
  /** De poten: die blijven staan als het lijf een beetje meedraait. */
  private readonly stand = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly ears: THREE.Group[];
  /** Hangoren zwaaien naar buiten, rechtopstaande oren wiebelen. */
  private readonly lop: boolean;
  private readonly hind: THREE.Group[] = [];
  private readonly front: THREE.Group[] = [];

  constructor(coatName: RabbitCoat) {
    super(0.4, 0.62);
    let parts = cache.get(coatName);
    if (!parts) cache.set(coatName, (parts = createParts(COATS[coatName])));
    const material = (skin ??= new THREE.MeshStandardMaterial({ map: fur(), vertexColors: true, flatShading: true }));

    this.root.add(this.body);
    this.part(this.body, parts.body, material);
    this.head = this.joint(this.body, 0, NECK.y, NECK.z, parts.head, material);
    this.lop = coatName === 'lop';
    const { x, y, z } = this.lop ? LOP_EAR : EAR;
    this.ears = parts.ears.map((ear, i) => this.joint(this.head, (i ? x : -x), y, z, ear, material));
    this.body.add(this.stand);
    for (const side of [-1, 1]) {
      this.hind.push(this.joint(this.stand, side * HIP.x, HIP.y, HIP.z, parts.hind, material));
      this.front.push(this.joint(this.stand, side * SHOULDER.x, SHOULDER.y, SHOULDER.z, parts.front, material));
    }
  }

  protected mouth() {
    return { parent: this.head, at: [0, -0.008, -0.104] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, time, peck, look, walking, distance, bath, shake, dance, beat, trick, trickTime } = motion;
    // Een konijn huppelt: afzetten, zweven en op de voorpoten landen.
    const hop = hopPhase(distance, 1.9);
    const lift = Math.sin(hop * Math.PI) * walking;
    const lean = Math.cos(hop * Math.PI) * walking;
    const crouch = peck * 0.02;
    const stretch = Math.max(air, jump);
    // Graven in het zand: neus omlaag, billen omhoog en om de beurt krabben met de voorpoten.
    const dip = bath * 0.12 + shake * 0.16;
    const scratch = Math.sin(time * 24) * shake;
    // Schuin staan duwt de poten omlaag, dus dan gaat het lijf iets omhoog.
    this.body.position.y = lift * 0.075 + Math.abs(lean) * 0.02 - crouch - dip * 0.06;
    this.body.rotation.x = lean * 0.2 - peck * 0.1 + stretch * 0.2 - dip;
    this.body.rotation.z = scratch * 0.05;
    this.head.rotation.x = -lean * 0.12 - peck * 0.75 - bath * 0.1 - shake * 0.4 + scratch * 0.04;
    this.head.position.y = NECK.y - peck * 0.045;
    this.lookAside(look, TWIST, this.head, this.body, this.stand);
    this.hind.forEach((leg) => (leg.rotation.x = lift * 0.95 - lean * 0.2 + stretch * 0.8 + peck * 0.1 + dip));
    this.front.forEach((leg, i) => (leg.rotation.x = -lift * 0.7 - lean * 0.2 + (i ? 0.12 : 0) * lift - stretch * 0.6 + peck * 0.1 + dip + shake * 0.3 + (i ? scratch : -scratch) * 0.75));
    this.sway(motion, 0.045, 0.8, this.head, this.body, this.stand);
    const step = Math.sin(beat * Math.PI) * dance;
    this.front[0]!.rotation.x += Math.max(0, step);
    this.front[1]!.rotation.x += Math.max(0, -step);
    // Alleen naar buiten, want naar binnen gaan de oren door elkaar of door de kop.
    this.ears.forEach((ear, i) => {
      const side = i ? 1 : -1;
      const swing = trick * (0.5 + Math.sin(trickTime * 15 + i * Math.PI) * 0.5) + dance * (0.25 - Math.cos(beat * Math.PI * 2) * 0.25);
      ear.rotation.z = side * swing * (this.lop ? 1.1 : -0.55);
      ear.rotation.x = this.lop ? 0 : Math.sin(trickTime * 15 + i * Math.PI) * trick * 0.2;
    });
  }
}
