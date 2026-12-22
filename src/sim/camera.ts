import type { Collider, GameMap } from '../maps/types';
import { toLocal } from './shape';

/** Zo blijft de camera zelf ook net buiten de muur, anders kijk je er dwars doorheen. */
const WALL_MARGIN = 0.08;
/** Doek is dun. Zo blijft je dier ook onder de hangmat in beeld. */
const CLOTH_MARGIN = 0.05;
const MIN_HEIGHT = 0.12;
/** De grond glooit zacht, dus daar is om de zoveel meter meten genoeg. */
const GROUND_STEP = 0.1;
/** Wat minder grond inneemt dan dit, zoals een paaltje, mag even tussen de camera en je dier staan. In vierkante meters. */
const SMALL = 0.06;

export interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * Hoe ver de camera vanaf het doel kan zonder in een muur, de grond of een voorwerp te
 * komen. De richting is een eenheidsvector. Dit is de precieze afstand tot het eerste
 * obstakel: met losse meetpunten verspringt het beeld als je langs een muur loopt.
 */
export function cameraDistance(map: GameMap, target: Point, direction: Point, wanted: number): number {
  let free = Math.min(wanted, distanceToEdge(map, target, direction));
  for (const c of sorted(map.colliders).walls) {
    if (isNear(c, target, free)) free = Math.min(free, passage(c, target, direction).from);
  }
  return distanceToGround(map, target, direction, free);
}

/** Iets kleins houdt de camera niet tegen, maar hij blijft er ook niet midden in hangen. */
export function besideSmall(map: GameMap, target: Point, direction: Point, distance: number): number {
  let free = distance;
  for (const c of sorted(map.colliders).small) {
    if (!isNear(c, target, distance)) continue;
    const { from, to } = passage(c, target, direction);
    if (from < distance && to > distance) free = Math.min(free, from);
  }
  return free;
}

type Sorted = { walls: Collider[]; small: Collider[] };
const known = new WeakMap<readonly Collider[], Sorted>();

function sorted(colliders: readonly Collider[]): Sorted {
  let result = known.get(colliders);
  if (!result) {
    const thin = colliders.filter((c) => !c.cloth && (c.kind === 'circle' ? Math.PI * c.r * c.r : 4 * c.halfW * c.halfD) < SMALL);
    const small = thin.filter((c) => !thin.some((other) => isJoined(c, other)));
    result = { walls: colliders.filter((c) => !small.includes(c)), small };
    known.set(colliders, result);
  }
  return result;
}

/** Smalle stukken vlak naast elkaar zijn samen iets groots, zoals de keukendeur en een rugleuning. */
function isJoined(a: Collider, b: Collider): boolean {
  const distance = Math.hypot(a.x - b.x, a.z - b.z);
  return distance > 0.02 && distance < (reach(a) + reach(b)) * 1.2;
}

const reach = (c: Collider) => (c.kind === 'circle' ? c.r : Math.max(c.halfW, c.halfD));

/** Snel en ruim geschat, want de meeste voorwerpen staan te ver weg om precies na te rekenen. */
function isNear(c: Collider, { x, z }: Point, distance: number): boolean {
  const far = distance + WALL_MARGIN + reach(c) * 1.5;
  return Math.abs(c.x - x) < far && Math.abs(c.z - z) < far;
}

type Passage = { from: number; to: number };
const MISSED: Passage = { from: Infinity, to: Infinity };

/** Waar een rechte lijn een voorwerp in en weer uit gaat, met de marge eromheen. */
function passage(c: Collider, start: Point, direction: Point): Passage {
  const margin = c.cloth ? CLOTH_MARGIN : WALL_MARGIN;
  const { dx, dz } = toLocal(c, start.x, start.z);
  const ahead = toLocal(c, start.x + direction.x, start.z + direction.z);
  const [stepX, stepZ] = [ahead.dx - dx, ahead.dz - dz];
  let { from, to } = between(start.y, direction.y, (c.base ?? -Infinity) - margin, c.height + margin);
  const enter = (side: Passage) => {
    from = Math.max(from, side.from);
    to = Math.min(to, side.to);
  };
  if (c.kind === 'circle') enter(throughCircle(dx, dz, stepX, stepZ, c.r + margin));
  else {
    enter(between(dx, stepX, -c.halfW - margin, c.halfW + margin));
    enter(between(dz, stepZ, -c.halfD - margin, c.halfD + margin));
  }
  return from >= to || to <= 0 ? MISSED : { from: Math.max(0, from), to };
}

/** Wanneer een waarde die gelijkmatig verandert tussen twee grenzen zit. */
function between(start: number, step: number, low: number, high: number): Passage {
  if (Math.abs(step) < 1e-9) return start > low && start < high ? { from: -Infinity, to: Infinity } : MISSED;
  const a = (low - start) / step;
  const b = (high - start) / step;
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

function throughCircle(dx: number, dz: number, stepX: number, stepZ: number, reach: number): Passage {
  const length = stepX * stepX + stepZ * stepZ;
  const inside = dx * dx + dz * dz - reach * reach;
  if (length < 1e-12) return inside < 0 ? { from: -Infinity, to: Infinity } : MISSED;
  const middle = -(dx * stepX + dz * stepZ) / length;
  const square = middle * middle - inside / length;
  if (square <= 0) return MISSED;
  const half = Math.sqrt(square);
  return { from: middle - half, to: middle + half };
}

function distanceToEdge({ bounds }: GameMap, start: Point, direction: Point): number {
  const x = between(start.x, direction.x, bounds.minX + WALL_MARGIN, bounds.maxX - WALL_MARGIN);
  const z = between(start.z, direction.z, bounds.minZ + WALL_MARGIN, bounds.maxZ - WALL_MARGIN);
  return Math.max(0, Math.min(x.to, z.to));
}

function distanceToGround(map: GameMap, start: Point, direction: Point, wanted: number): number {
  const above = (distance: number) =>
    start.y + direction.y * distance - map.terrain(start.x + direction.x * distance, start.z + direction.z * distance) - MIN_HEIGHT;
  let from = 0;
  let room = above(0);
  if (room < 0) return 0;
  while (from < wanted) {
    const to = Math.min(wanted, from + GROUND_STEP);
    const next = above(to);
    if (next < 0) return from + (to - from) * (room / (room - next));
    [from, room] = [to, next];
  }
  return wanted;
}
