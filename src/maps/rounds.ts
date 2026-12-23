import type { GameMode } from '../sim/modes';
import { hideHouse } from './hideHouse';
import { orchard, petrykOrchard } from './orchard';
import type { GameMap } from './types';
import { yard } from './yard';

/** Op welke map je elke gamemode speelt. Een andere map kies je alleen hier; host en gast gebruiken allebei deze lijst. */
export const roundMaps = {
  impostor: orchard,
  petryk: petrykOrchard,
  hide: hideHouse,
  ffa: yard,
  tag: yard,
} satisfies Record<GameMode, GameMap>;
