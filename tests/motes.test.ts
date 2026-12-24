import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { garden } from '../src/maps/garden';
import { hideHouse } from '../src/maps/hideHouse';
import { layout } from '../src/maps/layout';
import { orchard } from '../src/maps/orchard';
import { Motes } from '../src/render/motes';
import { Puff } from '../src/render/puff';
import { SandSpray } from '../src/render/sandSpray';

describe('stof in de lucht', () => {
  it('is weg voor wie weinig beweging wil zien', () => {
    const motes = new Motes();
    motes.cover(orchard);
    motes.update(3, 900, false);
    expect(motes.root.visible).toBe(true);
    motes.update(4, 900, true);
    expect(motes.root.visible).toBe(false);
  });

  it('laat de vlinder boven de tuin blijven, hoger dan de dieren en niet in huis', () => {
    const { minX, maxX, minZ, maxZ } = layout.bounds;
    for (const map of [garden, hideHouse]) {
      const motes = new Motes();
      motes.cover(map);
      const butterfly = motes.root.children.find((child) => child instanceof THREE.Group)!;
      for (let time = 0; time < 300; time += 0.7) {
        motes.update(time, 900, false);
        const { x, y, z } = butterfly.position;
        expect(x > minX && x < maxX && z > minZ && z < maxZ).toBe(true);
        expect(y > 0.7 && y < 2.2).toBe(true);
      }
    }
  });

  it('laat opgeworpen zand weer landen en verdwijnen', () => {
    const spray = new SandSpray(false);
    for (let i = 0; i < 30; i++) {
      spray.throw(1, 0.2, 2, 1, 1 / 60);
      spray.update(1 / 60);
    }
    expect(spray.root.visible).toBe(true);
    for (let i = 0; i < 180; i++) spray.update(1 / 60);
    expect(spray.root.visible).toBe(false);
  });

  it('ruimt de stofwolk van een veranderend dier op', () => {
    const puff = new Puff(0, 0, 0, () => 0);
    let steps = 0;
    while (puff.update(1 / 60)) steps++;
    expect(steps / 60).toBeGreaterThan(1.5);
    expect(steps / 60).toBeLessThan(4);
  });
});
