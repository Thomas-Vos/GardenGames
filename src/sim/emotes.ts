import { isBird, type AnimalKind } from './animals';

/** 1 is kop schudden, 2 is dansen, 3 is iets wat bij het dier past en 4 is een rondje draaien. Alleen beeld: de spelregels merken er niets van. */
export const EMOTES = [1, 2, 3, 4] as const;
export type Emote = (typeof EMOTES)[number];

/** Zoveel seconden duurt elke emote. */
export const EMOTE_TIME: Record<Emote, number> = { 1: 1.5, 2: 4, 3: 2.4, 4: 1.3 };
/** Zoveel seconden zitten er minstens tussen het begin van twee emotes. Zo kan niemand ze razendsnel herhalen. */
export const EMOTE_PAUSE = 0.6;

export interface EmoteState {
  /** Aantal emotes tot nu toe. Zo mist niemand er een, ook niet bij een haperende verbinding. */
  emotes: number;
  /** De emote die nu bezig is, of 0. */
  emote: Emote | 0;
  /** Seconden sinds het begin van de laatste emote. Is er geen bezig, dan telt dit niet verder dan `EMOTE_PAUSE`. */
  emoteTime: number;
}

export const NO_EMOTE: EmoteState = { emotes: 0, emote: 0, emoteTime: 0 };

export const isEmote = (value: unknown): value is Emote => (EMOTES as readonly unknown[]).includes(value);

/** Eén stap verder. `free` is waar als het dier op de grond staat en verder niets doet; anders stopt de emote meteen. */
export function stepEmote({ emotes, emote, emoteTime }: EmoteState, wanted: Emote | undefined, free: boolean, step: number): EmoteState {
  const time = emoteTime + step;
  if (free && wanted && time >= EMOTE_PAUSE) return { emotes: emotes + 1, emote: wanted, emoteTime: 0 };
  if (free && emote && time < EMOTE_TIME[emote]) return { emotes, emote, emoteTime: time };
  return { emotes, emote: 0, emoteTime: Math.min(EMOTE_PAUSE, time) };
}

/** Wat een dier bij emote 3 doet. */
export type Trick = 'wings' | 'ears' | 'tongue' | 'nose';

export const trickOf = (kind: AnimalKind): Trick =>
  isBird(kind) ? 'wings' : kind === 'frog' ? 'tongue' : kind === 'hedgehog' ? 'nose' : 'ears';
