import type { Tier } from './render/quality';
import { DEFAULT_ANIMAL, isAnimalKind, type AnimalKind } from './sim/animals';
import { DEFAULT_NAME, cleanName } from './sim/lobby';

export type Shoulder = 'left' | 'right';
/** Bij `auto` kiest het spel zelf wat bij je apparaat past. */
export const QUALITY_CHOICES = ['auto', 'laag', 'middel', 'hoog'] as const satisfies readonly ('auto' | Tier)[];
export type QualityChoice = (typeof QUALITY_CHOICES)[number];

export interface Settings {
  name: string;
  /** 0 tot 1. */
  volume: number;
  /** 1 is normaal. */
  sensitivity: number;
  /** Over welke schouder je kijkt. */
  shoulder: Shoulder;
  /** Het dier dat je bent. */
  animal: AnimalKind;
  /** Hoe rijk het beeld is. Geldt vanaf de volgende keer laden. */
  quality: QualityChoice;
}

const KEY = 'garden-games-settings';
export const SENSITIVITY = { min: 0.3, max: 3 };

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Geeft ook aan of de speler al eerder een naam gekozen heeft. */
export function loadSettings(): { settings: Settings; isNew: boolean } {
  let saved: Partial<Record<keyof Settings, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) saved = parsed;
  } catch {
    // Kapotte of geblokkeerde opslag: begin opnieuw.
  }
  const hasName = typeof saved.name === 'string';
  return {
    isNew: !hasName,
    settings: {
      name: hasName ? cleanName(saved.name as string) : DEFAULT_NAME,
      volume: clamp(saved.volume, 0, 1, 0.6),
      sensitivity: clamp(saved.sensitivity, SENSITIVITY.min, SENSITIVITY.max, 1),
      shoulder: saved.shoulder === 'left' ? 'left' : 'right',
      animal: isAnimalKind(saved.animal) ? saved.animal : DEFAULT_ANIMAL,
      quality: QUALITY_CHOICES.find((choice) => choice === saved.quality) ?? 'auto',
    },
  };
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Privévenster zonder opslag: de instellingen gelden dan alleen nu.
  }
}
