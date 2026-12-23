import type { RoundMap } from '../maps/types';
import type { AnimalKind } from './animals';
import { Bot, isClear, type Spot } from './bot';
import { NO_EMOTE } from './emotes';
import { PIGEON_HEIGHT, STEP, idle, lookOf, stepPigeon, wrapAngle, type PigeonInput, type PigeonState } from './pigeon';
import { FULL, freshStamina } from './stamina';

/** Alle dieren samen: spelers en AI-dieren. */
export const ROUND_ANIMALS = 15;
/** Van zoveel soorten lopen er evenveel rond. */
const ROUND_KINDS = 5;
/** Zo lang is de schuur dicht en zie je welk dier je bent. */
export const SHED_TIME = 4;
/** Zo lang loopt iedereen vanzelf, van de schuurdeur tot midden tussen de andere dieren. */
export const LEAVE_TIME = 12;
/** Ruim, want een gast ziet de anderen iets later dan de host. */
export const ATTACK_REACH = 0.65;
/** Hoe ver opzij je nog raakt, in radialen. */
const ATTACK_ANGLE = 1.1;
/** Zo hoeven de nummers van dieren nooit te botsen met die van spelers in de lobby. */
export const FIRST_BODY = 1000;
/** Het nummer van wie geen dier heeft en dus alleen meekijkt. */
export const NO_BODY = 0;

/** In 'hiding' verstoppen de spelers zich; dat komt alleen bij Hide & seek voor, en die heeft geen schuur. */
export type RoundPhase = 'shed' | 'leaving' | 'hiding' | 'playing' | 'over';

/** Wat een speler in elke gamemode over de ronde weet. */
export interface RoundBasics {
  phase: RoundPhase;
  /** Het dier dat jij bent, of `NO_BODY` als je alleen meekijkt. */
  bodyId: number;
  animals: { id: number; kind: AnimalKind }[];
}

/** Eén dier in de ronde. Aan niets hiervan kun je zien of het een speler is. */
export interface Body {
  id: number;
  kind: AnimalKind;
  state: PigeonState;
  /** Aantal aanvallen die raak waren. */
  attacks: number;
  angry: boolean;
  dead: boolean;
}

/** Wie er meedoet: een speler, of een AI-dier als `player` null is. */
export interface Role {
  kind: AnimalKind;
  player: number | null;
  /** Seconden rennen met een vol balkje, als deze rol anders is dan de rest. */
  runTime?: number;
  /** Hoe snel het balkje bijvult, als dat anders is dan gewoon. */
  refillPace?: number;
}

export interface Actor {
  body: Body;
  player: number | null;
  bot: Bot;
  /** Seconden tot hij de schuur uit loopt. */
  delay: number;
}

const RABBITS = ['rabbit-brown', 'rabbit-white', 'rabbit-dutch', 'rabbit-lop'] as const;
const CHICKENS = ['chicken-brown', 'chicken-white', 'chicken-black', 'rooster'] as const;

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** Een gemengde menigte: vijf soorten, van elke soort evenveel. */
export function crowdKinds(random: () => number): AnimalKind[] {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const kinds: AnimalKind[] = ['pigeon', pick(RABBITS), pick(CHICKENS), 'hedgehog', 'frog'];
  return shuffled(Array.from({ length: ROUND_ANIMALS }, (_, i) => kinds[i % ROUND_KINDS]!), random);
}

/** Iedereen is zijn eigen dier uit de lobby. AI-dieren van deze soorten vullen de rest aan. */
export function openRoles(players: readonly { id: number; animal: AnimalKind }[], rest: readonly AnimalKind[], random: () => number): Role[] {
  return shuffled([
    ...players.map(({ id, animal }): Role => ({ kind: animal, player: id })),
    ...rest.map((kind): Role => ({ kind, player: null })),
  ], random);
}

/** Waar een dier staat, hoe zijn lijf staat en waar zijn kop heen wijst. */
export type Place = Pick<PigeonState, 'x' | 'y' | 'z' | 'yaw' | 'head'>;

/** Hoe goed een pik op een ander dier gericht is: lager is beter, en null is mis. */
export function aim(from: Place, to: Place): number | null {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance > ATTACK_REACH || Math.abs(to.y - from.y) > PIGEON_HEIGHT) return null;
  const angle = Math.abs(wrapAngle(Math.atan2(from.x - to.x, from.z - to.z) - lookOf(from)));
  // Wie precies op je staat, raak je altijd.
  if (angle > ATTACK_ANGLE && distance > 0.15) return null;
  return distance + angle * 0.25;
}

/** Het dier dat je raakt als je nu pikt, of null als er niemand dicht genoeg voor je staat. */
export function findVictim<T>(attacker: Place, others: Iterable<T>, placeOf: (other: T) => Place): T | null {
  let victim: T | null = null;
  let best = Infinity;
  for (const other of others) {
    const score = aim(attacker, placeOf(other));
    if (score !== null && score < best) [victim, best] = [other, score];
  }
  return victim;
}

/**
 * Wat in elke gamemode hetzelfde is: de schuur, vanzelf naar buiten lopen en de AI-dieren.
 * De regels zelf staan in de klasse van de gamemode. Alleen de host gebruikt dit.
 */
export abstract class Round {
  phase: RoundPhase = 'shed';
  /** Wordt hoger als de spelers iets nieuws moeten horen. */
  version = 0;

  protected readonly actors: Actor[];
  /** Spelers van wie de verbinding weg is. Hun dier loopt door als AI-dier. */
  protected readonly gone = new Set<number>();
  private time = 0;

