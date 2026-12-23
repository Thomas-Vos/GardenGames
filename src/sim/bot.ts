import type { GameMap } from '../maps/types';
import { NO_INPUT, PIGEON_RADIUS, STEP, idle, lookOf, resolveCollisions, wrapAngle, type PigeonInput, type PigeonState } from './pigeon';

export interface Spot {
  x: number;
  z: number;
}

/** Zoveel ruimte houdt een AI-dier over waar hij naartoe loopt. Het zoeken van een route gebruikt dezelfde maat, anders kiest hij een plek waar hij nooit heen gaat. */
export const WALK_ROOM = PIGEON_RADIUS + 0.05;
/** Zo dichtbij telt een doel als bereikt. */
const ARRIVED = 0.2;
/** Pas als hij bijna naar zijn doel kijkt, loopt hij weg. Hoe zijn lijf staat, telt niet: dat draait bij zodra hij loopt. */
const FACING = 0.7;
/** Zo snel kijkt hij om zich heen, in radialen per seconde. Elke keer anders, net als bij iemand met een muis. */
const GLANCE_SPEED = { min: 2.5, max: 8 };

const headingTo = (from: Spot, to: Spot) => Math.atan2(from.x - to.x, from.z - to.z);

/** Of een dier in een rechte lijn van de ene naar de andere plek kan lopen. */
export function isClear(map: GameMap, from: Spot & { y?: number }, to: Spot): boolean {
  // Wie na een sprong ergens op staat, zoals een moestuinbak, moet er ook weer af kunnen.
  const { y = 0 } = from;
  const top = y > map.terrain(from.x, from.z) + 0.05 ? y : 0;
  const radius = WALK_ROOM;
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.12);
  // Het beginpunt telt niet mee: een dier dat ergens tegenaan staat, moet weg kunnen.
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const z = from.z + ((to.z - from.z) * i) / steps;
    const free = resolveCollisions(x, z, i === steps ? radius : PIGEON_RADIUS, map, Math.max(top, map.terrain(x, z)));
    if (Math.hypot(free.x - x, free.z - z) > 1e-6) return false;
  }
  return true;
}

/**
 * Bestuurt een AI-dier. Hij geeft dezelfde invoer als een speler, dus loopt,
 * draait en pikt hij precies zoals een speler dat kan.
 */
export class Bot {
  private target: Spot | null = null;
  /** Vaste plekken die eerst langsgelopen worden, zoals de schuurdeur. */
  private route: Spot[] = [];
  private runs = false;
  private jumps = false;
  /** Wat hij op zijn plek nog wil doen. */
  private pecksLeft = 0;
  private wait = 0;
  /** Waar hij naar gaat kijken, of null als hij blijft kijken waar hij keek. */
  private look: number | null = null;
  private glanceSpeed = GLANCE_SPEED.max;
  private stuck = 0;
  private detour = 0;
  private detourSide = 1;

  constructor(private readonly random: () => number) {}

  follow(route: Spot[]): void {
    this.route = [...route];
    this.target = null;
  }

  get isFollowing(): boolean {
    return this.route.length > 0;
  }

  /** Gewoon rondscharrelen: lopen, pikken, rondkijken en weer verder. */
  wander(state: PigeonState, map: GameMap): PigeonInput {
    const onRoute = this.route[0];
    if (onRoute) {
      if (Math.hypot(onRoute.x - state.x, onRoute.z - state.z) > ARRIVED) return this.walk(state, onRoute, false);
      this.route.shift();
      return this.route.length ? this.wander(state, map) : idle(state);
    }

    if (this.target) {
      const speed = Math.hypot(state.vx, state.vz);
      this.stuck = speed < 0.3 ? this.stuck + STEP : 0;
      if (this.stuck < 0.6 && Math.hypot(this.target.x - state.x, this.target.z - state.z) > ARRIVED) {
        const input = this.walk(state, this.target, this.runs);
        if (this.jumps && speed > 1.2) {
          this.jumps = false;
          input.jump = true;
        }
        return input;
      }
      this.target = null;
      this.stuck = 0;
      this.settle(state);
    }

    this.wait -= STEP;
    const yaw = this.glance(state);
    if (this.wait > 0) return { ...NO_INPUT, yaw };
    if (this.pecksLeft > 0) {
      this.pecksLeft--;
      this.wait = 0.45 + this.random() * 0.7;
      return { ...NO_INPUT, yaw, peck: true };
    }
    this.chooseTarget(state, map);
    return { ...NO_INPUT, yaw };
  }

