import type { Collider, GameMap } from '../maps/types';
import { NO_EMOTE, stepEmote, type Emote, type EmoteState } from './emotes';
import { isOver, toLocal, toWorld } from './shape';
import { canRun, stepStamina, type Stamina } from './stamina';

/** Het spel rekent in vaste stapjes, zodat host en spelers op hetzelfde uitkomen. */
export const STEP = 1 / 30;
export const WALK_SPEED = 1.7;
export const RUN_SPEED = 2.8;
export const PIGEON_RADIUS = 0.16;
/** Van poten tot kruin. */
export const PIGEON_HEIGHT = 0.4;
export const PECK_TIME = 0.4;
/** Zo lang ben je trager na een pik van een boos dier, en hoeveel van je snelheid er dan over is. */
export const SLOW_TIME = 5;
const SLOW_PACE = 0.75;
/** Zoveel van je snelheid houd je over met het slablaadje. Anders haalt niemand je ooit in. */
export const CARRY_PACE = 0.9;
export const GRAVITY = 9.5;
/** Net hoog genoeg voor het bankje. De tafel haal je alleen via een lantaarn. */
export const JUMP_HEIGHT = 0.68;
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
/** Zo weinig lager dan een voorwerp telt nog als erbovenop. */
const STEP_UP = 0.02;
/** Doek geeft mee, dus in de hangmat loop je zo het volgende, hogere stuk op. */
const CLOTH_STEP_UP = 0.15;
const stepUp = (c: Collider) => (c.cloth ? CLOTH_STEP_UP : STEP_UP);
/** Zoveel mag de grond per stapje zakken voordat een duif loskomt. Zo huppelt hij niet de heuvel af. */
const STEP_DOWN = 0.05;
/** Hoogtes komen afgerond over het netwerk, dus precies gelijk is te streng. */
const GROUND_MARGIN = 0.001;

const ACCELERATION = 12;
const TURN_SPEED = 11;
/** Zo ver, in radialen, draait een dier zijn kop hooguit opzij: zestig graden. Daarna draait zijn lijf mee. */
export const HEAD_LIMIT = 1.05;
/** Zo draait het lijf bij onder de kop zodra het dier loopt: elke stap dit deel van wat er nog over is, en minstens zoveel radialen. */
const STRAIGHTEN = 0.4;
const MIN_STRAIGHTEN = 0.03;
/** Zoveel sneller dan lopen telt nog als rennen. Ruim genoeg voor de afronding op het netwerk. */
const COASTING = 0.05;

export interface PigeonInput {
  /** Looprichting in de wereld, niet vanuit de camera. Lengte is hooguit 1. */
  moveX: number;
  moveZ: number;
  /** Waar de duif heen moet kijken. Hij kan dus ook opzij of achteruit lopen. Staat hij stil, dan draait eerst alleen zijn kop. */
  yaw: number;
  peck: boolean;
  jump: boolean;
  /** Rennen in plaats van lopen. */
  sprint: boolean;
  /** De emote die je nu kiest. Meestal staat hier niets. */
  emote?: Emote;
}

export interface PigeonState extends EmoteState {
  x: number;
  z: number;
  /** Hoogte van de poten, gemeten vanaf nul en dus met de heuvel erbij. */
  y: number;
  /** Richting van het lijf. 0 is naar het noorden (-z), positief draait naar links. */
  yaw: number;
  /** Hoe ver de kop opzij staat, gezien vanaf het lijf. Positief is naar links. */
  head: number;
  vx: number;
  vz: number;
  vy: number;
  /** Seconden dat de duif nog aan het pikken is. */
  peckLeft: number;
  /** Aantal keer gepikt. Zo mist niemand een pik, ook niet bij een haperende verbinding. */
  pecks: number;
  /** Seconden dat het dier nog trager is. */
  slowLeft: number;
  /** Of het dier het slablaadje van Petryk heeft. */
  carries: boolean;
  /** Hoe vaak het dier na een aanval opnieuw begonnen is. Aan een ander getal zie je dat het niet gelopen heeft, maar ergens anders staat. */
  life: number;
  /** Hoe lang het dier nog kan rennen. Null is onbeperkt. Alleen de host en de speler zelf weten dit. */
  stamina: Stamina | null;
}

