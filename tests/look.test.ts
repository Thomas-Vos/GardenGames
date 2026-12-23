import { describe, expect, it } from 'vitest';
import { Look } from '../src/input/look';

describe('camera', () => {
  it('draait met de muis mee', () => {
    const look = new Look();
    const { pitch } = look;
    look.turn(0.5, 0.1);
    expect(look.heading).toBe(0.5);
    expect(look.pitch).toBeCloseTo(pitch + 0.1);
  });

  it('kijkt nooit onder de grond of over de kop', () => {
    const look = new Look();
    look.turn(0, 50);
    expect(look.pitch).toBeLessThan(Math.PI / 2);
    look.turn(0, -0.1);
    expect(look.pitch).toBeCloseTo(1.05);
  });
});
