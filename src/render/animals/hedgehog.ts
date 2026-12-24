import * as THREE from 'three';
import { loft, merge, painted } from '../shapes';
import { fur, seededRandom } from '../textures';
import { AnimalModel, type Motion } from './animal';

const SKIN = '#6d5743';
const FACE = '#a48c6e';
const BELLY = '#9a8266';
const SPINE_ROOT = new THREE.Color('#3f3228');
const SPINE_TIP = new THREE.Color('#c9b591');
/** Een egel heeft bijna geen nek, dus zijn lijf doet veel van het opzij kijken. */
const TWIST = 0.4;
const NECK = { y: 0.078, z: -0.115 };

/** Stekels: smalle driehoekige punten over de rug, schuin naar achteren. */
function spines(): THREE.BufferGeometry {
  const random = seededRandom(83);
  const positions: number[] = [];
  const colors: number[] = [];
  const radius = new THREE.Vector3(0.115, 0.1, 0.165);
  const centre = new THREE.Vector3(0, 0.1, 0.025);
  const count = 560;
  for (let i = 0; i < count; i++) {
    // Gelijkmatig verdeeld over een bol; alleen de rug houdt stekels.
    const height = 1 - ((i + 0.5) / count) * 1.35;
    const around = i * 2.39996 + random() * 0.3;
    const ring = Math.sqrt(Math.max(0, 1 - height * height));
    const normal = new THREE.Vector3(Math.cos(around) * ring, height, Math.sin(around) * ring);
    if (normal.z < -0.86) continue;
    const root = normal.clone().multiply(radius).add(centre);
    // Vooraan staan ze rechter op, anders steken ze het lijf in.
    const back = (normal.z < 0 ? 0.3 : 0.55) + random() * 0.25;
    const direction = normal.clone().add(new THREE.Vector3((random() - 0.5) * 0.5, 0.05, back)).normalize();
    const tip = root.clone().addScaledVector(direction, 0.042 + random() * 0.018);
    const across = new THREE.Vector3().crossVectors(direction, normal).normalize();
    const over = new THREE.Vector3().crossVectors(across, direction);
    const corners = [0, 1, 2].map((c) => {
      const angle = (c * Math.PI * 2) / 3;
      return root.clone().addScaledVector(across, Math.cos(angle) * 0.0085).addScaledVector(over, Math.sin(angle) * 0.0085);
    });
    for (let c = 0; c < 3; c++) {
      for (const [point, color] of [[corners[c]!, SPINE_ROOT], [corners[(c + 1) % 3]!, SPINE_ROOT], [tip, SPINE_TIP]] as const) {
        positions.push(point.x, point.y, point.z);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array<number>((positions.length / 3) * 2).fill(0.01), 2));
  geometry.computeVertexNormals();
  return geometry;
}

function createParts() {
  const body = loft(
    [
      { z: 0.19, y: 0.085, w: 0.02, h: 0.02, color: SKIN },
      { z: 0.165, y: 0.09, w: 0.066, h: 0.056, color: SKIN, under: BELLY },
      { z: 0.095, y: 0.096, w: 0.103, h: 0.086, color: SKIN, under: BELLY },
      { z: 0.02, y: 0.098, w: 0.112, h: 0.094, color: SKIN, under: BELLY },
      { z: -0.06, y: 0.093, w: 0.1, h: 0.084, color: SKIN, under: BELLY },
      { z: -0.11, y: 0.084, w: 0.074, h: 0.062, color: FACE, under: BELLY },
      { z: -0.13, y: 0.08, w: 0.04, h: 0.034, color: FACE },
    ],
    12, 3, 3,
  );
  const head = [
    loft(
      [
        { z: 0.03, y: 0, w: 0.062, h: 0.054, color: FACE },
        { z: -0.015, y: 0, w: 0.052, h: 0.047, color: FACE },
        { z: -0.05, y: -0.008, w: 0.034, h: 0.032, color: '#8f785d' },
        { z: -0.08, y: -0.013, w: 0.017, h: 0.016, color: '#75604a' },
        { z: -0.098, y: -0.012, w: 0.009, h: 0.009, color: '#5c4a39' },
      ],
      9, 2, 2,
    ),
    painted(new THREE.IcosahedronGeometry(0.0125, 1).translate(0, -0.009, -0.101), '#17151a'),
  ];
  for (const side of [-1, 1]) {
    head.push(
      painted(new THREE.OctahedronGeometry(0.0095, 1).translate(side * 0.034, 0.016, -0.04), '#131114'),
      painted(new THREE.OctahedronGeometry(0.003, 0).translate(side * 0.041, 0.02, -0.045), '#f0ece4'),
      painted(new THREE.IcosahedronGeometry(0.019, 1).scale(0.9, 1, 0.45).translate(side * 0.045, 0.036, -0.006), '#7a6248'),
    );
  }
  return {
    body: merge(body, spines()),
    head: merge(...head),
    leg: merge(
      painted(new THREE.CylinderGeometry(0.018, 0.014, 0.046, 6).translate(0, -0.022, 0), SKIN),
      painted(new THREE.IcosahedronGeometry(0.0155, 1).scale(1, 0.6, 1.5).translate(0, -0.041, -0.008), '#5d4a39'),
    ),
    skin: new THREE.MeshStandardMaterial({ map: fur(), vertexColors: true, flatShading: true }),
  };
}

let parts: ReturnType<typeof createParts> | null = null;

export class HedgehogModel extends AnimalModel {
  private readonly body = new THREE.Group();
  /** De poten: die blijven staan als het lijf een beetje meedraait. */
  private readonly stand = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly legs: THREE.Group[] = [];

  constructor() {
    super(0.42, 0.55);
    const p = (parts ??= createParts());
    // Iets groter dan echt, zodat een egel even goed te zien is als de andere dieren.
    this.body.scale.setScalar(1.15);
    this.root.add(this.body);
    this.part(this.body, p.body, p.skin);
    this.head = this.joint(this.body, 0, NECK.y, NECK.z, p.head, p.skin);
    this.body.add(this.stand);
    for (const z of [-0.07, 0.1]) {
      for (const x of [-0.06, 0.06]) this.legs.push(this.joint(this.stand, x, 0.05, z, p.leg, p.skin));
    }
  }

  protected mouth() {
    return { parent: this.head, at: [0, -0.02, -0.088] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, peck, attack, look, walking, distance, trick, trickTime } = motion;
    // Snelle kleine pasjes, met een waggelend lijf.
    const stride = distance * 15;
    const swing = Math.sin(stride) * walking;
    const stretch = Math.max(air, jump);
    this.legs.forEach((leg, i) => (leg.rotation.x = (i === 0 || i === 3 ? swing : -swing) * 0.75 + stretch * 0.5));
    this.body.position.y = Math.abs(Math.cos(stride)) * 0.008 * walking;
    this.body.rotation.z = swing * 0.05;
    // Een aanval: kop omlaag en met de stekels vooruit.
    this.body.rotation.x = stretch * 0.25 - peck * 0.06 - attack * 0.55;
    this.body.position.y += attack * 0.07;
    this.head.rotation.x = -peck * 0.6 + Math.sin(stride * 0.5) * 0.06 * walking;
    this.head.position.z = NECK.z - peck * 0.018;
    // Zijn emote: neus omhoog, en met korte rukjes snuffelen.
    const sniff = Math.max(0, Math.sin(trickTime * 5)) * Math.sin(trickTime * 32) * trick;
    this.head.rotation.x += trick * 0.95 + sniff * 0.12;
    this.head.position.z -= sniff * 0.006;
    this.body.rotation.x += trick * 0.2;
    this.stand.rotation.x = -trick * 0.2;
    this.lookAside(look, TWIST, this.head, this.body, this.stand);
    this.sway(motion, 0.03, 0.5, this.head, this.body, this.stand);
  }
}
