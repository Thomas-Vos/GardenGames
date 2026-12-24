import type { Recipe } from '../baker';
import { masonry } from './masonry';
import { ground } from './ground';
import { timber } from './timber';

/** Alle oppervlakken, op naam. Bekijk er een met `npm run foto -- oppervlak-baksteenRood`. */
const all = { ...masonry, ...ground, ...timber } satisfies Record<string, Recipe>;

export type SurfaceName = keyof typeof all;
export const recipes: Record<SurfaceName, Recipe> = all;
