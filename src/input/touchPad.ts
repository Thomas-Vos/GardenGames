/** Zover, in pixels, moet je duim voor gewoon lopen. Dit is ook de binnenste ring op het scherm. */
export const STICK_RADIUS = 46;
/** Hierbinnen sta je stil, zodat een trillende duim je dier niet laat lopen. */
const DEAD_ZONE = 0.18;
/** Vanaf hier loop je op volle snelheid. Ruim binnen de ring, want half lopen valt op tussen de andere dieren. */
const FULL_WALK = 0.7;
/** Duw je tot voorbij de ring, dan ren je. Terug naar lopen gaat iets later, anders wisselt het bij de grens steeds. */
const RUN_FROM = 1.35;
const RUN_UNTIL = 1.15;
/** Verder dan dit schuift de joystick mee met je duim. Zo keer je altijd snel om. */
const STICK_REACH = 1.75;

/** Korter en stiller dan dit is een tik, en geen veeg. */
const TAP_TIME = 0.25;
const TAP_DISTANCE = 10;

/** `stick` laat je lopen, `steer` draait je dier en `around` laat je alleen rondkijken. */
export type FingerRole = 'stick' | 'steer' | 'around';

interface Finger {
  role: FingerRole;
  x: number;
  y: number;
  /** Afgelegde weg in pixels. Een rondje terug naar het begin is dus geen tik. */
  travelled: number;
  since: number;
  mayTap: boolean;
}

/** Waar de joystick staat, om te tekenen. */
export interface Stick {
  x: number;
  y: number;
  /** De duim, gezien vanaf het midden. */
  dx: number;
  dy: number;
  running: boolean;
}

/** Houdt bij wat elke vinger doet. Weet niets van het scherm, dus de regels zijn los te testen. Tijden zijn in seconden. */
export class TouchPad {
  private readonly fingers = new Map<number, Finger>();
  private centerX = 0;
  private centerY = 0;
  private running = false;

  /** Een vinger op de tuin zelf: links lopen, rechts sturen. Er is maar één joystick, dus een tweede vinger links stuurt ook. */
  touch(id: number, x: number, y: number, width: number, now: number): void {
    const walks = x < width / 2 && !this.find('stick');
    this.press(id, x, y, walks ? 'stick' : 'steer', now, !walks);
  }

  /** Een vinger met een vaste taak, bijvoorbeeld op een knop. */
  press(id: number, x: number, y: number, role: FingerRole, now: number, mayTap = false): void {
    this.fingers.set(id, { role, x, y, travelled: 0, since: now, mayTap });
    if (role !== 'stick') return;
    [this.centerX, this.centerY] = [x, y];
    this.running = false;
  }

  /** Geeft terug hoeveel deze vinger de camera verschuift, of null als hij dat niet doet. */
  move(id: number, x: number, y: number): { dx: number; dy: number } | null {
    const finger = this.fingers.get(id);
    if (!finger) return null;
    const [dx, dy] = [x - finger.x, y - finger.y];
    Object.assign(finger, { x, y, travelled: finger.travelled + Math.hypot(dx, dy) });
    if (finger.role !== 'stick') return { dx, dy };

    const [offX, offY] = [x - this.centerX, y - this.centerY];
    const push = Math.hypot(offX, offY) / STICK_RADIUS;
    this.running = push > (this.running ? RUN_UNTIL : RUN_FROM);
    if (push > STICK_REACH) {
      this.centerX = x - (offX * STICK_REACH) / push;
      this.centerY = y - (offY * STICK_REACH) / push;
    }
    return null;
  }

  /** De vinger gaat omhoog. Waar als het een tik was. */
  lift(id: number, now: number): boolean {
    const finger = this.fingers.get(id);
    this.drop(id);
    return finger !== undefined && finger.mayTap && now - finger.since < TAP_TIME && finger.travelled < TAP_DISTANCE;
  }

  /** Het systeem nam de vinger over, bijvoorbeeld door een telefoontje. Dat is nooit een tik. */
  drop(id: number): void {
    this.fingers.delete(id);
  }

  clear(): void {
    this.fingers.clear();
  }

  get isLookingAround(): boolean {
    return this.find('around') !== undefined;
  }

  get stick(): Stick | null {
    const finger = this.find('stick');
    if (!finger) return null;
    return { x: this.centerX, y: this.centerY, dx: finger.x - this.centerX, dy: finger.y - this.centerY, running: this.running };
  }

  /** Vooruit en opzij, samen hooguit 1, of null als er niemand aan de joystick zit. */
  get walk(): { forward: number; right: number; sprint: boolean } | null {
    const { stick } = this;
    if (!stick) return null;
    const push = Math.hypot(stick.dx, stick.dy);
    const strength = Math.min(1, Math.max(0, (push / STICK_RADIUS - DEAD_ZONE) / (FULL_WALK - DEAD_ZONE)));
    if (strength === 0) return { forward: 0, right: 0, sprint: false };
    return { forward: (-stick.dy / push) * strength, right: (stick.dx / push) * strength, sprint: stick.running };
  }

  private find(role: FingerRole): Finger | undefined {
    return [...this.fingers.values()].find((finger) => finger.role === role);
  }
}
