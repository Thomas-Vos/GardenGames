import type { GameMap, Interactable } from '../maps/types';

/** Het dichtstbijzijnde voorwerp dat je vanaf deze plek kunt gebruiken. */
export function nearestInteractable(map: GameMap, x: number, z: number): Interactable | null {
  let best: Interactable | null = null;
  let bestDistance = Infinity;
  for (const item of map.interactables) {
    const distance = Math.hypot(item.x - x, item.z - z);
    if (distance <= item.reach && distance < bestDistance) {
      best = item;
      bestDistance = distance;
    }
  }
  return best;
}
