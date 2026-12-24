import * as THREE from 'three';
import { loft, merge, painted, type Ring } from '../shapes';
import { feathers } from '../textures';
import { AnimalModel, type Motion } from './animal';

interface Plumage {
  back: string;
  belly: string;
  wing: string;
  neck: string;
  head: string;
  tail: string;
  rooster?: boolean;
}

const PLUMAGES = {
  brown: { back: '#9a603c', belly: '#b88257', wing: '#8a5333', neck: '#ad7043', head: '#a4663d', tail: '#5c3a29' },
  white: { back: '#dedbd2', belly: '#e6e3db', wing: '#d6d2c8', neck: '#e4e1d9', head: '#e4e1d9', tail: '#d2cec4' },
  black: { back: '#34353b', belly: '#3e3f45', wing: '#2d3037', neck: '#3b3a45', head: '#36363c', tail: '#26303a' },
  rooster: { back: '#8d4326', belly: '#2f3033', wing: '#7a3a24', neck: '#c08a3e', head: '#b3682f', tail: '#24403d', rooster: true },
} satisfies Record<string, Plumage>;

export type ChickenPlumage = keyof typeof PLUMAGES;

const COMB = '#ab2f2b';
const LEG = '#c39a45';
/** Het lijf kantelt om dit punt bij het pikken. */
const PIVOT = 0.23;
const HIP = { x: 0.048, y: 0.15, z: 0.012 };
/** Zo ver zakt ze in het zand: haar buik ligt er net in. De gevouwen poten gaan er helemaal onder. */
const SINK = 0.125;
const LEG_SINK = 0.16;
/** Een kip heeft een lange nek: haar lijf draait bijna niet mee. */
const TWIST = 0.1;
/** Bij het pikken wel, en in het zand een beetje: ver bukken met een gedraaide nek kan niet, dus dan draait haar lijf boven de poten mee. */
const PECK_TWIST = 0.8;

function bodyShape(plumage: Plumage): THREE.BufferGeometry {
  const { back, belly, tail, neck } = plumage;
  const rings: Ring[] = [
    { z: 0.215, y: 0.385, w: 0.008, h: 0.025, color: tail },
    { z: 0.185, y: 0.35, w: 0.022, h: 0.058, color: tail },
    { z: 0.145, y: 0.3, w: 0.042, h: 0.074, color: tail },
    { z: 0.115, y: 0.27, w: 0.066, h: 0.084, color: back, under: belly },
    { z: 0.06, y: 0.235, w: 0.095, h: 0.1, color: back, under: belly },
    { z: 0, y: 0.222, w: 0.108, h: 0.112, color: back, under: belly },
    { z: -0.065, y: 0.228, w: 0.1, h: 0.108, color: back, under: belly },
    { z: -0.115, y: 0.248, w: 0.074, h: 0.086, color: neck, under: belly },
    { z: -0.148, y: 0.265, w: 0.038, h: 0.048, color: neck, under: belly },
    { z: -0.16, y: 0.27, w: 0.01, h: 0.012, color: belly },
  ];
  const parts = [loft(rings, 12, 2, 4)];
  if (plumage.rooster) {
    // Lange, gebogen sikkelveren.
    for (const [x, height, length] of [[0, 0.13, 0.17], [-0.022, 0.1, 0.2], [0.022, 0.1, 0.2], [-0.036, 0.05, 0.19], [0.036, 0.05, 0.19]] as const) {
      const curve = (t: number) => ({ y: 0.33 + Math.sin(t * Math.PI * 0.85) * height, z: 0.15 + t * length });
      parts.push(
        loft([1, 0.8, 0.55, 0.3, 0].map((t): Ring => ({ x, ...curve(t), w: 0.006, h: 0.004 + Math.sin(Math.min(1, t + 0.15) * Math.PI) * 0.02, color: tail })), 5, 1, 2),
      );
    }
  }
  return merge(...parts).translate(0, -PIVOT, 0);
}

