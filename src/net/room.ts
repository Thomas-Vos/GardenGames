import { DEFAULT_ANIMAL, type AnimalKind } from '../sim/animals';
import type { Emote } from '../sim/emotes';
import type { GameMap } from '../maps/types';
import type { LobbyState } from '../sim/lobby';
import type { GameMode, RoundInfo } from '../sim/modes';
import { NO_BODY } from '../sim/round';
import type { Stamina } from '../sim/stamina';
import { lookOf, wrapAngle, type PigeonInput, type PigeonState } from '../sim/pigeon';
import { FINE, type Condition } from './protocol';

/** Een verbinding met één andere browser. De rooms weten niet dat dit PeerJS is. */
export interface Channel {
  send(message: unknown): void;
  /** Sluit de verbinding. `onClose` wordt dan niet meer aangeroepen. */
  close(): void;
  onMessage: ((message: unknown) => void) | null;
  onClose: (() => void) | null;
}

export interface Pose extends Condition {
  id: number;
  x: number;
  z: number;
  y: number;
  /** Richting van het lijf. */
  yaw: number;
  /** Hoe ver de kop opzij staat, gezien vanaf het lijf. */
  head: number;
  /** Negatief als de duif achteruit loopt. */
  speed: number;
  pecks: number;
  /** Trager door een pik van een boos dier. */
  slow: boolean;
  /** Heeft het slablaadje van Petryk. */
  carries: boolean;
  /** Een ander getal dan net: dit dier viel om en staat nu op een startplek. */
  life: number;
  /** Aantal emotes tot nu toe, en de emote die nu bezig is of 0. */
  emotes: number;
  emote: Emote | 0;
}

/** De tuin waar je nu in staat: die van jezelf of die van een ander. */
export interface Room {
  readonly isHost: boolean;
  /** Jouw nummer in de lobby. */
  readonly selfId: number;
  /** Het dier dat jij bent. In de tuin is dat hetzelfde nummer, in een ronde niet. Wie meekijkt heeft er dan geen. */
  readonly bodyId: number;
  readonly lobby: LobbyState;
  /** De ronde die bezig is, of null als je in de tuin bent. */
  readonly round: RoundInfo | null;
  /** Waar je nu rondloopt: de tuin of de map van de ronde. */
  readonly map: GameMap;
  /** Waar de kop van je eigen dier na de laatste stap heen wijst. */
  readonly heading: number;
  /** Hoe lang jij nog kunt rennen, of null als dat onbeperkt is. */
  readonly stamina: Stamina | null;
  /** Eén vaste stap van het spel. `now` is in seconden. */
  step(input: PigeonInput, now: number): void;
  /** Waar elke duif getekend moet worden. `alpha` is hoe ver we tussen twee stappen zitten. */
  poses(now: number, alpha: number): Pose[];
  setReady(ready: boolean): void;
  setName(name: string): void;
  /** Verander in een ander dier. Iedereen in de tuin ziet dat. */
  setAnimal(animal: AnimalKind): void;
  /** Kies de gamemode. Alleen de host kan dat, en niet tijdens een ronde. */
  setMode(mode: GameMode): void;
  /** Stopt de ronde en brengt iedereen terug naar de tuin. Alleen de host kan dat. */
  backToGarden(): void;
  /** Sluit de tuin of verlaat hem. `closing` is waar als de pagina dichtgaat of ververst. */
  leave(closing?: boolean): void;
}

/** Een speler die zo lang niets stuurt, is weg. */
export const SILENCE_LIMIT = 8;
/** Elke zoveelste stap stuurt de host de posities: 15 keer per seconde. */
export const STEPS_PER_UPDATE = 2;
/** Anderen tekenen we iets later, zodat haperingen in het netwerk niet opvallen. */
const DRAW_DELAY = 0.13;

/** Of je binnenkwam tijdens deze ronde en dus alleen meekijkt. */
export const isSpectator = (round: RoundInfo | null): boolean => round?.bodyId === NO_BODY;

/** Of je je dier nu zelf bestuurt. In de tuin altijd, in een ronde alleen zolang je meedoet. */
export function isControlling(round: RoundInfo | null, selfId: number): boolean {
  if (!round) return true;
  if (isSpectator(round)) return false;
  if (round.mode === 'hide' && round.phase === 'hiding') return round.seeker !== selfId;
  if (round.phase !== 'playing') return false;
  if (round.mode === 'petryk') return true;
  if (round.mode === 'tag') return !isWaiting(round, selfId);
  if (round.mode === 'ffa') return round.fighters.some(({ body, hearts }) => body === round.bodyId && hearts > 0);
  return !(round.mode === 'hide' ? round.found : round.out).includes(selfId);
}

