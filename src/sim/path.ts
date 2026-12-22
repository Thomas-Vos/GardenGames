import type { GameMap } from '../maps/types';
import { isClear, type Spot } from './bot';
import { PIGEON_RADIUS, resolveCollisions } from './pigeon';

/** Zijde van een vakje in meters. Klein genoeg voor een gangetje waar één dier door past. */
const CELL = 0.2;
/** Zoveel vakjes verderop zoekt hij nog naar vrij gras, voor wie ergens bovenop of tegenaan staat. */
const NEARBY = 8;

/** Een map in vakjes. Per vakje staat vast of een dier er op de grond kan staan. */
interface Grid {
  columns: number;
  rows: number;
  free: Uint8Array;
}

const grids = new WeakMap<GameMap, Grid>();

function gridOf(map: GameMap): Grid {
  const known = grids.get(map);
  if (known) return known;
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const columns = Math.ceil((maxX - minX) / CELL);
  const rows = Math.ceil((maxZ - minZ) / CELL);
  const free = Uint8Array.from({ length: columns * rows }, (_, i) => {
    const { x, z } = middleOf(map, columns, i);
    const pushed = resolveCollisions(x, z, PIGEON_RADIUS + 0.03, map, map.terrain(x, z));
    return Math.hypot(pushed.x - x, pushed.z - z) < 1e-6 ? 1 : 0;
  });
  const grid = { columns, rows, free };
  grids.set(map, grid);
  return grid;
}

function middleOf({ bounds }: GameMap, columns: number, cell: number): Spot {
  return { x: bounds.minX + ((cell % columns) + 0.5) * CELL, z: bounds.minZ + (Math.floor(cell / columns) + 0.5) * CELL };
}

/** Het dichtstbijzijnde vrije vakje bij een plek, of null als alles eromheen bezet is. */
function cellAt(map: GameMap, { columns, rows, free }: Grid, { x, z }: Spot): number | null {
  const column = Math.floor((x - map.bounds.minX) / CELL);
  const row = Math.floor((z - map.bounds.minZ) / CELL);
  let found: number | null = null;
  let best = Infinity;
  for (let r = Math.max(0, row - NEARBY); r <= Math.min(rows - 1, row + NEARBY); r++) {
    for (let c = Math.max(0, column - NEARBY); c <= Math.min(columns - 1, column + NEARBY); c++) {
      const cell = r * columns + c;
      if (!free[cell]) continue;
      const middle = middleOf(map, columns, cell);
      const distance = Math.hypot(middle.x - x, middle.z - z);
      if (distance < best) [found, best] = [cell, distance];
    }
  }
  return found;
}

const AROUND = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

/**
 * Waar een dier nu recht op af moet lopen om bij zijn doel te komen: het doel zelf als de weg vrij is,
 * en anders het verste punt van de route eromheen. Null als er geen route is. Werkt op elke map.
 */
export function nextStep(map: GameMap, from: Spot & { y?: number }, to: Spot): Spot | null {
  if (isClear(map, from, to)) return to;
  const grid = gridOf(map);
  const { columns, rows, free } = grid;
  const start = cellAt(map, grid, from);
  const goal = cellAt(map, grid, to);
  if (start === null || goal === null) return null;

  // Vanaf het doel terugzoeken. Dan wijst elk vakje naar het volgende op weg naar het doel.
  const next = new Int32Array(free.length).fill(-1);
  next[goal] = goal;
  const queue = [goal];
  for (let i = 0; i < queue.length && next[start] === -1; i++) {
    const cell = queue[i]!;
    const [column, row] = [cell % columns, Math.floor(cell / columns)];
    for (const [dc, dr] of AROUND) {
      const [c, r] = [column + dc, row + dr];
      if (c < 0 || c >= columns || r < 0 || r >= rows) continue;
      const other = r * columns + c;
      if (!free[other] || next[other] !== -1) continue;
      // Schuin alleen als er geen hoek afgesneden wordt.
      if (dc && dr && !(free[row * columns + c] && free[r * columns + column])) continue;
      next[other] = cell;
      queue.push(other);
    }
  }
  if (next[start] === -1) return null;

  let step = middleOf(map, columns, start);
  for (let cell = start; cell !== goal;) {
    cell = next[cell]!;
    const further = middleOf(map, columns, cell);
    if (!isClear(map, from, further)) break;
    step = further;
  }
  return step;
}
