import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { orchard } from '../src/maps/orchard';
import { blendPose, toPose } from '../src/net/room';
import { Bot } from '../src/sim/bot';
import { ImpostorRound } from '../src/sim/impostor';
import { HEAD_LIMIT, NO_INPUT, STEP, idle, lookOf, spawnPigeon, stepPigeon, wrapAngle, type PigeonInput, type PigeonState } from '../src/sim/pigeon';
import { aim, findVictim, type Place } from '../src/sim/round';
import { gardenVictim } from '../src/sim/visitors';
import { seeded } from './seeded';

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const facing = (yaw: number): PigeonState => ({ ...spawnPigeon(garden, 0), yaw });
/** Een stukje spel: geeft elke stap terug. */
const film = (state: PigeonState, input: Partial<PigeonInput>, seconds: number): PigeonState[] =>
  Array.from({ length: Math.round(seconds / STEP) }, () => (state = stepPigeon(state, { ...NO_INPUT, ...input }, garden)));
const ahead = (yaw: number) => ({ moveX: -Math.sin(yaw), moveZ: -Math.cos(yaw), yaw });

describe('kop en lijf', () => {
  // Ook over de grens van 180 graden heen.
  for (const start of [0, 100, 179, -179]) {
    for (const side of [1, -1]) {
      it(`draait stilstaand eerst alleen de kop, vanaf ${start} graden naar ${side > 0 ? 'links' : 'rechts'}`, () => {
        const near = film(facing(rad(start)), { yaw: rad(start + 55 * side) }, 1);
        for (const { yaw } of near) expect(wrapAngle(yaw - rad(start))).toBeCloseTo(0);
        expect(near.at(-1)!.head).toBeCloseTo(rad(55 * side));

        const far = film(facing(rad(start)), { yaw: rad(start + 150 * side) }, 1);
        const end = far.at(-1)!;
        expect(end.head).toBeCloseTo(HEAD_LIMIT * side);
        expect(wrapAngle(lookOf(end) - rad(start + 150 * side))).toBeCloseTo(0);
        // Het lijf begint pas als de kop niet verder kan, en gaat nooit terug.
        far.reduce((before, now) => {
          const turned = wrapAngle(now.yaw - before.yaw) * side;
          expect(turned).toBeGreaterThan(-1e-9);
          if (turned > 1e-9) expect(now.head).toBeCloseTo(HEAD_LIMIT * side);
          return now;
        }, facing(rad(start)));
      });
    }
  }

  it('zet bij het lopen het lijf vlot en vloeiend recht onder de kop', () => {
    const still = film(facing(0), { yaw: 1 }, 0.5).at(-1)!;
    const walking = film(still, ahead(1), 0.5);
    expect(walking.at(-1)).toMatchObject({ yaw: expect.closeTo(1), head: 0 });
    expect(walking[7]!.head).toBeLessThan(0.05);
    // De kop zelf blijft al die tijd dezelfde kant op wijzen.
    for (const state of walking) expect(lookOf(state)).toBeCloseTo(1);
  });

  it('loopt meteen waar de camera heen kijkt, ook als het lijf nog scheef staat', () => {
    const still = film(facing(0), { yaw: 1 }, 0.5).at(-1)!;
    const first = stepPigeon(still, { ...NO_INPUT, ...ahead(1) }, garden);
    expect(Math.atan2(-first.vx, -first.vz)).toBeCloseTo(1);
    // En dat ziet er nooit uit als achteruit lopen.
    expect(toPose(0, first).speed).toBeGreaterThan(0);
  });

  it('houdt het lijf stil tijdens het pikken', () => {
    const pecking = film(facing(0), { yaw: 0.8, moveX: 1, peck: true }, 0.3);
    for (const { yaw } of pecking) expect(yaw).toBe(0);
    expect(pecking.at(-1)!.head).toBeCloseTo(0.8);
  });

  it('kijkt in de lucht net zo opzij als op de grond', () => {
    const [first, ...rest] = film(facing(0), { yaw: 0.8, jump: true }, 0.3);
    expect(first!.vy).toBeGreaterThan(0);
    for (const { yaw } of rest) expect(yaw).toBe(0);
    expect(rest.at(-1)!.head).toBeCloseTo(0.8);
  });

  it('blijft kijken waar het keek als het niets doet', () => {
    const still = { ...facing(3), head: 0.9 };
    expect(stepPigeon(still, idle(still), garden)).toMatchObject({ yaw: expect.closeTo(3), head: expect.closeTo(0.9) });
  });

  it('wordt vloeiend getekend, ook als het lijf over de grens van 180 graden gaat', () => {
    const pose = (yaw: number, head: number) => toPose(0, { ...facing(yaw), head });
    const half = blendPose(pose(rad(178), HEAD_LIMIT), pose(rad(-178), HEAD_LIMIT - 0.2), 0.5);
    expect(half.yaw).toBeCloseTo(Math.PI);
    expect(half.head).toBeCloseTo(HEAD_LIMIT - 0.1);
  });
});

