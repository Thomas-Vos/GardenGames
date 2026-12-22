import { PECK_TIME, WALK_SPEED, wrapAngle } from '../sim/pigeon';
import type { AnimalPose } from './animals/animal';

/** Rusten met af en toe een hapje, op de plek lopen, of lopen en zich van alle kanten laten zien. */
export type PortraitMode = 'rest' | 'walk' | 'turn';

const TURN_SPEED = 1.5;
const RETURN_SPEED = 5;
const HOP_TIME = 0.42;
/** Zo lang duurt het tot kop en poten na een beweging weer stilstaan. */
const SETTLE_TIME = 0.6;

/** Speelt een dier in een menu: bepaalt wat het doet, zonder iets te tekenen. */
export class PortraitActor {
  readonly pose: AnimalPose = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, pecks: 0 };
  private hopTime = 0;
  private settling = SETTLE_TIME;
  private untilPeck: number;

  constructor(private readonly hopHeight: number, private readonly random: () => number = Math.random) {
    this.untilPeck = 0.5 + random() * 6;
  }

  /** Nog in beweging. Anders hoeft het dier niet opnieuw getekend te worden. */
  get isMoving(): boolean {
    return this.settling > 0;
  }

  hop(): void {
    this.hopTime = HOP_TIME;
  }

  update(mode: PortraitMode, dt: number): void {
    const { pose } = this;
    this.settling = Math.max(0, this.settling - dt);

    if (mode === 'turn') pose.yaw = wrapAngle(pose.yaw + TURN_SPEED * dt);
    else pose.yaw -= Math.sign(pose.yaw) * Math.min(Math.abs(pose.yaw), RETURN_SPEED * dt);

    this.hopTime = Math.max(0, this.hopTime - dt);
    const progress = this.hopTime / HOP_TIME;
    pose.y = this.hopHeight * 4 * progress * (1 - progress);

    pose.speed = mode === 'rest' ? 0 : WALK_SPEED * 0.6;
    if (mode === 'rest') {
      this.untilPeck -= dt;
      if (this.untilPeck <= 0) {
        pose.pecks++;
        this.untilPeck = 2.5 + this.random() * 6;
        this.settling = PECK_TIME + SETTLE_TIME;
      }
    }
    if (mode !== 'rest' || pose.yaw !== 0 || pose.y > 0) this.settling = Math.max(this.settling, SETTLE_TIME);
  }
}
