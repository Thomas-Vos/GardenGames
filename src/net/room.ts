import type { AnimalKind } from '../sim/animals';
import type { LobbyState } from '../sim/lobby';
import { wrapAngle, type PigeonInput, type PigeonState } from '../sim/pigeon';

/** Een verbinding met één andere browser. De rooms weten niet dat dit PeerJS is. */
export interface Channel {
  send(message: unknown): void;
  /** Sluit de verbinding. `onClose` wordt dan niet meer aangeroepen. */
  close(): void;
  onMessage: ((message: unknown) => void) | null;
  onClose: (() => void) | null;
}

export interface Pose {
  id: number;
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** Negatief als de duif achteruit loopt. */
  speed: number;
  pecks: number;
}

/** De tuin waar je nu in staat: die van jezelf of die van een ander. */
export interface Room {
  readonly isHost: boolean;
  readonly selfId: number;
  readonly lobby: LobbyState;
  /** Eén vaste stap van het spel. `now` is in seconden. */
  step(input: PigeonInput, now: number): void;
  /** Waar elke duif getekend moet worden. `alpha` is hoe ver we tussen twee stappen zitten. */
  poses(now: number, alpha: number): Pose[];
  setReady(ready: boolean): void;
  setName(name: string): void;
  /** Verander in een ander dier. Iedereen in de tuin ziet dat. */
  setAnimal(animal: AnimalKind): void;
  /** Sluit de tuin of verlaat hem. */
  leave(): void;
}

/** Een speler die zo lang niets stuurt, is weg. */
export const SILENCE_LIMIT = 8;
/** Elke zoveelste stap stuurt de host de posities: 15 keer per seconde. */
export const STEPS_PER_UPDATE = 2;
/** Anderen tekenen we iets later, zodat haperingen in het netwerk niet opvallen. */
const DRAW_DELAY = 0.13;

export function toPose(id: number, state: PigeonState): Pose {
  const { x, y, z, yaw, vx, vz, pecks } = state;
  const speed = Math.hypot(vx, vz);
  const forward = -Math.sin(yaw) * vx - Math.cos(yaw) * vz;
  return { id, x, y, z, yaw, speed: forward < -0.3 * speed ? -speed : speed, pecks };
}

export function blendPose(from: Pose, to: Pose, t: number): Pose {
  return {
    id: to.id,
    x: from.x + (to.x - from.x) * t,
    z: from.z + (to.z - from.z) * t,
    y: from.y + (to.y - from.y) * t,
    yaw: from.yaw + wrapAngle(to.yaw - from.yaw) * t,
    speed: from.speed + (to.speed - from.speed) * t,
    pecks: from.pecks,
  };
}

/** Onthoudt de laatste posities en tekent vloeiend tussen de twee juiste in. */
export class PoseBuffer {
  private readonly snapshots: { time: number; poses: Map<number, Pose> }[] = [];

  push(time: number, poses: Pose[]): void {
    this.snapshots.push({ time, poses: new Map(poses.map((pose) => [pose.id, pose])) });
    if (this.snapshots.length > 30) this.snapshots.shift();
  }

  sample(now: number): Pose[] {
    const newest = this.snapshots.at(-1);
    if (!newest) return [];
    const time = now - DRAW_DELAY;
    let to = newest;
    let from = newest;
    for (let i = this.snapshots.length - 1; i >= 0; i--) {
      from = this.snapshots[i]!;
      if (from.time <= time) break;
      to = from;
    }
    const span = to.time - from.time;
    const t = span > 0 ? Math.min(1, Math.max(0, (time - from.time) / span)) : 1;
    // De nieuwste lijst bepaalt wie er is, zodat iemand die weg is ook echt weg is.
    return [...newest.poses.values()].map((latest) => {
      const target = to.poses.get(latest.id) ?? latest;
      return blendPose(from.poses.get(latest.id) ?? target, target, t);
    });
  }
}
