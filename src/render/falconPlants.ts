import * as THREE from 'three';
import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { falconThings, groundPlants } from '../maps/falconThings';
import { ballOfLeaves, type ShrubKind } from './bushes';
import { ivy } from './climbers';
import type { Spot } from './foliage';
import { patchwork } from './patchwork';
import { plants, type PlantKind } from './plants';
import { quality } from './quality';
import { seededRandom } from './textures';
import { farTrees, tree } from './trees';

const { house, beds, trees, strip, bounds, log } = falconLayout;
const { left, back, right } = house;
const { terrain } = falcon;
const things = (name: string) => falconThings.filter((thing) => thing.name === name);

/** Kleuren van de bloemen, zoals de map ze noemt. */
const BLOOM = { flower: '#d9849a', lilac: '#8f86c9' } as const;
const bloomOf = (look: string | undefined) => (look === 'flower' || look === 'lilac' ? look : undefined);

/** Bomen, struiken, borders, potten en klimop. Alles wat groeit, behalve het gras, de heg en het bos. */
export function buildPlants(garden: THREE.Object3D): void {
  const root = new THREE.Group();
  garden.add(root);
  const random = seededRandom(1301);
  const between = (from: number, to: number) => from + (to - from) * random();
  const { detail } = quality();
  const shrubs = things('struik').map((thing) => {
    const [body, bloom] = thing.parts;
    return { x: thing.x, z: thing.z, r: (body as { r: number }).r, bloom: bloomOf(bloom?.look) };
  });
  const rows = new Map<PlantKind, Spot[]>();
  const put = (kind: PlantKind, x: number, z: number, size = 1, y = terrain(x, z) - 0.004, into = rows) => {
    // Een volle border is het duurst. Op een langzaam apparaat staat er minder in, maar nooit een gat in een pot.
    if (into === rows && y < 0.3 && random() > detail + 0.1) return;
    into.set(kind, [...(into.get(kind) ?? []), { at: new THREE.Vector3(x, y, z), size: size * between(0.88, 1.12), spin: random() * 6.28 }]);
  };
  /** Planten die los in het gras staan. Alleen van varens zie je daar de schaduw; in een volle border kost die alleen maar tijd. */
  const solitary: typeof rows = new Map();
  /** Niet midden in een struik: daar zie je de plant toch niet. */
  const isOpen = (x: number, z: number, room = 0.72) => shrubs.every((shrub) => Math.hypot(shrub.x - x, shrub.z - z) > shrub.r * room);

  growTrees();
  growShrubs();
  growBorders();
  growWild();
  fillPots();
  climb();

  for (const [casts, sorts] of [[false, rows], [true, solitary]] as const) {
    for (const [kind, spots] of sorts) {
      const group = plants(kind, spots);
      group.name = kind;
      group.traverse((part) => { part.castShadow = casts && kind !== 'hosta'; });
      root.add(group);
    }
  }

  // De patio, de strook en het gras: staar je naar de ene plek, dan hoeft de andere niet getekend te worden.
  patchwork(root, (x, z) => (x < left.minX ? 'strook' : x < right.minX && z < 2.4 ? 'patio' : x < 0 ? 'gras links' : 'gras rechts'));

  function growTrees(): void {
    trees.forEach(({ x, z, size }, i) => {
      // De berk staat achteraan. Daar zie je geen losse blaadjes, dus daar is een boom voor verderop goed genoeg.
      if (i === 1) {
        const birch = farTrees([{ kind: 'berk', x, z, y: terrain(x, z), size }], 480);
        birch.name = 'boom';
        garden.add(birch);
        return;
      }
      const grown = tree({ kind: i ? 'den' : 'linde', seed: i + 2, size, leaves: 0.62 });
      grown.position.set(x, terrain(x, z), z);
      // De takken binnenin maken de schaduw en niet elk blaadje apart: dat is sneller, en zo vallen er zonnevlekken op het gras.
      const twigs = grown.children.filter((part) => part instanceof THREE.InstancedMesh);
      if (twigs.length > 2) twigs.forEach((part, k) => { part.castShadow = k > 1; });
      garden.add(grown);
    });
  }

  /**
   * De kern is waar je tegenaan botst. Hortensia's bloeien paars, rozen roze, en de rest is gewoon groen. Bloemen kosten het
   * meest, dus een struik zonder bloemen kan meer blad krijgen.
   */
  function growShrubs(): void {
    shrubs.forEach(({ x, z, r, bloom }, i) => {
      const kind: ShrubKind = bloom === 'lilac' ? 'hortensia' : bloom === 'flower' ? 'roos' : i % 2 ? 'laurier' : 'struik';
      const { core, leaves } = ballOfLeaves({ kind, radius: r, height: r * 2, bloom: bloom && BLOOM[bloom], seed: i + 3, leaves: (bloom ? (i < 8 ? 0.26 : 0.18) : 0.3) * (detail > 0.5 ? 1 : 1.3) });
      const group = new THREE.Group();
      group.name = 'struik';
      group.position.set(x, terrain(x, z) + r * 0.65, z);
      group.rotation.y = x * 3 + z;
      for (const part of leaves) part.castShadow = false;
      group.add(core, ...leaves);
      root.add(group);
    });
  }

  /** In de borders staat achteraan hoog en vooraan laag, met bodembedekkers ertussen. */
  function growBorders(): void {
    for (const [bed, front] of [[beds[0], 1], [beds[1], -1]] as const) {
      const [edge, wall] = front > 0 ? [bed.maxX, bed.minX] : [bed.minX, bed.maxX];
      // Vingerhoedskruid tussen de struiken door, tegen de achterkant.
      for (let z = bed.minZ + 0.3; z < bed.maxZ; z += between(0.95, 1.25)) put('vingerhoedskruid', wall + front * between(0.12, 0.3), z, between(0.75, 0.95));
      const line: readonly PlantKind[] = ['lavendel', 'lavendel', 'geranium', 'varen', 'lavendel', 'varen', 'hosta', 'lavendel'];
      let i = 0;
      for (let z = bed.minZ + 0.12; z < bed.maxZ - 0.08; z += between(0.23, 0.33)) {
        const x = edge - front * between(0.07, 0.17);
        const kind = line[i++ % line.length]!;
        if (groundPlants.some((other) => Math.hypot(other.x - x, other.z - z) < 0.26)) continue;
        if (isOpen(x, z)) put(kind, x, z, kind === 'hosta' ? 0.6 : kind === 'varen' ? 0.62 : 0.78);
      }
      for (let k = 0; k < 24 * detail; k++) {
        const [x, z] = [between(bed.minX + 0.05, bed.maxX - 0.03), between(bed.minZ + 0.05, bed.maxZ - 0.05)];
        if (isOpen(x, z, 0.85)) put('ondergroei', x, z, between(0.5, 0.85));
      }
    }
    groundPlants.forEach(({ x, z }, i) => put(i % 3 === 0 ? 'hosta' : 'varen', x, z, i % 3 === 0 ? 0.92 : 1, undefined, solitary));
  }

  /** Wat er vanzelf komt: varens en bosplanten langs het hek, onder de heg en tegen de oude stam. */
  function growWild(): void {
    const isFree = (x: number, z: number) => isOpen(x, z, 1) && falconThings.every((thing) => thing.name === 'struik' || Math.hypot(thing.x - x, thing.z - z) > (thing.shadow?.[0] ?? 0.4) * 0.42);
    for (let i = 0; i < 34 * detail; i++) {
      const [x, z] = [bounds.minX + between(0.1, 0.45), between(bounds.minZ + 0.2, bounds.maxZ - 0.3)];
      if (isFree(x, z)) put(i % 7 ? 'ondergroei' : 'varen', x, z, i % 7 ? between(0.6, 1) : 0.7);
    }
    for (let i = 0; i < 20 * detail; i++) {
      const [x, z] = [between(strip.minX + 0.2, left.minX - 0.15), bounds.minZ + between(0.1, 0.5)];
      if (isFree(x, z)) put(i % 6 ? 'ondergroei' : 'varen', x, z, i % 6 ? between(0.6, 1) : 0.75);
    }
    for (let i = 0; i < 48 * detail; i++) {
      const [x, z] = [between(bounds.minX + 0.3, bounds.maxX - 0.2), bounds.maxZ - between(0.06, 0.42)];
      if (isFree(x, z)) put(i % 8 ? 'ondergroei' : 'varen', x, z, i % 8 ? between(0.55, 0.95) : 0.7);
    }
    for (let i = 0; i < 16 * detail; i++) {
      const [x, z] = [bounds.maxX - between(0.08, 0.4), between(right.maxZ + 0.3, bounds.maxZ - 0.3)];
      if (isFree(x, z)) put('ondergroei', x, z, between(0.55, 0.9));
    }
    // Naast de stam, maar niet voor de openingen: daar moet je doorheen kunnen kijken.
    const [sin, cos] = [Math.sin(log.turn), Math.cos(log.turn)];
    for (const [along, side, size] of [[-0.55, 1, 0.62], [0.28, 1, 0.75], [0.7, -1, 0.55], [-0.2, -1, 0.5]] as const) {
      const across = side * (log.radius + 0.13);
      put('varen', log.x + along * cos + across * sin, log.z - along * sin + across * cos, size);
    }
  }

  /** Planten in potten en in de bak op het terras. */
  function fillPots(): void {
    things('bloempot').forEach((thing, i) => {
      const { x, z, size = 1 } = thing;
      const soil = terrain(x, z) + 0.325 * size;
      const bloom = thing.parts.map(({ look }) => bloomOf(look)).find(Boolean);
      if (i === 3 || i === 4) {
        // Twee geschoren bollen naast de garagedeur.
        const { core, leaves } = ballOfLeaves({ kind: 'buxus', radius: 0.27, seed: i, leaves: 0.42 });
        const group = new THREE.Group();
        group.name = 'bloempot';
        group.position.set(x, terrain(x, z) + 0.54, z);
        group.add(core, ...leaves);
        root.add(group);
        return;
      }
      for (let k = 0; k < (bloom === 'lilac' ? 3 : 2); k++) {
        const angle = k * 2.1 + i;
        const far = bloom === 'lilac' ? 0.1 : 0.085;
        put(bloom === 'lilac' ? 'lavendel' : 'geranium', x + Math.sin(angle) * far * size, z + Math.cos(angle) * far * size, size * 0.95, soil);
      }
    });
    for (const { x, z } of things('plantenbak')) {
      const soil = terrain(x, z) + 0.365;
      for (let i = 0; i < 5; i++) put('lavendel', x + 0.09 + between(-0.03, 0.03), z + (i - 2) * 0.225, 0.95, soil);
      for (let i = 0; i < 3; i++) put('geranium', x - 0.12 + between(-0.02, 0.02), z + (i - 1) * 0.36, 0.92, soil);
    }
  }

  /** Klimop tegen het huis. */
  function climb(): void {
    const vines: readonly (readonly [x: number, z: number, turn: number, width: number, height: number, coverage: number])[] = [
      [left.maxX, -1.35, Math.PI / 2, 2.5, 2.25, 0.72],
      [-1.43, back.maxZ, 0, 0.98, 2.2, 0.8],
      [right.minX, -0.1, -Math.PI / 2, 1.9, 2.2, 0.66],
      [left.minX, -6.3, -Math.PI / 2, 2.2, 2.3, 0.45],
    ];
    vines.forEach(([x, z, turn, width, height, coverage], i) => {
      const vine = ivy({ width, height, seed: i + 5, coverage: coverage * (detail > 0.5 ? 1 : 0.75), simple: true });
      vine.position.set(x, 0, z);
      vine.rotation.y = turn;
      vine.traverse((part) => { part.castShadow = false; });
      root.add(vine);
    });
  }
}
