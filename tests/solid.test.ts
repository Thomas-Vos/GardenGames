import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { garden, layout, openGarden } from '../src/maps/garden';
import { cloth } from '../src/maps/gardenThings';
import { hideHouse } from '../src/maps/hideHouse';
import { hideHouseThings } from '../src/maps/hideHouseThings';
import { LOOSE } from '../src/maps/loose';
import { orchard, orchardLayout, petrykOrchard } from '../src/maps/orchard';
import { block, collidersOf } from '../src/maps/thing';
import type { Collider } from '../src/maps/types';
import { cameraDistance } from '../src/sim/camera';
import { nearestInteractable } from '../src/sim/interact';
import {
  NO_INPUT, PIGEON_HEIGHT, PIGEON_RADIUS, STEP, groundHeight, resolveCollisions, spawnPigeon, stepPigeon,
  type PigeonInput, type PigeonState,
} from '../src/sim/pigeon';
import { isOver } from '../src/sim/shape';
import { Lawn } from '../src/render/lawn';
import { fakeCanvas } from './fakeCanvas';
import { findGaps } from './gaps';

describe('alles is solide', () => {
  let root: THREE.Object3D;
  let orchardRoot: THREE.Object3D;
  let houseRoot: THREE.Object3D;
  let innerDoor: THREE.Object3D;

  beforeAll(async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    const { buildGardenParts } = await import('../src/render/garden');
    ({ root, innerDoor } = buildGardenParts());
    const { buildHideHouse } = await import('../src/render/hideHouse');
    houseRoot = buildHideHouse();
    const { buildOrchardParts } = await import('../src/render/orchard');
    orchardRoot = buildOrchardParts().root;
  }, 30000);
  afterAll(() => vi.unstubAllGlobals());

  it('in de tuin en de keuken kun je nergens doorheen, behalve door de uitzonderingen', () => {
    expect(findGaps(root).join('\n')).toBe('');
  });

  it('groeit er geen gras door de voerbakken en de zandbak', () => {
    const { bowls, sandbox } = layout;
    const boxes = [...Object.values(bowls).map(({ x, z }) => ({ x, z, r: 0.3 })), { ...sandbox, r: sandbox.depth / 2 }];
    const lawns: Lawn[] = [];
    root.traverse((object) => object instanceof Lawn && lawns.push(object));
    expect(lawns).toHaveLength(1);
    const { map: grass } = lawns[0]!;
    // Elke spriet leest op zijn eigen plek in deze kaart of hij er mag staan.
    for (const { x, z, r } of boxes) {
      for (let dx = -r; dx <= r; dx += 0.01) {
        for (let dz = -r; dz <= r; dz += 0.01) if (Math.hypot(dx, dz) <= r && grass.densityAt(x + dx, z + dz) > 0) expect.fail(`gras op ${(x + dx).toFixed(2)}, ${(z + dz).toFixed(2)}`);
      }
    }
    const { minX, maxX, minZ, maxZ } = layout.bounds;
    let [covered, all] = [0, 0];
    for (let x = minX + 0.05; x < maxX; x += 0.1) {
      for (let z = minZ + 0.05; z < maxZ; z += 0.1) {
        all++;
        if (grass.densityAt(x, z) > 0.5) covered++;
      }
    }
    expect(covered / all).toBeGreaterThan(0.75);
  });

  it('ook in de boomgaard kun je nergens doorheen', () => {
    expect(findGaps(orchardRoot, orchard).join('\n')).toBe('');
  });

  it('bij Hide & seek is ook de rest van het huis solide, en de tuin nog steeds', () => {
    // Zoals het beeld het doet: de dichte binnendeur is dan weg.
    const parent = innerDoor.parent!;
    parent.remove(innerDoor);
    expect(findGaps(root, hideHouse).join('\n')).toBe('');
    parent.add(innerDoor);
    expect(findGaps(houseRoot, hideHouse).join('\n')).toBe('');
    expect(findGaps(innerDoor, hideHouse), 'met de deur dicht zou je er doorheen lopen').not.toEqual([]);
  }, 60000);

  it('merkt in het huis elk meubel zonder botsvorm op', () => {
    const missing = findGaps(houseRoot, { ...hideHouse, colliders: openGarden }).join('\n');
    const names = new Set(hideHouseThings.map(({ name }) => name).filter((name) => !name.startsWith('muur') && !['plafond', 'plafondlamp', 'schilderij', 'raam'].includes(name)));
    expect(names.size).toBeGreaterThan(20);
    for (const name of names) expect(missing.includes(`${name} is niet solide`), name).toBe(true);
  }, 60000);

  it('ook door het kindje kun je niet heen, of het nu stilstaat of zwaait', async () => {
    const { createChild } = await import('../src/render/child');
    const child = createChild();
    child.root.position.set(orchardLayout.child.x, 0, orchardLayout.child.z);
    for (const calling of [false, true]) {
      for (let i = 0; i < 40; i++) {
        child.update(0.1, calling);
        // De eerste halve seconde gaat de arm nog omhoog of omlaag.
        if (i > 5) expect(findGaps(child.root, petrykOrchard).join('\n')).toBe('');
      }
    }
    expect(findGaps(child.root, orchard).join()).toContain('kindje is niet solide');
  });

  it('merkt ook in de boomgaard elk voorwerp zonder botsvorm op', () => {
    const { scarecrow, barrow, vegetables } = orchardLayout;
    for (const { x, z } of [scarecrow, barrow, vegetables[0]!, ...orchardLayout.trees, ...orchardLayout.stones, ...orchardLayout.bales]) {
      const bare = { ...orchard, colliders: orchard.colliders.filter((c) => c.x !== x || c.z !== z) };
      expect(findGaps(orchardRoot, bare), `${x}, ${z}`).not.toEqual([]);
    }
  });

  it('in de boomgaard kom je nergens hoger dan de hooibalen', () => {
    let state = { ...spawnPigeon(orchard, 0), x: 0, z: 0, y: orchard.terrain(0, 0) };
    let highest = 0;
    let seed = 17;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const starts = [...orchardLayout.beds, ...orchardLayout.bales, ...orchardLayout.hedges, orchardLayout.logs, orchardLayout.barrow, orchardLayout.picnic];
    for (let i = 0; i < 40000; i++) {
      if (i % 400 === 0) {
        // Begin boven op een voorwerp en probeer vandaar verder omhoog te springen.
        const { x, z } = starts[(i / 400) % starts.length]!;
        const top = Math.max(...orchard.colliders.filter((c) => isOver(c, x, z, 0) && c.height <= 1).map((c) => c.height));
        state = { ...spawnPigeon(orchard, 0), x, z, y: top };
      }
      const angle = Math.floor(i / 25) * 2.4 + random() * 0.4;
      state = stepPigeon(state, { ...NO_INPUT, moveX: Math.sin(angle), moveZ: Math.cos(angle), jump: random() < 0.3, sprint: random() < 0.5 }, orchard);
      if (state.y <= groundHeight(state.x, state.z, state.y, orchard) + 1e-9) highest = Math.max(highest, state.y);
    }
    expect(highest).toBeGreaterThan(0.8);
    expect(highest).toBeLessThanOrEqual(2 * orchardLayout.bale.height + 1e-9);
  });

  it('elke uitzondering wordt echt gebruikt', () => {
    const used = new Set<unknown>();
    for (const part of [root, orchardRoot]) part.traverse((object) => used.add(object.userData.loose));
    for (const why of Object.keys(LOOSE)) expect(used, `"${why}" kan weg uit src/maps/loose.ts`).toContain(why);
  });

  it('het vangnet merkt een vergeten voorwerp op, in de tuin en in de keuken', () => {
    for (const [x, z] of [[0, 2], [8, 2.5]] as const) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3));
      crate.name = 'krat';
      crate.position.set(x, garden.terrain(x, z) + 0.15, z);
      expect(findGaps(crate).join()).toContain('krat is niet solide');
      crate.userData.loose = 'zomaar';
      expect(findGaps(crate).join()).toContain('"zomaar" staat niet in');
    }
  });

  it('het vangnet merkt elk voorwerp op waarvan de botsvorm ontbreekt', () => {
    const bare = { ...garden, colliders: garden.colliders.filter((c) => c.height >= layout.house.eaves) };
    const missing = findGaps(root, bare).join('\n');
    for (const name of ['hangmat', 'plant', 'rieten stoel', 'statafel', 'lantaarn', 'bloempot', 'bankje', 'zandbak', 'voerbak', 'bordje', 'bord met de kamercode', 'rek aan de muur', 'pan', 'fruitschaal', 'plank met kopjes', 'vensterbank']) {
      expect(missing, name).toContain(name);
    }
  });
});

