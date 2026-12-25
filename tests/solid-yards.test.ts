import type * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { falcon } from '../src/maps/falcon';
import { falconThings } from '../src/maps/falconThings';
import { yard } from '../src/maps/yard';
import { yardThings } from '../src/maps/yardThings';
import { fakeCanvas } from './fakeCanvas';
import { findGaps } from './gaps';

// Hoort bij solid.test.ts. In een eigen bestand, want tests uit één bestand draaien na elkaar en die uit twee bestanden tegelijk.
describe('alles is solide', () => {
  let yardRoot: THREE.Object3D;
  let falconRoot: THREE.Object3D;

  beforeAll(async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    const { buildYardParts } = await import('../src/render/yard');
    yardRoot = buildYardParts().root;
    const { buildFalconParts } = await import('../src/render/falcon');
    falconRoot = buildFalconParts().root;
  }, 30000);
  afterAll(() => vi.unstubAllGlobals());

  it('ook in de schuurtjestuin kun je nergens doorheen', () => {
    expect(findGaps(yardRoot, yard).join('\n')).toBe('');
  }, 30000);

  it('merkt in de schuurtjestuin elk voorwerp zonder botsvorm op', () => {
    // Alleen de gebouwen en de muren over.
    const bare = { ...yard, colliders: yard.colliders.filter((c) => c.height >= 4) };
    const missing = findGaps(yardRoot, bare).join('\n');
    const names = new Set(yardThings.filter(({ parts }) => parts.some((part) => !part.hidden)).map(({ name }) => name));
    for (const name of names) expect(missing, name).toContain(name);
    const noBuildings = { ...yard, colliders: yard.colliders.filter((c) => c.height < 4) };
    expect(findGaps(yardRoot, noBuildings)).not.toEqual([]);
  }, 30000);

  it('ook in de Valkentuin kun je nergens doorheen', () => {
    expect(findGaps(falconRoot, falcon).join('\n')).toBe('');
  }, 30000);

  it('merkt in de Valkentuin elk voorwerp zonder botsvorm op, ook de twee valken', () => {
    const bare = { ...falcon, colliders: falcon.colliders.filter((c) => c.height >= 4) };
    const missing = findGaps(falconRoot, bare).join('\n');
    const names = new Set(falconThings.filter(({ parts }) => parts.some((part) => !part.hidden)).map(({ name }) => name));
    for (const name of [...names, 'stenen valk', 'houten valk', 'holle boomstam']) expect(missing, name).toContain(name);
    const noBuildings = { ...falcon, colliders: falcon.colliders.filter((c) => c.height < 4) };
    expect(findGaps(falconRoot, noBuildings)).not.toEqual([]);
  }, 30000);
});