function headShape(plumage: Plumage): THREE.BufferGeometry {
  const { neck, head } = plumage;
  const rings: Ring[] = [
    // Rond van onderen, zodat je geen rand ziet als de nek gedraaid naar voren buigt.
    { z: 0.058, y: -0.072, w: 0.035, h: 0.032, color: neck },
    { z: 0.034, y: -0.05, w: 0.074, h: 0.066, color: neck },
    { z: 0.004, y: 0.01, w: 0.057, h: 0.055, color: neck },
    { z: -0.012, y: 0.065, w: 0.041, h: 0.041, color: neck },
    { z: -0.02, y: 0.105, w: 0.034, h: 0.035, color: head },
    { z: -0.034, y: 0.13, w: 0.034, h: 0.034, color: head },
    { z: -0.056, y: 0.137, w: 0.029, h: 0.029, color: head },
    { z: -0.076, y: 0.132, w: 0.017, h: 0.018, color: '#a8483f' },
    { z: -0.08, y: 0.131, w: 0.012, h: 0.012, color: LEG },
    { z: -0.112, y: 0.119, w: 0.003, h: 0.003, color: LEG },
  ];
  const size = plumage.rooster ? 1.55 : 1;
  const parts = [loft(rings, 10, 2, 2)];
  // Kam met punten.
  [[-0.068, 0.7], [-0.05, 1], [-0.03, 1.1], [-0.01, 0.8]].forEach(([z, scale]) => {
    const height = 0.03 * scale! * size;
    parts.push(painted(new THREE.ConeGeometry(0.013, height, 4).scale(0.4, 1, 1).translate(0, 0.158 + height * 0.35 - Math.abs(z! + 0.045) * 0.25, z!), COMB));
  });
  for (const side of [-1, 1]) {
    parts.push(
      painted(new THREE.IcosahedronGeometry(0.0105, 1).scale(0.6, 1.5 * size, 0.9).translate(side * 0.009, 0.103, -0.076), COMB),
      painted(new THREE.OctahedronGeometry(0.008, 1).translate(side * 0.0265, 0.142, -0.054), '#c27a2c'),
      painted(new THREE.OctahedronGeometry(0.0046, 1).translate(side * 0.032, 0.1425, -0.056), '#121113'),
    );
  }
  return merge(...parts);
}

function wingShape({ wing, tail }: Plumage, side: number): THREE.BufferGeometry {
  const rings = (
    [
      [0.15, 0.012, 0.004, 0.008, tail],
      [0.11, 0.004, 0.012, 0.03, tail],
      [0.085, 0, 0.015, 0.042, wing],
      [0.04, -0.006, 0.019, 0.06, wing],
      [-0.015, -0.006, 0.02, 0.062, wing],
      [-0.06, 0.002, 0.015, 0.044, wing],
      [-0.085, 0.008, 0.004, 0.014, wing],
    ] as const
  ).map(([z, y, w, h, color]): Ring => ({ x: -side * 0.05 * Math.max(0, z / 0.15) ** 1.3 - side * 0.014 * Math.max(0, -z / 0.085) ** 2, y, z, w, h, color }));
  return loft(rings, 6, 1, 2);
}

function legShape({ belly }: Plumage): THREE.BufferGeometry {
  const toe = (angle: number, length: number) =>
    new THREE.ConeGeometry(0.0085, length, 4).rotateX(-Math.PI / 2).translate(0, 0, -length / 2).rotateY(angle).translate(0, -0.141, 0);
  return merge(
    painted(new THREE.ConeGeometry(0.042, 0.1, 7).rotateX(Math.PI).translate(0, -0.02, 0), belly),
    painted(new THREE.CylinderGeometry(0.0085, 0.0085, 0.1, 5).translate(0, -0.092, 0), LEG),
    ...[toe(0, 0.07), toe(0.62, 0.06), toe(-0.62, 0.06), toe(Math.PI, 0.034)].map((part) => painted(part, LEG)),
  );
}

