import type { RoundMap } from '../maps/types';
import type { AnimalKind } from './animals';
import { Bot, isClear, type Spot } from './bot';
import { PIGEON_HEIGHT, SLOW_TIME, STEP, stepPigeon, wrapAngle, type PigeonInput, type PigeonState } from './pigeon';

/** Alle dieren samen: spelers en AI-dieren. */
export const ROUND_ANIMALS = 15;
/** Van zoveel soorten lopen er evenveel rond. */
export const ROUND_KINDS = 5;
/** Zo lang is de schuur dicht en zie je welk dier je bent. */
export const SHED_TIME = 4;
/** Zo lang loopt iedereen vanzelf, van de schuurdeur tot midden tussen de andere dieren. */
export const LEAVE_TIME = 12;
export const ANGRY_TIME = 20;
/** Ruim, want een gast ziet de anderen iets later dan de host. */
export const ATTACK_REACH = 0.65;
/** Hoe ver opzij je nog raakt, in radialen. */
const ATTACK_ANGLE = 1.1;
const BITE_REACH = 0.42;
const BITE_PAUSE = 2;
/** Zo lang heb je om weg te rennen voordat een boos dier kan pikken. */
const HEAD_START = 1.2;
/** Zo hoeven de nummers van dieren nooit te botsen met die van spelers in de lobby. */
const FIRST_BODY = 1000;

export type RoundPhase = 'shed' | 'leaving' | 'playing' | 'over';

/** Wat één speler over de ronde mag weten. Wie welk dier is, staat er pas na afloop in. */
export interface RoundInfo {
  phase: RoundPhase;
  /** Het dier dat jij bent. */
  bodyId: number;
  animals: { id: number; kind: AnimalKind }[];
  /** Spelers die eruit liggen, met hun nummer uit de lobby. */
  out: number[];
  winner: number | null;
  reveal: { player: number; body: number }[];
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

interface Actor {
  body: Body;
  player: number | null;
  bot: Bot;
  /** Seconden tot hij de schuur uit loopt. */
  delay: number;
  rage: { target: Actor; left: number; pause: number } | null;
}

const RABBITS = ['rabbit-brown', 'rabbit-white', 'rabbit-dutch', 'rabbit-lop'] as const;
const CHICKENS = ['chicken-brown', 'chicken-white', 'chicken-black', 'rooster'] as const;

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** De regels van Impostor Finder. Alleen de host gebruikt dit. */
export class ImpostorRound {
  phase: RoundPhase = 'shed';
  winner: number | null = null;
  /** Wordt hoger als de spelers iets nieuws moeten horen. */
  version = 0;

  private readonly actors: Actor[];
  private readonly everyone: number[];
  private readonly gone = new Set<number>();
  private readonly out: number[] = [];
  private time = 0;

  constructor(readonly map: RoundMap, players: readonly number[], private readonly random: () => number = Math.random) {
    const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
    const kinds: AnimalKind[] = ['pigeon', pick(RABBITS), pick(CHICKENS), 'hedgehog', 'frog'];
    const crowd = shuffled(Array.from({ length: ROUND_ANIMALS }, (_, i) => kinds[i % ROUND_KINDS]!), random);
    const owners = shuffled([...players, ...new Array<null>(ROUND_ANIMALS - players.length).fill(null)], random);
    const slots = shuffled(map.start.slots, random);
    const spots = this.scatter();
    this.everyone = [...players];
    this.actors = crowd.map((kind, i) => {
      const { x, z } = slots[i]!;
      const bot = new Bot(random);
      bot.follow([...map.start.exit, spots[i]!]);
      const state: PigeonState = {
        x, z, y: map.terrain(x, z), yaw: map.start.yaw, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0,
      };
      return {
        body: { id: FIRST_BODY + i, kind, state, attacks: 0, angry: false, dead: false },
        player: owners[i]!, bot, delay: 0, rage: null,
      };
    });
    // Wie het dichtst bij de deur staat, gaat eerst.
    const door = map.start.exit[0]!;
    [...this.actors]
      .sort((a, b) => Math.hypot(a.body.state.x - door.x, a.body.state.z - door.z) - Math.hypot(b.body.state.x - door.x, b.body.state.z - door.z))
      .forEach((actor, i) => (actor.delay = 0.7 + i * 0.27));
  }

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

  info(player: number): RoundInfo {
    return {
      phase: this.phase,
      bodyId: this.bodyOf(player)?.id ?? FIRST_BODY,
      animals: this.actors.map(({ body }) => ({ id: body.id, kind: body.kind })),
      out: [...this.out],
      winner: this.winner,
      reveal: this.phase === 'over'
        ? this.actors.flatMap(({ player: owner, body }) => (owner === null ? [] : [{ player: owner, body: body.id }]))
        : [],
    };
  }

  /** Eén stap van een speler. */
  control(player: number, input: PigeonInput): void {
    const actor = this.actorOf(player);
    if (actor && this.controls(player)) this.move(actor, input);
  }

