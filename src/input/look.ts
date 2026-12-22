import { wrapAngle } from '../sim/pigeon';

const MIN_PITCH = -0.45;
const MAX_PITCH = 1.15;
/** Hoe snel de camera terugdraait: na een kwart seconde is hij er vrijwel. */
const RETURN_SPEED = 14;

/**
 * Zoveel radialen wijst de invoer hooguit voor je dier uit. Ruim onder een half rondje, want daarna is
 * de kortste weg ineens de andere kant op.
 */
const MAX_LEAD = 2;
/** Zoveel draai je terug voordat je dier omkeert. Een muis veert na een ruk soms een klein stukje terug. */
const TURN_BACK = 0.3;
/** Meer dan dit draait een dier nooit in één stap. Dan is het ergens anders neergezet. */
const MAX_STEP = 0.5;

const FULL_TURN = Math.PI * 2;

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
  /** Hoever je dier nog moet draaien, met de kant erbij. Dat kan meer dan een half rondje zijn. */
  private ahead = 0;
  /** Hoever je alweer de andere kant op gedraaid bent. */
  private back = 0;
  /** Waar je dier bij de vorige stap heen keek, of null als dat nog niet bekend is. */
  private body: number | null = null;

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
      this.ahead += yaw;
      this.back = Math.max(0, this.back - yaw * Math.sign(this.ahead));
      this.pitch = clampPitch(this.pitch + pitch);
    }
  }

  /**
   * De richting voor de volgende stap van je dier, dat nu naar `body` kijkt. Een dier draait de kortste
   * kant op. Draai je de camera sneller dan het dier kan bijhouden, dan wijst dit nog steeds de kant op
   * die jij draaide. Hele rondjes slaat het over.
   */
  steer(body: number): number {
    const shortest = wrapAngle(this.heading - body);
    const moved = this.body !== null && Math.abs(wrapAngle(body - this.body)) > MAX_STEP;
    // Welke van de wegen naar dezelfde richting past het best bij wat je zelf gedraaid hebt?
    this.ahead = (shortest + Math.round((this.ahead - shortest) / FULL_TURN) * FULL_TURN) % FULL_TURN;
    if (moved || (Math.abs(this.ahead) > Math.PI && this.back > TURN_BACK)) this.ahead = shortest;
    this.body = body;
    return Math.abs(this.ahead) > MAX_LEAD ? body + Math.sign(this.ahead) * MAX_LEAD : this.heading;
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
    this.body = null;
    this.ahead = this.back = 0;
  }
}