export const NO_INPUT: PigeonInput = { moveX: 0, moveZ: 0, yaw: 0, peck: false, jump: false, sprint: false };

/** Waar een dier heen kijkt: de richting van zijn kop. Dit telt voor pikken en aanvallen, niet hoe zijn lijf staat. */
export const lookOf = ({ yaw, head }: Pick<PigeonState, 'yaw' | 'head'>): number => yaw + head;

/** Invoer van een dier dat niets doet en blijft kijken waar het al keek. */
export const idle = (state: Pick<PigeonState, 'yaw' | 'head'>): PigeonInput => ({ ...NO_INPUT, yaw: lookOf(state) });

/**
 * Draait de kop naar `wanted`. Stilstaand blijft het lijf staan tot de kop niet verder kan, en dan draait
 * het mee. Een dier dat loopt, zet zijn lijf recht onder zijn kop. In de lucht werkt het hetzelfde.
 */
function turn({ yaw, head }: PigeonState, wanted: number, moves: boolean): { yaw: number; head: number } {
  const most = TURN_SPEED * STEP;
  const reach = head + clamp(wrapAngle(wanted - yaw - head), most);
  let body = reach - clamp(reach, HEAD_LIMIT);
  if (moves) {
    const rest = reach - body;
    body += clamp(rest, Math.min(most, Math.max(MIN_STRAIGHTEN, Math.abs(rest) * STRAIGHTEN)));
  }
  return { yaw: wrapAngle(yaw + body), head: reach - body };
}

const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value));

/** Eén stap van een duif. Verandert de oude toestand niet. */
export function stepPigeon(state: PigeonState, input: PigeonInput, map: GameMap): PigeonState {
  let { y, vy, peckLeft, pecks } = state;
  const grounded = vy <= 0 && y <= groundHeight(state.x, state.z, y, map) + GROUND_MARGIN;

  peckLeft = Math.max(0, peckLeft - STEP);
  if (input.peck && peckLeft === 0 && grounded) {
    peckLeft = PECK_TIME;
    pecks += 1;
  }

  const jumps = input.jump && grounded && peckLeft === 0;
  if (jumps) vy = JUMP_SPEED;

  let moveX = peckLeft > 0 ? 0 : input.moveX;
  let moveZ = peckLeft > 0 ? 0 : input.moveZ;
  const length = Math.hypot(moveX, moveZ);
  if (length > 1) {
    moveX /= length;
    moveZ /= length;
  }

  const slowLeft = Math.max(0, state.slowLeft - STEP);
  const moves = length > 0;
  const runs = input.sprint && moves && canRun(state.stamina);
  // Uitrennen kost ook kracht. Anders loont het om Shift heel snel los en weer in te drukken.
  const fast = runs || Math.hypot(state.vx, state.vz) > WALK_SPEED + COASTING;
  const stamina = stepStamina(state.stamina, fast ? 'running' : moves ? 'walking' : 'standing', jumps);
  const pace = (runs ? RUN_SPEED : WALK_SPEED) * (slowLeft > 0 ? SLOW_PACE : 1) * (state.carries ? CARRY_PACE : 1);
  const maxChange = ACCELERATION * STEP;
  const dvx = moveX * pace - state.vx;
  const dvz = moveZ * pace - state.vz;
  const change = Math.hypot(dvx, dvz);
  const portion = change > maxChange ? maxChange / change : 1;
  const wantedX = state.x + (state.vx + dvx * portion) * STEP;
  const wantedZ = state.z + (state.vz + dvz * portion) * STEP;

  const { yaw, head } = turn(state, input.yaw, moves);

  const { x, z } = resolveCollisions(wantedX, wantedZ, PIGEON_RADIUS, map, y, state);
  // Snelheid volgt uit de echte verplaatsing: tegen een muur lopen is stilstaan.
  let vx = (x - state.x) / STEP;
  let vz = (z - state.z) / STEP;
  // Wie net stopt met rennen, remt af in plaats van ineens langzaam te gaan.
  const maxSpeed = Math.max(pace, Math.min(RUN_SPEED, Math.hypot(state.vx, state.vz)));
  const speed = Math.hypot(vx, vz);
  if (speed > maxSpeed) {
    vx *= maxSpeed / speed;
    vz *= maxSpeed / speed;
  }

  const { emotes, emote, emoteTime } = stepEmote(state, input.emote, grounded && !jumps && !moves && peckLeft === 0, STEP);

  // De grond kan ook de bovenkant van een voorwerp zijn waar je op springt.
  const ground = groundHeight(x, z, y, map);
  const ceiling = ceilingHeight(x, z, y, map);
  y += vy * STEP - (GRAVITY * STEP * STEP) / 2;
  vy -= GRAVITY * STEP;
  if (y + PIGEON_HEIGHT > ceiling) {
    y = ceiling - PIGEON_HEIGHT;
    vy = Math.min(0, vy);
  }
  if (y <= ground || (grounded && !jumps && y - ground < STEP_DOWN)) {
    y = ground;
    vy = 0;
  }

  return { x, z, y, yaw, head, vx, vz, vy, peckLeft, pecks, slowLeft, carries: state.carries, life: state.life, stamina, emotes, emote, emoteTime };
}

