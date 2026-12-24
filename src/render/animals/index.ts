import type { AnimalKind } from '../../sim/animals';
import type { AnimalModel } from './animal';
import { ChickenModel, henShapes, roosterShape } from './chicken';
import { FrogModel, frogParts } from './frog';
import { hairBlock } from './fur';
import { HedgehogModel, hedgehogParts } from './hedgehog';
import { PigeonModel, pigeonShape } from './pigeon';
import { plumageMaterial } from './plumage';
import { RabbitModel, rabbitParts } from './rabbit';
import type { Gradual } from './steps';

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

/**
 * Een vogel heeft duizenden veren en een konijn een geboetseerd lijf, en dat uitrekenen duurt even. Vooraan staat wat je
 * het eerst ziet: iedereen begint als duif.
 */
const SHAPES: readonly Gradual<unknown>[] = [
  pigeonShape, henShapes, roosterShape, hairBlock, rabbitParts.brown, rabbitParts.white, rabbitParts.dutch, rabbitParts.lop, hedgehogParts, frogParts,
];
/** Zoveel milliseconden van elk beeld gaan naar dieren die er nog niet zijn. */
const BUDGET = 4;

/** Maakt plaatjes en vormen klaar terwijl het spel loopt, elk beeld een stukje. Zo hapert het niet als er een nieuw dier landt. */
export function prepareAnimals(): void {
  plumageMaterial();
  const waiting = [...SHAPES];
  const next = () => {
    const end = performance.now() + BUDGET;
    while (waiting.length > 0 && performance.now() < end) if (waiting[0]!.advance()) waiting.shift();
    if (waiting.length > 0) requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
}
