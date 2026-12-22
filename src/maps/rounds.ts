import type { GameMode } from '../sim/modes';
import { hideHouse } from './hideHouse';
import { orchard, petrykOrchard } from './orchard';
import type { GameMap } from './types';

/** Op welke map je elke gamemode speelt. Een andere map kies je alleen hier; host en gast gebruiken allebei deze lijst. */
export const roundMaps = {
  impostor: orchard,
  petryk: petrykOrchard,
  hide: hideHouse,
  ffa: orchard,
} satisfies Record<GameMode, GameMap>;
