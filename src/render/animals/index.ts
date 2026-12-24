import type { AnimalKind } from '../../sim/animals';
import type { AnimalModel } from './animal';
import { ChickenModel, chickenShape } from './chicken';
import { FrogModel } from './frog';
import { HedgehogModel } from './hedgehog';
import { PigeonModel, pigeonShape } from './pigeon';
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

/** Een vogel heeft duizenden veren, en die uitrekenen duurt even. */
const SHAPES = [pigeonShape, () => chickenShape('brown'), () => chickenShape('white'), () => chickenShape('black'), () => chickenShape('rooster')];

/** Maakt plaatjes en vormen klaar terwijl het spel laadt, zodat het niet hapert als er een nieuw dier landt. */
export function prepareAnimals(): void {
  plumageMaterial();
  const waiting = [...SHAPES];
  const next = () => {
    waiting.shift()?.();
    if (waiting.length > 0) setTimeout(next, 30);
  };
  setTimeout(next, 30);
}
