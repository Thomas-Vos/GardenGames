import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { Look } from '../src/input/look';
import { NO_INPUT, STEP, spawnPigeon, stepPigeon, wrapAngle, type PigeonState } from '../src/sim/pigeon';

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const FASTEST = 11 * STEP;

/** Een speler die stilstaat en alleen draait. Houdt bij hoever het dier elke stap draaide. */
class Player {
  readonly look = new Look();
  readonly turns: number[] = [];
  body: PigeonState;

  constructor(yaw = 0) {
    this.look.face(yaw);
    this.body = { ...spawnPigeon(garden, 0), yaw };
  }
  step(): void {
    const { yaw } = this.body;
    this.body = stepPigeon(this.body, { ...NO_INPUT, yaw: this.look.steer(yaw) }, garden);
    this.turns.push(wrapAngle(this.body.yaw - yaw));
  }
  /** Draait de camera in zoveel seconden, met de muis op `rate` beelden per seconde. */
  swing(degrees: number, seconds: number, rate = 60): void {
    const frames = Math.max(1, Math.round(seconds * rate));
    let steps = 0;
    for (let frame = 1; frame <= frames; frame++) {
      this.look.turn(rad(degrees) / frames, 0);
      for (; steps < Math.floor(frame / rate / STEP + 1e-9); steps++) this.step();
    }
  }
  rest(seconds = 1.5): void {
    for (let i = 0; i < seconds / STEP; i++) this.step();
  }
  get total(): number {
    return this.turns.reduce((sum, turn) => sum + turn, 0);
  }
  get off(): number {
    return Math.abs(wrapAngle(this.look.heading - this.body.yaw));
  }
}

describe('je dier draait mee met de camera', () => {
  for (const degrees of [90, 170, 200, 350, 700]) {
    for (const [seconds, rate] of [[0, 60], [0.1, 60], [0.25, 30], [0.25, 60], [0.25, 144], [0.6, 60]] as const) {
      it(`${degrees} graden in ${seconds} s bij ${rate} beelden per seconde, naar beide kanten`, () => {
        for (const side of [1, -1]) {
          for (const start of [0, 100, 179, -179]) {
            const player = new Player(rad(start));
            player.rest(0.1);
            player.swing(degrees * side, seconds, rate);
            player.rest();
            expect(Math.min(...player.turns.map((turn) => turn * side))).toBeGreaterThan(-1e-9);
            expect(player.off).toBeLessThan(1e-9);
            // Hooguit een heel rondje overgeslagen, en nooit een rondje te veel.
            expect(player.total * side).toBeLessThan(rad(degrees) + 1e-9);
          }
        }
      });
    }
  }

  it('blijft bij een ruk van twee rondjes niet tollen', () => {
    const player = new Player();
    player.swing(700, 0);
    player.rest();
    expect(player.total).toBeCloseTo(rad(340));
  });

  it('draait zonder haperen door zolang je blijft draaien', () => {
    const player = new Player();
    player.swing(3000, 2);
    expect(Math.min(...player.turns)).toBeGreaterThan(-1e-9);
    expect(player.total).toBeGreaterThan(FASTEST * player.turns.length * 0.9);
  });

  it('keert om zodra je duidelijk de andere kant op draait', () => {
    const player = new Player();
    player.swing(300, 0.1);
    expect(player.turns.at(-1)).toBeGreaterThan(0);
    const before = player.turns.length;
    player.swing(-60, 0.1);
    player.rest(0.1);
    expect(player.turns.slice(before + 2).every((turn) => turn < 0)).toBe(true);
    player.rest();
    expect(player.off).toBeLessThan(1e-9);
  });

  it('keert niet om als de muis na een ruk een klein stukje terugveert', () => {
    const player = new Player();
    player.swing(250, 0.1);
    player.swing(-8, 0.05);
    player.rest();
    expect(Math.min(...player.turns)).toBeGreaterThan(-1e-9);
    expect(player.off).toBeLessThan(1e-9);
  });

  it('loopt bij heen en weer slingeren niet achter', () => {
    const player = new Player();
    for (let i = 0; i < 12; i++) player.swing(i % 2 ? -400 : 400, 0.2);
    player.rest(0.6);
    expect(player.off).toBeLessThan(1e-9);
  });

  it('houdt niets over als je dier of camera ergens anders wordt neergezet', () => {
    const placed = new Player();
    placed.swing(300, 0);
    placed.step();
    placed.look.face(rad(20));
    placed.rest();
    expect(placed.total).toBeCloseTo(rad(20));

    const moved = new Player();
    moved.swing(300, 0);
    moved.step();
    moved.body = { ...moved.body, yaw: rad(-70) };
    moved.turns.length = 0;
    moved.rest();
    expect(moved.total).toBeCloseTo(rad(10));
  });

  it('telt een snelle draai vlak na het neerzetten gewoon mee', () => {
    const player = new Player(rad(170));
    player.look.face(rad(-170));
    player.look.turn(rad(200), 0);
    player.rest();
    expect(player.total).toBeCloseTo(rad(220));
  });

  it('draait niet mee tijdens het rondkijken, ook niet na het loslaten', () => {
    const player = new Player();
    player.look.start();
    player.swing(300, 0.2);
    player.look.stop();
    player.rest();
    expect(player.turns.every((turn) => turn === 0)).toBe(true);
  });
});
