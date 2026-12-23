import type { RoundMap } from '../maps/types';
import type { AnimalKind } from './animals';
import { STEP, idle, stepPigeon } from './pigeon';
import { Round, findVictim, openRoles, type Actor, type RoundBasics, type RoundPhase } from './round';
import { RUN_TIME, refill, withRunTime } from './stamina';

/** Zoveel seconden duurt de ronde, vanaf het moment dat de eerste tikker mag lopen. */
export const TAG_TIME = 3 * 60;
/** Zo lang staat de eerste tikker stil, zodat de anderen weg kunnen rennen. */
export const HEAD_START = 5;
/** Zo lang kan een nieuwe tikker nog niet tikken. */
export const TAG_WAIT = 2;
/** Zo lang kan een nieuwe tikker degene die hem tikte niet terugtikken. */
export const TAG_BACK_WAIT = 5;
/** Seconden rennen met een vol balkje. De tikker houdt het langer vol, anders haalt hij niemand in. */
export const TAGGER_RUN_TIME = 7;

export interface TagScore {
  player: number;
  body: number;
  /** Hele seconden dat deze speler de tikker was. */
  seconds: number;
}

export interface TagInfo extends RoundBasics {
  mode: 'tag';
  /** Hele seconden die de ronde nog duurt. */
  timeLeft: number;
  /** De speler die tikt, of null zolang iedereen nog naar buiten loopt. */
  tagger: number | null;
  /** Hele seconden dat de eerste tikker nog stilstaat. */
  headStart: number;
  /** Hele seconden tot de tikker weer iemand kan tikken. */
  wait: number;
  /** Wie net getikt heeft en nog niet teruggetikt kan worden. */
  safe: number | null;
  /** Alle spelers, met wie het kortst tikker was bovenaan. */
  scores: TagScore[];
  /** Pas na afloop gevuld. Leeg als er te weinig spelers over waren; bij een gelijke stand zijn het er meer. */
  winners: number[];
}

export interface TagPlayer {
  id: number;
  animal: AnimalKind;
}

const seconds = (time: number) => Math.max(0, Math.ceil(time - 1e-6));

/** De regels van Tikkertje. Er zijn alleen spelers, dus geen enkel AI-dier. Alleen de host gebruikt dit. */
export class TagRound extends Round {
  private timeLeft = TAG_TIME;
  private headStart = HEAD_START;
  private wait = 0;
  private tagger: Actor | null = null;
  private safe: Actor | null = null;
  private safeLeft = 0;
  /** Hoe lang iedereen al tikker was. */
  private readonly held = new Map<Actor, number>();
  private winners: number[] = [];
  /** De eindstand. Die verandert niet meer als er daarna iemand weggaat. */
  private final: TagScore[] | null = null;
  private told = '';

  constructor(map: RoundMap, players: readonly TagPlayer[], random: () => number = Math.random) {
    super(map, openRoles(players, [], random), random);
    for (const actor of this.actors) this.held.set(actor, 0);
  }

  info(player: number): TagInfo {
    return {
      mode: 'tag',
      ...this.basics(player),
      timeLeft: seconds(this.timeLeft),
      tagger: this.tagger?.player ?? null,
      headStart: this.tagger ? seconds(this.headStart) : 0,
      wait: seconds(this.untilTag),
      safe: this.safe?.player ?? null,
      scores: this.final ?? this.scores(),
      winners: [...this.winners],
    };
  }

  /** De eerste tikker staat stil tot de voorsprong voorbij is. */
  override controls(player: number): boolean {
    return super.controls(player) && !(this.headStart > 0 && this.tagger?.player === player);
  }

