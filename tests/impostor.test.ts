import { describe, expect, it } from 'vitest';
import { orchard, orchardLayout } from '../src/maps/orchard';
import { isBird } from '../src/sim/animals';
import { Bot } from '../src/sim/bot';
import { ANGRY_TIME, ImpostorRound } from '../src/sim/impostor';
import { NO_INPUT, PIGEON_RADIUS, STEP, WALK_SPEED, resolveCollisions, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState } from '../src/sim/pigeon';
import { ATTACK_REACH, LEAVE_TIME, ROUND_ANIMALS, SHED_TIME, type Body } from '../src/sim/round';

function seeded(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const lawn = orchardLayout.bounds;
const seconds = (time: number, step: () => void) => {
  for (let i = 0; i < Math.round(time / STEP); i++) step();
};

/** Een ronde waarin de spelers net zelf mogen lopen. */
function playing(players = [0, 1, 2], seed = 5): ImpostorRound {
  const round = new ImpostorRound(orchard, players, seeded(seed));
  seconds(SHED_TIME + LEAVE_TIME + 4, () => round.phase !== 'playing' && round.tick());
  expect(round.phase).toBe('playing');
  return round;
}

/** Zet een dier vlak voor een ander dier neer, met de kop ernaartoe. */
function face(attacker: Body, victim: Body, distance = 0.4): void {
  const { x, z } = victim.state;
  attacker.state = { ...attacker.state, x, z: z + distance, y: victim.state.y, yaw: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
}

const peck: PigeonInput = { ...NO_INPUT, peck: true };
const wildBodies = (round: ImpostorRound, players: number[]) => {
  const owned = players.map((p) => round.bodyOf(p)!.id);
  return round.bodies.filter((b) => !owned.includes(b.id));
};

describe('begin van de ronde', () => {
  it('heeft vijftien dieren, van elke soort evenveel', () => {
    for (let seed = 1; seed < 20; seed++) {
      const round = new ImpostorRound(orchard, [0, 1, 2, 3], seeded(seed));
      const counts = new Map<string, number>();
      for (const { kind } of round.bodies) counts.set(kind, (counts.get(kind) ?? 0) + 1);
      expect(round.bodies).toHaveLength(ROUND_ANIMALS);
      expect([...counts.values()]).toEqual([3, 3, 3, 3, 3]);
      expect([...counts.keys()].filter((kind) => isBird(kind as Body['kind']))).toHaveLength(2);
      expect(new Set([0, 1, 2, 3].map((p) => round.bodyOf(p)!.id)).size).toBe(4);
    }
  }, 20000);

  it('verklapt niet wie welk dier is', () => {
    const round = playing();
    const info = round.info(1);
    expect(info.bodyId).toBe(round.bodyOf(1)!.id);
    expect(info.reveal).toEqual([]);
    expect(info.animals.every((a) => Object.keys(a).sort().join() === 'id,kind')).toBe(true);
  });

  it('loopt iedereen vanzelf de schuur uit, en pas daarna bestuur je zelf', () => {
    for (let seed = 1; seed < 12; seed++) {
      const round = new ImpostorRound(orchard, [0, 1], seeded(seed));
      const before = { ...round.bodyOf(0)!.state };
      round.control(0, { ...NO_INPUT, moveX: 1 });
      expect(round.bodyOf(0)!.state).toEqual(before);
      seconds(SHED_TIME + LEAVE_TIME + 4, () => round.phase !== 'playing' && round.tick());
      expect(round.phase).toBe('playing');
      for (const { state } of round.bodies) expect(state.z).toBeGreaterThan(lawn.minZ + PIGEON_RADIUS - 1e-6);
    }
  }, 20000);
});

describe('AI-dieren', () => {
  it('blijven in de tuin, buiten voorwerpen, en staan nooit lang stil', () => {
    const round = playing([0, 1], 9);
    const bots = wildBodies(round, [0, 1]);
    const still = new Map(bots.map((b) => [b.id, 0]));
    const walked = new Map(bots.map((b) => [b.id, 0]));
    seconds(90, () => {
      round.tick();
      for (const { id, state } of bots) {
        const speed = Math.hypot(state.vx, state.vz);
        still.set(id, speed < 0.05 && state.peckLeft === 0 ? still.get(id)! + STEP : 0);
        walked.set(id, walked.get(id)! + speed * STEP);
        expect(still.get(id)).toBeLessThan(3);
        const free = resolveCollisions(state.x, state.z, PIGEON_RADIUS, orchard, state.y);
        expect(Math.hypot(free.x - state.x, free.z - state.z)).toBeLessThan(0.05);
        expect(state.z).toBeGreaterThan(lawn.minZ);
      }
    });
    for (const distance of walked.values()) expect(distance).toBeGreaterThan(25);
    for (const { state } of bots) expect(state.pecks).toBeGreaterThan(5);
  });

  it('blijven nergens achter hangen nadat ze boos achter iemand aan renden, want dan zie je wie een computerdier is', () => {
    const random = seeded(99);
    const spot = () => {
      for (;;) {
        const [x, z] = [lawn.minX + random() * (lawn.maxX - lawn.minX), lawn.minZ + random() * (lawn.maxZ - lawn.minZ)];
        const free = resolveCollisions(x, z, PIGEON_RADIUS, orchard, orchard.terrain(x, z));
        if (Math.hypot(free.x - x, free.z - z) < 1e-9) return { x, z, y: orchard.terrain(x, z) };
      }
    };
    // Ook rond en onder de picknicktafel, waar het krap is.
    const { picnic } = orchardLayout;
    for (let i = 0; i < 1200; i++) {
      const bot = new Bot(random);
      const start = i % 3 ? spot() : { x: picnic.x + (random() - 0.5) * 0.6, z: picnic.z, y: 0 };
      const goal = i % 2 ? spot() : { x: picnic.x + (random() - 0.5) * 3, z: picnic.z + (random() - 0.5) * 2 };
      let state: PigeonState = { ...spawnPigeon(orchard, 0), ...start };
      let still = 0;
      for (let time = 0; time < ANGRY_TIME + 15; time += STEP) {
        const angry = time < ANGRY_TIME && Math.hypot(state.x - goal.x, state.z - goal.z) > 0.5;
        state = stepPigeon(state, angry ? bot.chase(state, goal) : bot.wander(state, orchard), orchard);
        still = Math.hypot(state.vx, state.vz) < 0.05 && state.peckLeft === 0 ? still + STEP : 0;
        expect(still, `op ${state.x.toFixed(2)}, ${state.z.toFixed(2)}`).toBeLessThan(3);
      }
    }
  }, 60000);
});

describe('aanvallen', () => {
  it('schakelt een speler uit en de laatste wint', () => {
    const round = playing();
    const [a, b, c] = [0, 1, 2].map((p) => round.bodyOf(p)!) as [Body, Body, Body];
    for (const bot of wildBodies(round, [0, 1, 2])) bot.state = { ...bot.state, x: -9, z: 7 };
    b.state = { ...b.state, x: 0, z: 0, y: orchard.terrain(0, 0) };
    c.state = { ...c.state, x: 3, z: 5, y: 0 };
    face(a, b);
    round.control(0, peck);
    expect(b.dead).toBe(true);
    expect(round.info(2).out).toEqual([1]);
    expect(round.phase).toBe('playing');
    const lying = { ...b.state };
    round.control(1, { ...NO_INPUT, moveX: 1 });
    seconds(1, () => round.tick());
    expect(b.state).toEqual(lying);

    face(a, c);
    round.control(0, peck);
    seconds(0.5, () => round.control(0, peck));
    expect(round.phase).toBe('over');
    expect(round.winner).toBe(0);
    expect(round.info(1).reveal.map((r) => r.player).sort()).toEqual([0, 1, 2]);
  });

  it('raakt niets achter je of te ver weg', () => {
    const round = playing([0, 1]);
    const [a, b] = [round.bodyOf(0)!, round.bodyOf(1)!];
    for (const bot of wildBodies(round, [0, 1])) bot.state = { ...bot.state, x: -9, z: 7 };
    b.state = { ...b.state, x: 0, z: 0, y: orchard.terrain(0, 0) };
    face(a, b, ATTACK_REACH + 0.1);
    round.control(0, peck);
    face(a, b);
    a.state = { ...a.state, yaw: Math.PI };
    round.control(0, { ...peck, yaw: Math.PI });
    expect(b.dead).toBe(false);
    expect(a.attacks).toBe(0);
    expect(a.state.pecks).toBeGreaterThan(0);
  });

  it('maakt een AI-dier vijf seconden boos; dat pikt je en maakt je trager', () => {
    const round = playing([0, 1], 3);
    const a = round.bodyOf(0)!;
    const bots = wildBodies(round, [0, 1]);
    const bot = bots[0]!;
    for (const other of [...bots.slice(1), round.bodyOf(1)!]) other.state = { ...other.state, x: -9, z: 7 };
    bot.state = { ...bot.state, x: 0, z: 0, y: orchard.terrain(0, 0) };
    face(a, bot);
    round.control(0, peck);
    expect(bot.angry).toBe(true);
    expect(bot.dead).toBe(false);
    let slowed = false;
    let angry = 0;
    seconds(ANGRY_TIME + 1, () => {
      round.control(0, { ...NO_INPUT, moveX: 1 });
      round.tick();
      slowed ||= a.state.slowLeft > 0;
      angry += bot.angry ? STEP : 0;
    });
    expect(slowed).toBe(true);
    expect(angry).toBeGreaterThan(ANGRY_TIME - 0.2);
    expect(angry).toBeLessThan(ANGRY_TIME + 0.2);
    expect(a.dead).toBe(false);
  });

  it('maakt je iets trager, niet stil', () => {
    let state = { ...playing([0, 1]).bodyOf(0)!.state, x: 0, z: 0, y: orchard.terrain(0, 0), slowLeft: 2, vx: 0, vz: 0 };
    seconds(0.5, () => (state = stepPigeon(state, { ...NO_INPUT, moveX: 1 }, orchard)));
    expect(Math.hypot(state.vx, state.vz)).toBeCloseTo(WALK_SPEED * 0.75, 4);
  });
});

describe('oefenronde', () => {
  it('loopt door zonder winnaar, ook na een aanval op een AI-dier', () => {
    const round = playing([0]);
    const [bot] = wildBodies(round, [0]);
    bot!.state = { ...bot!.state, x: 0, z: 0, y: orchard.terrain(0, 0) };
    face(round.bodyOf(0)!, bot!);
    round.control(0, peck);
    expect(round.bodyOf(0)!.attacks).toBe(1);
    seconds(30, () => { round.control(0, NO_INPUT); round.tick(); });
    expect(round.phase).toBe('playing');
    expect(round.winner).toBeNull();
  });
});

describe('weggaan tijdens de ronde', () => {
  it('laat het dier doorlopen en de ander winnen', () => {
    const round = playing([0, 1]);
    const body = round.bodyOf(1)!;
    round.leave(1);
    expect(round.phase).toBe('over');
    expect(round.winner).toBe(0);
    const { x, z } = body.state;
    seconds(6, () => round.tick());
    expect(body.dead).toBe(false);
    expect(Math.hypot(body.state.x - x, body.state.z - z)).toBeGreaterThan(0.01);
  });
});

describe('boomgaard', () => {
  it('heeft nergens een steile helling en zet elk voorwerp recht', () => {
    const { terrain, colliders } = orchard;
    for (let x = lawn.minX; x <= lawn.maxX; x += 0.1) {
      for (let z = lawn.minZ; z <= lawn.maxZ; z += 0.1) {
        const slope = Math.hypot(terrain(x + 0.01, z) - terrain(x - 0.01, z), terrain(x, z + 0.01) - terrain(x, z - 0.01)) / 0.02;
        expect(slope).toBeLessThan(0.3);
      }
    }
    for (const c of colliders) {
      const [w, d] = c.kind === 'circle' ? [c.r, c.r] : [c.halfW, c.halfD];
      for (const [x, z] of [[0, 0], [-w, -d], [w, -d], [-w, d], [w, d]] as const) expect(terrain(c.x + x, c.z + z)).toBeLessThan(0.012);
    }
  });
});
