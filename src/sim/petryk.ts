import type { PetrykMap } from '../maps/types';
import type { AnimalKind } from './animals';
import type { Spot } from './bot';
import { RUN_TIME, refill, withRunTime } from './stamina';
import { NO_INPUT, PIGEON_HEIGHT, STEP, groundHeight, stepPigeon, type PigeonState } from './pigeon';
import { ROUND_ANIMALS, Round, aim, crowdKinds, shuffled, type Actor, type Role, type RoundBasics } from './round';

/** Zoveel seconden duurt de ronde, vanaf het moment dat de spelers zelf lopen. */
export const ROUND_TIME = 5 * 60;
export const POINTS_PER_SECOND = 1;
/** Extra punten als je met het blaadje bij het roepende kindje komt. */
export const CHILD_POINTS = 10;
/** Zo dichtbij het kindje moet je komen, van midden tot midden. */
export const CHILD_REACH = 0.9;
/** Zoveel seconden zit er tussen het begin van twee keer roepen. */
export const CALL_EVERY = { min: 20, max: 30 };
/** Zo lang wacht het kindje op het blaadje. */
export const CALL_TIME = 10;
/** Zo lang kan niemand het blaadje van een nieuwe drager afpakken. */
export const SAFE_TIME = 1;
/** Zo dicht moet je bij een los blaadje komen om het te pakken. */
export const LEAF_REACH = 0.4;

/** Zoveel seconden rennen zitten er in een vol balkje als je het blaadje hebt. */
export const CARRY_RUN_TIME = 4;
/** Zoveel van een vol balkje krijgt wie het blaadje afpakt erbij. */
export const THIEF_REFILL = 0.5;

/** Een plek op de grond of boven op een voorwerp. */
export type LeafSpot = Spot & { y: number };

export interface PetrykScore {
  player: number;
  body: number;
  points: number;
  /** Hoe vaak deze speler het kindje op tijd bereikte. */
  visits: number;
}

export interface PetrykInfo extends RoundBasics {
  mode: 'petryk';
  /** Hele seconden die de ronde nog duurt. */
  timeLeft: number;
  /** Alle spelers die nog meedoen. */
  scores: PetrykScore[];
  /** De speler met het slablaadje. */
  holder: number | null;
  /** Waar het blaadje ligt als niemand het heeft. */
  leaf: LeafSpot | null;
  /** Hele seconden dat het kindje nog wacht. Nul als het niet roept. */
  callLeft: number;
  /** Pas na afloop gevuld. Bij een gelijke stand zijn het er meer. */
  winners: number[];
}

export interface PetrykPlayer {
  id: number;
  animal: AnimalKind;
}

/** Iedereen is zijn eigen dier; AI-dieren vullen de rest aan. */
function openRoles(players: readonly PetrykPlayer[], random: () => number): Role[] {
  const rest = crowdKinds(random).slice(0, ROUND_ANIMALS - players.length);
  return shuffled([
    ...players.map(({ id, animal }): Role => ({ kind: animal, player: id })),
    ...rest.map((kind): Role => ({ kind, player: null })),
  ], random);
}

/** Hele seconden om te laten zien. De kleine marge vangt afronding op. */
const seconds = (time: number) => Math.max(0, Math.ceil(time - 1e-6));

const carrying = (state: PigeonState, carries: boolean): PigeonState =>
  ({ ...state, carries, stamina: withRunTime(state.stamina, carries ? CARRY_RUN_TIME : RUN_TIME) });

/** De regels van Petryk: houd het slablaadje zo lang mogelijk vast. Alleen de host gebruikt dit. */
export class PetrykRound extends Round {
  private timeLeft = ROUND_TIME;
  private holder: Actor | null = null;
  private leaf: LeafSpot | null;
  private safeLeft = 0;
  private callLeft = 0;
  private untilCall: number;
  /** Seconden met het blaadje en geslaagde tochten naar het kindje, voor elke speler. */
  private readonly tally = new Map<Actor, { held: number; visits: number }>();
  /** De getallen die de spelers als laatste gehoord hebben. */
  private told = '';
  private readonly child: Spot;
  /** De eindstand. Die verandert niet meer als er daarna iemand weggaat. */
  private final: PetrykScore[] | null = null;

  constructor(map: PetrykMap, players: readonly PetrykPlayer[], random: () => number = Math.random) {
    super(map, openRoles(players, random), random);
    const { x, z } = map.petryk.leaf;
    this.leaf = { x, z, y: map.terrain(x, z) };
    this.child = map.petryk.child;
    this.untilCall = this.nextCall();
    for (const { id } of players) this.tally.set(this.actorOf(id)!, { held: 0, visits: 0 });
  }

