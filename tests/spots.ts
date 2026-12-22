import type { GameMap } from '../src/maps/types';
import { PIGEON_RADIUS, resolveCollisions } from '../src/sim/pigeon';

/** Vrije plekken op het gras van een map, los van elkaar en ver van het midden. Zo hangt een test niet af van één map. */
export function openSpots(map: GameMap, count: number): { x: number; z: number }[] {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const spots: { x: number; z: number }[] = [];
  for (let z = minZ + 0.5; z < maxZ && spots.length < count; z += 0.25) {
    for (let x = minX + 0.5; x < maxX && spots.length < count; x += 0.25) {
      const free = resolveCollisions(x, z, PIGEON_RADIUS + 0.2, map, map.terrain(x, z));
      if (free.x !== x || free.z !== z || Math.hypot(x, z) < 2.5) continue;
      if (spots.every((other) => Math.hypot(other.x - x, other.z - z) > 1)) spots.push({ x, z });
    }
  }
  return spots;
}
