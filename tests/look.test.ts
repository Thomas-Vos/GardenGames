import { describe, expect, it } from 'vitest';
import { Look } from '../src/input/look';

const settle = (look: Look, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) look.update(1 / 60);
};

describe('sturen en rondkijken', () => {
  it('draait duif en camera samen', () => {
    const look = new Look();
    look.turn(0.5, 0.1);
    expect(look.heading).toBe(0.5);
    expect(look.cameraYaw).toBe(0.5);
  });

  it('laat de duif met rust tijdens het rondkijken en gaat daarna terug', () => {
    const look = new Look();
    look.turn(0.5, 0);
    const pitch = look.cameraPitch;
    look.start();
    look.turn(2, 0.4);
    settle(look, 1);
    expect(look.heading).toBe(0.5);
    expect(look.cameraYaw).toBeCloseTo(2.5);
    look.stop();
    settle(look, 0.25);
    expect(look.cameraYaw).toBeCloseTo(0.5, 0);
    settle(look, 0.5);
    expect(look.cameraYaw).toBeCloseTo(0.5, 2);
    expect(look.cameraPitch).toBeCloseTo(pitch, 2);
  });

  it('draait via de kortste kant terug', () => {
    const look = new Look();
    look.start();
    look.turn(Math.PI * 1.75, 0);
    look.stop();
    expect(look.cameraYaw).toBeCloseTo(-Math.PI / 4);
  });

  it('kijkt nooit onder de grond of over de kop', () => {
    const look = new Look();
    look.start();
    look.turn(0, 50);
    expect(look.cameraPitch).toBeLessThan(Math.PI / 2);
    look.turn(0, -0.1);
    expect(look.cameraPitch).toBeCloseTo(1.05);
  });
});