export function spawnPigeon(map: GameMap, index: number): PigeonState {
  const { spawn } = map;
  const angle = (index * Math.PI * 2) / 8;
  const x = spawn.x + Math.sin(angle) * spawn.radius;
  const z = spawn.z + Math.cos(angle) * spawn.radius;
  return {
    x,
    z,
    y: map.terrain(x, z),
    yaw: spawn.yaw,
    head: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    peckLeft: 0,
    pecks: 0,
    slowLeft: 0,
    carries: false,
    life: 0,
    stamina: null,
    ...NO_EMOTE,
  };
}

/** Een voorwerp met hoe ver het hooguit uitsteekt vanaf zijn midden. Allemaal met dezelfde velden, want dat leest een browser een stuk sneller. */
interface Thing { x: number; z: number; size: number; c: Collider }
const known = new WeakMap<readonly Collider[], Thing[]>();

function thingsOf({ colliders }: GameMap): Thing[] {
  let things = known.get(colliders);
  if (!things) {
    things = colliders.map((c) => ({ x: c.x, z: c.z, size: c.kind === 'circle' ? c.r : Math.hypot(c.halfW, c.halfD), c }));
    known.set(colliders, things);
  }
  return things;
}

/**
 * Of een voorwerp met `room` meter eromheen hier zeker niet bij kan, hoe het ook gedraaid staat. Bijna alles staat zo ver weg
 * dat de precieze berekening niets zou doen. Ruim geschat, dus overslaan verandert nooit iets aan de uitkomst.
 */
function isFar(thing: Thing, x: number, z: number, room: number): boolean {
  const [dx, dz] = [thing.x - x, thing.z - z];
  const near = thing.size + room * 1.5 + 0.001;
  return dx * dx + dz * dz > near * near;
}

/** Hoogte van wat er onder de duif zit: het gras of een voorwerp waar hij boven zit. */
export function groundHeight(x: number, z: number, y: number, map: GameMap): number {
  const margin = PIGEON_RADIUS * 0.6;
  let ground = map.terrain(x, z);
  for (const thing of thingsOf(map)) {
    if (isFar(thing, x, z, margin)) continue;
    const { c } = thing;
    if (c.height > y + stepUp(c) || c.height <= ground) continue;
    if (isOver(c, x, z, margin)) ground = c.height;
  }
  return ground;
}

