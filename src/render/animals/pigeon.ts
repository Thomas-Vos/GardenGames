import * as THREE from 'three';
import { loft, merge, painted, type Ring } from '../shapes';
import { feathers } from '../textures';
import { AnimalModel, type Motion } from './animal';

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
  // Rond van onderen, zodat je geen rand ziet als de nek gedraaid naar voren buigt.
  { y: -0.07, z: 0.052, w: 0.035, h: 0.032, color: BACK, under: PURPLE },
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
    skin: new THREE.MeshStandardMaterial({ map: feathers(), vertexColors: true, flatShading: true }),
  };
}

/** Een duif heeft een lange nek: zijn lijf draait bijna niet mee. */
const TWIST = 0.1;
/** Bij het pikken wel: ver bukken met een gedraaide nek kan niet, dus dan draait zijn lijf boven de poten mee. */
const PECK_TWIST = 0.8;

let parts: ReturnType<typeof createParts> | null = null;

export class PigeonModel extends AnimalModel {
  private readonly body = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly legs: THREE.Group[] = [];
  private readonly wings: THREE.Group[] = [];

  constructor() {
    super(0.34, 0.5);
    const p = (parts ??= createParts());
    this.root.add(this.body);
    this.part(this.body, p.body, p.skin);
    this.head = this.joint(this.body, 0, 0.06, -0.1, p.head, p.skin);
    [-1, 1].forEach((side, i) => {
      this.legs.push(this.joint(this.root, side * 0.042, 0.1, 0.01, p.leg, p.skin));
      this.wings.push(this.joint(this.body, side * 0.088, 0.03, 0, p.wings[i]!, p.skin));
    });
  }

  protected mouth() {
    return { parent: this.head, at: [0, 0.104, -0.108] as const };
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, flying, time, peck, look, walking, distance, dance, beat, trick, trickTime } = motion;
    const stride = distance * 11;
    const swing = Math.sin(stride) * walking;
    this.legs[0]!.rotation.x = flying * 0.9 + swing * 0.65;
    this.legs[1]!.rotation.x = flying * 0.9 - swing * 0.65;

    this.body.position.y = 0.19 + Math.abs(Math.cos(stride)) * 0.008 * walking;
    this.body.rotation.x = -peck * 0.75 + air * 0.35 + jump * 0.18 + trick * 0.22;
    this.body.rotation.z = 0;
    // Een duif houdt zijn kop stil en trekt hem daarna met een schokje bij.
    this.head.position.z = -0.1 - Math.sin(stride * 2) * walking * 0.018;
    this.head.rotation.x = -peck * 1.15 - air * 0.2;

    this.lookAside(look, TWIST + (PECK_TWIST - TWIST) * peck, this.head, this.body);

    this.sway(motion, -0.02, 1, this.head, this.body);
    // Om de beurt een poot optillen.
    const step = Math.sin(beat * Math.PI) * dance * 0.8;
    this.legs[0]!.rotation.x += Math.max(0, step);
    this.legs[1]!.rotation.x += Math.max(0, -step);

    const flap = flying * (1.25 + Math.sin(time * 42) * 0.75) + (1 - flying) * (trick * (1.35 + Math.sin(trickTime * 26) * 0.75) + dance * (0.45 + Math.sin(beat * Math.PI * 2) * 0.35));
    this.wings[0]!.rotation.z = -flap;
    this.wings[1]!.rotation.z = flap;
    // Uitgeslagen vleugels zijn langer dan gevouwen vleugels, anders zie je het fladderen bijna niet.
    for (const wing of this.wings) wing.scale.y = 1 + trick * 1.1 + dance * 0.5;
  }
}