  /** Rent achter iemand aan. Loopt hij vast, dan probeert hij er even omheen te gaan. */
  chase(state: PigeonState, goal: Spot): PigeonInput {
    this.target = null;
    this.detour = Math.max(0, this.detour - STEP);
    this.stuck = Math.hypot(state.vx, state.vz) < 0.6 && state.peckLeft === 0 ? this.stuck + STEP : 0;
    if (this.stuck > 0.25) {
      this.stuck = 0;
      this.detour = 0.7;
      this.detourSide = this.random() < 0.5 ? -1 : 1;
    }
    const yaw = wrapAngle(headingTo(state, goal) + (this.detour > 0 ? this.detourSide * 1.3 : 0));
    return { ...NO_INPUT, moveX: -Math.sin(yaw), moveZ: -Math.cos(yaw), yaw, sprint: true };
  }

  private walk(state: PigeonState, goal: Spot, sprint: boolean): PigeonInput {
    const yaw = headingTo(state, goal);
    // Eerst een beetje draaien, anders schuift hij zijwaarts weg.
    const facing = Math.abs(wrapAngle(yaw - lookOf(state))) < FACING;
    return { ...NO_INPUT, yaw, sprint, moveX: facing ? -Math.sin(yaw) : 0, moveZ: facing ? -Math.cos(yaw) : 0 };
  }

  /** Waar hij in deze stap heen kijkt, als hij rustig om zich heen kijkt. */
  private glance(state: PigeonState): number {
    const now = lookOf(state);
    if (this.look === null) return now;
    const most = this.glanceSpeed * STEP;
    return now + Math.min(most, Math.max(-most, wrapAngle(this.look - now)));
  }

  /** Kijkt hooguit zoveel radialen opzij. */
  private lookAside(state: PigeonState, most: number): void {
    this.look = wrapAngle(lookOf(state) + (this.random() * 2 - 1) * most);
    this.glanceSpeed = GLANCE_SPEED.min + this.random() * (GLANCE_SPEED.max - GLANCE_SPEED.min);
  }

  /** Kiest wat hij op zijn nieuwe plek gaat doen. Lang stilstaan doet hij nooit. */
  private settle(state: PigeonState): void {
    this.look = null;
    this.pecksLeft = 0;
    const choice = this.random();
    if (choice < 0.5) {
      this.pecksLeft = 1 + Math.floor(this.random() * 3);
      this.wait = 0.1 + this.random() * 0.3;
      // Soms pikt hij opzij. Een speler doet dat ook, dus daaraan mag je hem niet herkennen.
      if (this.random() < 0.4) this.lookAside(state, 0.9);
    } else if (choice < 0.8) {
      this.lookAside(state, 1.5);
      this.wait = 0.4 + this.random() * 1.1;
    } else {
      this.wait = 0;
    }
  }

  private chooseTarget(state: PigeonState, map: GameMap): void {
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = this.random() * Math.PI * 2;
      // Is er verderop niets vrij, zoals onder een tafel, dan zoekt hij met kleine stapjes de uitgang.
      const distance = attempt < 12 ? 0.8 + this.random() * 4.5 : 0.25 + this.random() * 0.6;
      const target = { x: state.x + Math.sin(angle) * distance, z: state.z + Math.cos(angle) * distance };
      if (!isClear(map, state, target)) continue;
      this.target = target;
      this.runs = this.random() < 0.12;
      this.jumps = this.random() < 0.08;
      return;
    }
    this.wait = 0.2;
  }
}
