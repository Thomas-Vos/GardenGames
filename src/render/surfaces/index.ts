import type { Recipe } from '../baker';
import { fabric } from './fabric';
import { foliage } from './foliage';
import { ground } from './ground';
import { hard } from './hard';
import { hide } from './hide';
import { indoor } from './indoor';
import { masonry } from './masonry';
import { plumage } from './plumage';
import { roof } from './roof';
import { timber } from './timber';
import { pondside } from './water';

/** Alle oppervlakken, op naam. Bekijk er een met `npm run foto -- oppervlak-baksteenRood`. */
const all = { ...masonry, ...roof, ...timber, ...ground, ...fabric, ...hard, ...hide, ...indoor, ...plumage, ...foliage, ...pondside } satisfies Record<string, Recipe>;

export type SurfaceName = keyof typeof all;
export const recipes: Record<SurfaceName, Recipe> = all;
