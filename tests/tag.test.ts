import { describe, expect, it } from 'vitest';
import { roundMaps } from '../src/maps/rounds';
import type { AnimalKind } from '../src/sim/animals';
import { Bot, type Spot } from '../src/sim/bot';
import { Lobby, needsPlayers } from '../src/sim/lobby';
import { nextStep } from '../src/sim/path';
import { NO_INPUT, STEP, stepPigeon, type PigeonInput } from '../src/sim/pigeon';
import { ATTACK_REACH, LEAVE_TIME, NO_BODY, SHED_TIME, type Body } from '../src/sim/round';
import { FULL, RUN_TIME, freshStamina } from '../src/sim/stamina';
import { HEAD_START, TAGGER_RUN_TIME, TAG_BACK_WAIT, TAG_TIME, TAG_WAIT, TagRound } from '../src/sim/tag';
import { tagLabel, tagNews } from '../src/ui/tagHud';
import { seeded } from './seeded';
import { openSpots } from './spots';

const map = roundMaps.tag;
const KINDS: AnimalKind[] = ['frog', 'rooster', 'pigeon', 'hedgehog', 'rabbit-lop'];
const PECK: PigeonInput = { ...NO_INPUT, peck: true };
/** Hier staan de spelers los van elkaar, aan de kant. */
const PARKED = openSpots(map, 8);

const run = (time: number, step: () => void) => {
  for (let i = 0; i < Math.round(time / STEP); i++) step();
};
const start = (count: number, seed = 5) =>
  new TagRound(map, Array.from({ length: count }, (_, id) => ({ id, animal: KINDS[id % KINDS.length]! })), seeded(seed));

function toPlay(round: TagRound): TagRound {
  run(SHED_TIME + LEAVE_TIME + 6, () => round.phase !== 'playing' && round.phase !== 'over' && round.tick());
  expect(round.phase).toBe('playing');
  return round;
}

function put(body: Body, x: number, z: number, yaw = 0): void {
  body.state = { ...body.state, x, z, y: map.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0 };
}
const park = (round: TagRound, id: number) => put(round.bodyOf(id)!, PARKED[id]!.x, PARKED[id]!.z);

/** De voorsprong is voorbij en iedereen staat los van elkaar. */
function tagging(count: number, seed = 5): TagRound {
  const round = toPlay(start(count, seed));
  run(HEAD_START, () => round.tick());
  for (let id = 0; id < count; id++) park(round, id);
  return round;
}

const taggerOf = (round: TagRound) => round.info(0).tagger!;
const secondsOf = (round: TagRound, player: number) => round.info(0).scores.find((score) => score.player === player)!.seconds;
const others = (round: TagRound) => round.info(0).scores.map(({ player }) => player).filter((id) => id !== taggerOf(round));

/** Laat iemand een ander van dichtbij pikken, en zet daarna allebei weer apart. */
function tap(round: TagRound, attacker: number, victim: number): void {
  put(round.bodyOf(victim)!, 0, 0);
  put(round.bodyOf(attacker)!, 0, 0.4);
  round.control(attacker, PECK);
  park(round, attacker);
  park(round, victim);
}

describe('begin van Tikkertje', () => {
  it('geeft iedereen zijn eigen dier, zonder één AI-dier', () => {
    for (const count of [2, 3, 8]) {
      const round = start(count);
      expect(round.bodies).toHaveLength(count);
      expect(round.info(0).animals).toHaveLength(count);
      for (let id = 0; id < count; id++) expect(round.bodyOf(id)!.kind).toBe(KINDS[id % KINDS.length]);
    }
  });

  it('wijst buiten een willekeurige tikker aan', () => {
    const chosen = new Set<number>();
    for (let seed = 1; seed < 15; seed++) {
      const round = start(3, seed);
      expect(round.info(0).tagger).toBeNull();
      chosen.add(taggerOf(toPlay(round)));
    }
    expect([...chosen].sort()).toEqual([0, 1, 2]);
  });

  it('geeft de anderen voorsprong terwijl de tikker stilstaat en de tijd nog niet loopt', () => {
    const round = toPlay(start(3));
    const tagger = taggerOf(round);
    const [runner] = others(round);
    const forward = { ...NO_INPUT, moveZ: 1, peck: true };
    expect([round.controls(tagger), round.controls(runner!)]).toEqual([false, true]);
    put(round.bodyOf(runner!)!, 0, 0);
    const from = round.bodyOf(tagger)!.state;
    const before = round.bodyOf(runner!)!.state;
    run(HEAD_START - 0.1, () => {
      round.control(tagger, forward);
      // Wie steeds pikt, komt niet vooruit.
      round.control(runner!, { ...forward, peck: false });
      round.tick();
    });
    const { state } = round.bodyOf(tagger)!;
    // Hooguit een stukje uitglijden, want hij liep net nog.
    expect(Math.hypot(state.x - from.x, state.z - from.z)).toBeLessThan(0.3);
    expect(Math.hypot(state.vx, state.vz)).toBeLessThan(0.01);
    expect(state.pecks).toBe(from.pecks);
    expect(Math.hypot(round.bodyOf(runner!)!.state.x - before.x, round.bodyOf(runner!)!.state.z - before.z)).toBeGreaterThan(0.5);
    expect(round.info(0)).toMatchObject({ headStart: 1, timeLeft: TAG_TIME });
    expect(secondsOf(round, tagger)).toBe(0);
    run(0.1, () => round.tick());
    expect(round.info(0).headStart).toBe(0);
    expect(round.controls(tagger)).toBe(true);
  });
});

