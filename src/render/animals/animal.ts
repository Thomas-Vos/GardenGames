import * as THREE from 'three';
import { GRAVITY, PECK_TIME, RUN_SPEED, WALK_SPEED, wrapAngle } from '../../sim/pigeon';
import { createLeaf } from '../leaf';
import { contactShadow } from '../textures';

export interface AnimalPose {
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Hoe ver de kop opzij staat, gezien vanaf het lijf. */
  head?: number;
  /** Negatief als het dier achteruit loopt. */
  speed: number;
  pecks: number;
  /** Aantal aanvallen die raak waren. */
  attacks?: number;
  angry?: boolean;
  dead?: boolean;
  /** Heeft het slablaadje van Petryk in zijn bek. */
  carries?: boolean;
  /** Verandert als het dier omviel en ergens anders opnieuw begint. */
  life?: number;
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
  /** 1 op het hoogtepunt van een aanval. */
  attack: number;
  /** Hoe ver het dier opzij kijkt, in radialen. Positief is naar links. */
  look: number;
  /** Hoe groot de passen zijn: 0 is stilstaan of springen, 1 is lopen, en bij rennen iets meer dan 1. */
  walking: number;
  /** Afgelegde meters, bij rennen minder omdat de passen dan groter zijn. Loopt terug bij achteruit lopen en kan dus onder nul komen. */
  distance: number;
  /** 1 als een kip in het zand ligt of een konijn er graaft. */
  bath: number;
  /** Hoe hard het daar nu schudt of graaft, van 0 tot 1. */
  shake: number;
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
const ATTACK_TIME = 0.34;
/** Zo ver schiet een aanvallend dier naar voren. */
const LUNGE = 0.16;
const FALL_TIME = 0.75;
/** Net niet precies op de rug, dat ziet er natuurlijker uit. */
const ON_BACK = Math.PI * 0.94;
const ON_SIDE = Math.PI * 0.53;

/** Zo schuin naar voren steekt het slablaadje uit de bek. Rechtop genoeg om het ook van achteren te zien. */
const LEAF_TILT = -0.75;

let markParts: { bar: THREE.BufferGeometry; dot: THREE.BufferGeometry; material: THREE.MeshBasicMaterial } | null = null;

/** Het laagste en het gemiddelde punt van een gekanteld dier. */
function extent(points: readonly THREE.Vector3[], pitch: number, roll: number): { lowest: number; middle: number } {
  const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, 0, roll, 'YXZ')).elements;
  let lowest = Infinity;
  let total = 0;
  for (const { x, y, z } of points) {
    const height = turn[1]! * x + turn[5]! * y + turn[9]! * z;
    lowest = Math.min(lowest, height);
    total += height;
  }
  return { lowest, middle: total / points.length };
}

interface Rest {
  pitch: number;
  roll: number;
  /** Hoe hoog het midden van het dier dan boven de grond ligt. */
  height: number;
}

/** Hoe een dood dier blijft liggen: op zijn rug, of op zijn zij als het op zijn rug zou wiebelen. */
function restingPose(points: readonly THREE.Vector3[]): Rest {
  const settle = (roll: number): Rest => {
    let best: Rest = { pitch: 0, roll, height: Infinity };
    for (let pitch = -1.1; pitch <= 1.1; pitch += 0.05) {
      const { lowest, middle } = extent(points, pitch, roll);
      if (middle - lowest < best.height) best = { pitch, roll, height: middle - lowest };
    }
    return best;
  };
  const back = settle(ON_BACK);
  const side = settle(ON_SIDE);
  return side.height < back.height * 0.75 ? side : back;
}

