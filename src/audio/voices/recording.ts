import type { AnimalKind } from '../../sim/animals';
import type { Random, Render, Samples, Voice } from './voice';

/** Bij welke gebeurtenissen een dier geluid maakt. */
export const MOMENTS = ['eat', 'step', 'jump', 'startle', 'calls'] as const;
export type Moment = (typeof MOMENTS)[number];

/** Vooraf berekende geluiden van één dier. */
export interface Recording {
  kind: AnimalKind;
  pause: Voice['pause'];
  sounds: Readonly<Record<Moment, Samples[]>>;
}

/** Van elk soort geluid minstens zoveel opnames, zodat je niet steeds dezelfde hoort. */
const TAKES = 4;

/** Neemt elk geluid even vaak op, want wat vaker in de lijst staat, hoort ook vaker te klinken. */
function takes(renders: readonly Render[], rate: number, random: Random): Samples[] {
  const rounds = Math.ceil(TAKES / Math.max(1, renders.length));
  return Array.from({ length: rounds }, () => renders.map((render) => render(rate, random))).flat();
}

export function record(kind: AnimalKind, voice: Voice, rate: number, random: Random): Recording {
  const sounds = Object.fromEntries(MOMENTS.map((moment) => [moment, takes(voice[moment], rate, random)])) as Recording['sounds'];
  return { kind, pause: voice.pause, sounds };
}
