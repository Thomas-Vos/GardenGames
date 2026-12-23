import type { RoundMap } from '../maps/types';
import { ANIMALS, type AnimalKind } from './animals';
import type { Spot } from './bot';
import { nextStep } from './path';
import { NO_INPUT, RUN_SPEED, STEP, groundHeight, lookOf, stepPigeon, type PigeonInput } from './pigeon';
import { Round, aim, findVictim, openRoles, shuffled, type Actor, type RoundBasics, type RoundPhase } from './round';

export const HEARTS = 3;
/** Zoveel dieren vechten er mee, spelers meegeteld. AI-dieren vullen de rest aan. */
export const FIGHTERS = 8;
/** Zo lang ben je na een treffer niet te raken. */
export const SAFE_TIME = 1.5;
/** De eerste seconden is niemand te raken, zodat iedereen kan zien waar hij staat. */
export const START_SAFE_TIME = 3;
/** Hooguit zoveel seconden duurt de ronde. */
export const FIGHT_TIME = 3 * 60;
/** Na zoveel seconden wijst een pijl naar de dichtstbijzijnde tegenstander. */
export const ARROW_AFTER = 60;
/** Het balkje vult half zo snel als anders. Met één leven moet wegrennen een echte keuze zijn. */
export const REFILL_PACE = 0.5;
/** Zo hard word je weggeduwd door een treffer. */
const PUSH_SPEED = RUN_SPEED;
/** Je schrikt ook even op: zo zie je goed wie er geraakt is, en kun je niet meteen terugpikken. */
const HOP_SPEED = 2;

/** Hoe goed een AI-dier vecht. Tijden in seconden, steeds willekeurig tussen `min` en `max`. */
const AI = {
  /** Zo dichtbij blijft het staan om te pikken. Iets dichterbij dan nodig, anders pikt het vaak net mis. */
  reach: 0.5,
  /** Zo lang wacht het voordat het pikt. In die tijd kun je wegstappen of zelf eerst pikken. */
  reaction: { min: 0.45, max: 1.05 },
  /** Na een pik loopt het even weg. */
  retreat: { min: 0.7, max: 1.6 },
  /** Daarna scharrelt het eerst weer rond, tenzij iemand het raakt. Hoe minder vechters er over zijn, hoe korter. */
  calm: { min: 7, max: 16 },
  /** Zo dicht bij zijn doel begint het te rennen. */
  dash: 2.5,
  /** Zo vaak bekijkt het of een ander doel beter is. */
  think: { min: 1.5, max: 3 },
  /** Elk ander dier dat hetzelfde doel heeft, telt als zoveel meter verder weg. */
  crowd: 3,
  /** Met meer dan zoveel AI-dieren tegelijk vallen ze niemand aan, zolang er een ander doel is. */
  hunters: 2,
  /** Zo vaak zoekt het opnieuw een weg om voorwerpen heen. */
  path: 0.4,
};

/** Eén vechter. Alles hiervan mag iedereen weten. */
export interface FighterInfo {
  body: number;
  /** Null bij een AI-dier. */
  player: number | null;
  /** Nul betekent dat hij eruit ligt. */
  hearts: number;
  /** Hoe vaak hij een ander raakte. */
  hits: number;
}

export interface FreeForAllInfo extends RoundBasics {
  mode: 'ffa';
  /** Hele seconden die de ronde nog duurt. */
  timeLeft: number;
  /** Of de pijlen nu wijzen waar je dichtstbijzijnde tegenstander is. */
  arrows: boolean;
  /** Op volgorde van de stand: eerst wie er nog is, dan wie er als laatste uit ging. */
  fighters: FighterInfo[];
  /** Pas na afloop gevuld, met nummers van dieren. Leeg als alle spelers eruit liggen en er meer AI-dieren over zijn. */
  winners: number[];
}

export interface FreeForAllPlayer {
  id: number;
  animal: AnimalKind;
}

interface Fighter {
  hearts: number;
  hits: number;
  safeLeft: number;
  /** De hoeveelste die eruit ging, of nul als hij nog meedoet. */
  out: number;
  target: Actor | null;
  think: number;
  reaction: number;
  retreat: number;
  /** Seconden dat een AI-dier nog rustig rondscharrelt. */
  calm: number;
  /** Waar hij nu op afloopt, en hoe lang dat nog klopt. */
  step: Spot | null;
  path: number;
}

const seconds = (time: number) => Math.max(0, Math.ceil(time - 1e-6));

/** De regels van Free for All: ieder voor zich, tot er één over is. Alleen de host gebruikt dit. */
export class FreeForAllRound extends Round {
  private timeLeft = FIGHT_TIME;
  private readonly fighters = new Map<Actor, Fighter>();
  private fallen = 0;
  private winners: number[] = [];
  private told = '';