  constructor(readonly map: RoundMap, roles: readonly Role[], protected readonly random: () => number) {
    const slots = shuffled(map.start.slots, random);
    const spots = this.scatter();
    this.actors = roles.map(({ kind, player, runTime, refillPace }, i) => {
      const { x, z } = slots[i]!;
      const bot = new Bot(random);
      bot.follow([...map.start.exit, spots[i]!]);
      const state: PigeonState = {
        x, z, y: map.terrain(x, z), yaw: map.start.yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0, carries: false, life: 0, stamina: freshStamina(runTime, refillPace), ...NO_EMOTE,
      };
      return { body: { id: FIRST_BODY + i, kind, state, attacks: 0, angry: false, dead: false }, player, bot, delay: 0 };
    });
    // Wie het dichtst bij de deur staat, gaat eerst.
    const door = map.start.exit[0]!;
    [...this.actors]
      .sort((a, b) => Math.hypot(a.body.state.x - door.x, a.body.state.z - door.z) - Math.hypot(b.body.state.x - door.x, b.body.state.z - door.z))
      .forEach((actor, i) => (actor.delay = 0.7 + i * 0.27));
  }

  abstract info(player: number): RoundBasics;
  /** Een speler heeft net gepikt. */
  protected abstract pecked(actor: Actor): void;
  /** Een speler is tijdens de ronde weggegaan. */
  protected abstract left(actor: Actor): void;

  get bodies(): Body[] {
    return this.actors.map(({ body }) => body);
  }

  bodyOf(player: number): Body | null {
    return this.actorOf(player)?.body ?? null;
  }

  /** Of deze speler zijn dier nu zelf bestuurt. */
  controls(player: number): boolean {
    return this.phase === 'playing' && this.bodyOf(player)?.dead === false;
  }

  /** Eén stap van een speler. */
  control(player: number, input: PigeonInput): void {
    const actor = this.actorOf(player);
    if (!actor || !this.controls(player)) return;
    const { body } = actor;
    const { pecks } = body.state;
    body.state = stepPigeon(body.state, input, this.map);
    if (body.state.pecks > pecks) this.pecked(actor);
  }

  /** De verbinding is weg. */
  leave(player: number): void {
    const actor = this.actorOf(player);
    if (!actor || this.gone.has(player)) return;
    this.gone.add(player);
    if (this.phase === 'over') return;
    this.version++;
    this.left(actor);
  }

  /** Alles wat vanzelf gaat: de tijd en de AI-dieren. */
  tick(): void {
    this.time += STEP;
    if (this.phase === 'shed' && this.time >= SHED_TIME) this.enter('leaving');
    if (this.phase === 'leaving' && this.time >= SHED_TIME + LEAVE_TIME && this.actors.every(({ bot }) => !bot.isFollowing)) this.enter('playing');
    if (this.phase === 'shed') return;
    for (const actor of this.actors) {
      if (actor.body.dead || (this.isPlayer(actor) && this.phase !== 'leaving')) continue;
      if (actor.bot.isFollowing) this.walkOut(actor);
      else this.roam(actor);
    }
  }

  /** Wat een AI-dier doet als het buiten is. */
  protected roam({ body, bot }: Actor): void {
    body.state = stepPigeon(body.state, bot.wander(body.state, this.map), this.map);
  }

  /** Na afloop remmen de spelers af en komen ze neer van een sprong. */
  protected standStill(): void {
    for (const actor of this.actors) {
      const { body } = actor;
      if (this.isPlayer(actor) && !body.dead) body.state = stepPigeon(body.state, idle(body.state), this.map);
    }
  }

  protected basics(player: number): RoundBasics {
    return {
      phase: this.phase,
      bodyId: this.bodyOf(player)?.id ?? NO_BODY,
      animals: this.actors.map(({ body }) => ({ id: body.id, kind: body.kind })),
    };
  }

  protected isPlayer({ player }: Actor): boolean {
    return player !== null && !this.gone.has(player);
  }

  protected enter(phase: RoundPhase): void {
    this.phase = phase;
    // Sommige dieren renden al rond terwijl de rest nog naar buiten liep. Iedereen begint uitgerust.
    if (phase === 'playing') {
      for (const { body } of this.actors) {
        const { stamina } = body.state;
        body.state = { ...body.state, stamina: stamina && { ...stamina, left: FULL, tired: false } };
      }
    }
    this.version++;
  }

  private walkOut({ body, bot, delay }: Actor): void {
    if (this.time < SHED_TIME + delay) return;
    const { open } = this.map.start;
    body.state = stepPigeon(body.state, bot.wander(body.state, open), open);
  }

  protected actorOf(player: number): Actor | undefined {
    return this.actors.find((actor) => actor.player === player);
  }

  /** Verspreide plekken in de tuin die je vanaf de schuurdeur recht kunt bereiken. */
  private scatter(): Spot[] {
    const { map, random } = this;
    const from = map.start.exit.at(-1)!;
    const { minX, maxX, maxZ } = map.bounds;
    const spots: Spot[] = [];
    while (spots.length < ROUND_ANIMALS) {
      let best: Spot = from;
      let bestGap = -1;
      for (let attempt = 0; attempt < 30; attempt++) {
        const angle = (random() - 0.5) * 2.6;
        const distance = 2 + random() * 7.5;
        const spot = { x: from.x + Math.sin(angle) * distance, z: from.z + Math.cos(angle) * distance };
        if (spot.x < minX + 0.5 || spot.x > maxX - 0.5 || spot.z > maxZ - 0.5 || !isClear(map, from, spot)) continue;
        const gap = Math.min(3, ...spots.map((other) => Math.hypot(other.x - spot.x, other.z - spot.z)));
        if (gap > bestGap) [best, bestGap] = [spot, gap];
      }
      spots.push(best);
    }
    return spots;
  }
}
