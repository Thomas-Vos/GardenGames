/** Zoveel milliseconden telt hij beelden voor één getal. Korter, en het getal flikkert. */
const MEASURE_TIME = 750;

/** Telt hoeveel beelden er per seconde echt getekend worden. */
export class FrameRate {
  private start: number | null = null;
  private frames = 0;

  /** Eén getekend beeld. Geeft af en toe een nieuw getal, en anders null. */
  frame(now: number): number | null {
    if (this.start === null) {
      this.start = now;
      return null;
    }
    this.frames++;
    const time = now - this.start;
    if (time < MEASURE_TIME) return null;
    const rate = Math.round((this.frames * 1000) / time);
    this.start = now;
    this.frames = 0;
    return rate;
  }

  /** Begint opnieuw, want in een verborgen tabblad staat het tekenen stil. */
  reset(): void {
    this.start = null;
    this.frames = 0;
  }
}