  constructor(map: RoundMap, players: readonly FreeForAllPlayer[], random: () => number = Math.random) {
    const kinds = shuffled(ANIMALS.map(({ kind }) => kind), random).slice(0, Math.max(0, FIGHTERS - players.length));
    super(map, openRoles(players, kinds, random).map((role) => ({ ...role, refillPace: REFILL_PACE })), random);
    for (const actor of this.actors) {
      this.fighters.set(actor, {
        hearts: HEARTS, hits: 0, safeLeft: START_SAFE_TIME, out: 0,
        target: null, think: 0, reaction: this.between(AI.reaction), retreat: 0, calm: this.random() * AI.calm.max, step: null, path: 0,
      });
    }
  }

  info(player: number): FreeForAllInfo {
    return {
      mode: 'ffa',
      ...this.basics(player),
      timeLeft: seconds(this.timeLeft),
      arrows: this.arrows,
      fighters: this.ranking().map(([{ body, player: owner }, { hearts, hits }]) => ({ body: body.id, player: owner, hearts, hits })),
      winners: [...this.winners],
    };
  }

  override tick(): void {
    super.tick();
    if (this.phase === 'over') this.standStill();
    if (this.phase !== 'playing') return;
    for (const fighter of this.fighters.values()) fighter.safeLeft = Math.max(0, fighter.safeLeft - STEP);
    this.timeLeft -= STEP;
    const news = seconds(this.timeLeft);
    if (news === 0) this.finish();
    if (`${news}` !== this.told) this.version++;
    this.told = `${news}`;
  }

  protected override enter(phase: RoundPhase): void {
    super.enter(phase);
    // Misschien is iedereen al in de schuur vertrokken.
    if (phase === 'playing') this.checkEnd();
  }

  protected override roam(actor: Actor): void {
    if (this.phase === 'playing') this.fight(actor);
    else super.roam(actor);
  }

  /** Wie vlak voor je staat, verliest een hart. Bij een AI-dier werkt dat precies hetzelfde. */
  protected pecked(attacker: Actor): void {
    const others = this.actors.filter((other) => other !== attacker && !other.body.dead && this.fighters.get(other)!.safeLeft === 0);
    const victim = findVictim(attacker.body.state, others, ({ body }) => body.state);
    if (!victim) return;
    const fighter = this.fighters.get(victim)!;
    this.fighters.get(attacker)!.hits++;
    attacker.body.attacks++;
    fighter.hearts--;
    fighter.safeLeft = SAFE_TIME;
    this.version++;
    if (fighter.hearts === 0) return this.knockOut(victim);
    const from = attacker.body.state;
    const { state } = victim.body;
    const distance = Math.hypot(state.x - from.x, state.z - from.z);
    // Wie precies op elkaar staan: weg in de richting waar de aanvaller heen kijkt.
    const [x, z] = distance > 0.01 ? [(state.x - from.x) / distance, (state.z - from.z) / distance] : [-Math.sin(lookOf(from)), -Math.cos(lookOf(from))];
    victim.body.state = { ...state, vx: x * PUSH_SPEED, vz: z * PUSH_SPEED, vy: HOP_SPEED };
    // Een AI-dier neemt meestal wraak, na even schrikken.
    fighter.retreat = 0.5;
    if (this.random() >= 0.6) return;
    this.aimAt(fighter, attacker);
    fighter.calm = 0;
  }

  /** Vóór het gevecht verdwijnt het dier van wie weggaat gewoon. Daarna valt het om en ligt het eruit. */
  protected left(actor: Actor): void {
    if (this.phase === 'playing') {
      if (actor.body.dead) return this.checkEnd();
      this.fighters.get(actor)!.hearts = 0;
      this.knockOut(actor);
    } else {
      this.actors.splice(this.actors.indexOf(actor), 1);
      this.fighters.delete(actor);
    }
  }

  private knockOut({ body }: Actor): void {
    const { x, y, z } = body.state;
    body.dead = true;
    body.state = { ...body.state, vx: 0, vz: 0, vy: 0, y: groundHeight(x, z, y, this.map) };
    for (const [actor, fighter] of this.fighters) if (actor.body === body) fighter.out = ++this.fallen;
    this.checkEnd();
  }

  /** Klaar als er één over is, of als er geen speler meer meedoet: dan hoeft niemand op de AI-dieren te wachten. */
  private checkEnd(): void {
    const { alive } = this;
    if (alive.length <= 1 || !alive.some((actor) => this.isPlayer(actor))) this.finish();
  }

