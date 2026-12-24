/** Van scherp naar grof: zoveel beeldpunten per pixel op een telefoon of tablet. */
const PHONE = [2, 1.5, 1.15];
/** Duurt een beeld langer dan dit, dan hapert het. Ruim boven 1/30, want zo snel tekent een telefoon in de spaarstand. */
const SLOW_FRAME = 0.042;
/** Zoveel beelden telt hij mee, en bij zoveel trage daarvan gaat hij een stap omlaag. */
const WINDOW = 90;
const TOO_MANY = 45;

/** Tekent grover als een telefoon of computer het niet bijhoudt. Gaat nooit terug omhoog, anders wisselt het steeds. */
export class Sharpness {
  private step = 0;
  private frames = 0;
  private slow = 0;

  constructor(private readonly deviceRatio: number, private readonly steps: readonly number[] = PHONE) {}

  get ratio(): number {
    return Math.min(this.deviceRatio, this.steps[this.step]!);
  }

  /** Geeft waar terug als `ratio` veranderd is. */
  frame(dt: number): boolean {
    this.frames++;
    if (dt > SLOW_FRAME) this.slow++;
    if (this.frames < WINDOW) return false;
    const drops = this.slow >= TOO_MANY && this.step < this.steps.length - 1;
    this.frames = this.slow = 0;
    if (!drops) return false;
    const before = this.ratio;
    this.step++;
    return this.ratio !== before;
  }
}
