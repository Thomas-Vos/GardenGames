import { wrapAngle } from '../sim/pigeon';

const MIN_PITCH = -0.45;
const MAX_PITCH = 1.15;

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

/** Waar de camera kijkt. De kop van je dier draait daarheen, en zo nodig zijn lijf ook. */
export class Look {
  heading = 0;
  pitch = 0.24;
  /** Hoever de kop van je dier nog moet draaien, met de kant erbij. Dat kan meer dan een half rondje zijn. */
  private ahead = 0;
  /** Hoever je alweer de andere kant op gedraaid bent. */
  private back = 0;
  /** Waar je dier bij de vorige stap heen keek, of null als dat nog niet bekend is. */
  private before: number | null = null;

  /** Beweging van de muis, al omgerekend naar hoeken. */
  turn(yaw: number, pitch: number): void {
    this.heading += yaw;
    this.ahead += yaw;
    this.back = Math.max(0, this.back - yaw * Math.sign(this.ahead));
    this.pitch = clampPitch(this.pitch + pitch);
  }

  /**
   * De richting voor de volgende stap van je dier, waarvan de kop nu naar `from` wijst. Een dier draait de kortste
   * kant op. Draai je de camera sneller dan het dier kan bijhouden, dan wijst dit nog steeds de kant op
   * die jij draaide. Hele rondjes slaat het over.
   */
  steer(from: number): number {
    const shortest = wrapAngle(this.heading - from);
    const moved = this.before !== null && Math.abs(wrapAngle(from - this.before)) > MAX_STEP;
    // Welke van de wegen naar dezelfde richting past het best bij wat je zelf gedraaid hebt?
    this.ahead = (shortest + Math.round((this.ahead - shortest) / FULL_TURN) * FULL_TURN) % FULL_TURN;
    if (moved || (Math.abs(this.ahead) > Math.PI && this.back > TURN_BACK)) this.ahead = shortest;
    this.before = from;
    return Math.abs(this.ahead) > MAX_LEAD ? from + Math.sign(this.ahead) * MAX_LEAD : this.heading;
  }

  /** Kijkt meteen in deze richting. */
  face(yaw: number): void {
    this.heading = yaw;
    this.before = null;
    this.ahead = this.back = 0;
  }
}
