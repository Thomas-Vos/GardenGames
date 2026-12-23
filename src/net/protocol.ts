import { DEFAULT_ANIMAL, isAnimalKind, type AnimalKind } from '../sim/animals';
import { isEmote } from '../sim/emotes';
import { HEARTS, type FreeForAllInfo } from '../sim/freeForAll';
import type { HideInfo, HideResult } from '../sim/hide';
import type { ImpostorInfo } from '../sim/impostor';
import type { LobbyPlayer, LobbyState, Phase } from '../sim/lobby';
import { isGameMode, type RoundInfo } from '../sim/modes';
import type { PetrykInfo } from '../sim/petryk';
import { HEAD_LIMIT, type PigeonInput, type PigeonState } from '../sim/pigeon';
import type { RoundBasics, RoundPhase } from '../sim/round';
import { FULL, type Stamina } from '../sim/stamina';
import { HEAD_START, TAG_BACK_WAIT, TAG_TIME, type TagInfo } from '../sim/tag';

/** Verhoog dit getal als berichten, spelregels of botsingen veranderen. Verschillende versies kunnen niet samen spelen. */
export const PROTOCOL_VERSION = 29;

/**
 * Redenen die de host kan geven om je niet (meer) toe te laten. Bij `host-gone` sluit of ververst hij de
 * pagina en kan hij zo terug zijn, bij `host-stopped` gaat hij zelf naar een andere tuin.
 */
export const HOST_REASONS = ['version', 'full', 'host-away', 'host-gone', 'host-stopped', 'replaced', 'removed', 'not-open'] as const;
export type HostReason = (typeof HOST_REASONS)[number];

export type ClientMessage =
  /** Vraagt alleen hoe het gaat, zie `GardenStatus`. Dit blijft in elke versie hetzelfde. */
  | { type: 'ask' }
  /**
   * `key` is een willekeurig kenmerk van het tabblad, om iemand te herkennen die terugkomt. `open` zegt dat je
   * de tuin van de lijst met open tuinen hebt. Zette iemand er een besloten tuin op, dan kom je er zo niet in.
   */
  | { type: 'join'; v: number; name: string; animal: AnimalKind; key: string; open: boolean }
  | { type: 'input'; seq: number; input: PigeonInput }
  | { type: 'ready'; ready: boolean }
  | { type: 'name'; name: string }
  | { type: 'animal'; animal: AnimalKind };

export type HostMessage =
  /** `keep` zegt of de code van deze tuin ook de volgende keer nog werkt. */
  | { type: 'welcome'; id: number; keep: boolean }
  | { type: 'lobby'; lobby: LobbyState }
  /** Persoonlijk: elke speler hoort alleen welk dier hij zelf is. */
  | { type: 'round'; round: RoundInfo }
  /**
   * `ack` is het laatste invoernummer van de ontvanger dat de host verwerkt heeft. `stamina` is alleen
   * die van de ontvanger zelf: hoe moe een ander is, zou verraden wie een speler is.
   */
  | { type: 'positions'; ack: number; stamina: Stamina | null; pigeons: PigeonEntry[] }
  | { type: 'error'; reason: HostReason };

/** Wat er in een ronde nog meer aan een dier te zien is. */
export interface Condition {
  attacks: number;
  angry: boolean;
  dead: boolean;
}

export const FINE: Condition = { attacks: 0, angry: false, dead: false };

export interface PigeonEntry extends Omit<PigeonState, 'stamina'>, Condition {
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
    case 'ask':
      return { type: 'ask' };
    case 'join':
      if (!isNumber(data.v) || !isShortText(data.name)) return null;
      // Een andere versie kent misschien andere dieren. Die krijgt gewoon te horen dat de versie niet klopt.
      return {
        type: 'join', v: data.v, name: data.name, animal: isAnimalKind(data.animal) ? data.animal : DEFAULT_ANIMAL,
        key: isShortText(data.key) ? data.key : '', open: data.open === true,
      };
    case 'input': {
      const { seq, input } = data;
      if (!isCount(seq) || !isObject(input)) return null;
      const { moveX, moveZ, yaw, peck, jump, sprint, emote } = input;
      if (!isNumber(moveX) || !isNumber(moveZ) || !isNumber(yaw)) return null;
      if (typeof peck !== 'boolean' || typeof jump !== 'boolean' || typeof sprint !== 'boolean') return null;
      if (Math.abs(moveX) > 1 || Math.abs(moveZ) > 1) return null;
      if (emote !== undefined && !isEmote(emote)) return null;
      return { type: 'input', seq, input: { moveX, moveZ, yaw, peck, jump, sprint, ...(emote && { emote }) } };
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
      return isCount(data.id) ? { type: 'welcome', id: data.id, keep: data.keep === true } : null;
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
      const stamina = parseStamina(data.stamina);
      const pigeons = data.pigeons.map(parsePigeon);
      return stamina !== undefined && pigeons.every((p) => p !== null) ? { type: 'positions', ack: data.ack, stamina, pigeons } : null;
    }
    case 'error':
      return isOneOf(HOST_REASONS, data.reason) ? { type: 'error', reason: data.reason } : null;
    default:
      return null;
  }
}