describe('raken waar je kijkt', () => {
  const at = (x: number, z: number, yaw = 0, head = 0): Place => ({ x, y: 0, z, yaw, head });

  it('telt de kop, niet het lijf', () => {
    const left = at(-0.4, 0);
    const right = at(0.4, 0);
    expect(aim(at(0, 0), left)).toBeNull();
    expect(aim(at(0, 0, 0, 1), left)).not.toBeNull();
    expect(findVictim(at(0, 0, 0, 1), [right, left], (place) => place)).toBe(left);
    expect(findVictim(at(0, 0, 0, -1), [right, left], (place) => place)).toBe(right);
    // Recht voor het lijf is mis als de kop ver genoeg opzij staat.
    expect(aim(at(0, 0, 0.3, 1), at(0, -0.4))).toBeNull();
  });

  it('maakt het bereik en de hoek niet groter', () => {
    for (let angle = -180; angle < 180; angle += 5) {
      const target = at(-Math.sin(rad(angle)) * 0.5, -Math.cos(rad(angle)) * 0.5);
      expect(aim(at(0, 0, 0.5, 0.4), target)).toEqual(aim(at(0, 0, 0.9), target));
    }
  });

  it('kiest bij een voerbak ook met de kop', () => {
    const { x, z } = garden.interactables[0]!;
    const self = { ...at(x - 0.2, z + 0.55), y: garden.terrain(x, z) };
    const other = { ...at(x + 0.2, z + 0.55), y: garden.terrain(x, z) };
    const hits = (head: number) => gardenVictim(garden, { ...self, yaw: -0.8, head }, [other], (place) => place) !== null;
    expect(hits(0.5)).toBe(false);
    expect(hits(-0.77)).toBe(true);
  });
});

describe('AI-dieren kijken net zo om zich heen', () => {
  /** Elke stap van twintig AI-dieren die een minuut rondscharrelen. */
  const lives = Array.from({ length: 20 }, (_, i) => {
    const bot = new Bot(seeded(i + 1));
    let state: PigeonState = { ...spawnPigeon(orchard, i % 8), yaw: i };
    return Array.from({ length: 60 / STEP }, () => {
      const input = bot.wander(state, orchard);
      const before = state;
      state = stepPigeon(state, input, orchard);
      return { before, input, state };
    });
  });

  it('draaien stilstaand vaak alleen hun kop, en soms ook hun lijf', () => {
    const still = lives.flat().filter(({ input }) => input.moveX === 0 && input.moveZ === 0);
    const turning = still.filter(({ before, state }) => Math.abs(wrapAngle(lookOf(state) - lookOf(before))) > 1e-6);
    const bodies = turning.filter(({ before, state }) => Math.abs(wrapAngle(state.yaw - before.yaw)) > 1e-6);
    expect(turning.length).toBeGreaterThan(500);
    expect(bodies.length).toBeGreaterThan(turning.length * 0.05);
    expect(bodies.length).toBeLessThan(turning.length * 0.6);
    // Pikken doen ze ook wel eens opzij, net als een speler.
    expect(still.filter(({ input, before }) => input.peck && Math.abs(before.head) > 0.2).length).toBeGreaterThan(5);
  });

  it('wachten niet tot hun lijf goed staat en blijven nergens hangen', () => {
    for (const life of lives) {
      let waits = 0;
      let longest = 0;
      for (const { state } of life) {
        waits = Math.hypot(state.vx, state.vz) < 0.1 ? waits + STEP : 0;
        longest = Math.max(longest, waits);
      }
      expect(longest).toBeLessThan(5);
    }
  });

  it('verraden niets: met dezelfde invoer staan kop en lijf van een speler precies zo', () => {
    const round = new ImpostorRound(orchard, [0, 1], seeded(4));
    while (round.phase !== 'playing') round.tick();
    const player = round.bodyOf(0)!;
    const mind = new Bot(seeded(9));
    const twin = new Bot(seeded(9));
    let robot = player.state;
    for (let i = 0; i < 20 / STEP; i++) {
      round.control(0, mind.wander(player.state, orchard));
      robot = stepPigeon(robot, twin.wander(robot, orchard), orchard);
      expect(player.state).toEqual(robot);
    }
    for (const { state } of round.bodies) expect(Math.abs(state.head)).toBeLessThanOrEqual(HEAD_LIMIT);
  });
});
