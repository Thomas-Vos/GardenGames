import { describe, expect, it } from 'vitest';
import { PortraitActor, type PortraitMode } from '../src/render/portraitActor';

const run = (actor: PortraitActor, mode: PortraitMode, seconds: number, each = () => {}) => {
  for (let i = 0; i < seconds * 60; i++) {
    actor.update(mode, 1 / 60);
    each();
  }
};

describe('dieren in het keuzescherm', () => {
  it('eten in rust af en toe en staan daartussen echt stil', () => {
    const actor = new PortraitActor(0.1, () => 0.5);
    let still = 0;
    run(actor, 'rest', 30, () => (still += Number(!actor.isMoving)));
    expect(actor.pose.pecks).toBeGreaterThan(3);
    expect(actor.pose).toMatchObject({ y: 0, yaw: 0, speed: 0 });
    expect(still).toBeGreaterThan(30 * 60 * 0.5);
  });

  it('draaien helemaal rond en daarna terug naar voren', () => {
    const actor = new PortraitActor(0.1, () => 1);
    const seen = new Set<number>();
    run(actor, 'turn', 5, () => seen.add(Math.round(actor.pose.yaw)));
    expect(seen.size).toBeGreaterThanOrEqual(6);
    run(actor, 'walk', 1);
    expect(actor.pose.yaw).toBe(0);
    expect(actor.pose.speed).toBeGreaterThan(0);
  });

  it('maken een sprongetje en landen weer', () => {
    const actor = new PortraitActor(0.1, () => 1);
    actor.hop();
    let highest = 0;
    run(actor, 'rest', 1, () => (highest = Math.max(highest, actor.pose.y)));
    expect(highest).toBeCloseTo(0.1, 2);
    expect(actor.pose.y).toBe(0);
  });
});
