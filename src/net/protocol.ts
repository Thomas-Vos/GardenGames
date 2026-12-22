import { DEFAULT_ANIMAL, isAnimalKind, type AnimalKind } from '../sim/animals';
import type { RoundInfo, RoundPhase } from '../sim/impostor';
import type { LobbyPlayer, LobbyState, Phase } from '../sim/lobby';
import type { PigeonInput, PigeonState } from '../sim/pigeon';

/** Verhoog dit getal als berichten, spelregels of botsingen veranderen. Verschillende versies kunnen niet samen spelen. */
export const PROTOCOL_VERSION = 14;

/** Redenen die de host kan geven om je niet (meer) toe te laten. */
export const HOST_REASONS = ['version', 'full', 'started', 'host-away', 'host-stopped'] as const;
export type HostReason = (typeof HOST_REASONS)[number];

export type ClientMessage =
  | { type: 'join'; v: number; name: string; animal: AnimalKind }
  | { type: 'input'; seq: number; input: PigeonInput }
  | { type: 'ready'; ready: boolean }
  | { type: 'name'; name: string }
  | { type: 'animal'; animal: AnimalKind };

export type HostMessage =
  | { type: 'welcome'; id: number }
  | { type: 'lobby'; lobby: LobbyState }
  /** Persoonlijk: elke speler hoort alleen welk dier hij zelf is. */
  | { type: 'round'; round: RoundInfo }
  /** `ack` is het laatste invoernummer van de ontvanger dat de host verwerkt heeft. */
  | { type: 'positions'; ack: number; pigeons: PigeonEntry[] }
  | { type: 'error'; reason: HostReason };

/** Wat er in een ronde nog meer aan een dier te zien is. */
export interface Condition {
  attacks: number;
  angry: boolean;
  dead: boolean;
}

export const FINE: Condition = { attacks: 0, angry: false, dead: false };

export interface PigeonEntry extends PigeonState, Condition {
  id: number;
}

// Berichten komen van een andere computer. Daarom controleren we alles voordat we het gebruiken.

type Data = Record<string, unknown>;
const isObject = (value: unknown): value is Data => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isShortText = (value: unknown): value is string => typeof value === 'string' && value.length <= 200;
const isOneOf = <T extends string>(options: readonly T[], value: unknown): value is T =>
  options.includes(value as T);

export function parseClientMessage(data: unknown): ClientMessage | null {
  if (!isObject(data)) return null;
  switch (data.type) {
    case 'join':
      if (!isNumber(data.v) || !isShortText(data.name)) return null;
      // Een andere versie kent misschien andere dieren. Die krijgt gewoon te horen dat de versie niet klopt.
      return { type: 'join', v: data.v, name: data.name, animal: isAnimalKind(data.animal) ? data.animal : DEFAULT_ANIMAL };
    case 'input': {
      const { seq, input } = data;
      if (!isCount(seq) || !isObject(input)) return null;
      const { moveX, moveZ, yaw, peck, jump, sprint } = input;
      if (!isNumber(moveX) || !isNumber(moveZ) || !isNumber(yaw)) return null;
      if (typeof peck !== 'boolean' || typeof jump !== 'boolean' || typeof sprint !== 'boolean') return null;
      if (Math.abs(moveX) > 1 || Math.abs(moveZ) > 1) return null;
      return { type: 'input', seq, input: { moveX, moveZ, yaw, peck, jump, sprint } };
    }
    case 'ready':
      return typeof data.ready === 'boolean' ? { type: 'ready', ready: data.ready } : null;
    case 'name':
      return isShortText(data.name) ? { type: 'name', name: data.name } : null;
    case 'animal':
      return isAnimalKind(data.animal) ? { type: 'animal', animal: data.animal } : null;
    default:
      return null;
  }
}