/** Onderkant van wat er boven de duif hangt, zoals een tafelblad. */
function ceilingHeight(x: number, z: number, y: number, map: GameMap): number {
  let ceiling = Infinity;
  for (const thing of thingsOf(map)) {
    if (isFar(thing, x, z, PIGEON_RADIUS)) continue;
    const { c } = thing;
    if (c.base === undefined || c.base >= ceiling || c.base + STEP_UP < y + PIGEON_HEIGHT || pastEnd(c, x, z)) continue;
    const pushed = pushOut(x, z, PIGEON_RADIUS, c);
    if (pushed.x !== x || pushed.z !== z) ceiling = c.base;
  }
  return ceiling;
}

/**
 * Duwt een duif uit voorwerpen en muren. Boven of onder een voorwerp botst hij er niet tegen.
 * `from` is waar hij vandaan komt. Wie naast de hangmat springt, blijft daarmee naast het doek
 * tot hij hoog genoeg is, in plaats van er tijdens de sprong onder te schieten.
 */
export function resolveCollisions(
  x: number, z: number, radius: number, map: GameMap, y = 0, from?: { x: number; z: number },
): { x: number; z: number } {
  const jumpsBeside = from !== undefined && y > map.terrain(from.x, from.z) + STEP_UP
    && !map.colliders.some((c) => c.cloth && isOver(c, from.x, from.z, 0));
  const things = thingsOf(map);
  // Twee rondes, zodat je niet van het ene voorwerp in het andere geduwd wordt.
  for (let round = 0; round < 2; round++) {
    for (const thing of things) {
      if (isFar(thing, x, z, radius)) continue;
      const collider = thing.c;
      const above = y + stepUp(collider) >= collider.height;
      const below = y + PIGEON_HEIGHT <= (collider.base ?? 0) + STEP_UP && !(collider.cloth && jumpsBeside);
      if (!above && !below && !pastEnd(collider, x, z)) ({ x, z } = pushOut(x, z, radius, collider));
    }
    const { minX, maxX, minZ, maxZ } = map.bounds;
    x = Math.min(maxX - radius, Math.max(minX + radius, x));
    z = Math.min(maxZ - radius, Math.max(minZ + radius, z));
  }
  return { x, z };
}

/** Doek ligt in stukken naast elkaar. Alleen het stuk waar je voor staat telt, anders blijf je aan de naden haken. */
function pastEnd(c: Collider, x: number, z: number): boolean {
  return c.cloth === true && c.kind === 'box' && Math.abs(toLocal(c, x, z).dx) > c.halfW;
}

function pushOut(x: number, z: number, radius: number, c: Collider): { x: number; z: number } {
  const { dx, dz } = toLocal(c, x, z);
  const free = c.kind === 'circle' ? outOfCircle(dx, dz, c.r + radius) : outOfBox(dx, dz, c.halfW, c.halfD, radius);
  return free ? toWorld(c, free.dx, free.dz) : { x, z };
}

type Offset = { dx: number; dz: number };

function outOfCircle(dx: number, dz: number, reach: number): Offset | null {
  const distance = Math.hypot(dx, dz);
  if (distance >= reach) return null;
  if (distance < 1e-6) return { dx: reach, dz: 0 };
  return { dx: (dx / distance) * reach, dz: (dz / distance) * reach };
}

function outOfBox(dx: number, dz: number, halfW: number, halfD: number, radius: number): Offset | null {
  const insideX = halfW - Math.abs(dx);
  const insideZ = halfD - Math.abs(dz);
  if (insideX > 0 && insideZ > 0) {
    // Middelpunt zit in de doos: naar de dichtstbijzijnde kant.
    if (insideX < insideZ) return { dx: Math.sign(dx || 1) * (halfW + radius), dz };
    return { dx, dz: Math.sign(dz || 1) * (halfD + radius) };
  }
  const edgeX = Math.min(halfW, Math.max(-halfW, dx));
  const edgeZ = Math.min(halfD, Math.max(-halfD, dz));
  const gapX = dx - edgeX;
  const gapZ = dz - edgeZ;
  const distance = Math.hypot(gapX, gapZ);
  if (distance >= radius || distance < 1e-9) return null;
  return { dx: edgeX + (gapX / distance) * radius, dz: edgeZ + (gapZ / distance) * radius };
}

/** Brengt een hoek terug naar -π tot π. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
