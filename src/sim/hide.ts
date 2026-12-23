import type { GameMap, HideMap, HidingSpot } from '../maps/types';
import { ANIMALS, type AnimalKind } from './animals';
import { NO_EMOTE } from './emotes';
import { PIGEON_HEIGHT, STEP, idle, lookOf, stepPigeon, type PigeonInput, type PigeonState } from './pigeon';
import { FIRST_BODY, NO_BODY, findVictim, shuffled, type Body, type Place, type RoundBasics, type RoundPhase } from './round';
import { isOver } from './shape';
import { freshStamina } from './stamina';

/** Zoveel seconden krijgen de verstoppers. De zoeker ziet dan niets. */
export const HIDE_TIME = 30;
/** In een oefenronde zitten de AI-dieren al op hun plek, dus dan wacht je korter. */
export const PRACTICE_HIDE_TIME = 5;
/** Zoveel seconden heeft de zoeker daarna. */
export const SEEK_TIME = 3 * 60;
/** Zo lang mag een verstopper tijdens het zoeken buiten het huis zijn. */
export const OUTSIDE_TIME = 5;
/** Seconden rennen met een vol balkje. Verstoppen moet beter werken dan wegrennen. */
export const SEEKER_RUN_TIME = 7;
export const HIDER_RUN_TIME = 4;
/** Zoveel AI-dieren zitten er in een oefenronde verstopt. */
export const PRACTICE_ANIMALS = 6;

/** Hoogte van de kop. Daarvandaan kijkt de zoeker of er iets tussen hem en een verstopper zit. */
const EYE_HEIGHT = PIGEON_HEIGHT * 1.1;
/** Dichter bij elkaar dan dit past er maar één dier op een verstopplek. */
const ELBOW_ROOM = 0.6;

/** Waarom de ronde voorbij is: iedereen gevonden, de tijd is op, of er is niemand meer om mee te spelen. */
export type HideResult = 'found' | 'time' | 'left';

export interface HideInfo extends RoundBasics {
  mode: 'hide';
  /** De speler die zoekt. */
  seeker: number;
  /** Hele seconden die het verstoppen of het zoeken nog duurt. */
  timeLeft: number;
  /** Gevonden spelers, op volgorde. */
  found: number[];
  /** Hoeveel dieren er gevonden zijn, AI-dieren meegeteld, en hoeveel er nog verstopt zitten. */
  caught: number;
  hidden: number;
  /** Alleen voor jezelf: hele seconden om weer naar binnen te gaan, of null als je niet buiten bent. */
  outside: number | null;
  /** Alleen voor jezelf: je was nog buiten toen het zoeken begon, en bent op een verstopplek gezet. */
  placed: boolean;
  /** Wie welk dier is. De zoeker krijgt dit pas na afloop. */
  names: { player: number; body: number }[];
  result: HideResult | null;
}

export interface HidePlayer {
  id: number;
  animal: AnimalKind;
}

interface Actor {
  body: Body;
  player: number | null;
  /** Seconden buiten het huis tijdens het zoeken. */
  outside: number;
  placed: boolean;
  /** Seconden tot een AI-dier weer even beweegt. */
  wait: number;
}

const seconds = (time: number) => Math.max(0, Math.ceil(time - 1e-6));

/** Of er niets tussen de koppen van twee dieren zit. Zo vind je niemand dwars door een muur. */
export function inSight(map: GameMap, from: Place, to: Place): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.02));
  for (let i = 1; i < steps; i++) {
    const part = i / steps;
    const [x, z] = [from.x + (to.x - from.x) * part, from.z + (to.z - from.z) * part];
    const y = from.y + (to.y - from.y) * part + EYE_HEIGHT;
    if (map.colliders.some((c) => y < c.height && y > (c.base ?? 0) && isOver(c, x, z, 0))) return false;
  }
  return true;
}

/** De regels van Hide & seek. Alleen de host gebruikt dit. */
export class HideRound {
  phase: RoundPhase = 'hiding';
  version = 0;
  readonly seeker: number;

  private actors: Actor[];
  private timeLeft: number;
  private readonly found: number[] = [];
  private caught = 0;
  private result: HideResult | null = null;
  private told = '';