describe('tikken', () => {
  it('maakt van wie getikt is de tikker, met een vol balkje', () => {
    const round = tagging(3);
    const tagger = taggerOf(round);
    const [a] = others(round);
    const body = round.bodyOf(a!)!;
    body.state = { ...body.state, stamina: { ...body.state.stamina!, left: 0, tired: true } };
    expect(round.bodyOf(tagger)!.state.stamina!.runTime).toBe(TAGGER_RUN_TIME);
    const { version } = round;
    tap(round, tagger, a!);
    expect(taggerOf(round)).toBe(a);
    expect(round.version).toBeGreaterThan(version);
    expect(round.bodyOf(tagger)!.attacks).toBe(1);
    expect(round.bodyOf(tagger)!.state.stamina!.runTime).toBe(RUN_TIME);
    expect(round.bodyOf(a!)!.state.stamina).toMatchObject({ left: FULL, tired: false, runTime: TAGGER_RUN_TIME });
    expect(round.info(0)).toMatchObject({ safe: tagger, wait: TAG_WAIT });
  });

  it('kan alleen de tikker, en alleen van dichtbij', () => {
    const round = tagging(3);
    const tagger = taggerOf(round);
    const [a, b] = others(round);
    tap(round, a!, tagger);
    tap(round, a!, b!);
    expect(taggerOf(round)).toBe(tagger);
    put(round.bodyOf(a!)!, 0, 0);
    put(round.bodyOf(tagger)!, 0, 0.9);
    round.control(tagger, PECK);
    expect(taggerOf(round)).toBe(tagger);
  });

  it('laat een nieuwe tikker even wachten, en nog langer om terug te tikken', () => {
    const round = tagging(3);
    const first = taggerOf(round);
    const [a, b] = others(round);
    tap(round, first, a!);
    run(TAG_WAIT - 0.1, () => round.tick());
    tap(round, a!, b!);
    expect(taggerOf(round)).toBe(a);
    run(0.2, () => round.tick());
    tap(round, a!, first);
    expect(taggerOf(round)).toBe(a);
    // Een ander mag dan al wel.
    tap(round, a!, b!);
    expect(taggerOf(round)).toBe(b);
    run(TAG_WAIT + 0.1, () => round.tick());
    tap(round, b!, first);
    expect(taggerOf(round)).toBe(first);
  });

  it('telt met zijn tweeën af tot je weer terug mag tikken', () => {
    const round = tagging(2);
    const first = taggerOf(round);
    const second = 1 - first;
    tap(round, first, second);
    expect(round.info(0).wait).toBe(TAG_BACK_WAIT);
    run(TAG_BACK_WAIT - 0.1, () => round.tick());
    tap(round, second, first);
    expect(taggerOf(round)).toBe(second);
    run(0.2, () => round.tick());
    expect(round.info(0)).toMatchObject({ wait: 0, safe: null });
    tap(round, second, first);
    expect(taggerOf(round)).toBe(first);
  });
});

describe('einde van Tikkertje', () => {
  it('laat winnen wie het kortst tikker was, na precies de tijd', () => {
    const round = tagging(2);
    const first = taggerOf(round);
    run(60, () => round.tick());
    expect(secondsOf(round, first)).toBe(60);
    tap(round, first, 1 - first);
    run(TAG_TIME - 60.1, () => round.tick());
    expect(round.phase).toBe('playing');
    run(0.2, () => round.tick());
    const { phase, winners, scores, timeLeft } = round.info(0);
    expect({ phase, winners, timeLeft }).toEqual({ phase: 'over', winners: [first], timeLeft: 0 });
    expect(scores.map(({ player, seconds }) => [player, seconds])).toEqual([[first, 60], [1 - first, 120]]);
  });

  it('is gelijkspel als meer spelers even kort tikker waren', () => {
    const round = tagging(3);
    const tagger = taggerOf(round);
    const rest = others(round);
    run(TAG_TIME + 0.1, () => round.tick());
    expect(round.info(0).winners).toEqual(rest);
    expect(secondsOf(round, tagger)).toBe(TAG_TIME);
    const even = tagging(2);
    const first = taggerOf(even);
    run(TAG_TIME / 2, () => even.tick());
    tap(even, first, 1 - first);
    run(TAG_TIME / 2 + 0.1, () => even.tick());
    expect(even.info(0).winners.sort()).toEqual([0, 1]);
  });
});

