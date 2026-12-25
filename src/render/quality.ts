import { loadSettings, type QualityChoice } from '../settings';
import { COMPUTER_SLOW, COMPUTER_STEPS, PHONE_SLOW, PHONE_STEPS, type Step } from './sharpness';

/** Hoe rijk het beeld is. Een telefoon krijgt `laag`, een computer met een eenvoudige videokaart `middel`, en de rest `hoog`. */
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

/** Een videokaart die in de processor zit, of helemaal geen. Die redt de rijkste tuin niet. */
function isModest(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return /Intel(?!.*\bArc\b)|Radeon\(TM\)( Vega \d+)? Graphics|SwiftShader|llvmpipe|Basic Render/i.test(name);
}

let automatic: Tier | null = null;

/** Wat het spel zelf bij dit apparaat vindt passen. */
export function automaticTier(): Tier {
  // In de tests is er geen scherm. Daar controleren we de rijkste tuin.
  if (typeof matchMedia === 'undefined' || typeof location === 'undefined') return 'hoog';
  return (automatic ??= matchMedia('(pointer: coarse)').matches ? 'laag' : isModest() ? 'middel' : 'hoog');
}

/** Wat je met deze keuze te zien krijgt. */
export const tierOf = (choice: QualityChoice): Tier => (choice === 'auto' ? automaticTier() : choice);

/** Vraagt deze keuze meer van het apparaat dan het spel zelf zou doen? */
export const isDaring = (choice: QualityChoice): boolean => TIERS[tierOf(choice)].detail > TIERS[automaticTier()].detail;

function choose(): Tier {
  const wanted = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('beeld');
  if (wanted !== null && Object.hasOwn(TIERS, wanted)) return wanted as Tier;
  return tierOf(loadSettings().settings.quality);
}

let chosen: Quality | null = null;

/**
 * Staat vast zolang de pagina open is, want de tuinen worden er één keer voor gebouwd. Wat in het adres staat, gaat voor
 * de instelling: uitproberen kan met `?beeld=laag`, `middel` of `hoog`.
 */
export const quality = (): Quality => (chosen ??= TIERS[choose()]);
