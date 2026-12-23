import { layout } from '../maps/layout';
import type { GameMap } from '../maps/types';
import type { AnimalKind } from './animals';

/**
 * Het zandbad van de kippen en het graven van de konijnen. Alleen beeld en geluid: elke computer leidt het zelf af uit wat
 * er te zien is. De spelregels, de snelheid en het netwerk weten er niets van.
 */

/** Zoveel seconden staat een dier stil voordat het gaat liggen of graven. */
export const BATH_DELAY = 0.9;
/** Eerst even goed gaan zitten, dan pas schudden. */
const SETTLE_TIME = 0.5;
/** Na het schudden blijft ze even lekker liggen. */
const SHAKE_TIME = 1.5;
const SHAKE_EVERY = 3.1;
/** Zo ver blijft het midden van het dier van de rand van het zand. */
const EDGE = 0.1;
const STILL = 0.05;

/** Wat er van een dier te zien is, voor zover het hier telt. */
export interface Bather {
  x: number;
  y: number;
  z: number;
  speed: number;
  pecks: number;
  attacks?: number;
  life?: number;
  dead?: boolean;
  /** Een emote gaat voor. */
  emote?: number;
}

/** Konijnen graven in het zand, waar kippen erin baden. */
export const digs = (kind: AnimalKind): boolean => kind.startsWith('rabbit-');

export const likesSand = (kind: AnimalKind): boolean => kind === 'rooster' || kind.startsWith('chicken-') || digs(kind);

export function inSand(x: number, z: number): boolean {
  const { sandbox } = layout;
  const [sin, cos] = [Math.sin(sandbox.turn), Math.cos(sandbox.turn)];
  const [dx, dz] = [x - sandbox.x, z - sandbox.z];
  return Math.abs(dx * cos - dz * sin) < sandbox.width / 2 - EDGE && Math.abs(dx * sin + dz * cos) < sandbox.depth / 2 - EDGE;
}

/**
 * Hoeveel seconden een kip of konijn nu al stilstaat in het zand. Alles wat het doet zet hem meteen op nul.
 * `before` is hoe het er bij het vorige beeld bij stond, `floor` de hoogte van wat eronder ligt.
 */
export function restInSand(rest: number, kind: AnimalKind, before: Bather, now: Bather, floor: number, map: GameMap, dt: number): number {
  const still = Math.abs(now.speed) < STILL && now.y - floor < 0.03
    && now.pecks === before.pecks && now.attacks === before.attacks && now.life === before.life && !now.dead && !now.emote;
  return map.id === 'garden' && likesSand(kind) && still && inSand(now.x, now.z) ? rest + dt : 0;
}

export const isBathing = (rest: number): boolean => rest > BATH_DELAY;

/** Hoeveelste keer schudden dit is, vanaf 0. Nog niet begonnen is -1. */
export const shakeCount = (rest: number): number => Math.max(-1, Math.floor((rest - BATH_DELAY - SETTLE_TIME) / SHAKE_EVERY));

/** Hoe hard de kip nu schudt of het konijn graaft, van 0 tot 1. */
export function shakeAt(rest: number): number {
  const time = rest - BATH_DELAY - SETTLE_TIME;
  if (time < 0) return 0;
  const share = (time % SHAKE_EVERY) / SHAKE_TIME;
  return share < 1 ? Math.sin(share * Math.PI) ** 0.6 : 0;
}