/** Of je de zoeker bent en nu niets mag zien. */
export const isBlind = (round: RoundInfo | null, selfId: number): boolean =>
  round?.mode === 'hide' && round.phase === 'hiding' && round.seeker === selfId;

/** Of je bij Tikkertje de tikker bent en de anderen nog hun voorsprong hebben. */
export const isWaiting = (round: RoundInfo | null, selfId: number): boolean =>
  round?.mode === 'tag' && round.phase === 'playing' && round.headStart > 0 && round.tagger === selfId;

/** Welk dier je bij een nummer ziet. In een ronde zegt de lijst met dieren dat, zonder dat je weet wie een speler is. */
export function kindOf({ round, lobby }: Pick<Room, 'round' | 'lobby'>, id: number): AnimalKind {
  const animal = round ? round.animals.find((other) => other.id === id)?.kind : lobby.players.find((player) => player.id === id)?.animal;
  return animal ?? DEFAULT_ANIMAL;
}

export function toPose(id: number, state: Omit<PigeonState, 'stamina'>, { attacks, angry, dead }: Condition = FINE): Pose {
  const { x, y, z, yaw, head, vx, vz, pecks, slowLeft, life, carries, emotes, emote } = state;
  const speed = Math.hypot(vx, vz);
  // De kop telt: wie net begint te lopen, staat met zijn lijf nog scheef maar gaat al vooruit.
  const look = lookOf(state);
  const forward = -Math.sin(look) * vx - Math.cos(look) * vz;
  return { id, x, y, z, yaw, head, speed: forward < -0.3 * speed ? -speed : speed, pecks, slow: slowLeft > 0, life, carries, attacks, angry, dead, emotes, emote: dead ? 0 : emote };
}

export function blendPose(from: Pose, to: Pose, t: number): Pose {
  // Niet van de plek waar hij omviel naar de startplek schuiven.
  if (from.life !== to.life) return { ...(t < 1 ? from : to) };
  return {
    id: to.id,
    x: from.x + (to.x - from.x) * t,
    z: from.z + (to.z - from.z) * t,
    y: from.y + (to.y - from.y) * t,
    yaw: from.yaw + wrapAngle(to.yaw - from.yaw) * t,
    // De kop draait nooit achterlangs, dus hier is geen kortste weg nodig.
    head: from.head + (to.head - from.head) * t,
    speed: from.speed + (to.speed - from.speed) * t,
    pecks: from.pecks,
    slow: from.slow,
    carries: from.carries,
    life: to.life,
    attacks: from.attacks,
    angry: from.angry,
    dead: from.dead,
    emotes: from.emotes,
    emote: from.emote,
  };
}

/** Onthoudt de laatste posities en tekent vloeiend tussen de twee juiste in. */
export class PoseBuffer {
  private readonly snapshots: { time: number; poses: Map<number, Pose> }[] = [];

  push(time: number, poses: Pose[]): void {
    this.snapshots.push({ time, poses: new Map(poses.map((pose) => [pose.id, pose])) });
    if (this.snapshots.length > 30) this.snapshots.shift();
  }

  /** Voor een andere map: oude plekken tellen niet meer. */
  clear(): void {
    this.snapshots.length = 0;
  }

  sample(now: number): Pose[] {
    const newest = this.snapshots.at(-1);
    if (!newest) return [];
    const time = now - DRAW_DELAY;
    let to = newest;
    let from = newest;
    for (let i = this.snapshots.length - 1; i >= 0; i--) {
      from = this.snapshots[i]!;
      if (from.time <= time) break;
      to = from;
    }
    const span = to.time - from.time;
    const t = span > 0 ? Math.min(1, Math.max(0, (time - from.time) / span)) : 1;
    // De nieuwste lijst bepaalt wie er is, zodat iemand die weg is ook echt weg is.
    return [...newest.poses.values()].map((latest) => {
      const target = to.poses.get(latest.id) ?? latest;
      return blendPose(from.poses.get(latest.id) ?? target, target, t);
    });
  }
}