  info(player: number): PetrykInfo {
    const scores = this.final ?? this.scores();
    const best = Math.max(0, ...scores.map(({ points }) => points));
    return {
      mode: 'petryk',
      ...this.basics(player),
      timeLeft: seconds(this.timeLeft),
      scores,
      holder: this.holder?.player ?? null,
      leaf: this.leaf && { ...this.leaf },
      callLeft: seconds(this.callLeft),
      // Met nul punten heeft niemand gewonnen.
      winners: this.phase === 'over' && best > 0 ? scores.filter(({ points }) => points === best).map((score) => score.player) : [],
    };
  }

  override tick(): void {
    super.tick();
    if (this.phase === 'over') this.standStill();
    if (this.phase !== 'playing') return;
    this.safeLeft = Math.max(0, this.safeLeft - STEP);
    this.pickUp();
    this.call();
    if (this.holder) this.tally.get(this.holder)!.held += STEP;
    this.timeLeft -= STEP;
    if (seconds(this.timeLeft) === 0) {
      this.timeLeft = this.callLeft = 0;
      this.final = this.scores();
      this.enter('over');
    }
    const news = [seconds(this.timeLeft), seconds(this.callLeft), ...this.scores().map(({ points }) => points)].join();
    if (news !== this.told) this.version++;
    this.told = news;
  }

  /** Pikken vlak bij de drager is afpakken. Andere dieren merken er niets van. */
  protected pecked(thief: Actor): void {
    const { holder } = this;
    if (!holder || holder === thief || this.safeLeft > 0) return;
    if (aim(thief.body.state, holder.body.state) === null) return;
    thief.body.attacks++;
    this.give(thief);
    thief.body.state = { ...thief.body.state, stamina: refill(thief.body.state.stamina, THIEF_REFILL) };
    this.safeLeft = SAFE_TIME;
  }

  /** Vertrekt de drager, dan valt het blaadje daar op de grond. */
  protected left(actor: Actor): void {
    if (actor !== this.holder) return;
    const { x, y, z } = actor.body.state;
    this.give(null);
    this.leaf = { x, z, y: groundHeight(x, z, y, this.map) };
  }

  private give(actor: Actor | null): void {
    if (this.holder) this.holder.body.state = carrying(this.holder.body.state, false);
    if (actor) actor.body.state = carrying(actor.body.state, true);
    this.holder = actor;
    this.leaf = null;
    this.version++;
  }

  /** Wie over een los blaadje loopt, pakt het op. */
  private pickUp(): void {
    const { leaf } = this;
    if (!leaf) return;
    let nearest: Actor | null = null;
    let best = LEAF_REACH;
    for (const actor of this.actors) {
      if (!this.isPlayer(actor)) continue;
      const { x, y, z } = actor.body.state;
      const distance = Math.hypot(x - leaf.x, z - leaf.z);
      if (distance < best && Math.abs(y - leaf.y) < PIGEON_HEIGHT) [nearest, best] = [actor, distance];
    }
    if (nearest) this.give(nearest);
  }

  private call(): void {
    this.callLeft = Math.max(0, this.callLeft - STEP);
    this.untilCall -= STEP;
    // Zonder drager heeft roepen geen zin. Dan wacht het kindje tot iemand het blaadje heeft.
    if (this.untilCall <= 0 && this.holder) {
      this.callLeft = CALL_TIME;
      this.untilCall = this.nextCall();
    }
    if (this.callLeft === 0 || !this.holder) return;
    const { x, z } = this.holder.body.state;
    if (Math.hypot(x - this.child.x, z - this.child.z) > CHILD_REACH) return;
    this.tally.get(this.holder)!.visits++;
    this.callLeft = 0;
  }

  private nextCall(): number {
    return CALL_EVERY.min + this.random() * (CALL_EVERY.max - CALL_EVERY.min);
  }

  private scores(): PetrykScore[] {
    return [...this.tally].filter(([actor]) => this.isPlayer(actor)).map(([{ player, body }, { held, visits }]) => ({
      player: player!, body: body.id, visits,
      points: Math.floor(held * POINTS_PER_SECOND + 1e-6) + visits * CHILD_POINTS,
    }));
  }

  /** Na afloop remmen de spelers af en komen ze neer van een sprong. */
  private standStill(): void {
    for (const actor of this.actors) {
      if (!this.isPlayer(actor)) continue;
      const { body } = actor;
      body.state = stepPigeon(body.state, { ...NO_INPUT, yaw: body.state.yaw }, this.map);
    }
  }
}
