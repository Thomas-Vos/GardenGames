import type { AnimalKind } from '../../sim/animals';
import { hen, pigeon, rooster } from './birds';
import { frog, hedgehog, rabbit } from './ground';
import type { Voice } from './voice';

/** Welke stem bij welk dier hoort. */
export const VOICES: Readonly<Record<AnimalKind, Voice>> = {
  pigeon,
  'rabbit-brown': rabbit('brown'),
  'rabbit-white': rabbit('white'),
  'rabbit-dutch': rabbit('dutch'),
  'rabbit-lop': rabbit('lop'),
  'chicken-brown': hen('brown'),
  'chicken-white': hen('white'),
  'chicken-black': hen('black'),
  rooster,
  hedgehog,
  frog,
};
