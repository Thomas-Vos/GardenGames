import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { falcon } from '../src/maps/falcon';
import { falconLayout } from '../src/maps/falconLayout';
import { falconThings } from '../src/maps/falconThings';
import { garden, layout, openGarden } from '../src/maps/garden';
import { cloth } from '../src/maps/gardenThings';
import { hideHouse } from '../src/maps/hideHouse';
import { hideHouseThings } from '../src/maps/hideHouseThings';
import { LOOSE } from '../src/maps/loose';
import { orchard, orchardLayout, petrykOrchard } from '../src/maps/orchard';
import { block, collidersOf } from '../src/maps/thing';
import type { Collider, GameMap } from '../src/maps/types';
import { yard } from '../src/maps/yard';
import { yardLayout } from '../src/maps/yardLayout';
import { yardThings } from '../src/maps/yardThings';
import { cameraDistance } from '../src/sim/camera';
import { nearestInteractable } from '../src/sim/interact';
import {
  JUMP_HEIGHT, NO_INPUT, PIGEON_HEIGHT, PIGEON_RADIUS, STEP, groundHeight, resolveCollisions, spawnPigeon, stepPigeon,
  type PigeonInput, type PigeonState,
} from '../src/sim/pigeon';
import { isOver } from '../src/sim/shape';
import { Lawn } from '../src/render/lawn';
import { fakeCanvas } from './fakeCanvas';

/** Zo ver mag beeld opzij en omhoog buiten zijn botsvorm steken: een plint, een klok, de rand onder een tafelblad. */
const SLACK = { side: 0.1, up: 0.07 };
/** Wat zo plat op de grond ligt, daar loop je overheen: kleed, deurmat, schaduwvlekken, gras. */
const FLAT = 0.03;
/** Doek geeft mee, en de randen krullen omhoog. */
const CLOTH_SLACK = { side: 0.1, up: 0.15 };
/** De hoogste plek waar je misschien op kunt staan is een plantje op het rek. Daarvandaan springend komt je kop hier. */
const REACH = 1.9 + JUMP_HEIGHT + PIGEON_HEIGHT;
/** In de boomgaard is de bovenste hooibaal de hoogste plek. */
const ORCHARD_REACH = 2 * orchardLayout.bale.height + JUMP_HEIGHT + PIGEON_HEIGHT;
/** In de schuurtjestuin is dat de regenton. */
const YARD_REACH = yardLayout.highest + JUMP_HEIGHT + PIGEON_HEIGHT;
/** Ook in de Valkentuin. */
const FALCON_REACH = falconLayout.highest + JUMP_HEIGHT + PIGEON_HEIGHT;
const reachOf = (map: GameMap) => (map.id === orchard.id ? ORCHARD_REACH : map.id === yard.id ? YARD_REACH : map.id === falcon.id ? FALCON_REACH : REACH);

/** Waar elk hoekpunt van een vorm staat: x, y, z achter elkaar. Bij een dier of het kindje buigt het mee met de botten. */
function cornersOf(mesh: THREE.Mesh, place: THREE.Matrix4): Float32Array {
  const { count } = mesh.geometry.attributes.position!;
  const corners = new Float32Array(count * 3);
  const corner = new THREE.Vector3();
  for (let i = 0; i < count; i++) mesh.getVertexPosition(i, corner).applyMatrix4(place).toArray(corners, i * 3);
  return corners;
}

/** Zoekt een punt van dit beeld waar een speler doorheen kan. Kijkt op elk vlak om de tien centimeter. */
function gapIn(mesh: THREE.Mesh, map: GameMap): THREE.Vector3 | null {
  if (!(mesh instanceof THREE.InstancedMesh)) return gapAt(mesh, mesh.matrixWorld, map);
  const place = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, place);
    const gap = gapAt(mesh, place.premultiply(mesh.matrixWorld), map);
    if (gap) return gap;
  }
  return null;
}

