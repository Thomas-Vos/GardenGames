import type { Collider, GameMap } from '../maps/types';

/** Het spel rekent in vaste stapjes, zodat host en spelers op hetzelfde uitkomen. */
export const STEP = 1 / 30;
export const WALK_SPEED = 1.7;
export const PIGEON_RADIUS = 0.16;
export const PECK_TIME = 0.4;

const ACCELERATION = 12;
const TURN_SPEED = 11;

/** Looprichting in de wereld, niet vanuit de camera. Lengte is hooguit 1. */
export interface PigeonInput {
  moveX: number;
  moveZ: number;
  peck: boolean;
}

export interface PigeonState {
  x: number;
  z: number;
  /** 0 is naar het noorden (-z), positief draait naar links. */
  yaw: number;
  vx: number;
  vz: number;
  /** Seconden dat de duif nog aan het pikken is. */
  peckLeft: number;
  /** Aantal keer gepikt. Zo mist niemand een pik, ook niet bij een haperende verbinding. */
  pecks: number;
}

export const NO_INPUT: PigeonInput = { moveX: 0, moveZ: 0, peck: false };

/** Eén stap van een duif. Verandert de oude toestand niet. */
export function stepPigeon(state: PigeonState, input: PigeonInput, map: GameMap): PigeonState {
  let { yaw, peckLeft, pecks } = state;

  peckLeft = Math.max(0, peckLeft - STEP);
  if (input.peck && peckLeft === 0) {
    peckLeft = PECK_TIME;
    pecks += 1;
  }

  let moveX = peckLeft > 0 ? 0 : input.moveX;
  let moveZ = peckLeft > 0 ? 0 : input.moveZ;
  const length = Math.hypot(moveX, moveZ);
  if (length > 1) {
    moveX /= length;
    moveZ /= length;
  }

  const maxChange = ACCELERATION * STEP;
  const dvx = moveX * WALK_SPEED - state.vx;
  const dvz = moveZ * WALK_SPEED - state.vz;
  const change = Math.hypot(dvx, dvz);
  const portion = change > maxChange ? maxChange / change : 1;
  const wantedX = state.x + (state.vx + dvx * portion) * STEP;
  const wantedZ = state.z + (state.vz + dvz * portion) * STEP;

  if (length > 0.01) {
    const difference = wrapAngle(Math.atan2(-moveX, -moveZ) - yaw);
    const maxTurn = TURN_SPEED * STEP;
    yaw = wrapAngle(yaw + Math.min(maxTurn, Math.max(-maxTurn, difference)));
  }

  const { x, z } = resolveCollisions(wantedX, wantedZ, PIGEON_RADIUS, map);
  // Snelheid volgt uit de echte verplaatsing: tegen een muur lopen is stilstaan.
  let vx = (x - state.x) / STEP;
  let vz = (z - state.z) / STEP;
  const speed = Math.hypot(vx, vz);
  if (speed > WALK_SPEED) {
    vx *= WALK_SPEED / speed;
    vz *= WALK_SPEED / speed;
  }

  return { x, z, yaw, vx, vz, peckLeft, pecks };
}

export function spawnPigeon(map: GameMap, index: number): PigeonState {
  const { spawn } = map;
  const angle = (index * Math.PI * 2) / 8;
  return {
    x: spawn.x + Math.sin(angle) * spawn.radius,
    z: spawn.z + Math.cos(angle) * spawn.radius,
    yaw: spawn.yaw,
    vx: 0,
    vz: 0,
    peckLeft: 0,
    pecks: 0,
  };
}

export function resolveCollisions(x: number, z: number, radius: number, map: GameMap): { x: number; z: number } {
  // Twee rondes, zodat je niet van het ene voorwerp in het andere geduwd wordt.
  for (let round = 0; round < 2; round++) {
    for (const collider of map.colliders) ({ x, z } = pushOut(x, z, radius, collider));
    const { minX, maxX, minZ, maxZ } = map.bounds;
    x = Math.min(maxX - radius, Math.max(minX + radius, x));
    z = Math.min(maxZ - radius, Math.max(minZ + radius, z));
  }
  return { x, z };
}

function pushOut(x: number, z: number, radius: number, c: Collider): { x: number; z: number } {
  const dx = x - c.x;
  const dz = z - c.z;

  if (c.kind === 'circle') {
    const reach = c.r + radius;
    const distance = Math.hypot(dx, dz);
    if (distance >= reach) return { x, z };
    if (distance < 1e-6) return { x: c.x + reach, z };
    return { x: c.x + (dx / distance) * reach, z: c.z + (dz / distance) * reach };
  }

  const insideX = c.halfW - Math.abs(dx);
  const insideZ = c.halfD - Math.abs(dz);
  if (insideX > 0 && insideZ > 0) {
    // Middelpunt zit in de doos: naar de dichtstbijzijnde kant.
    if (insideX < insideZ) return { x: c.x + Math.sign(dx || 1) * (c.halfW + radius), z };
    return { x, z: c.z + Math.sign(dz || 1) * (c.halfD + radius) };
  }
  const edgeX = Math.min(c.halfW, Math.max(-c.halfW, dx));
  const edgeZ = Math.min(c.halfD, Math.max(-c.halfD, dz));
  const gapX = dx - edgeX;
  const gapZ = dz - edgeZ;
  const distance = Math.hypot(gapX, gapZ);
  if (distance >= radius || distance < 1e-9) return { x, z };
  return { x: c.x + edgeX + (gapX / distance) * radius, z: c.z + edgeZ + (gapZ / distance) * radius };
}

/** Brengt een hoek terug naar -π tot π. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
