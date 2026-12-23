import type { GameMap } from '../maps/types';
import { nearestInteractable } from './interact';
import { MAX_PLAYERS } from './lobby';
import { STEP, lookOf, spawnPigeon, stepPigeon, wrapAngle, type PigeonInput, type PigeonState } from './pigeon';
import { findVictim, type Place } from './round';

/** Zoveel seconden ben je na het landen niet te raken. */
export const SAFE_TIME = 1.5;
/** Op een startplek met iemand dichterbij dan dit is geen ruimte. */
const ELBOW_ROOM = 0.45;

/** Eén speler in de lobbytuin. */
export interface Visitor {
  id: number;
  state: PigeonState;
  /** Aantal aanvallen die raak waren. */
  attacks: number;
  safeLeft: number;
}

/** Hoe ver een dier nog moet draaien om ergens recht naartoe te kijken. */
const turnTo = (from: Place, spot: { x: number; z: number }) => Math.abs(wrapAngle(Math.atan2(from.x - spot.x, from.z - spot.z) - lookOf(from)));

/**
 * Wie je in de lobbytuin raakt als je nu pikt. Bij een voerbak telt waar je naar kijkt:
 * wie zich klaar meldt, raakt dus niet per ongeluk degene naast zich.
 */
export function gardenVictim<T>(map: GameMap, attacker: Place, others: Iterable<T>, placeOf: (other: T) => Place): T | null {
  const victim = findVictim(attacker, others, placeOf);
  const bowl = victim && nearestInteractable(map, attacker.x, attacker.z);
  return bowl && turnTo(attacker, bowl) <= turnTo(attacker, placeOf(victim)) ? null : victim;
}

/** De spelers in de lobbytuin. Wie geraakt wordt, begint meteen opnieuw. Alleen de host gebruikt dit. */
export class Visitors {
  private readonly visitors = new Map<number, Visitor>();

  constructor(private readonly map: GameMap) {}

  get all(): Visitor[] {
    return [...this.visitors.values()];
  }

  get(id: number): Visitor {
    return this.visitors.get(id)!;
  }

  add(id: number): void {
    this.visitors.set(id, { id, state: spawnPigeon(this.map, id), attacks: 0, safeLeft: SAFE_TIME });
  }

  remove(id: number): void {
    this.visitors.delete(id);
  }

  /** Iedereen terug naar zijn eigen startplek. */
  reset(): void {
    for (const id of [...this.visitors.keys()]) this.add(id);
  }

  tick(): void {
    for (const visitor of this.visitors.values()) visitor.safeLeft = Math.max(0, visitor.safeLeft - STEP);
  }

  /** Eén stap van een speler. */
  control(id: number, input: PigeonInput): void {
    const visitor = this.get(id);
    const { pecks } = visitor.state;
    visitor.state = stepPigeon(visitor.state, input, this.map);
    if (visitor.state.pecks === pecks) return;
    const targets = this.all.filter((other) => other !== visitor && other.safeLeft === 0);
    const victim = gardenVictim(this.map, visitor.state, targets, ({ state }) => state);
    if (!victim) return;
    visitor.attacks++;
    this.restart(victim, visitor);
  }

  private restart(victim: Visitor, attacker: Visitor): void {
    const { pecks, life, emotes } = victim.state;
    victim.state = { ...this.freeSpot(victim, attacker), pecks, emotes, life: life + 1 };
    victim.safeLeft = SAFE_TIME;
  }

  /** Een startplek waar niemand staat, zo ver mogelijk van de aanvaller. */
  private freeSpot(victim: Visitor, attacker: Visitor): PigeonState {
    const others = this.all.filter((other) => other !== victim);
    const score = (spot: PigeonState) => {
      const gap = ({ state }: Visitor) => Math.hypot(state.x - spot.x, state.z - spot.z);
      // Ruimte telt veel zwaarder dan afstand tot de aanvaller.
      return Math.min(ELBOW_ROOM, ...others.map(gap)) * 1000 + gap(attacker);
    };
    return Array.from({ length: MAX_PLAYERS }, (_, i) => spawnPigeon(this.map, i)).reduce((best, spot) => (score(spot) > score(best) ? spot : best));
  }
}
