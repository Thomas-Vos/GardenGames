import * as THREE from 'three';
import { AnimalModel, type Motion } from './animal';
import { LID_ANGLE } from './bareParts';
import { clamp, dot, minus, smooth, type Flesh, type V3 } from './flesh';
import type { BirdShape, Pull } from './coat';
import { birdMesh } from './plumage';

/** De gewrichten van een vogel. De nummers staan bij elk punt van zijn vorm. */
export const JOINT = { body: 0, neck: 1, nape: 2, head: 3, tail: 4, wings: [5, 6], legs: [7, 8], shanks: [9, 10], feet: [11, 12], lids: [13, 14] } as const;

/** Waar de gewrichten zitten als de vogel gewoon staat, op ware grootte. Links en rechts gespiegeld: dit is de kant met x boven nul. */
export interface BirdPlan {
  /** Het lijf kantelt om dit punt. */
  body: V3;
  neck: V3;
  nape: V3;
  head: V3;
  tail: V3;
  shoulder: V3;
  hip: V3;
  hock: V3;
  ankle: V3;
  eye: V3;
  /** Punt van de snavel. */
  beak: V3;
}

const SIDES = [-1, 1] as const;
const mirrored = ([x, y, z]: V3, side: number): V3 => [x * side, y, z];

/** De hoek van een lijn in het vlak van voor naar achter. Draaien om de x-as telt daar gewoon bij op. */
const lean = (y: number, z: number) => (Math.atan2(z, y) + Math.PI * 2) % (Math.PI * 2);

/** Een vogel: een lijf met een buigzame hals, vleugels die open kunnen en poten die op de grond blijven staan. */
export abstract class Bird extends AnimalModel {
  protected readonly body = new THREE.Group();
  protected readonly neck: THREE.Group;
  protected readonly head: THREE.Group;
  protected readonly tail: THREE.Group;
  private readonly nape: THREE.Group;
  private readonly wings: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly shanks: THREE.Group[] = [];
  private readonly feet: THREE.Group[] = [];
  private readonly lids: THREE.Object3D[] = [];
  private readonly mesh: THREE.SkinnedMesh;
  /** Niet alle vogels knipperen tegelijk. */
  private readonly blinkAt = Math.random() * 5;
  private readonly hip = new THREE.Vector3();

