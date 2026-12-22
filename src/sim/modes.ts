import type { GameMap } from '../maps/types';
import type { FreeForAllInfo } from './freeForAll';
import type { HideInfo } from './hide';
import type { ImpostorInfo } from './impostor';
import type { PetrykInfo } from './petryk';
import type { PigeonInput } from './pigeon';
import type { Body } from './round';

/** Alle gamemodes die de host kan kiezen. */
export const MODES = [
  { mode: 'impostor', name: 'Impostor Finder' },
  { mode: 'petryk', name: 'Petryk' },
  { mode: 'hide', name: 'Hide & seek' },
  { mode: 'ffa', name: 'Free for All' },
] as const;

export type GameMode = (typeof MODES)[number]['mode'];

export const DEFAULT_MODE: GameMode = 'impostor';

export const isGameMode = (value: unknown): value is GameMode => MODES.some(({ mode }) => mode === value);

export const modeName = (mode: GameMode): string => MODES.find((entry) => entry.mode === mode)!.name;

/** Wat één speler over de ronde mag weten. */
export type RoundInfo = ImpostorInfo | PetrykInfo | HideInfo | FreeForAllInfo;

/** Wat de host van de regels van elke gamemode nodig heeft. */
export interface RoundGame {
  readonly map: GameMap;
  readonly bodies: Body[];
  /** Wordt hoger als de spelers iets nieuws moeten horen. */
  readonly version: number;
  bodyOf(player: number): Body | null;
  /** Alleen als niet iedereen alles mag zien: de dieren waarvan deze speler de plek mag weten. */
  visibleTo?(player: number): Body[];
  info(player: number): RoundInfo;
  control(player: number, input: PigeonInput): void;
  leave(player: number): void;
  tick(): void;
}
