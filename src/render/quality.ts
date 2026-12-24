import { COMPUTER_SLOW, COMPUTER_STEPS, PHONE_SLOW, PHONE_STEPS, type Step } from './sharpness';

/** Hoe rijk het beeld is. Een telefoon krijgt `laag`, een computer begint bij `hoog`. */
export type Tier = 'laag' | 'middel' | 'hoog';

export interface Quality {
  readonly tier: Tier;
  /** Beeldpunten langs de zijde van een oppervlak uit src/render/surfaces. */
  readonly texture: number;
  readonly shadow: number;
  /** Zoveel metingen neemt de rand van een schaduw. Meer is zachter. */
  readonly shadowTaps: number;
  /** Eerst naar een beeld met hoog contrast tekenen, met nabewerking zoals gloed en omgevingsschaduw. */
  readonly post: boolean;
  /** Deel van het gras, de blaadjes en andere kleine dingen dat er staat. */
  readonly detail: number;
  /** Van mooi naar snel, voor als het beeld hapert. Zie `Sharpness`. */
  readonly steps: readonly Step[];
  /** Zoveel seconden mag een beeld hoogstens duren voordat we het haperen noemen. */
  readonly slowFrame: number;
}

const TIERS: Record<Tier, Quality> = {
  laag: { tier: 'laag', texture: 512, shadow: 1536, shadowTaps: 5, post: false, detail: 0.35, steps: PHONE_STEPS, slowFrame: PHONE_SLOW },
  middel: { tier: 'middel', texture: 1024, shadow: 2048, shadowTaps: 10, post: true, detail: 0.65, steps: COMPUTER_STEPS.slice(1), slowFrame: COMPUTER_SLOW },
  hoog: { tier: 'hoog', texture: 1024, shadow: 4096, shadowTaps: 16, post: true, detail: 1, steps: COMPUTER_STEPS, slowFrame: COMPUTER_SLOW },
};

function choose(): Tier {
  // In de tests is er geen scherm. Daar controleren we de rijkste tuin.
  if (typeof matchMedia === 'undefined' || typeof location === 'undefined') return 'hoog';
  const wanted = new URLSearchParams(location.search).get('beeld');
  if (wanted !== null && wanted in TIERS) return wanted as Tier;
  return matchMedia('(pointer: coarse)').matches ? 'laag' : 'hoog';
}

let chosen: Quality | null = null;

/** Staat vast zolang de pagina open is. Uitproberen kan met `?beeld=laag`, `middel` of `hoog` in het adres. */
export const quality = (): Quality => (chosen ??= TIERS[choose()]);
