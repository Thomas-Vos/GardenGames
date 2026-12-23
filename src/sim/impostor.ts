import type { RoundMap } from '../maps/types';
import { PIGEON_HEIGHT, SLOW_TIME, STEP, stepPigeon } from './pigeon';
import { ROUND_ANIMALS, Round, crowdKinds, findVictim, shuffled, type Actor, type Role, type RoundBasics } from './round';

export const ANGRY_TIME = 5;
const BITE_REACH = 0.42;
const BITE_PAUSE = 2;
/** Zo lang heb je om weg te rennen voordat een boos dier kan pikken. */
const HEAD_START = 1.2;

/** Wat één speler over de ronde mag weten. Wie welk dier is, staat er pas na afloop in. */
export interface ImpostorInfo extends RoundBasics {
  mode: 'impostor';
  /** Spelers die eruit liggen, met hun nummer uit de lobby. */
  out: number[];
  winner: number | null;
  reveal: { player: number; body: number }[];
}

interface Rage {
  target: Actor;
  left: number;
  pause: number;
}

/** Verdeelt de spelers in het geheim over de dieren. */
function secretRoles(players: readonly number[], random: () => number): Role[] {
  const kinds = crowdKinds(random);
  const owners = shuffled([...players, ...new Array<null>(ROUND_ANIMALS - players.length).fill(null)], random);
  return kinds.map((kind, i) => ({ kind, player: owners[i]! }));
}

/** De regels van Impostor Finder. Alleen de host gebruikt dit. */
export class ImpostorRound extends Round {
  winner: number | null = null;

  private readonly everyone: number[];
  private readonly out: number[] = [];
  private readonly rages = new Map<Actor, Rage>();

  constructor(map: RoundMap, players: readonly number[], random: () => number = Math.random) {
    super(map, secretRoles(players, random), random);
    this.everyone = [...players];
  }

  info(player: number): ImpostorInfo {
    return {
      mode: 'impostor',
      ...this.basics(player),
      out: [...this.out],
      winner: this.winner,
      reveal: this.phase === 'over'
        ? this.actors.flatMap(({ player: owner, body }) => (owner === null ? [] : [{ player: owner, body: body.id }]))
        : [],
    };
  }

  /** Het dier loopt door als AI-dier, anders weet iedereen wie het was. */
  protected left({ body, player }: Actor): void {
    if (!body.dead) this.out.push(player!);
    this.checkWinner();
  }

  protected override roam(actor: Actor): void {
    const rage = this.rages.get(actor);
    if (rage) this.rage(actor, rage);
    else super.roam(actor);
  }

  /** Een boos dier rent achter zijn aanvaller aan en pikt hem. */
  private rage(actor: Actor, rage: Rage): void {
    const { body, bot } = actor;
    const { target } = rage;
    rage.left -= STEP;
    rage.pause -= STEP;
    if (rage.left <= 0 || target.body.dead || !this.isPlayer(target) || this.phase !== 'playing') {
      this.rages.delete(actor);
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
    // Een boos dier wordt niet moe. Zijn eigen balkje staat zolang stil.
    const { stamina } = body.state;
    const next = stepPigeon(
      { ...body.state, stamina: null },
      { ...input, ...(close ? { moveX: 0, moveZ: 0 } : {}), peck: near && rage.pause <= 0 },
      this.map,
    );
    body.state = { ...next, stamina };
    if (body.state.pecks === pecks) return;
    rage.pause = BITE_PAUSE;
    body.attacks++;
    target.body.state = { ...target.body.state, slowLeft: SLOW_TIME, emote: 0 };
  }

  /** Pikken vlak bij een ander dier is een aanval. Anders was het gewoon een kruimel. */
  protected pecked(attacker: Actor): void {
    const others = this.actors.filter((other) => other !== attacker && !other.body.dead);
    const victim = findVictim(attacker.body.state, others, ({ body }) => body.state);
    if (!victim) return;
    attacker.body.attacks++;
    if (this.isPlayer(victim)) {
      victim.body.dead = true;
      victim.body.state = { ...victim.body.state, vx: 0, vz: 0, vy: 0, y: this.map.terrain(victim.body.state.x, victim.body.state.z) };
      this.out.push(victim.player!);
      this.version++;
      this.checkWinner();
    } else {
      this.rages.set(victim, { target: attacker, left: ANGRY_TIME, pause: HEAD_START });
      victim.body.angry = true;
    }
  }

  private checkWinner(): void {
    const left = this.everyone.filter((player) => !this.out.includes(player));
    if (left.length > 1 || this.phase === 'over') return;
    this.winner = left[0] ?? null;
    this.enter('over');
  }
}