describe('weggaan bij Tikkertje', () => {
  it('kiest een andere tikker als de tikker weggaat, en laat geen dier achter', () => {
    const round = tagging(4);
    const tagger = taggerOf(round);
    round.leave(tagger);
    const after = others(round).concat(taggerOf(round));
    expect(round.phase).toBe('playing');
    expect(after).toHaveLength(3);
    expect(after).not.toContain(tagger);
    expect(round.bodyOf(tagger)).toBeNull();
    expect(round.bodies).toHaveLength(3);
    expect(round.info(0).wait).toBe(TAG_WAIT);
    // Ook wie daarna komt opdagen of nooit meedeed, verandert niets.
    round.leave(tagger);
    round.leave(99);
    expect(round.bodies).toHaveLength(3);
  });

  it('stopt zonder winnaar als er één speler over is, ook al in de schuur', () => {
    const round = tagging(3);
    const tagger = taggerOf(round);
    const [a, b] = others(round);
    round.leave(a!);
    expect(round.phase).toBe('playing');
    round.leave(tagger);
    expect(round.info(b!)).toMatchObject({ phase: 'over', winners: [], scores: [{ player: b }] });
    run(2, () => round.tick());
    for (const time of [1, SHED_TIME + 3]) {
      const early = start(2);
      run(time, () => early.tick());
      early.leave(1);
      expect(early.info(0)).toMatchObject({ phase: 'over', tagger: null, winners: [], animals: [{ kind: KINDS[0] }] });
      run(2, () => early.tick());
    }
  });

  it('houdt de eindstand vast als er na afloop iemand weggaat, zonder rondlopend dier', () => {
    const round = tagging(3);
    run(TAG_TIME + 0.1, () => round.tick());
    const { scores, winners } = round.info(0);
    round.leave(1);
    expect(round.info(0)).toMatchObject({ scores, winners });
    expect(round.bodies).toHaveLength(2);
  });

  it('telt een kijker nergens mee', () => {
    const round = tagging(2);
    const info = round.info(7);
    expect(info.bodyId).toBe(NO_BODY);
    expect(info.scores.map(({ player }) => player).sort()).toEqual([0, 1]);
    round.control(7, PECK);
    round.leave(7);
    expect(round.phase).toBe('playing');
  });
});

describe('niet alleen', () => {
  it('begint pas met twee spelers', () => {
    const lobby = new Lobby(0, 'Thomas');
    lobby.setMode('tag');
    lobby.setReady(0, true);
    expect(lobby.tick(10)).toBe(false);
    expect(lobby.state()).toMatchObject({ phase: 'garden', players: [{ ready: false }] });
    expect(needsPlayers(lobby.state())).toBe(true);
    lobby.add(1, 'Sander');
    lobby.setReady(0, true);
    lobby.setReady(1, true);
    expect(lobby.state().phase).toBe('countdown');
    lobby.remove(1);
    expect(lobby.state().phase).toBe('garden');
    lobby.setMode('ffa');
    lobby.setReady(0, true);
    expect(lobby.state().phase).toBe('countdown');
  });
});

describe('teksten bij Tikkertje', () => {
  it('zeggen wie de tikker is, en laten het bij jezelf aan het grote scherm over', () => {
    const round = tagging(3);
    const before = round.info(0);
    const first = before.tagger!;
    const [a, b] = others(round);
    tap(round, first, a!);
    const after = round.info(0);
    const name = (id: number) => `Speler ${id}`;
    expect(tagNews(before, after, a!, name)).toBeNull();
    expect(tagNews(before, after, first, name)).toBe(`Je hebt Speler ${a} getikt. Ren weg!`);
    expect(tagNews(before, after, b!, name)).toBe(`Speler ${a} is nu de tikker`);
    expect(tagNews(after, after, b!, name)).toBeNull();
    expect(tagLabel(after, a!, 'Kip')).toEqual({ text: 'Kip: tikker!', look: 'seeker' });
    expect(tagLabel(after, first, 'Kip').text).toBe('Kip (nog veilig)');
    expect(tagLabel(after, b!, 'Kip')).toEqual({ text: 'Kip' });
  });
});

