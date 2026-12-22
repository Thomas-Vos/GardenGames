/** Alle dieren die in de menigte kunnen lopen. */
export const ANIMALS = [
  { kind: 'pigeon', name: 'Duif' },
  { kind: 'rabbit-brown', name: 'Bruin konijn' },
  { kind: 'rabbit-white', name: 'Wit konijn' },
  { kind: 'rabbit-dutch', name: 'Zwart-wit konijn' },
  { kind: 'rabbit-lop', name: 'Hangoorkonijn' },
  { kind: 'chicken-brown', name: 'Bruine kip' },
  { kind: 'chicken-white', name: 'Witte kip' },
  { kind: 'chicken-black', name: 'Zwarte kip' },
  { kind: 'rooster', name: 'Haan' },
  { kind: 'hedgehog', name: 'Egel' },
  { kind: 'frog', name: 'Kikker' },
] as const;

export type AnimalKind = (typeof ANIMALS)[number]['kind'];

export const DEFAULT_ANIMAL: AnimalKind = 'pigeon';

/** Vogels klapperen met hun vleugels als ze springen. */
export const isBird = (kind: AnimalKind): boolean => kind === 'pigeon' || kind === 'rooster' || kind.startsWith('chicken');

export const isAnimalKind = (value: unknown): value is AnimalKind => ANIMALS.some(({ kind }) => kind === value);

export const animalName = (kind: AnimalKind): string => ANIMALS.find((animal) => animal.kind === kind)!.name;