  constructor(shadowWidth: number, shadowLength: number, protected readonly plan: BirdPlan, shape: BirdShape) {
    super(shadowWidth, shadowLength);
    const joints: THREE.Object3D[] = [];
    const spots: V3[] = [];
    const place = <T extends THREE.Object3D>(id: number, part: T, parent: THREE.Object3D, at: V3, from: V3 = [0, 0, 0]): T => {
      part.position.set(...minus(at, from));
      part.rotation.order = 'YXZ';
      parent.add(part);
      joints[id] = part;
      spots[id] = at;
      return part;
    };
    const joint = (id: number, parent: THREE.Object3D, at: V3, from?: V3) => place(id, new THREE.Group(), parent, at, from);
    place(JOINT.body, this.body, this.root, plan.body);
    this.neck = joint(JOINT.neck, this.body, plan.neck, plan.body);
    this.nape = joint(JOINT.nape, this.neck, plan.nape, plan.neck);
    this.head = joint(JOINT.head, this.nape, plan.head, plan.nape);
    this.tail = joint(JOINT.tail, this.body, plan.tail, plan.body);
    SIDES.forEach((side, i) => {
      const at = (spot: V3) => mirrored(spot, side);
      this.wings.push(joint(JOINT.wings[i]!, this.body, at(plan.shoulder), plan.body));
      this.legs.push(joint(JOINT.legs[i]!, this.root, at(plan.hip)));
      this.legs[i]!.rotation.order = 'ZYX';
      this.shanks.push(joint(JOINT.shanks[i]!, this.legs[i]!, at(plan.hock), at(plan.hip)));
      this.feet.push(joint(JOINT.feet[i]!, this.shanks[i]!, at(plan.ankle), at(plan.hock)));
      // Knipperen hoort niet bij de houding, dus een ooglid is geen groep zoals de andere gewrichten.
      this.lids.push(place(JOINT.lids[i]!, new THREE.Object3D(), this.head, at(plan.eye), plan.head));
    });
    this.mesh = birdMesh(shape, joints, spots.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z)));
    this.root.add(this.mesh);
  }

  protected mouth() {
    const { beak, head } = this.plan;
    const [x, y, z] = minus(beak, head);
    return { parent: this.head, at: [x, y + 0.002, z + 0.02] as const };
  }

  /** Verdeelt de houding die nu in `neck` staat over de hele hals, zodat die buigt in plaats van knikt. */
  protected curlNeck(low = 0.34, middle = 0.36): void {
    const { x, y, z } = this.neck.rotation;
    const high = 1 - low - middle;
    this.neck.rotation.set(x * low, y * low, z * low);
    this.nape.rotation.set(x * middle, y * middle, z * middle);
    this.head.rotation.set(x * high, y * high, z * high);
  }

  /** Schuift de kop naar voren of achteren terwijl de borst blijft waar hij is. */
  protected pushHead(forward: number): void {
    const { plan } = this;
    this.nape.position.z = plan.nape[2] - plan.neck[2] - forward * 0.45;
    this.head.position.z = plan.head[2] - plan.nape[2] - forward * 0.55;
  }

  /** `open` van 0 (dicht) tot 1 (helemaal uitgeslagen), `flap` is de hoek omhoog of omlaag. */
  protected spread(open: number, flap: number): void {
    this.mesh.morphTargetInfluences![0] = clamp(open);
    SIDES.forEach((side, i) => (this.wings[i]!.rotation.z = side * flap * open));
  }

  /**
   * Zet een poot neer: `forward` is hoe ver de voet voor zijn gewone plek staat, `lift` hoe hoog hij van de grond is en
   * `droop` hoe ver de tenen omlaag hangen. De heup zit aan het lijf vast, de knik in de poot volgt vanzelf.
   */
  protected step(i: number, forward: number, lift: number, droop: number): void {
    const { plan: { hip, hock, ankle, body: pivot }, body } = this;
    const side = SIDES[i]!;
    const at = this.hip.set((hip[0] - pivot[0]) * side, hip[1] - pivot[1], hip[2] - pivot[2]).multiply(body.scale).applyEuler(body.rotation).add(body.position);
    const [upper, lower] = [Math.hypot(hock[1] - hip[1], hock[2] - hip[2]), Math.hypot(ankle[1] - hock[1], ankle[2] - hock[2])];
    const across = ankle[0] * side - at.x;
    let down = ankle[1] + lift - at.y;
    const roll = Math.atan2(across, -down);
    down = -Math.hypot(across, down);
    let away = ankle[2] - forward - at.z;
    // Verder dan een gestrekte poot kan een voet niet staan.
    const reach = Math.hypot(down, away);
    const most = (upper + lower) * 0.995;
    if (reach > most) [down, away] = [(down * most) / reach, (away * most) / reach];
    const length = Math.max(Math.abs(upper - lower) + 0.004, Math.min(most, reach));
    const bend = Math.acos(clamp((upper ** 2 + length ** 2 - lower ** 2) / (2 * upper * length), -1, 1));
    // Het hielgewricht van een vogel knikt naar achteren.
    const thigh = lean(down, away) - bend;
    const [kneeY, kneeZ] = [Math.cos(thigh) * upper, Math.sin(thigh) * upper];
    const shin = lean(down - kneeY, away - kneeZ);
    const [leg, shank, foot] = [this.legs[i]!, this.shanks[i]!, this.feet[i]!];
    leg.position.copy(at);
    leg.rotation.set(thigh - lean(hock[1] - hip[1], hock[2] - hip[2]), 0, roll);
    shank.rotation.x = shin - lean(ankle[1] - hock[1], ankle[2] - hock[2]) - leg.rotation.x;
    foot.rotation.set(-leg.rotation.x - shank.rotation.x - droop, 0, -roll);
  }

  /** Beide poten tijdens het lopen: de ene voet duwt de grond naar achteren, de andere zwaait er gebogen langs. */
  protected walk(phase: number, reach: number, height: number, walking: number): void {
    for (const i of [0, 1]) {
      const angle = phase + i * Math.PI;
      const swing = Math.max(0, Math.cos(angle)) * walking;
      this.step(i, Math.sin(angle) * reach * walking, swing * height, swing * 0.9);
    }
  }

  /** Knippert af en toe met beide ogen. */
  protected blink({ time }: Readonly<Motion>): void {
    const beat = (time + this.blinkAt) % 4.7;
    const shut = smooth(0, 0.05, beat) * smooth(0.17, 0.09, beat);
    SIDES.forEach((side, i) => (this.lids[i]!.rotation.z = -side * LID_ANGLE * shut));
  }
}

/** Hoe sterk een plek van het lijf met welk gewricht meebeweegt. Volgt uit de lijnen van het lijf: `necks` en `thighs` zijn hun nummers. */
export function pullOf(flesh: Flesh, { neck, nape, head }: BirdPlan, necks: readonly number[], thighs: readonly [number, number], tail: number): (at: V3) => Pull {
  const along = (from: V3, to: V3) => {
    const way = minus(to, from);
    const length = dot(way, way);
    return (at: V3) => dot(minus(at, from), way) / length;
  };
  const [low, high] = [along(neck, nape), along(nape, head)];
  return (at) => {
    flesh.distance(...at);
    const { share } = flesh;
    let onNeck = 0;
    for (const i of necks) onNeck += share[i]!;
    const t = low(at) < 1 ? low(at) : 1 + Math.max(0, high(at));
    const [a, b, c] = [smooth(-0.7, 0.6, t) * smooth(0.1, 0.75, onNeck), smooth(0.45, 1.5, t), smooth(1.55, 2.15, t)];
    const parts: [number, number][] = [[JOINT.neck, a * (1 - b)], [JOINT.nape, a * b * (1 - c)], [JOINT.head, a * b * c]];
    const rest = 1 - a;
    thighs.forEach((limb, i) => parts.push([JOINT.legs[i]!, rest * smooth(0.25, 0.9, share[limb]!)]));
    parts.push([JOINT.tail, rest * smooth(0.3, 0.9, share[tail]!)]);
    let left = 1;
    for (const [, weight] of parts) left -= weight;
    parts.push([JOINT.body, Math.max(0, left)]);
    return parts.filter(([, weight]) => weight > 0.004).sort((p, q) => q[1] - p[1]).slice(0, 4);
  };
}