describe('stamina van de tikker', () => {
  /** Een ander rent rechtuit weg over een eindeloos veld. Na hoeveel seconden kan de tikker erbij, of null als dat niet lukt? */
  function catchTime(runTime: number, lead: number): number | null {
    const field = { ...map, bounds: { minX: -1e4, maxX: 1e4, minZ: -1e4, maxZ: 1e4 }, colliders: [], terrain: () => 0 };
    const state = { ...start(2).bodyOf(0)!.state, x: 0, y: 0, yaw: 0, head: 0 };
    let hunter = { ...state, z: lead, stamina: freshStamina(runTime) };
    let prey = { ...state, z: 0, stamina: freshStamina() };
    for (let time = 0; time < 60; time += STEP) {
      if (hunter.z - prey.z < ATTACK_REACH) return time;
      hunter = stepPigeon(hunter, { ...NO_INPUT, moveZ: -1, sprint: true }, field) as typeof hunter;
      prey = stepPigeon(prey, { ...NO_INPUT, moveZ: -1, sprint: true }, field) as typeof prey;
    }
    return null;
  }

  it('is nodig om iemand in te halen die gewoon wegrent', () => {
    expect(catchTime(RUN_TIME, 2.5)).toBeNull();
    expect(catchTime(TAGGER_RUN_TIME, 2.5)).toBeLessThan(10);
  });
});

describe('een hele ronde', () => {
  const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

  /** Iedereen speelt redelijk: de tikker rent op de dichtstbijzijnde af, de rest rent weg zodra hij in de buurt komt. */
  function play(count: number, seed: number): number[] {
    const round = toPlay(start(count, seed));
    const bots = Array.from({ length: count }, (_, i) => new Bot(seeded(seed + i)));
    const havens = openSpots(map, 30);
    const goals: (Spot | null)[] = [];
    const steps: (Spot | null)[] = [];
    const turns: number[] = [];
    let [tagger, since, i] = [taggerOf(round), 0, 0];
    while (round.phase === 'playing') {
      const info = round.info(0);
      if (info.tagger !== tagger) {
        turns.push(since);
        [tagger, since] = [info.tagger!, 0];
      }
      const hunter = round.bodyOf(tagger)!.state;
      for (let id = 0; id < count; id++) {
        const { state } = round.bodyOf(id)!;
        if (id === tagger) {
          const prey = others(round).filter((other) => other !== info.safe).map((other) => round.bodyOf(other)!.state).sort((a, b) => far(a, state) - far(b, state))[0];
          if (!prey) round.control(id, NO_INPUT);
          else {
            if (i % 8 === id) steps[id] = nextStep(map, state, prey);
            const close = far(state, prey) < 0.55;
            round.control(id, { ...bots[id]!.chase(state, close ? prey : steps[id] ?? prey), sprint: true, peck: close && info.wait === 0 });
          }
        } else if (far(hunter, state) < 4) {
          // Naar de plek waar hij veel eerder is dan de tikker.
          if (!goals[id] || i % 15 === id || far(goals[id]!, state) < 0.3) goals[id] = [...havens].sort((a, b) => far(b, hunter) - 1.2 * far(b, state) - far(a, hunter) + 1.2 * far(a, state))[0]!;
          if (i % 8 === id) steps[id] = nextStep(map, state, goals[id]!);
          round.control(id, { ...bots[id]!.chase(state, steps[id] ?? goals[id]!), sprint: far(hunter, state) < 2.5 });
        } else {
          goals[id] = null;
          round.control(id, NO_INPUT);
        }
      }
      round.tick();
      if (info.headStart === 0) since += STEP;
      i++;
    }
    expect(round.info(0).timeLeft).toBe(0);
    return [...turns, since];
  }

  it.each([2, 4])('wisselt de tikker vaak genoeg met %i spelers', (count) => {
    const rounds = [1, 2, 3, 4].map((seed) => play(count, seed));
    const turns = rounds.flat();
    const average = turns.reduce((sum, turn) => sum + turn, 0) / turns.length;
    // Inhalen lukt dus. Nagespeelde spelers vluchten vaak naar dezelfde plek, dus met zijn vieren wisselt het snel.
    expect(Math.min(...rounds.map(({ length }) => length - 1)), JSON.stringify(rounds.map((round) => round.map(Math.round)))).toBeGreaterThanOrEqual(3);
    expect(average).toBeGreaterThan(TAG_WAIT);
    expect(average).toBeLessThan(45);
  }, 60_000);
});
