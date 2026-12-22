import type { GameMode } from '../sim/modes';
import { hideHouse } from './hideHouse';
import { orchard, petrykOrchard } from './orchard';
import type { GameMap } from './types';

/** Op welke map je elke gamemode speelt. */
export const roundMaps: Record<GameMode, GameMap> = { impostor: orchard, petryk: petrykOrchard, hide: hideHouse };