  override tick(): void {
    super.tick();
    if (this.phase === 'over') this.standStill();
    if (this.phase !== 'playing' || !this.tagger) return;
    if (this.headStart > 0) {
      const { body } = this.tagger;
      body.state = stepPigeon(body.state, idle(body.state), this.map);
      // De tijd loopt pas als de tikker loopt.
      this.headStart = seconds(this.headStart - STEP) === 0 ? 0 : this.headStart - STEP;
    } else {
      this.wait = Math.max(0, this.wait - STEP);
      this.safeLeft = Math.max(0, this.safeLeft - STEP);
      if (this.safeLeft === 0) this.safe = null;
      this.held.set(this.tagger, this.held.get(this.tagger)! + STEP);
      this.timeLeft -= STEP;
      if (seconds(this.timeLeft) === 0) this.finish();
    }
    const news = [this.timeLeft, this.headStart, this.untilTag, this.safeLeft].map(seconds).join();
    if (news !== this.told) this.version++;
    this.told = news;
  }

  /** Iemand vertrekt. Zijn dier verdwijnt meteen, want AI-dieren doen hier niet mee. */
  override leave(player: number): void {
    const actor = this.actorOf(player);
    super.leave(player);
    if (!actor) return;
    this.actors.splice(this.actors.indexOf(actor), 1);
    this.version++;
  }

  protected override enter(phase: RoundPhase): void {
    super.enter(phase);
    if (phase !== 'playing') return;
    if (this.playing.length < 2) this.finish();
    else this.makeTagger(this.anyone());
  }

  /** De tikker pikt: wie vlak voor hem staat, is de nieuwe tikker. */
  protected pecked(actor: Actor): void {
    if (actor !== this.tagger || this.wait > 0) return;
    const victim = findVictim(actor.body.state, this.playing.filter((other) => other !== actor && other !== this.safe), ({ body }) => body.state);
    if (!victim) return;
    actor.body.attacks++;
    this.makeTagger(victim);
    this.wait = TAG_WAIT;
    this.safe = actor;
    this.safeLeft = TAG_BACK_WAIT;
  }

  protected left(actor: Actor): void {
    if (this.safe === actor) [this.safe, this.safeLeft] = [null, 0];
    if (this.playing.length < 2) return this.finish();
    if (this.tagger !== actor) return;
    this.makeTagger(this.anyone());
    this.wait = TAG_WAIT;
  }

  /** Een nieuwe tikker begint uitgerust. */
  private makeTagger(actor: Actor): void {
    const old = this.tagger?.body;
    if (old) old.state = { ...old.state, stamina: withRunTime(old.state.stamina, RUN_TIME) };
    const { body } = actor;
    body.state = { ...body.state, stamina: refill(withRunTime(body.state.stamina, TAGGER_RUN_TIME), 1) };
    this.tagger = actor;
    [this.safe, this.safeLeft] = [null, 0];
    this.version++;
  }

  /** Wie het kortst tikker was, wint. Zijn er te weinig spelers over, dan stopt de ronde zonder winnaar. */
  private finish(): void {
    const isDone = seconds(this.timeLeft) === 0;
    this.final = this.scores();
    if (isDone) {
      const best = this.final[0]!.seconds;
      this.winners = this.final.filter((score) => score.seconds === best).map(({ player }) => player);
    }
    this.headStart = this.wait = this.safeLeft = 0;
    this.safe = null;
    this.enter('over');
  }

  private scores(): TagScore[] {
    return this.playing
      .map((actor) => ({ player: actor.player!, body: actor.body.id, seconds: Math.round(this.held.get(actor)!) }))
      .sort((a, b) => a.seconds - b.seconds || a.player - b.player);
  }

  /** Met zijn tweeën is de enige ander degene die je net tikte, dus dan duurt het langer. */
  private get untilTag(): number {
    return this.safe && this.playing.length === 2 ? Math.max(this.wait, this.safeLeft) : this.wait;
  }

  /** Alle spelers die er nog zijn. */
  private get playing(): Actor[] {
    return this.actors.filter((actor) => this.isPlayer(actor));
  }

  private anyone(): Actor {
    const { playing } = this;
    return playing[Math.floor(this.random() * playing.length)]!;
  }
}