function gapAt(mesh: THREE.Mesh, place: THREE.Matrix4, map: GameMap): THREE.Vector3 | null {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const { colliders } = map;
  const reach = reachOf(map);
  const holds = (c: Collider, x: number, y: number, z: number) => {
    const slack = c.cloth ? CLOTH_SLACK : SLACK;
    return y < c.height + slack.up && y > (c.base ?? 0) - slack.up && isOver(c, x, z, slack.side);
  };
  // Buren liggen bijna altijd in dezelfde botsvorm, dus die proberen we het eerst.
  let last: Collider | undefined;
  const isGap = (x: number, y: number, z: number): boolean => {
    // Verder dan de rand van de map kom je niet.
    if (x < minX + SLACK.side || x > maxX - SLACK.side || z < minZ + SLACK.side || z > maxZ - SLACK.side) return false;
    if (y > reach || y < map.terrain(x, z) + FLAT) return false;
    if (last && holds(last, x, y, z)) return false;
    last = colliders.find((c) => holds(c, x, y, z));
    return last === undefined;
  };

  const corners = cornersOf(mesh, place);
  for (let i = 0; i < corners.length; i += 3) {
    const [x, y, z] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
    if (isGap(x, y, z)) return new THREE.Vector3(x, y, z);
  }
  const { index } = mesh.geometry;
  const count = index?.count ?? corners.length / 3;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const all = [a, b, c];
  const bounds = new THREE.Box3();
  for (let i = 0; i < count; i += 3) {
    all.forEach((corner, n) => corner.fromArray(corners, (index ? index.getX(i + n) : i + n) * 3));
    // Van een klein vlak zijn de hoeken genoeg, en die zijn al geweest.
    const steps = Math.min(150, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.1));
    if (steps <= 1) continue;
    bounds.setFromPoints(all);
    if (bounds.min.y > reach || bounds.max.x < minX || bounds.min.x > maxX || bounds.max.z < minZ || bounds.min.z > maxZ) continue;
    // Botsvormen hebben geen deuken: liggen alle hoeken in dezelfde vorm, dan ligt het hele vlak erin.
    if (colliders.some((shape) => all.every(({ x, y, z }) => holds(shape, x, y, z)))) continue;
    for (let u = 0; u <= steps; u++) {
      for (let v = 0; v <= steps - u; v++) {
        const [pa, pb, pc] = [1 - (u + v) / steps, u / steps, v / steps];
        const [x, y, z] = [a.x * pa + b.x * pb + c.x * pc, a.y * pa + b.y * pb + c.y * pc, a.z * pa + b.z * pb + c.z * pc];
        if (isGap(x, y, z)) return new THREE.Vector3(x, y, z);
      }
    }
  }
  return null;
}

/** Eén duidelijke regel voor elk voorwerp waar je doorheen kunt. */
function findGaps(root: THREE.Object3D, map: GameMap = garden): string[] {
  root.updateMatrixWorld(true);
  const gaps: string[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const why: unknown = object.userData.loose;
    if (why !== undefined) {
      if (!(String(why) in LOOSE)) gaps.push(`De uitzondering "${String(why)}" staat niet in src/maps/loose.ts.`);
      return;
    }
    const gap = gapIn(object, map);
    if (!gap) return;
    const name = object.name || object.parent?.name || `Een voorwerp zonder naam (${object.geometry.type})`;
    const at = [gap.x, gap.y, gap.z].map((n) => n.toFixed(2)).join(', ');
    gaps.push(`${name} is niet solide: op x, y, z = ${at} loop je er doorheen. Zet het voorwerp in src/maps/gardenThings.ts, of geef met markLoose een reden uit src/maps/loose.ts.`);
  });
  return gaps;
}

describe('alles is solide', () => {
  let root: THREE.Object3D;
  let orchardRoot: THREE.Object3D;
  let houseRoot: THREE.Object3D;
  let innerDoor: THREE.Object3D;
  let yardRoot: THREE.Object3D;
  let falconRoot: THREE.Object3D;

  beforeAll(async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    const { buildGardenParts } = await import('../src/render/garden');
    ({ root, innerDoor } = buildGardenParts());
    const { buildHideHouse } = await import('../src/render/hideHouse');
    houseRoot = buildHideHouse();
    const { buildOrchardParts } = await import('../src/render/orchard');
    orchardRoot = buildOrchardParts().root;
    const { buildYardParts } = await import('../src/render/yard');
    yardRoot = buildYardParts().root;
    const { buildFalconParts } = await import('../src/render/falcon');
    falconRoot = buildFalconParts().root;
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