describe('een nieuw voorwerp', () => {
  const crate = { name: 'krat', x: 1, z: 2, parts: [block('wood', [0.6, 0.4, 0.2], [0, 0, 0])] };

  it('is vanzelf solide, ook gedraaid', () => {
    const map = { ...garden, terrain: () => 0, colliders: collidersOf({ ...crate, turn: Math.PI / 4 }) };
    // Langs de lange kant van het gedraaide blok sta je erin, dwars erop is er ruimte.
    expect(resolveCollisions(1.15, 1.85, PIGEON_RADIUS, map)).not.toEqual({ x: 1.15, z: 1.85 });
    expect(resolveCollisions(1.25, 2.25, PIGEON_RADIUS, map)).toEqual({ x: 1.25, z: 2.25 });
  });

  it('is alleen met een reden niet solide', () => {
    expect(collidersOf({ ...crate, parts: [block('wood', [1, 1, 1], [0, 0, 0], { loose: 'leaves' })] })).toEqual([]);
  });

  it('staat op de heuvel waar je hem neerzet', () => {
    const [low] = collidersOf(crate);
    const [high] = collidersOf(crate, 0.2);
    expect(high!.height).toBeCloseTo(low!.height + 0.2);
  });
});

const { hammock } = layout;
const go = (moveX: number, moveZ: number, more: Partial<PigeonInput> = {}): PigeonInput => ({ ...NO_INPUT, moveX, moveZ, ...more });
const at = (x: number, z: number, y = garden.terrain(x, z)): PigeonState => ({ ...spawnPigeon(garden, 0), x, z, y });
const steps = (state: PigeonState, input: PigeonInput, count: number) => {
  const states = [state];
  for (let i = 0; i < count; i++) states.push(stepPigeon(states.at(-1)!, input, garden));
  return states;
};
const last = (states: PigeonState[]) => states.at(-1)!;