const createParts = (plumage: Plumage) => ({
  body: bodyShape(plumage),
  head: headShape(plumage),
  wings: [wingShape(plumage, -1), wingShape(plumage, 1)] as const,
  leg: legShape(plumage),
});

const cache = new Map<ChickenPlumage, ReturnType<typeof createParts>>();
let skin: THREE.MeshStandardMaterial | null = null;

export class ChickenModel extends AnimalModel {
  private readonly body = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly wings: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];

  constructor(plumageName: ChickenPlumage) {
    super(0.4, 0.55);
    let parts = cache.get(plumageName);
    if (!parts) cache.set(plumageName, (parts = createParts(PLUMAGES[plumageName])));
    const material = (skin ??= new THREE.MeshStandardMaterial({ map: feathers(), vertexColors: true, flatShading: true }));

    this.root.add(this.body);
    this.part(this.body, parts.body, material);
    this.head = this.joint(this.body, 0, 0.065, -0.1, parts.head, material);
    [-1, 1].forEach((side, i) => {
      this.wings.push(this.joint(this.body, side * 0.1, 0.012, 0.005, parts!.wings[i]!, material));
      this.legs.push(this.joint(this.root, side * HIP.x, HIP.y, HIP.z, parts!.leg, material));
    });
  }

  protected mouth() {
    return { parent: this.head, at: [0, 0.124, -0.1] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, flying, time, peck, look, walking, distance, bath, shake, dance, beat, trick, trickTime } = motion;
    const stride = distance * 9;
    const swing = Math.sin(stride) * walking * (1 - bath);
    this.legs[0]!.rotation.x = flying * 0.8 + swing * 0.6 - bath * 1.5;
    this.legs[1]!.rotation.x = flying * 0.8 - swing * 0.6 - bath * 1.5;
    for (const leg of this.legs) leg.position.y = HIP.y - bath * LEG_SINK;

    this.body.position.y = PIVOT + Math.abs(Math.cos(stride)) * 0.01 * walking * (1 - bath) - peck * 0.03 - bath * SINK + shake * Math.sin(time * 31) * 0.006;
    this.body.rotation.x = -peck * 0.6 + air * 0.3 + jump * 0.15 + trick * 0.2;
    this.body.rotation.z = swing * 0.05 + shake * Math.sin(time * 27) * 0.2;
    this.lookAside(look, TWIST + (PECK_TWIST - TWIST) * Math.max(peck, bath * 0.5), this.head, this.body);
    this.body.rotation.y += shake * Math.sin(time * 13) * 0.12;
    // Met opgezette veren komt het zand overal bij.
    this.body.scale.set(1 + bath * 0.06 + shake * 0.05, 1 - bath * 0.05, 1 + bath * 0.03);
    // De kop schokt naar voren bij elke stap.
    this.head.position.z = -0.1 - Math.sin(stride * 2) * walking * 0.02;
    this.head.rotation.x = -peck * 1.45 - air * 0.15 - shake * 0.35;
    this.head.rotation.z = shake * Math.sin(time * 27 + 1) * 0.3;

    this.sway(motion, -0.02, 1, this.head, this.body);
    // Om de beurt een poot optillen.
    const step = Math.sin(beat * Math.PI) * dance * 0.7;
    this.legs[0]!.rotation.x += Math.max(0, step);
    this.legs[1]!.rotation.x += Math.max(0, -step);

    const flap = flying * (1.1 + Math.sin(time * 48) * 0.7) + bath * 0.12 + shake * (0.5 + Math.sin(time * 34) * 0.45)
      + (1 - flying) * (trick * (1.35 + Math.sin(trickTime * 26) * 0.75) + dance * (0.45 + Math.sin(beat * Math.PI * 2) * 0.35));
    this.wings[0]!.rotation.z = -flap;
    this.wings[1]!.rotation.z = flap;
    // Uitgeslagen vleugels zijn langer dan gevouwen vleugels, anders zie je het fladderen bijna niet.
    for (const wing of this.wings) wing.scale.y = 1 + trick * 1.1 + dance * 0.5;
  }
}