function parseLobby(data: unknown): LobbyState | null {
  if (!isObject(data) || !isCount(data.hostId) || !isCount(data.countdown)) return null;
  if (!isOneOf<Phase>(['garden', 'countdown', 'started'], data.phase) || !isGameMode(data.mode)) return null;
  if (!Array.isArray(data.players) || data.players.length > 50) return null;
  const players: LobbyPlayer[] = [];
  for (const player of data.players as unknown[]) {
    if (!isObject(player) || !isCount(player.id) || !isShortText(player.name) || typeof player.ready !== 'boolean' || typeof player.watching !== 'boolean') return null;
    if (!isAnimalKind(player.animal)) return null;
    players.push({ id: player.id, name: player.name, ready: player.ready, animal: player.animal, watching: player.watching });
  }
  return { hostId: data.hostId, countdown: data.countdown, phase: data.phase, mode: data.mode, players };
}

const isList = (value: unknown): value is unknown[] => Array.isArray(value) && value.length <= 200;

function parseRound(data: unknown): RoundInfo | null {
  if (!isObject(data) || !isCount(data.bodyId) || !isList(data.animals)) return null;
  if (!isOneOf<RoundPhase>(['shed', 'leaving', 'hiding', 'playing', 'over'], data.phase)) return null;
  const basics: RoundBasics = { phase: data.phase, bodyId: data.bodyId, animals: [] };
  for (const animal of data.animals) {
    if (!isObject(animal) || !isCount(animal.id) || !isAnimalKind(animal.kind)) return null;
    basics.animals.push({ id: animal.id, kind: animal.kind });
  }
  if (data.mode === 'impostor') return parseImpostor(data, basics);
  if (data.mode === 'petryk') return parsePetryk(data, basics);
  if (data.mode === 'ffa') return parseFreeForAll(data, basics);
  if (data.mode === 'tag') return parseTag(data, basics);
  return data.mode === 'hide' ? parseHide(data, basics) : null;
}

function parseImpostor({ out, winner, reveal }: Data, basics: RoundBasics): RoundInfo | null {
  if (winner !== null && !isCount(winner)) return null;
  if (!isList(out) || !isList(reveal) || !out.every(isCount)) return null;
  const parsed: ImpostorInfo = { mode: 'impostor', ...basics, out, winner, reveal: [] };
  for (const entry of reveal) {
    if (!isObject(entry) || !isCount(entry.player) || !isCount(entry.body)) return null;
    parsed.reveal.push({ player: entry.player, body: entry.body });
  }
  return parsed;
}

function parsePetryk({ timeLeft, scores, holder, leaf, callLeft, winners }: Data, basics: RoundBasics): RoundInfo | null {
  if (!isCount(timeLeft) || !isCount(callLeft) || (holder !== null && !isCount(holder))) return null;
  if (!isList(scores) || !isList(winners) || !winners.every(isCount)) return null;
  const parsed: PetrykInfo = { mode: 'petryk', ...basics, timeLeft, scores: [], holder, leaf: null, callLeft, winners };
  if (leaf !== null) {
    if (!isObject(leaf) || !isNumber(leaf.x) || !isNumber(leaf.y) || !isNumber(leaf.z)) return null;
    parsed.leaf = { x: leaf.x, y: leaf.y, z: leaf.z };
  }
  for (const score of scores) {
    if (!isObject(score) || !isCount(score.player) || !isCount(score.body) || !isCount(score.points) || !isCount(score.visits)) return null;
    parsed.scores.push({ player: score.player, body: score.body, points: score.points, visits: score.visits });
  }
  return parsed;
}

