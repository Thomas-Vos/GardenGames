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
  { ...full, ratio: 1.1 },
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

/** Zit er zoveel seconden tussen twee beelden, dan stond het spel stil, bijvoorbeeld omdat er een ander venster voor staat. */
const PAUSE = 0.5;

/** Zo vaak per seconde is vaak genoeg, ook als het scherm nog sneller kan. */
const FASTEST = 1 / 120;
/** Een scherm dat vaker ververst dan dit, noemen we snel. */
const SWIFT = 1 / 85;
/** Zoveel van de beelden mogen op een snel scherm te laat komen. */
const LATE = 0.25;

/**
 * Tekent eenvoudiger als een telefoon of computer het niet bijhoudt. Gaat nooit terug omhoog, anders wisselt het steeds.
 * Met één uitzondering: helpt de hele ladder niets, dan houdt de browser het tempo zelf laag. Dan mag alles weer aan.
 *
 * Op een snel scherm (`chases`) mikt hij op 120 beelden per seconde. Daar levert hij wel wat scherpte voor in, maar geen
 * licht of schaduw: is dat niet genoeg, dan is hij tevreden met een gewoon tempo.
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
  /** Zo snel ververst dit scherm, in seconden per beeld. Het kortste dat we een paar keer achter elkaar zagen. */
  private pace = Infinity;
  private readonly recent: number[] = [];
  private isChasing: boolean;
  /** Meer beeldpunten per pixel worden er niet getekend, hoe scherp het scherm ook is. Hangt af van de maat van het venster. */
  most = Infinity;

  /** `deviceRatio` verandert als je het venster naar een ander scherm sleept. */
  constructor(public deviceRatio: number, private readonly steps: readonly Step[] = PHONE_STEPS, private readonly slowFrame = PHONE_SLOW, chases = false) {
    this.isChasing = chases;
  }

  get step(): Step {
    return this.steps[this.at]!;
  }

  get ratio(): number {
    return Math.min(this.deviceRatio, this.step.ratio, this.most);
  }

  /** Ververst dit scherm zo vaak dat je het niet ziet als iets maar om het andere beeld meebeweegt? */
  get isSwift(): boolean {
    return this.pace < SWIFT;
  }

  /** Er wordt een andere tuin geladen: haperen hoort daar even bij. */
  rest(): void {
    this.frames = this.slow = this.time = 0;
    this.skip = LOADING;
  }

  /** Kijkt hoe snel het scherm is, met de echte tijd sinds het vorige beeld. Hoort bij elk beeld, ook als er nog geladen wordt. */
  watch(dt: number): void {
    // Een browser tekent een venster dat je niet ziet soms maar één keer per seconde. Dat is geen trage computer.
    if (dt > PAUSE) this.rest();
    const { recent } = this;
    recent.push(dt);
    if (recent.length < 9) return;
    recent.shift();
    // Eén kort beeld komt soms na een lang beeld. Drie van de acht is geen toeval meer.
    this.pace = Math.min(this.pace, Math.max(0.003, [...recent].sort((a, b) => a - b)[2]!));
  }

  /** Geeft waar terug als `step` veranderd is. */
  frame(dt: number): boolean {
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    const chases = this.isChasing && this.isSwift;
    this.frames++;
    this.time += dt;
    if (dt > (chases ? Math.max(this.pace, FASTEST) * 1.5 : this.slowFrame)) this.slow++;
    if (this.frames < WINDOW) return false;
    const isSlow = this.slow >= (chases ? WINDOW * LATE : TOO_MANY);
    const average = this.time / this.frames;
    this.frames = this.slow = this.time = 0;
    if (!isSlow || this.isSettled) return false;
    if (chases && average < this.slowFrame) {
      const next = this.nextStep();
      if (next !== null && sameLook(this.steps[next]!, this.step)) {
        this.at = next;
        return true;
      }
      this.isChasing = false;
      return false;
    }
    this.before ??= average;
    const next = this.nextStep();
    if (next === null) {
      this.isSettled = true;
      if (this.before > CAPPED || average < this.before * 0.9) return false;
      this.at = 0;
      return true;
    }
    this.at = next;
    return true;
  }

  /** De eerste stap hierna die op dit scherm iets verandert, of null als we onderaan de ladder staan. */
  private nextStep(): number | null {
    for (let i = this.at + 1; i < this.steps.length; i++) {
      const step = this.steps[i]!;
      if (Math.min(this.deviceRatio, step.ratio, this.most) !== this.ratio || !sameLook(step, this.step)) return i;
    }
    return null;
  }
}

const sameLook = (a: Step, b: Step) => a.shafts === b.shafts && a.occlusion === b.occlusion && a.samples === b.samples && a.lens === b.lens;
