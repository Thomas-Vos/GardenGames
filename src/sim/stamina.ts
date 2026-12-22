/**
 * Hoe lang een dier kan rennen. Alles gaat in hele punten per stap van het spel, zodat host en gast
 * altijd precies op hetzelfde uitkomen, ook als er onderweg afgerond wordt.
 */
export interface Stamina {
  /** Punten die over zijn, van 0 tot FULL. */
  left: number;
  /** Helemaal leeg geweest: rennen kan pas weer vanaf TIRED_UNTIL. */
  tired: boolean;
  /** Zoveel seconden rennen zitten er in een vol balkje. */
  runTime: number;
  /** Hoe snel het balkje bijvult: 1 is gewoon, een half is twee keer zo langzaam. */
  refillPace: number;
}

/** Een vol balkje. Bij dit getal zijn alle kosten per stap hele punten. */
export const FULL = 16800;
export const TIRED_UNTIL = FULL / 3;
/** Seconden rennen met een vol balkje, als de gamemode niets anders zegt. */
export const RUN_TIME = 5;
/** Seconden tot een leeg balkje weer vol is. */
export const REFILL = { walking: 8, standing: 5 };
/** Een sprong kost evenveel als zoveel seconden rennen. */
export const JUMP_COST = 0.5;

/** Stappen per seconde: hetzelfde tempo als STEP in pigeon.ts. */
const STEPS = 30;
const perStep = (seconds: number) => Math.max(1, Math.round(FULL / (seconds * STEPS)));

export const freshStamina = (runTime = RUN_TIME, refillPace = 1): Stamina => ({ left: FULL, tired: false, runTime, refillPace });

/** Zonder stamina, zoals in de lobbytuin, kun je onbeperkt rennen. */
export const canRun = (stamina: Stamina | null): boolean => !stamina?.tired;

export type Effort = 'running' | 'walking' | 'standing';

/** Eén stap van het balkje. Springen kan altijd, ook met een leeg balkje. */
export function stepStamina(stamina: Stamina | null, effort: Effort, jumps: boolean): Stamina | null {
  if (!stamina) return null;
  const run = perStep(stamina.runTime);
  const change = (effort === 'running' ? -run : perStep(REFILL[effort] / stamina.refillPace)) - (jumps ? run * STEPS * JUMP_COST : 0);
  return withLeft(stamina, stamina.left + change);
}

/** Vult het balkje bij met een deel van een vol balkje. */
export const refill = (stamina: Stamina | null, share: number): Stamina | null =>
  stamina && withLeft(stamina, stamina.left + Math.round(FULL * share));

/** Een andere rol: het balkje blijft even vol, maar je rent er langer of korter mee. */
export const withRunTime = (stamina: Stamina | null, runTime: number): Stamina | null => stamina && { ...stamina, runTime };

function withLeft(stamina: Stamina, wanted: number): Stamina {
  const left = Math.min(FULL, Math.max(0, wanted));
  return { ...stamina, left, tired: left === 0 || (stamina.tired && left < TIRED_UNTIL) };
}
