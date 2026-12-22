/** Geeft willekeurige getallen van 0 tot 1. In tests met een vast begin, zodat elk geluid herhaalbaar is. */
export type Random = () => number;

/** Losse geluidspunten tussen -1 en 1. */
export type Samples = Float32Array<ArrayBuffer>;

/** Berekent één geluid. Werkt zonder browser, dus ook in tests. */
export type Render = (rate: number, random: Random) => Samples;

/** Alle geluiden van een dier. Van elk soort zijn er een paar, zodat het niet steeds hetzelfde klinkt. */
export interface Voice {
  /** Wat het dier uit zichzelf af en toe laat horen. */
  calls: readonly Render[];
  /** Pikken, knabbelen of happen. Kort, want eten duurt 0,4 seconde. */
  eat: readonly Render[];
  /** Schrikken bij het opspringen. */
  startle: readonly Render[];
  /** Een gewone sprong. Vogels fladderen, de rest springt zonder geluid. */
  jump: readonly Render[];
  /** Eén pas of huppel op het gras, heel zacht. */
  step: readonly Render[];
  /** Hoe vaak het dier uit zichzelf geluid maakt: kortste en langste stilte in seconden. */
  pause: readonly [number, number];
}
