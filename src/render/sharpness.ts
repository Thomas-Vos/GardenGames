/** Eén stap op de ladder van mooi naar snel. */
export interface Step {
  /** Zoveel beeldpunten per pixel van het scherm, hoogstens. */
  ratio: number;
  /** Zonnestralen in de lucht. */
  shafts?: boolean;
  /** Schaduw in hoeken en onder dingen. */
  occlusion?: boolean;
  /** Zoveel metingen per beeldpunt houden randen glad. */
  samples?: number;
  /** Gloed om felle dingen en een onscherpe verte. */
  lens?: boolean;
  /** Om de zoveel beelden wordt de schaduw opnieuw getekend. */
  shadowEvery?: number;
}

const full = { shafts: true, occlusion: true, samples: 4, lens: true, shadowEvery: 1 };
/** Een telefoon of tablet heeft geen nabewerking, dus daar telt alleen de scherpte. */
export const PHONE_STEPS: readonly Step[] = [{ ratio: 2 }, { ratio: 1.5 }, { ratio: 1.15 }];
/** Een computer gaat eerst grover tekenen en zet daarna de dure onderdelen een voor een uit. */
export const COMPUTER_STEPS: readonly Step[] = [
  { ...full, ratio: 2 },
  { ...full, ratio: 1.5 },
  { ...full, ratio: 1.25 },
  { ...full, ratio: 1 },
  { ...full, ratio: 1, shafts: false },
  { ...full, ratio: 1, shafts: false, occlusion: false },
  { ...full, ratio: 1, shafts: false, occlusion: false, samples: 2 },
  { ratio: 0.8, shafts: false, occlusion: false, samples: 2, lens: false, shadowEvery: 2 },
];

/** Duurt een beeld langer dan dit, dan hapert het. Ruim boven 1/30, want zo snel tekent een telefoon in de spaarstand. */
export const PHONE_SLOW = 0.042;
/** Een computer hoort 60 beelden per seconde te halen. */
export const COMPUTER_SLOW = 0.022;
/** Zoveel beelden telt hij mee, en bij zoveel trage daarvan gaat hij een stap omlaag. */
const WINDOW = 90;
const TOO_MANY = 45;
/** Zoveel beelden na het laden van een tuin tellen niet mee, want dan moet er nog van alles klaargezet worden. */
const LOADING = 45;
/** Trager dan dit komt door de computer zelf, en niet door een browser die 30 beelden per seconde genoeg vindt. */
const CAPPED = 0.037;

/**
 * Tekent eenvoudiger als een telefoon of computer het niet bijhoudt. Gaat nooit terug omhoog, anders wisselt het steeds.
 * Met één uitzondering: helpt de hele ladder niets, dan houdt de browser het tempo zelf laag. Dan mag alles weer aan.
 */
export class Sharpness {
  private at = 0;
  private frames = 0;
  private slow = 0;
  private time = 0;
  private skip = 0;
  /** Hoe lang een beeld duurde toen het voor het eerst te traag was. */
  private before: number | null = null;
  private isSettled = false;

  /** `deviceRatio` verandert als je het venster naar een ander scherm sleept. */
  constructor(public deviceRatio: number, private readonly steps: readonly Step[] = PHONE_STEPS, private readonly slowFrame = PHONE_SLOW) {}

  get step(): Step {
    return this.steps[this.at]!;
  }

  get ratio(): number {
    return Math.min(this.deviceRatio, this.step.ratio);
  }

  /** Er wordt een andere tuin geladen: haperen hoort daar even bij. */
  rest(): void {
    this.frames = this.slow = this.time = 0;
    this.skip = LOADING;
  }

  /** Geeft waar terug als `step` veranderd is. */
  frame(dt: number): boolean {
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    this.frames++;
    this.time += dt;
    if (dt > this.slowFrame) this.slow++;
    if (this.frames < WINDOW) return false;
    const isSlow = this.slow >= TOO_MANY;
    const average = this.time / this.frames;
    this.frames = this.slow = this.time = 0;
    if (!isSlow || this.isSettled) return false;
    this.before ??= average;
    if (this.at === this.steps.length - 1) {
      this.isSettled = true;
      if (this.before > CAPPED || average < this.before * 0.9) return false;
      this.at = 0;
      return true;
    }
    // Een stap die op dit scherm niets verandert, slaan we over.
    const { ratio } = this;
    do this.at++;
    while (this.at < this.steps.length - 1 && this.ratio === ratio && sameLook(this.step, this.steps[this.at - 1]!));
    return true;
  }
}

const sameLook = (a: Step, b: Step) => a.shafts === b.shafts && a.occlusion === b.occlusion && a.samples === b.samples && a.lens === b.lens;