  /** `previousSeeker` zocht de vorige ronde, en is nu dus niet aan de beurt als het anders kan. */
  constructor(
    readonly map: HideMap, players: readonly HidePlayer[], previousSeeker: number | null = null, private readonly random: () => number = Math.random,
  ) {
    const others = players.filter(({ id }) => id !== previousSeeker);
    const candidates = others.length ? others : players;
    this.seeker = candidates[Math.floor(random() * candidates.length)]!.id;
    const practice = players.length === 1;
    this.timeLeft = practice ? PRACTICE_HIDE_TIME : HIDE_TIME;

    const ids = shuffled(Array.from({ length: players.length + PRACTICE_ANIMALS }, (_, i) => FIRST_BODY + i), random);
    const actor = (kind: AnimalKind, player: number | null, place: Place): Actor => ({
      body: {
        id: ids.pop()!, kind, attacks: 0, angry: false, dead: false,
        state: {
          ...place, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0, carries: false, life: 0, ...NO_EMOTE,
          stamina: freshStamina(player === this.seeker ? SEEKER_RUN_TIME : HIDER_RUN_TIME),
        },
      },
      player, outside: 0, placed: false, wait: this.pause(),
    });
    // De zoeker staat midden op het kleed, de anderen eromheen.
    const { x, z, yaw } = map.spawn;
    const hiders = shuffled(players.filter(({ id }) => id !== this.seeker), random);
    const onRug = (dx: number, dz: number): Place => ({ x: x + dx, z: z + dz, y: map.terrain(x + dx, z + dz), yaw, head: 0 });
    this.actors = [
      actor(players.find(({ id }) => id === this.seeker)!.animal, this.seeker, onRug(0, 0)),
      ...hiders.map(({ id, animal }, i) => {
        const angle = (i / hiders.length) * Math.PI * 2;
        return actor(animal, id, onRug(Math.cos(angle) * 1.1, Math.sin(angle) * 0.75));
      }),
    ];
    if (!practice) return;
    const kinds = shuffled(ANIMALS.map(({ kind }) => kind), random);
    const spots = shuffled(map.hide.spots, random);
    for (let i = 0; i < PRACTICE_ANIMALS; i++) {
      const spot = spots[i]!;
      this.actors.push(actor(kinds[i % kinds.length]!, null, { x: spot.x, y: spot.y, z: spot.z, yaw: (random() - 0.5) * Math.PI * 2, head: 0 }));
    }
  }

  get bodies(): Body[] {
    return this.actors.map(({ body }) => body);
  }

  bodyOf(player: number): Body | null {
    return this.actorOf(player)?.body ?? null;
  }

  /** Welke dieren deze speler mag zien. Tijdens het verstoppen krijgt de zoeker alleen zichzelf, dus ook afkijken heeft geen zin. */
  visibleTo(player: number): Body[] {
    return this.phase === 'hiding' && player === this.seeker ? [this.bodyOf(player)!] : this.bodies;
  }

  controls(player: number): boolean {
    if (this.bodyOf(player)?.dead !== false) return false;
    return this.phase === 'playing' || (this.phase === 'hiding' && player !== this.seeker);
  }

  info(player: number): HideInfo {
    const self = this.actorOf(player);
    const mayKnow = player !== this.seeker || this.phase === 'over';
    return {
      mode: 'hide',
      phase: this.phase,
      bodyId: self?.body.id ?? NO_BODY,
      animals: this.actors.map(({ body: { id, kind } }) => ({ id, kind })),
      seeker: this.seeker,
      timeLeft: seconds(this.timeLeft),
      found: [...this.found],
      caught: this.caught,
      hidden: this.hiders.length,
      outside: self && self.outside > 0 ? seconds(OUTSIDE_TIME - self.outside) : null,
      placed: self?.placed ?? false,
      names: mayKnow ? this.actors.flatMap(({ player: owner, body }) => (owner === null ? [] : [{ player: owner, body: body.id }])) : [],
      result: this.result,
    };
  }

  control(player: number, input: PigeonInput): void {
    const actor = this.actorOf(player);
    if (!actor || !this.controls(player)) return;
    const { body } = actor;
    const { pecks } = body.state;
    body.state = stepPigeon(body.state, input, this.map);
    if (body.state.pecks > pecks && player === this.seeker && this.phase === 'playing') this.seek(body);
  }

  leave(player: number): void {
    const actor = this.actorOf(player);
    if (!actor) return;
    this.version++;
    if (this.phase === 'over') return;
    // Het dier van wie weggaat verdwijnt. Anders zoekt de zoeker naar iemand die er niet meer is.
    this.actors = this.actors.filter((other) => other !== actor);
    if (player === this.seeker) this.finish('left');
    else this.checkFound();
  }