describe('hangmat', () => {
  const low = cloth.height(0);
  const inCloth = (s: PigeonState) => Math.abs(s.z - hammock.z) < 0.55 && s.y >= low - 0.01;

  /** Springt vanaf de zijkant het doek in en laat de toetsen boven het doek los. */
  function hopIn(x: number, side: number, sprint = false): PigeonState {
    let state = at(x, hammock.z + side);
    for (let i = 0; i < 60; i++) {
      const arrived = Math.abs(state.z - hammock.z) < 0.3;
      state = stepPigeon(state, { ...go(0, arrived ? 0 : -side, { sprint }), jump: i === 0 }, garden);
    }
    return state;
  }

  it('kun je van beide kanten in springen, en dan blijf je liggen', () => {
    for (const side of [-1, 1]) {
      for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) {
        for (const sprint of [false, true]) {
          const state = hopIn(hammock.x + x, side, sprint);
          expect(inCloth(state), `x ${x}, kant ${side}`).toBe(true);
          expect(last(steps(state, NO_INPUT, 60))).toMatchObject({ x: state.x, y: state.y, z: state.z });
        }
      }
    }
  });

  it('schiet je er niet onderdoor als je er vlak naast springt, ook niet rennend', () => {
    for (const side of [-1, 1]) {
      for (const x of [-0.7, -0.6, -0.3, 0, 0.3, 0.55, 0.7]) {
        for (const distance of [0.6, 0.65, 0.7, 0.8, 1]) {
          for (const speed of [0, 1.7, 2.8]) {
            let state: PigeonState = { ...at(hammock.x + x, hammock.z + side * distance), vz: -side * speed };
            for (let i = 0; i < 60; i++) {
              const arrived = Math.abs(state.z - hammock.z) < 0.3;
              state = stepPigeon(state, { ...go(0, arrived ? 0 : -side, { sprint: speed > 2 }), jump: i === 0 }, garden);
            }
            expect(inCloth(state), `x ${x}, kant ${side}, afstand ${distance}, snelheid ${speed}`).toBe(true);
          }
        }
      }
    }
  });

  it('volgt de ronding als je er in de lengte doorheen loopt, en springen kan daar ook', () => {
    for (const side of [-1, 1]) {
      const states = [hopIn(hammock.x, 1)];
      while ((last(states).x - hammock.x) * side < 0.9 && states.length < 60) states.push(stepPigeon(last(states), go(side, 0), garden));
      const end = last(states);
      expect(end.y).toBeGreaterThan(low + 0.3);
      for (const [i, s] of states.entries()) if (i) expect(s.y - states[i - 1]!.y).toBeLessThanOrEqual(0.1);
      expect(Math.max(...steps(end, go(0, 0, { jump: true }), 12).map((s) => s.y))).toBeGreaterThan(end.y + 0.5);
      // En weer terug naar het laagste punt.
      expect(Math.min(...steps(end, go(-side, 0), 30).map((s) => s.y))).toBeCloseTo(low, 1);
    }
  });

  it('kun je onderdoor lopen, en springend stoot je je kop', () => {
    for (const side of [-1, 1]) {
      for (const x of [-0.9, -0.4, 0, 0.4, 0.9]) {
        const end = last(steps(at(hammock.x + x, hammock.z + side * 0.8), go(0, -side), 40));
        expect((hammock.z - end.z) * side).toBeGreaterThan(0.6);
        expect(end.y).toBe(garden.terrain(end.x, end.z));
      }
    }
    for (const s of steps(at(hammock.x, hammock.z), go(0, 0, { jump: true }), 60)) {
      expect(s.y + PIGEON_HEIGHT).toBeLessThanOrEqual(low - 0.04 + 1e-9);
      expect(s.x).toBeCloseTo(hammock.x);
    }
  });

  it('laat je er weer uit, naar alle kanten', () => {
    for (let i = 0; i < 16; i++) {
      const [x, z] = [Math.sin(i * 0.4), Math.cos(i * 0.4)];
      let state = hopIn(hammock.x, 1);
      for (let n = 0; n < 120; n++) state = stepPigeon(state, go(x, z, { jump: n > 40 && n % 25 === 0 }), garden);
      expect(Math.hypot(state.x - hammock.x, state.z - hammock.z), `richting ${i}`).toBeGreaterThan(0.6);
    }
  });

  it('houdt de camera uit het doek, van boven en van onderen', () => {
    for (const [y, pitch] of [[low + 0.3, 0.3], [low + 0.3, -0.6], [0.3, 0.3], [0.3, 0.9]] as const) {
      for (let i = 0; i < 12; i++) {
        const direction = { x: Math.sin(i / 2) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(i / 2) * Math.cos(pitch) };
        const distance = cameraDistance(garden, { x: hammock.x, y, z: hammock.z }, direction, 2);
        const [x, height, z] = [hammock.x + direction.x * distance, y + direction.y * distance, hammock.z + direction.z * distance];
        const inside = garden.colliders.some((c) => c.cloth && height < c.height && height > c.base! && isOver(c, x, z, 0));
        expect(inside).toBe(false);
      }
    }
  });
});