  /** De verbinding is weg. Het dier loopt door als AI-dier, anders weet iedereen wie het was. */
  leave(player: number): void {
    const actor = this.actorOf(player);
    if (!actor || this.gone.has(player)) return;
    this.gone.add(player);
    if (this.phase === 'over') return;
    if (!actor.body.dead) this.out.push(player);
    this.version++;
    this.checkWinner();
  }

  /** Alles wat vanzelf gaat: de tijd en de AI-dieren. */
  tick(): void {
    this.time += STEP;
    if (this.phase === 'shed' && this.time >= SHED_TIME) this.enter('leaving');
    if (this.phase === 'leaving' && this.time >= SHED_TIME + LEAVE_TIME && this.actors.every(({ bot }) => !bot.isFollowing)) this.enter('playing');
    if (this.phase === 'shed') return;
    for (const actor of this.actors) {
      const { player, body } = actor;
      if (body.dead || (player !== null && !this.gone.has(player) && this.phase !== 'leaving')) continue;
      this.act(actor);
    }
  }

  private act(actor: Actor): void {
    const { body, bot } = actor;
    if (bot.isFollowing) {
      if (this.time < SHED_TIME + actor.delay) return;
      body.state = stepPigeon(body.state, bot.wander(body.state, this.map.start.open), this.map.start.open);
      return;
    }
    if (actor.rage) return this.rage(actor, actor.rage);
    body.state = stepPigeon(body.state, bot.wander(body.state, this.map), this.map);
  }

  /** Een boos dier rent achter zijn aanvaller aan en pikt hem. */
  private rage(actor: Actor, rage: NonNullable<Actor['rage']>): void {
    const { body, bot } = actor;
    const target = rage.target;
    rage.left -= STEP;
    rage.pause -= STEP;
    const hunted = target.player !== null && !this.gone.has(target.player);
    if (rage.left <= 0 || target.body.dead || !hunted || this.phase !== 'playing') {
      actor.rage = null;
      body.angry = false;
      return;
    }
    const { x, y, z } = target.body.state;
    const distance = Math.hypot(x - body.state.x, z - body.state.z);
    const near = distance < BITE_REACH && Math.abs(y - body.state.y) < PIGEON_HEIGHT;
    const input = bot.chase(body.state, target.body.state);
    const pecks = body.state.pecks;
    // Vlak bij zijn doel blijft hij staan, anders loopt hij er dwars doorheen.
    const close = distance < BITE_REACH * 0.85;
    body.state = stepPigeon(
      body.state,
      { ...input, ...(close ? { moveX: 0, moveZ: 0 } : {}), peck: near && rage.pause <= 0 },
      this.map,
    );
    if (body.state.pecks === pecks) return;
    rage.pause = BITE_PAUSE;
    body.attacks++;
    target.body.state = { ...target.body.state, slowLeft: SLOW_TIME };
  }

  private move(actor: Actor, input: PigeonInput): void {
    const { body } = actor;
    const { pecks } = body.state;
    body.state = stepPigeon(body.state, input, this.map);
    if (body.state.pecks > pecks) this.attack(actor);
  }

  /** Pikken vlak bij een ander dier is een aanval. Anders was het gewoon een kruimel. */
  private attack(attacker: Actor): void {
    const { state } = attacker.body;
    let victim: Actor | null = null;
    let best = Infinity;
    for (const other of this.actors) {
      if (other === attacker || other.body.dead) continue;
      const { x, y, z } = other.body.state;
      const distance = Math.hypot(x - state.x, z - state.z);
      if (distance > ATTACK_REACH || Math.abs(y - state.y) > PIGEON_HEIGHT) continue;
      const angle = Math.abs(wrapAngle(Math.atan2(state.x - x, state.z - z) - state.yaw));
      // Wie precies op je staat, raak je altijd.
      if (angle > ATTACK_ANGLE && distance > 0.15) continue;
      const score = distance + angle * 0.25;
      if (score < best) [victim, best] = [other, score];
    }
    if (!victim) return;
    attacker.body.attacks++;
    if (victim.player !== null && !this.gone.has(victim.player)) {
      victim.body.dead = true;
      victim.body.state = { ...victim.body.state, vx: 0, vz: 0, vy: 0, y: this.map.terrain(victim.body.state.x, victim.body.state.z) };
      this.out.push(victim.player);
      this.version++;
      this.checkWinner();
    } else {
      victim.rage = { target: attacker, left: ANGRY_TIME, pause: HEAD_START };
      victim.body.angry = true;
    }
  }

  private checkWinner(): void {
    const left = this.everyone.filter((player) => !this.out.includes(player));
    if (left.length > 1 || this.phase === 'over') return;
    this.winner = left[0] ?? null;
    this.enter('over');
  }

  private enter(phase: RoundPhase): void {
    this.phase = phase;
    this.version++;
  }

  private actorOf(player: number): Actor | undefined {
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
