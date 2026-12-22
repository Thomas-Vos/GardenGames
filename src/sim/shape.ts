import type { Collider } from '../maps/types';

/** Plek ten opzichte van een voorwerp, meegedraaid met dat voorwerp. */
export function toLocal(c: Collider, x: number, z: number): { dx: number; dz: number } {
  const dx = x - c.x;
  const dz = z - c.z;
  if (c.kind === 'circle' || !c.turn) return { dx, dz };
  const sin = Math.sin(c.turn);
  const cos = Math.cos(c.turn);
  return { dx: dx * cos - dz * sin, dz: dx * sin + dz * cos };
}

/** Het omgekeerde van `toLocal`. */
export function toWorld(c: Collider, dx: number, dz: number): { x: number; z: number } {
  if (c.kind === 'circle' || !c.turn) return { x: c.x + dx, z: c.z + dz };
  const sin = Math.sin(c.turn);
  const cos = Math.cos(c.turn);
  return { x: c.x + dx * cos + dz * sin, z: c.z + dz * cos - dx * sin };
}

/** Of een plek van bovenaf gezien binnen een voorwerp valt, met `margin` meter eromheen. */
export function isOver(c: Collider, x: number, z: number, margin: number): boolean {
  if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + margin;
  const { dx, dz } = toLocal(c, x, z);
  return Math.abs(dx) < c.halfW + margin && Math.abs(dz) < c.halfD + margin;
}
