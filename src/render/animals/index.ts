import type { AnimalKind } from '../../sim/animals';
import type { AnimalModel } from './animal';
import { ChickenModel } from './chicken';
import { FrogModel } from './frog';
import { HedgehogModel } from './hedgehog';
import { PigeonModel } from './pigeon';
import { plumageMaterial } from './plumage';
import { RabbitModel } from './rabbit';

const MAKERS: Record<AnimalKind, () => AnimalModel> = {
  pigeon: () => new PigeonModel(),
  'rabbit-brown': () => new RabbitModel('brown'),
  'rabbit-white': () => new RabbitModel('white'),
  'rabbit-dutch': () => new RabbitModel('dutch'),
  'rabbit-lop': () => new RabbitModel('lop'),
  'chicken-brown': () => new ChickenModel('brown'),
  'chicken-white': () => new ChickenModel('white'),
  'chicken-black': () => new ChickenModel('black'),
  rooster: () => new ChickenModel('rooster'),
  hedgehog: () => new HedgehogModel(),
  frog: () => new FrogModel(),
};

export const createAnimal = (kind: AnimalKind): AnimalModel => MAKERS[kind]();

/** Bestelt de plaatjes van alle dieren, zodat ze klaar zijn voordat het eerste dier landt. */
export function prepareAnimals(): void {
  plumageMaterial();
}