function parseFreeForAll({ timeLeft, arrows, fighters, winners }: Data, basics: RoundBasics): RoundInfo | null {
  if (!isCount(timeLeft) || typeof arrows !== 'boolean') return null;
  if (!isList(fighters) || !isList(winners) || !winners.every(isCount)) return null;
  const parsed: FreeForAllInfo = { mode: 'ffa', ...basics, timeLeft, arrows, fighters: [], winners };
  for (const fighter of fighters) {
    if (!isObject(fighter) || !isCount(fighter.body) || !isCount(fighter.hearts) || fighter.hearts > HEARTS || !isCount(fighter.hits)) return null;
    if (fighter.player !== null && !isCount(fighter.player)) return null;
    parsed.fighters.push({ body: fighter.body, player: fighter.player, hearts: fighter.hearts, hits: fighter.hits });
  }
  return parsed;
}

function parseTag({ timeLeft, tagger, headStart, wait, safe, scores, winners }: Data, basics: RoundBasics): RoundInfo | null {
  if (!isCount(timeLeft) || timeLeft > TAG_TIME || !isCount(headStart) || headStart > HEAD_START || !isCount(wait) || wait > TAG_BACK_WAIT) return null;
  if ((tagger !== null && !isCount(tagger)) || (safe !== null && !isCount(safe))) return null;
  if (!isList(scores) || !isList(winners) || !winners.every(isCount)) return null;
  const parsed: TagInfo = { mode: 'tag', ...basics, timeLeft, tagger, headStart, wait, safe, scores: [], winners };
  for (const score of scores) {
    if (!isObject(score) || !isCount(score.player) || !isCount(score.body) || !isCount(score.seconds) || score.seconds > TAG_TIME) return null;
    parsed.scores.push({ player: score.player, body: score.body, seconds: score.seconds });
  }
  return parsed;
}

/** Null is een geldig antwoord: onbeperkt rennen. Bij onzin komt er undefined uit. */
function parseStamina(data: unknown): Stamina | null | undefined {
  if (data === null) return null;
  if (!isObject(data) || !isCount(data.left) || data.left > FULL) return undefined;
  if (typeof data.tired !== 'boolean' || !isNumber(data.runTime) || data.runTime <= 0) return undefined;
  if (!isNumber(data.refillPace) || data.refillPace <= 0) return undefined;
  return { left: data.left, tired: data.tired, runTime: data.runTime, refillPace: data.refillPace };
}

function parseHide({ seeker, timeLeft, found, caught, hidden, outside, placed, names, result }: Data, basics: RoundBasics): RoundInfo | null {
  if (!isCount(seeker) || !isCount(timeLeft) || !isCount(caught) || !isCount(hidden) || typeof placed !== 'boolean') return null;
  if (outside !== null && !isCount(outside)) return null;
  if (result !== null && !isOneOf<HideResult>(['found', 'time', 'left'], result)) return null;
  if (!isList(found) || !found.every(isCount) || !isList(names)) return null;
  const parsed: HideInfo = { mode: 'hide', ...basics, seeker, timeLeft, found, caught, hidden, outside, placed, names: [], result };
  for (const entry of names) {
    if (!isObject(entry) || !isCount(entry.player) || !isCount(entry.body)) return null;
    parsed.names.push({ player: entry.player, body: entry.body });
  }
  return parsed;
}

function parsePigeon(data: unknown): PigeonEntry | null {
  if (!isObject(data)) return null;
  const { id, x, z, y, yaw, head, vx, vz, vy, peckLeft, pecks, slowLeft, life, carries, attacks, angry, dead, emotes, emote, emoteTime } = data;
  if (!isCount(id) || !isCount(pecks) || !isCount(life)) return null;
  if (!isNumber(y) || !isNumber(vy) || !isNumber(slowLeft) || !isCount(attacks)) return null;
  if (typeof angry !== 'boolean' || typeof dead !== 'boolean' || typeof carries !== 'boolean') return null;
  if (!isNumber(x) || !isNumber(z) || !isNumber(yaw) || !isNumber(vx) || !isNumber(vz) || !isNumber(peckLeft)) return null;
  if (!isCount(emotes) || (emote !== 0 && !isEmote(emote)) || !isNumber(emoteTime) || emoteTime < 0) return null;
  // Verder draait geen enkel dier zijn kop.
  if (!isNumber(head) || Math.abs(head) > HEAD_LIMIT) return null;
  return { id, x, z, y, yaw, head, vx, vz, vy, peckLeft, pecks, slowLeft, life, carries, attacks, angry, dead, emotes, emote, emoteTime };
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
    head: round(state.head),
    vx: round(state.vx),
    vz: round(state.vz),
    vy: round(state.vy),
    peckLeft: round(state.peckLeft),
    pecks: state.pecks,
    slowLeft: round(state.slowLeft),
    carries: state.carries,
    life: state.life,
    attacks,
    angry,
    dead,
    emotes: state.emotes,
    emote: state.emote,
    emoteTime: round(state.emoteTime),
  };
}
