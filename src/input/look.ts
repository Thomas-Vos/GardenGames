const MIN_PITCH = -0.45;
const MAX_PITCH = 1.15;
/** Hoe snel de camera terugdraait: na een kwart seconde is hij er vrijwel. */
const RETURN_SPEED = 14;

const clampPitch = (pitch: number) => Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch));

/**
 * Waar de duif heen wijst en waar de camera kijkt. Normaal is dat hetzelfde.
 * Tijdens het rondkijken draait alleen de camera; daarna gaat hij terug.
 */
export class Look {
  /** Richting van de duif. */
  heading = 0;
  private pitch = 0.24;
  private aside = 0;
  private asidePitch = 0;
  private free = false;

  get cameraYaw(): number {
    return this.heading + this.aside;
  }

  get cameraPitch(): number {
    return clampPitch(this.pitch + this.asidePitch);
  }

  get isFree(): boolean {
    return this.free;
  }

  /** Begin met rondkijken. De duif houdt zijn richting. */
  start(): void {
    this.free = true;
  }

  stop(): void {
    if (!this.free) return;
    this.free = false;
    // Via de kortste kant terug, ook na meer dan een half rondje.
    this.aside = Math.atan2(Math.sin(this.aside), Math.cos(this.aside));
  }

  /** Beweging van de muis, al omgerekend naar hoeken. */
  turn(yaw: number, pitch: number): void {
    if (this.free) {
      this.aside += yaw;
      this.asidePitch = clampPitch(this.pitch + this.asidePitch + pitch) - this.pitch;
    } else {
      this.heading += yaw;
      this.pitch = clampPitch(this.pitch + pitch);
    }
  }

  update(dt: number): void {
    if (this.free) return;
    const left = Math.exp(-dt * RETURN_SPEED);
    this.aside *= left;
    this.asidePitch *= left;
  }

  /** Zet duif en camera meteen in deze richting. */
  face(yaw: number): void {
    this.heading = yaw;
    this.free = false;
    this.aside = this.asidePitch = 0;
  }
}
