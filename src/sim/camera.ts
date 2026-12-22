import type { GameMap } from '../maps/types';
import { isOver } from './shape';

const WALL_MARGIN = 0.12;
/** Doek is dun. Zo blijft je dier ook onder de hangmat in beeld. */
const CLOTH_MARGIN = 0.05;
const MIN_HEIGHT = 0.12;
const SAMPLES = 24;

/**
 * Hoe ver de camera naar achteren kan zonder in een muur, de grond of een
 * voorwerp te komen. De richting is een eenheidsvector vanaf het doel.
 */
export function cameraDistance(
  map: GameMap,
  target: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number },
  wanted: number,
): number {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  let safe = 0;
  for (let i = 1; i <= SAMPLES; i++) {
    const distance = (wanted * i) / SAMPLES;
    const x = target.x + direction.x * distance;
    const y = target.y + direction.y * distance;
    const z = target.z + direction.z * distance;
    if (x < minX + WALL_MARGIN || x > maxX - WALL_MARGIN) break;
    if (z < minZ + WALL_MARGIN || z > maxZ - WALL_MARGIN) break;
    if (y < map.terrain(x, z) + MIN_HEIGHT) break;
    const blocked = map.colliders.some((c) => {
      const margin = c.cloth ? CLOTH_MARGIN : WALL_MARGIN;
      if (y > c.height + margin || y < (c.base ?? 0) - margin) return false;
      return isOver(c, x, z, margin);
    });
    if (blocked) break;
    safe = distance;
  }
  return safe;
}