export function parseHostMessage(data: unknown): HostMessage | null {
  if (!isObject(data)) return null;
  switch (data.type) {
    case 'welcome':
      return isCount(data.id) ? { type: 'welcome', id: data.id } : null;
    case 'lobby': {
      const lobby = parseLobby(data.lobby);
      return lobby && { type: 'lobby', lobby };
    }
    case 'round': {
      const round = parseRound(data.round);
      return round && { type: 'round', round };
    }
    case 'positions': {
      if (!isCount(data.ack) || !Array.isArray(data.pigeons) || data.pigeons.length > 200) return null;
      const pigeons = data.pigeons.map(parsePigeon);
      return pigeons.every((p) => p !== null) ? { type: 'positions', ack: data.ack, pigeons } : null;
    }
    case 'error':
      return isOneOf(HOST_REASONS, data.reason) ? { type: 'error', reason: data.reason } : null;
    default:
      return null;
  }
}

function parseLobby(data: unknown): LobbyState | null {
  if (!isObject(data) || !isCount(data.hostId) || !isCount(data.countdown)) return null;
  if (!isOneOf<Phase>(['garden', 'countdown', 'started'], data.phase)) return null;
  if (!Array.isArray(data.players) || data.players.length > 50) return null;
  const players: LobbyPlayer[] = [];
  for (const player of data.players as unknown[]) {
    if (!isObject(player) || !isCount(player.id) || !isShortText(player.name) || typeof player.ready !== 'boolean') return null;
    if (!isAnimalKind(player.animal)) return null;
    players.push({ id: player.id, name: player.name, ready: player.ready, animal: player.animal });
  }
  return { hostId: data.hostId, countdown: data.countdown, phase: data.phase, players };
}

function parseRound(data: unknown): RoundInfo | null {
  if (!isObject(data) || !isCount(data.bodyId)) return null;
  const { phase, bodyId, animals, out, winner, reveal } = data;
  if (!isOneOf<RoundPhase>(['shed', 'leaving', 'playing', 'over'], phase)) return null;
  if (winner !== null && !isCount(winner)) return null;
  const isList = (value: unknown): value is unknown[] => Array.isArray(value) && value.length <= 200;
  if (!isList(animals) || !isList(out) || !isList(reveal) || !out.every(isCount)) return null;
  const parsed: RoundInfo = { phase, bodyId, animals: [], out, winner, reveal: [] };
  for (const animal of animals) {
    if (!isObject(animal) || !isCount(animal.id) || !isAnimalKind(animal.kind)) return null;
    parsed.animals.push({ id: animal.id, kind: animal.kind });
  }
  for (const entry of reveal) {
    if (!isObject(entry) || !isCount(entry.player) || !isCount(entry.body)) return null;
    parsed.reveal.push({ player: entry.player, body: entry.body });
  }
  return parsed;
}

function parsePigeon(data: unknown): PigeonEntry | null {
  if (!isObject(data)) return null;
  const { id, x, z, y, yaw, vx, vz, vy, peckLeft, pecks, slowLeft, attacks, angry, dead } = data;
  if (!isCount(id) || !isCount(pecks)) return null;
  if (!isNumber(y) || !isNumber(vy) || !isNumber(slowLeft) || !isCount(attacks)) return null;
  if (typeof angry !== 'boolean' || typeof dead !== 'boolean') return null;
  if (!isNumber(x) || !isNumber(z) || !isNumber(yaw) || !isNumber(vx) || !isNumber(vz) || !isNumber(peckLeft)) return null;
  return { id, x, z, y, yaw, vx, vz, vy, peckLeft, pecks, slowLeft, attacks, angry, dead };
}

/** Kortere getallen op de lijn. Een tiende millimeter is nauwkeurig genoeg. */
export function packPigeon(id: number, state: PigeonState, { attacks, angry, dead }: Condition = FINE): PigeonEntry {
  const round = (value: number) => Math.round(value * 1e4) / 1e4;
  return {
    id,
    x: round(state.x),
    z: round(state.z),
    y: round(state.y),
    yaw: round(state.yaw),
    vx: round(state.vx),
    vz: round(state.vz),
    vy: round(state.vy),
    peckLeft: round(state.peckLeft),
    pecks: state.pecks,
    slowLeft: round(state.slowLeft),
    attacks,
    angry,
    dead,
  };
}
