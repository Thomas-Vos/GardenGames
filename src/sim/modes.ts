import type { ImpostorInfo } from './impostor';
import type { PetrykInfo } from './petryk';

/** Alle gamemodes die de host kan kiezen. */
export const MODES = [
  { mode: 'impostor', name: 'Impostor Finder' },
  { mode: 'petryk', name: 'Petryk' },
] as const;

export type GameMode = (typeof MODES)[number]['mode'];

export const DEFAULT_MODE: GameMode = 'impostor';

export const isGameMode = (value: unknown): value is GameMode => MODES.some(({ mode }) => mode === value);

export const modeName = (mode: GameMode): string => MODES.find((entry) => entry.mode === mode)!.name;

/** Wat één speler over de ronde mag weten. */
export type RoundInfo = ImpostorInfo | PetrykInfo;