describe('zitten en staan', () => {
  it('je springt op de zitting van de stoel, maar niet door de rugleuning', () => {
    const { chair } = layout;
    const [x, z] = [Math.sin(0.9), Math.cos(0.9)];
    const front = at(chair.x + x * 0.95, chair.z + z * 0.95);
    const seated = last(steps(stepPigeon(front, go(-x, -z, { jump: true }), garden), go(-x, -z), 40));
    expect(seated.y).toBeCloseTo(0.5, 2);
    expect(Math.hypot(seated.x - chair.x, seated.z - chair.z)).toBeLessThan(0.35);
    const behind = last(steps(at(chair.x - x * 0.75, chair.z - z * 0.75), go(x, z), 40));
    expect((behind.x - chair.x) * x + (behind.z - chair.z) * z).toBeLessThan(0);
  });
});

describe('overal', () => {
  const inside = (c: Collider, s: PigeonState) => s.y < c.height - (c.cloth ? 0.16 : 0.03) && s.y + PIGEON_HEIGHT > (c.base ?? 0) + 0.03 && isOver(c, s.x, s.z, 0);

  it.each([
    ['de tuin', () => spawnPigeon(garden, 0)],
    ['de hoek bij de hangmat', () => at(hammock.x, hammock.z + 0.8)],
    ['de keuken', () => at(8, 2.6)],
    ['het aanrecht', () => at(10.3, 3, layout.house.kitchen.counter.top)],
  ])('ren en spring je door %s zonder vast te komen zitten', (_, start) => {
    let state = start();
    let seed = 41;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 9000; i++) {
      // Nu en dan opnieuw beginnen, zodat elke plek genoeg aan de beurt komt.
      if (i % 900 === 0) state = start();
      const angle = Math.floor(i / 25) * 2.4 + random() * 0.3;
      state = stepPigeon(state, go(Math.sin(angle), Math.cos(angle), { jump: random() < 0.15, sprint: i % 200 < 100 }), garden);
      expect(garden.colliders.some((c) => inside(c, state)), `in een voorwerp op ${state.x}, ${state.y}, ${state.z}`).toBe(false);
      if (i % 90) continue;
      // Van elke plek kom je binnen een paar tellen weer weg.
      const away = Array.from({ length: 8 }, (_, n) => {
        let s = state;
        for (let k = 0; k < 2 / STEP; k++) s = stepPigeon(s, go(Math.sin((n * Math.PI) / 4), Math.cos((n * Math.PI) / 4), { jump: k % 20 === 0 }), garden);
        return Math.hypot(s.x - state.x, s.z - state.z);
      });
      expect(Math.max(...away), `vast op ${state.x}, ${state.y}, ${state.z}`).toBeGreaterThan(0.5);
    }
  });

  it('loop je vanaf het kleed naar alle voerbakken en het bord', () => {
    for (const item of garden.interactables) {
      let state = spawnPigeon(garden, 0);
      let reached = false;
      for (let i = 0; i < 240 && !reached; i++) {
        state = stepPigeon(state, go(item.x - state.x, item.z - state.z), garden);
        reached = nearestInteractable(garden, state.x, state.z)?.id === item.id;
      }
      expect(reached, item.id).toBe(true);
      expect(state.y).toBeLessThanOrEqual(groundHeight(state.x, state.z, state.y, garden) + 1e-9);
    }
  });
});