/** Rood uitroepteken boven een boos dier. */
function angryMark(): THREE.Group {
  const { bar, dot, material } = (markParts ??= {
    bar: new THREE.CylinderGeometry(0.03, 0.015, 0.13, 6).translate(0, 0.085, 0),
    dot: new THREE.IcosahedronGeometry(0.02, 1),
    material: new THREE.MeshBasicMaterial({ color: '#d8301c' }),
  });
  const mark = new THREE.Group();
  mark.add(new THREE.Mesh(bar, material), new THREE.Mesh(dot, material));
  return mark;
}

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
  private readonly motion: Motion = { air: 0, jump: 0, flying: 0, time: 0, peck: 0, attack: 0, look: 0, walking: 0, distance: 0, bath: 0, shake: 0 };
  private bathing = false;
  private shaking = 0;
  private landing = LANDING_TIME;
  private pace = 0;
  private lastYaw: number | null = null;
  private peckTime = 0;
  private lastPecks: number | null = null;
  private attackTime = 0;
  private lastAttacks: number | null = null;
  private fallTime = 0;
  /** Hoe hoog het dier zat toen het geraakt werd. */
  private fallsFrom = 0;
  private points: THREE.Vector3[] | null = null;
  private resting: Rest | null = null;
  private mark: THREE.Group | null = null;
  private leaf: THREE.Mesh | null = null;

  constructor(private readonly shadowWidth: number, private readonly shadowLength: number) {
    const { plane, material } = shadow();
    this.shadow = new THREE.Mesh(plane, material);
    // Eerst draaien en dan pas kantelen, zodat het dier in zijn eigen looprichting meehelt.
    this.root.rotation.order = 'YXZ';
    this.root.add(this.shadow);
  }

  /** Waar het dier iets in zijn bek houdt. */
  protected abstract mouth(): { parent: THREE.Object3D; at: readonly [number, number, number] };

  protected abstract animate(motion: Readonly<Motion>): void;

  protected part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }

  /**
   * Draait de kop opzij, en het lijf er voor het deel `twist` achteraan. Bij een dier met weinig nek is
   * dat deel groter. `stand` zijn de poten: die blijven staan.
   */
  protected lookAside(look: number, twist: number, head: THREE.Object3D, body: THREE.Object3D, stand?: THREE.Object3D): void {
    // Eerst opzij en dan pas omlaag, zodat het dier pikt waar het kijkt.
    head.rotation.order = body.rotation.order = 'YXZ';
    head.rotation.y = look * (1 - twist);
    body.rotation.y = look * twist;
    if (stand) stand.rotation.y = -look * twist;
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

  /** Laat het dier opnieuw uit de lucht komen, bijvoorbeeld in een andere tuin. Korter is ook van minder hoog. */
  land(seconds = LANDING_TIME): void {
    this.landing = seconds;
  }

  /** Staat er meteen, zonder uit de lucht te komen. */
  settle(): void {
    this.landing = 0;
  }

  /** Gaat verder waar het vorige dier was, als een speler in een ander dier verandert. */
  takeOver(previous: AnimalModel): void {
    this.landing = previous.landing;
    this.lastYaw = previous.lastYaw;
    this.lastPecks = previous.lastPecks;
    this.motion.distance = previous.motion.distance;
    this.root.rotation.copy(previous.root.rotation);
  }

  /** Ligt in het zand, en schudt met deze kracht van 0 tot 1. Wat een dier daarmee doet, bepaalt het zelf. */
  bathe(bathing: boolean, shaking: number): void {
    this.bathing = bathing;
    this.shaking = shaking;
  }

  /** `floor` is de hoogte van wat er onder het dier zit, `slope` hoe scheef dat is. */
  update(pose: AnimalPose, floor: number, dt: number, slope = FLAT): void {
    const { motion } = this;
    if (pose.dead) return this.fall(pose, floor, dt);
    this.landing = Math.max(0, this.landing - dt);
    motion.time += dt;
    motion.air = (this.landing / LANDING_TIME) ** 1.6;
    motion.jump += (Number(pose.y - floor > 0.03) - motion.jump) * Math.min(1, dt * 18);
    motion.flying = motion.air > 0 ? 1 : motion.jump;
    this.root.position.set(pose.x, pose.y + motion.air * LANDING_HEIGHT, pose.z);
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

    const attacks = pose.attacks ?? 0;
    if (this.lastAttacks !== null && attacks > this.lastAttacks) this.attackTime = ATTACK_TIME;
    this.lastAttacks = attacks;
    this.attackTime = Math.max(0, this.attackTime - dt);
    motion.attack = Math.sin((this.attackTime / ATTACK_TIME) * Math.PI);
    // Een aanval gaat waar het dier kijkt: het gooit even zijn hele lijf die kant op.
    const head = pose.head ?? 0;
    this.root.rotation.y = pose.yaw + head * motion.attack;
    motion.look = head * (1 - motion.attack);
    this.root.position.x -= Math.sin(pose.yaw + head) * motion.attack * LUNGE;
    this.root.position.z -= Math.cos(pose.yaw + head) * motion.attack * LUNGE;
    this.showMark(pose.angry ?? false);
    this.showLeaf(pose.carries ?? false);

    // Op de plek draaien gaat met kleine pasjes.
    const turned = this.lastYaw === null || dt === 0 ? 0 : Math.abs(wrapAngle(pose.yaw - this.lastYaw)) / dt;
    this.lastYaw = pose.yaw;
    const stride = strideScale(pose.speed);
    const pace = Math.max(Math.min(1, Math.abs(pose.speed) / WALK_SPEED) * stride, Math.min(0.5, turned / 5));
    this.pace += (pace - this.pace) * Math.min(1, dt * 12);
    motion.walking = this.pace * (1 - motion.flying);
    motion.distance += (pose.speed / stride + (Math.abs(pose.speed) < 0.2 ? Math.min(1, turned * 0.25) : 0)) * dt;
    // Rustig gaan liggen, maar meteen weer op de poten.
    motion.bath += (Number(this.bathing) - motion.bath) * Math.min(1, dt * (this.bathing ? 4.5 : 20));
    motion.shake = this.bathing ? this.shaking * motion.bath : 0;
    this.animate(motion);
  }

  /** Valt opzij en blijft liggen. */
  private fall(pose: AnimalPose, floor: number, dt: number): void {
    const { root, motion, shadow } = this;
    this.showMark(false);
    if (this.fallTime >= FALL_TIME) return;
    if (this.fallTime === 0) this.fallsFrom = Math.max(0, root.position.y - floor);
    this.fallTime = Math.min(FALL_TIME, this.fallTime + dt);
    shadow.visible = false;
    Object.assign(motion, { air: 0, jump: 0, flying: 0, peck: 0, attack: 0, look: pose.head ?? 0, walking: 0, bath: 0, shake: 0 });
    this.animate(motion);
    const share = this.fallTime / FALL_TIME;
    // Langzaam omvallen, dan snel, met een klein stuitertje.
    const turn = share < 0.7 ? (share / 0.7) ** 2 : 1 - Math.sin(((share - 0.7) / 0.3) * Math.PI) * 0.05;
    const rest = (this.resting ??= restingPose(this.outline()));
    root.rotation.set(rest.pitch * turn, pose.yaw, rest.roll * turn, 'YXZ');
    // Precies zo hoog dat het laagste punt de grond raakt, hoe het dier ook gebouwd is.
    const { lowest } = extent(this.outline(), rest.pitch * turn, rest.roll * turn);
    const above = Math.max(0, this.fallsFrom - (GRAVITY * this.fallTime ** 2) / 2);
    root.position.set(pose.x, floor + above - lowest * root.scale.y, pose.z);
  }

  /** Alle punten van het dier, gezien vanuit het dier zelf. */
  private outline(): THREE.Vector3[] {
    if (this.points) return this.points;
    const { root } = this;
    root.updateMatrixWorld(true);
    const toRoot = root.matrixWorld.clone().invert();
    const points: THREE.Vector3[] = [];
    root.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !part.visible || part === this.shadow || part.parent === this.mark) return;
      const source = (part.geometry as THREE.BufferGeometry).attributes.position!;
      for (let i = 0; i < source.count; i++) {
        points.push(new THREE.Vector3().fromBufferAttribute(source, i).applyMatrix4(part.matrixWorld).applyMatrix4(toRoot));
      }
    });
    return (this.points = points);
  }

  private showLeaf(visible: boolean): void {
    if (visible && !this.leaf) {
      const { parent, at } = this.mouth();
      this.leaf = createLeaf();
      this.leaf.position.set(...at);
      this.leaf.rotation.x = LEAF_TILT;
      parent.add(this.leaf);
    }
    if (this.leaf) this.leaf.visible = visible;
  }

  private showMark(visible: boolean): void {
    if (visible && !this.mark) {
      this.mark = angryMark();
      this.root.add(this.mark);
    }
    if (!this.mark) return;
    this.mark.visible = visible;
    this.mark.position.y = 0.5 + Math.abs(Math.sin(this.motion.time * 7)) * 0.05;
  }
}