  /** Is de tijd op, dan wint wie de meeste harten heeft, en daarna wie het vaakst raakte. Is dat ook gelijk, dan zijn er meer winnaars. */
  private finish(): void {
    if (this.phase !== 'playing') return;
    const alive = this.ranking().filter(([{ body }]) => !body.dead);
    const best = alive[0];
    if (best && (alive.length === 1 || alive.some(([actor]) => this.isPlayer(actor)))) {
      this.winners = alive.filter(([, { hearts, hits }]) => hearts === best[1].hearts && hits === best[1].hits).map(([{ body }]) => body.id);
    }
    this.enter('over');
  }

  private ranking(): [Actor, Fighter][] {
    return [...this.fighters].sort(([, a], [, b]) =>
      Number(a.out > 0) - Number(b.out > 0) || b.out - a.out || b.hearts - a.hearts || b.hits - a.hits);
  }

  private get alive(): Actor[] {
    return this.actors.filter(({ body }) => !body.dead);
  }

  private get arrows(): boolean {
    return this.phase === 'playing' && FIGHT_TIME - this.timeLeft >= ARROW_AFTER;
  }

  // --- AI-dieren ---

  private between({ min, max }: { min: number; max: number }): number {
    return min + this.random() * (max - min);
  }

  private aimAt(fighter: Fighter, target: Actor | null): void {
    fighter.target = target;
    fighter.think = this.between(AI.think);
    fighter.path = 0;
  }

  /** Kiest een tegenstander: liefst dichtbij, maar niet met zijn allen dezelfde. */
  private chooseTarget(actor: Actor): Actor | null {
    const { x, z } = actor.body.state;
    const options = this.alive.filter((other) => other !== actor).map((other) => {
      const hunters = this.alive.filter((third) => third !== actor && !this.isPlayer(third) && this.fighters.get(third)!.target === other).length;
      const { state } = other.body;
      return { other, hunters, score: Math.hypot(state.x - x, state.z - z) + hunters * AI.crowd };
    });
    const quiet = options.filter(({ hunters }) => hunters < AI.hunters);
    return (quiet.length ? quiet : options).sort((a, b) => a.score - b.score)[0]?.other ?? null;
  }

  /** Eén stap van een AI-dier: ernaartoe, even mikken, pikken en weer een stukje weg. */
  private fight(actor: Actor): void {
    const { body, bot } = actor;
    const fighter = this.fighters.get(actor)!;
    fighter.think -= STEP;
    fighter.path -= STEP;
    fighter.retreat -= STEP;
    if (!fighter.target || fighter.target.body.dead || fighter.think <= 0) this.aimAt(fighter, this.chooseTarget(actor));
    const { target } = fighter;
    fighter.calm -= STEP;
    if (!target || (fighter.calm > 0 && fighter.retreat <= 0)) return super.roam(actor);

    const { state } = body;
    const goal = target.body.state;
    const [dx, dz] = [goal.x - state.x, goal.z - state.z];
    const distance = Math.hypot(dx, dz);
    let input: PigeonInput;
    if (fighter.retreat > 0) {
      // Van zijn doel af: hij loopt naar het spiegelbeeld ervan.
      input = { ...bot.chase(state, { x: state.x - dx, z: state.z - dz }), sprint: false };
    } else if (distance < AI.reach && aim({ ...state, yaw: Math.atan2(-dx, -dz), head: 0 }, goal) !== null) {
      fighter.reaction -= STEP;
      input = { ...NO_INPUT, yaw: Math.atan2(-dx, -dz), peck: fighter.reaction <= 0 && this.fighters.get(target)!.safeLeft === 0 };
    } else {
      // Even weg geweest: hij heeft weer een moment nodig om te mikken.
      fighter.reaction = Math.max(fighter.reaction, AI.reaction.min);
      if (fighter.path <= 0) {
        fighter.path = AI.path;
        fighter.step = nextStep(this.map, state, goal);
      }
      const direct = !fighter.step || distance < 1;
      input = { ...bot.chase(state, direct ? goal : fighter.step!), sprint: distance < AI.dash };
      // Staat zijn doel ergens bovenop, dan springt hij erachteraan.
      if (goal.y - state.y > 0.2 && distance < 1.5) input.jump = true;
    }
    body.state = stepPigeon(state, input, this.map);
    if (body.state.pecks === state.pecks) return;
    fighter.reaction = this.between(AI.reaction);
    fighter.retreat = this.between(AI.retreat);
    // Zodra de pijlen er zijn, houdt niemand zich meer in.
    fighter.calm = this.arrows ? 0 : fighter.retreat + (this.between(AI.calm) * this.alive.length) / FIGHTERS;
    this.pecked(actor);
  }
}
