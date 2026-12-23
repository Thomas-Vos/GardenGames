/** Zoveel taartpunten heeft het menu: vier emotes en sluiten. */
export const SLICES = 5;
/** Zo ver, in pixels, beweeg je de muis voordat er iets gekozen is. */
const DEAD_ZONE = 16;
/** Verder telt niet mee. Zo ben je altijd snel bij een andere punt. */
const REACH = 60;

/** De taartpunt in deze richting, van 1 tot en met 5. Punt 1 staat bovenaan en daarna gaat het met de klok mee. */
export function sliceAt(dx: number, dy: number): number {
  const turn = Math.atan2(dx, -dy) / (Math.PI * 2);
  return ((Math.round(turn * SLICES) + SLICES) % SLICES) + 1;
}

/** Een onzichtbare muis die in het midden van het menu begint. In het spel is er namelijk geen cursor. */
export class WheelPointer {
  private x = 0;
  private y = 0;

  /** Geeft de taartpunt terug waar je nu heen wijst, of null als je nog bijna in het midden bent. */
  move(dx: number, dy: number): number | null {
    this.x += dx;
    this.y += dy;
    const length = Math.hypot(this.x, this.y);
    if (length > REACH) {
      this.x *= REACH / length;
      this.y *= REACH / length;
    }
    return length < DEAD_ZONE ? null : sliceAt(this.x, this.y);
  }

  reset(): void {
    this.x = this.y = 0;
  }
}
