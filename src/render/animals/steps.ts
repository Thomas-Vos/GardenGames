/** Rekenwerk in stukjes: na elke `yield` mag er eerst iets anders gebeuren, zoals een beeld tekenen. Aan het eind komt het resultaat. */
export type Steps<T> = Generator<undefined, T, undefined>;

/** Rekent alles in één keer uit. */
export function atOnce<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** Giet lijsten achter elkaar in één rij getallen voor de videokaart. */
export function* pour<T extends Float32Array | Uint32Array | Uint16Array | Uint8Array>(row: T, ...lists: readonly (readonly number[])[]): Steps<T> {
  let at = 0;
  for (const list of lists) for (let i = 0; i < list.length; i++) {
    row[at++] = list[i]!;
    if (at % 16384 === 0) yield;
  }
  return row;
}

/** Iets dat rustig aan gemaakt wordt. Wie er eerder om vraagt, krijgt het meteen: dan rekenen we de rest in één keer uit. */
export class Gradual<T> {
  private steps: Steps<T> | null = null;
  private made: { value: T } | null = null;

  constructor(private readonly make: () => Steps<T>) {}

  /** Doet één stukje. Geeft true terug als het af is. */
  advance(): boolean {
    if (this.made) return true;
    const { done, value } = (this.steps ??= this.make()).next();
    if (!done) return false;
    this.made = { value };
    this.steps = null;
    return true;
  }

  get(): T {
    while (!this.advance());
    return this.made!.value;
  }

  /** Voor werk dat op dit werk wacht. */
  *wait(): Steps<T> {
    while (!this.advance()) yield;
    return this.get();
  }
}