  tick(): void {
    for (const actor of this.actors) {
      const { body, player } = actor;
      if (player === null && !body.dead && this.phase !== 'over') this.fidget(actor);
      else if (player === null || !this.controls(player)) body.state = stepPigeon(body.state, idle(body.state), this.map);
    }
    if (this.phase === 'over') return;
    this.timeLeft -= STEP;
    if (seconds(this.timeLeft) === 0) {
      if (this.phase === 'hiding') this.startSeeking();
      else this.finish('time');
    } else if (this.phase === 'playing') this.watchOutside();
    const news = [seconds(this.timeLeft), ...this.actors.map(({ outside }) => (outside > 0 ? seconds(OUTSIDE_TIME - outside) : '-'))].join();
    if (news !== this.told) this.version++;
    this.told = news;
  }

  /** Iedereen die nog niet gevonden is. */
  private get hiders(): Actor[] {
    return this.actors.filter(({ player, body }) => player !== this.seeker && !body.dead);
  }

  private actorOf(player: number): Actor | undefined {
    return this.actors.find((actor) => actor.player === player);
  }

  /** De zoeker pikt: wie hij recht voor zich heeft en kan zien, is gevonden. */
  private seek(seeker: Body): void {
    const near = this.hiders.filter(({ body }) => inSight(this.map, seeker.state, body.state));
    const victim = findVictim(seeker.state, near, ({ body }) => body.state);
    if (!victim) return;
    seeker.attacks++;
    this.catch(victim);
  }

  private catch(actor: Actor): void {
    actor.body.dead = true;
    actor.outside = 0;
    this.caught++;
    if (actor.player !== null) this.found.push(actor.player);
    this.version++;
    this.checkFound();
  }

  private checkFound(): void {
    if (this.hiders.length === 0) this.finish(this.caught > 0 ? 'found' : 'left');
  }

  private finish(result: HideResult): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.result = result;
    for (const actor of this.actors) actor.outside = 0;
    this.version++;
  }

  private startSeeking(): void {
    for (const actor of this.hiders) if (!this.isInside(actor)) this.placeInside(actor);
    this.phase = 'playing';
    this.timeLeft = SEEK_TIME;
    this.version++;
  }

  private isInside({ body: { state: { x, z } } }: Actor): boolean {
    const { minX, maxX, minZ, maxZ } = this.map.hide.inside;
    return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  }

  /** Wie te laat is, krijgt een willekeurige vrije verstopplek. Zo is niemand kansloos, en niemand blijft buiten. */
  private placeInside(actor: Actor): void {
    const isFree = (spot: HidingSpot) => this.actors.every(({ body: { state } }) => Math.hypot(state.x - spot.x, state.z - spot.z) > ELBOW_ROOM);
    const { x, y, z } = shuffled(this.map.hide.spots, this.random).find(isFree) ?? this.map.hide.spots[0]!;
    const { state } = actor.body;
    // Een ander levensgetal: iedereen ziet het dier meteen daar staan, zonder dat het erheen schuift.
    const placed: PigeonState = { ...state, x, y, z, vx: 0, vz: 0, vy: 0, life: state.life + 1, emote: 0 };
    actor.body.state = placed;
    actor.placed = true;
  }

  /** Verstoppen doe je in het huis. Wie te lang buiten blijft, ligt eruit. */
  private watchOutside(): void {
    for (const actor of this.hiders) {
      if (actor.player === null) continue;
      actor.outside = this.isInside(actor) ? 0 : actor.outside + STEP;
      if (actor.outside >= OUTSIDE_TIME) this.catch(actor);
    }
  }

  private pause(): number {
    return 4 + this.random() * 9;
  }

  /** Een verstopt AI-dier zit stil, maar kijkt of pikt nu en dan. Zo is er iets te horen. */
  private fidget(actor: Actor): void {
    const { body } = actor;
    actor.wait -= STEP;
    const moves = actor.wait <= 0;
    if (moves) actor.wait = this.pause();
    const pecks = moves && this.random() < 0.6;
    const yaw = lookOf(body.state) + (moves && !pecks ? (this.random() - 0.5) * 0.7 : 0);
    body.state = stepPigeon(body.state, { ...idle(body.state), yaw, peck: pecks }, this.map);
  }
}
