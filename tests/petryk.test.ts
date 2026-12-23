import { describe, expect, it } from 'vitest';
import { orchardLayout, petrykOrchard } from '../src/maps/orchard';
import type { AnimalKind } from '../src/sim/animals';
import {
  CALL_EVERY, CALL_TIME, CHILD_POINTS, CHILD_REACH, LEAF_REACH, PetrykRound, ROUND_TIME, SAFE_TIME,
} from '../src/sim/petryk';
import { CARRY_PACE, NO_INPUT, PIGEON_RADIUS, RUN_SPEED, STEP, resolveCollisions, stepPigeon, type PigeonInput } from '../src/sim/pigeon';
import { ATTACK_REACH, LEAVE_TIME, ROUND_ANIMALS, SHED_TIME, type Body } from '../src/sim/round';

function seeded(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const { leaf, child } = petrykOrchard.petryk;
const ANIMALS: AnimalKind[] = ['frog', 'rooster', 'pigeon', 'hedgehog', 'rabbit-lop'];
const peck: PigeonInput = { ...NO_INPUT, peck: true };
/** Een lege plek, ver van het blaadje en van het kindje. */
const AWAY = { x: 3, z: -1 };

const seconds = (time: number, step: () => void) => {
  for (let i = 0; i < Math.round(time / STEP); i++) step();
};

function start(count: number, seed = 5): PetrykRound {
  return new PetrykRound(petrykOrchard, Array.from({ length: count }, (_, id) => ({ id, animal: ANIMALS[id % ANIMALS.length]! })), seeded(seed));
}

/** Een ronde waarin de spelers net zelf mogen lopen. Ze staan allemaal aan de kant. */
function playing(count = 3, seed = 5): PetrykRound {
  const round = start(count, seed);
  seconds(SHED_TIME + LEAVE_TIME + 4, () => round.phase !== 'playing' && round.tick());
  expect(round.phase).toBe('playing');
  for (let id = 0; id < count; id++) put(round.bodyOf(id)!, AWAY.x, AWAY.z + id * 1.2);
  return round;
}

function put(body: Body, x: number, z: number, yaw = 0): void {
  body.state = { ...body.state, x, z, y: petrykOrchard.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
}

/** Zet de dief vlak achter een ander neer, met de kop ernaartoe. */
function face(thief: Body, victim: Body, distance = 0.4): void {
  put(thief, victim.state.x, victim.state.z + distance);
}

/** Geeft deze speler het blaadje en zet hem weer aan de kant. */
function giveLeaf(round: PetrykRound, player: number): Body {
  const body = round.bodyOf(player)!;
  put(body, leaf.x, leaf.z);
  round.tick();
  expect(round.info(0).holder).toBe(player);
  put(body, AWAY.x, AWAY.z + player * 1.2);
  return body;
}

const pointsOf = (round: PetrykRound, player: number) => round.info(0).scores.find((score) => score.player === player)!.points;

/** Laat de tijd lopen tot het kindje roept. */
function untilCall(round: PetrykRound): number {
  let waited = 0;
  while (round.info(0).callLeft === 0 && waited < CALL_EVERY.max + 1) {
    round.tick();
    waited += STEP;
  }
  expect(round.info(0).callLeft).toBe(CALL_TIME);
  return waited;
}

describe('begin van Petryk', () => {
  it('geeft iedereen zijn eigen dier en vult aan met AI-dieren', () => {
    for (let seed = 1; seed < 15; seed++) {
      const round = start(5, seed);
      expect(round.bodies).toHaveLength(ROUND_ANIMALS);
      ANIMALS.forEach((kind, id) => expect(round.bodyOf(id)!.kind).toBe(kind));
    }
  });

  it('laat iedereen naar buiten lopen en begint dan pas te tellen', () => {
    for (let seed = 1; seed < 15; seed++) {
      const round = start(8, seed);
      seconds(SHED_TIME + LEAVE_TIME + 4, () => {
        if (round.phase === 'playing') return;
        expect(round.info(0)).toMatchObject({ timeLeft: ROUND_TIME, holder: null, leaf });
        round.tick();
      });
      expect(round.phase).toBe('playing');
      for (const { state } of round.bodies) expect(state.z).toBeGreaterThan(orchardLayout.bounds.minZ);
    }
  }, 20000);
});

describe('het slablaadje', () => {
  it('pak je op door eroverheen te lopen, maar niet van te ver', () => {
    const round = playing();
    const body = round.bodyOf(1)!;
    put(body, leaf.x + LEAF_REACH + 0.05, leaf.z);
    round.tick();
    expect(round.info(0)).toMatchObject({ holder: null, leaf });
    put(body, leaf.x + LEAF_REACH - 0.05, leaf.z);
    round.tick();
    expect(round.info(0)).toMatchObject({ holder: 1, leaf: null });
    expect(body.state.carries).toBe(true);
  });

  it('kan een AI-dier niet krijgen, en die wordt ook niet boos', () => {
    const round = playing(1);
    const bots = round.bodies.filter((body) => body !== round.bodyOf(0));
    seconds(2, () => {
      for (const bot of bots) put(bot, leaf.x, leaf.z);
      round.tick();
    });
    expect(round.info(0).holder).toBeNull();
    face(round.bodyOf(0)!, bots[0]!);
    round.control(0, peck);
    expect(bots.some(({ angry, dead, state }) => angry || dead || state.carries)).toBe(false);
  });

  it('maakt je iets trager, zodat een ander je kan inhalen', () => {
    const { state } = playing().bodyOf(0)!;
    let carrier = { ...state, x: 0, z: 0, carries: true };
    seconds(1, () => (carrier = stepPigeon(carrier, { ...NO_INPUT, moveX: -1, sprint: true }, petrykOrchard)));
    expect(Math.hypot(carrier.vx, carrier.vz)).toBeCloseTo(RUN_SPEED * CARRY_PACE, 4);
  });
});

describe('afpakken', () => {
  it('lukt met een pik van dichtbij, en niemand gaat dood', () => {
    const round = playing();
    const victim = giveLeaf(round, 1);
    const thief = round.bodyOf(0)!;
    face(thief, victim);
    round.control(0, peck);
    expect(round.info(0).holder).toBe(0);
    expect([thief.state.carries, victim.state.carries]).toEqual([true, false]);
    expect(thief.attacks).toBe(1);
    expect(round.bodies.some(({ dead }) => dead)).toBe(false);
    expect(round.controls(1)).toBe(true);
  });

  it('lukt niet van te ver, van achter je of van een andere hoogte', () => {
    const round = playing();
    const victim = giveLeaf(round, 1);
    const thief = round.bodyOf(0)!;
    const attempt = (change: () => void, input = peck) => {
      face(thief, victim);
      change();
      round.control(0, input);
      expect(round.info(0).holder).toBe(1);
    };
    attempt(() => face(thief, victim, ATTACK_REACH + 0.1));
    attempt(() => put(thief, victim.state.x, victim.state.z + 0.4, Math.PI), { ...peck, yaw: Math.PI });
    const { y } = victim.state;
    attempt(() => (victim.state = { ...victim.state, y: y + 0.6 }));
    expect(thief.attacks).toBe(0);
    victim.state = { ...victim.state, y };
    face(thief, victim);
    round.control(0, peck);
    expect(round.info(0).holder).toBe(0);
  });

  it('kan pas weer na de bescherming', () => {
    const round = playing();
    const [a, b] = [round.bodyOf(0)!, giveLeaf(round, 1)];
    face(a, b);
    round.control(0, peck);
    const back = () => {
      put(b, a.state.x, a.state.z + 0.4);
      round.control(1, peck);
    };
    seconds(SAFE_TIME - 2 * STEP, () => {
      back();
      expect(round.info(0).holder).toBe(0);
      round.tick();
    });
    seconds(3 * STEP, () => round.tick());
    back();
    expect(round.info(0).holder).toBe(1);
  });

  it('lukt ook tussen de AI-dieren in', () => {
    const round = playing();
    const victim = giveLeaf(round, 1);
    face(round.bodyOf(0)!, victim);
    for (const body of round.bodies) if (body !== victim && body !== round.bodyOf(0)) put(body, victim.state.x, victim.state.z + 0.2);
    round.control(0, peck);
    expect(round.info(0).holder).toBe(0);
  });
});

describe('punten en het kindje', () => {
  it('geeft een punt per seconde aan wie het blaadje heeft', () => {
    const round = playing();
    giveLeaf(round, 1);
    seconds(7, () => round.tick());
    expect([0, 1, 2].map((id) => pointsOf(round, id))).toEqual([0, 7, 0]);
  });

  it('roept op tijd, wacht even en geeft hooguit één keer extra punten', () => {
    const round = playing();
    const body = giveLeaf(round, 1);
    const waited = untilCall(round);
    expect(waited).toBeGreaterThan(CALL_EVERY.min - 1);
    expect(waited).toBeLessThan(CALL_EVERY.max + 1);
    const before = pointsOf(round, 1);
    put(body, child.x, child.z - CHILD_REACH - 0.05);
    round.tick();
    expect(round.info(0).callLeft).toBeGreaterThan(0);
    put(body, child.x, child.z - CHILD_REACH + 0.05);
    seconds(5, () => round.tick());
    const { holder, callLeft, scores } = round.info(0);
    expect([holder, callLeft, scores[1]!.visits]).toEqual([1, 0, 1]);
    expect(Math.abs(pointsOf(round, 1) - before - CHILD_POINTS - 5)).toBeLessThanOrEqual(1);
  });

  it('geeft niets aan wie zonder blaadje komt of te laat is', () => {
    const round = playing();
    const body = giveLeaf(round, 1);
    untilCall(round);
    put(round.bodyOf(0)!, child.x, child.z - 0.6);
    seconds(CALL_TIME + STEP, () => round.tick());
    expect(round.info(0).callLeft).toBe(0);
    put(body, child.x, child.z - 0.6);
    seconds(1, () => round.tick());
    expect(round.info(0).scores.every(({ visits }) => visits === 0)).toBe(true);
  });

  it('roept niet zolang niemand het blaadje heeft', () => {
    const round = playing();
    seconds(CALL_EVERY.max * 2, () => {
      round.tick();
      expect(round.info(0).callLeft).toBe(0);
    });
  });

  it('staat op een plek waar je vanaf het blaadje recht naartoe kunt rennen', () => {
    let state = { ...playing().bodyOf(0)!.state, ...leaf, y: petrykOrchard.terrain(leaf.x, leaf.z), carries: true };
    let time = 0;
    while (Math.hypot(state.x - child.x, state.z - child.z) > CHILD_REACH && time < CALL_TIME) {
      state = stepPigeon(state, { ...NO_INPUT, moveX: child.x - state.x, moveZ: child.z - state.z, sprint: true }, petrykOrchard);
      time += STEP;
    }
    expect(time).toBeLessThan(CALL_TIME / 2);
    // Dwars door het kindje heen kan niet.
    seconds(2, () => (state = stepPigeon(state, { ...NO_INPUT, moveX: child.x - state.x, moveZ: child.z - state.z }, petrykOrchard)));
    expect(Math.hypot(state.x - child.x, state.z - child.z)).toBeGreaterThan(0.4);
  });

  it('laat AI-dieren niet vastlopen op het kindje', () => {
    const round = playing(1);
    const bots = round.bodies.filter((body) => body !== round.bodyOf(0));
    bots.forEach((bot, i) => put(bot, child.x + Math.sin(i) * 0.6, child.z + Math.cos(i) * 0.6));
    const furthest = new Map(bots.map((bot) => [bot, 0]));
    seconds(60, () => {
      round.tick();
      for (const [bot, distance] of furthest) {
        const { x, y, z } = bot.state;
        furthest.set(bot, Math.max(distance, Math.hypot(x - child.x, z - child.z)));
        const free = resolveCollisions(x, z, PIGEON_RADIUS, petrykOrchard, y);
        expect(Math.hypot(free.x - x, free.z - z)).toBeLessThan(0.05);
      }
    });
    for (const distance of furthest.values()) expect(distance).toBeGreaterThan(2);
  });
});

describe('einde van de ronde', () => {
  it('komt na vijf minuten, en de meeste punten winnen', () => {
    const round = playing();
    giveLeaf(round, 1);
    seconds(ROUND_TIME - 1, () => round.tick());
    expect(round.phase).toBe('playing');
    expect(round.info(0).winners).toEqual([]);
    seconds(1, () => round.tick());
    expect(round.phase).toBe('over');
    expect(round.info(0)).toMatchObject({ timeLeft: 0, callLeft: 0, winners: [1] });
    const { scores } = round.info(0);
    // De allereerste stap had nog niemand het blaadje.
    expect(scores[1]!.points).toBe(ROUND_TIME - 1);
    // Daarna verandert er niets meer, ook niet als iemand weggaat.
    round.leave(1);
    seconds(3, () => { round.control(0, { ...NO_INPUT, moveX: 1 }); round.tick(); });
    expect(round.info(0)).toMatchObject({ scores, winners: [1] });
  });

  it('kent bij een gelijke stand meer winnaars', () => {
    const round = playing(3);
    // Eerst een seconde niemand, zodat er tijd is voor twee keer evenveel.
    seconds(1, () => round.tick());
    giveLeaf(round, 0);
    seconds(149.3, () => round.tick());
    const taker = round.bodyOf(1)!;
    face(taker, round.bodyOf(0)!);
    round.control(1, peck);
    put(taker, AWAY.x, AWAY.z);
    seconds(151, () => round.phase === 'playing' && round.tick());
    expect(pointsOf(round, 0)).toBe(pointsOf(round, 1));
    expect(round.info(0).winners).toEqual([0, 1]);
  });

  it('heeft geen winnaar als niemand punten heeft', () => {
    const round = playing(2);
    seconds(ROUND_TIME + 1, () => round.tick());
    expect(round.phase).toBe('over');
    expect(round.info(0).winners).toEqual([]);
  });

  it('duurt ook in je eentje vijf minuten', () => {
    const round = playing(1);
    giveLeaf(round, 0);
    seconds(ROUND_TIME - 1, () => round.tick());
    expect(round.phase).toBe('playing');
    seconds(1, () => round.tick());
    expect(round.phase).toBe('over');
  });
});

describe('weggaan tijdens Petryk', () => {
  it('laat het blaadje vallen waar de drager was, en een ander pakt het daar op', () => {
    const round = playing();
    const body = giveLeaf(round, 1);
    seconds(3, () => round.tick());
    const { x, y, z } = body.state;
    round.leave(1);
    expect(round.info(0)).toMatchObject({ phase: 'playing', holder: null, leaf: { x, y, z } });
    expect(round.info(0).scores.map(({ player }) => player)).toEqual([0, 2]);
    seconds(5, () => round.tick());
    expect(round.info(0).holder).toBeNull();
    expect(body.state.carries).toBe(false);
    put(round.bodyOf(2)!, x, z);
    round.tick();
    expect(round.info(0).holder).toBe(2);
  });

  it('legt het blaadje op de grond als de drager net sprong', () => {
    const round = playing();
    const body = giveLeaf(round, 1);
    const ground = body.state.y;
    body.state = { ...body.state, y: ground + 0.5, vy: 1 };
    round.leave(1);
    expect(round.info(0).leaf!.y).toBeCloseTo(ground);
  });

  it('verandert niets aan het blaadje als een ander weggaat', () => {
    const round = playing();
    giveLeaf(round, 1);
    round.leave(2);
    expect(round.info(0)).toMatchObject({ phase: 'playing', holder: 1, leaf: null });
  });
});
