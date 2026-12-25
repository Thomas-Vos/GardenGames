import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { limb, scatter, type Spot } from './foliage';
import { Lawn } from './lawn';
import { areaOf, awayFrom, growsAround, type Area, type Rect } from './lawnMap';
import { clay, firedTone, flagstone, toned, wornRect } from './masonry';
import { inMetres } from './metric';
import { patchwork } from './patchwork';
import { plants } from './plants';
import { quality } from './quality';
import { softGround } from './softGround';
import { surface } from './surface';
import { seededRandom } from './textures';

const { bounds, house, passage, start, terrace, apron, strip, beds, trees } = falconLayout;
const { left, back, right } = house;
const { terrain } = falcon;
const { smoothstep } = THREE.MathUtils;

/** De tegels in de doorgang lopen aan beide kanten een stukje door. */
const lane: Rect = { minX: left.minX - 0.25, maxX: terrace.minX, minZ: passage.minZ, maxZ: passage.maxZ };

/** Het pad als een vloeiende lijn van punten. */
const pathLine = new THREE.CatmullRomCurve3(falconLayout.path.points.map(([x, z]) => new THREE.Vector3(x, 0, z))).getSpacedPoints(70);
const pathArea = (width: number): Area => ({ kind: 'line', points: pathLine, width });

/** Karrensporen in de strook: twee groeven die samen slingeren. */
const rutAt = (z: number) => -7.2 + 0.16 * Math.sin(z * 0.62) + 0.07 * Math.sin(z * 1.7 + 1);
const RUT = { apart: 0.34, wide: 0.13 };

/** De strook loopt langs het huis van hek tot muur, en loopt daarvoorbij schuin uit in het gras. */
function inStrip(x: number, z: number): number {
  const past = Math.max(0, z - left.maxZ + 0.1);
  const room = 0.6 * (1 - smoothstep(past, 0, 0.7));
  return Math.min(x - strip.minX - past * 0.35 + room, strip.maxX - past ** 2 * 0.75 - x + room, strip.maxZ + 0.2 + 0.2 * Math.sin(x * 2.3) - z);
}

/** Vloeiende bulten van -1 tot 1. */
const bumps = (x: number, z: number) => 0.6 * Math.sin(x * 3.1 + 1.7 * Math.sin(z * 1.9)) * Math.cos(z * 2.7 - x * 0.8) + 0.4 * Math.sin(x * 7.3 - z * 5.9);

export function buildGround(root: THREE.Object3D): void {
  const random = seededRandom(97);
  const between = (from: number, to: number) => from + (to - from) * random();
  const { detail, tier } = quality();
  const fine = tier !== 'laag';
  const soil = new THREE.Group();
  soil.name = 'grond';
  soil.userData.apart = true;
  root.add(soil);
  const flat = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  buildSoil();
  buildPath();
  buildPaving();
  buildLitter();
  buildLawn();

  function buildSoil(): void {
    const [bare, damp, moss] = ['#ffffff', '#8d7a70', '#7d9460'].map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color];
    const tone = new THREE.Color();
    const rut = (x: number, z: number) => Math.exp(-(((Math.abs(x - rutAt(z)) - RUT.apart) / RUT.wide) ** 2) * 2.2) * smoothstep(z, -4.6, -3.2);
    soil.add(softGround('roodzand', {
      ...strip, maxZ: strip.maxZ + 0.6, step: fine ? 0.08 : 0.2, terrain, inward: inStrip,
      lift: (x, z) => 0.014 + 0.007 * bumps(x, z) - 0.013 * rut(x, z) + 0.006 * Math.exp(-(((Math.abs(x - rutAt(z)) - RUT.apart - 0.17) / 0.07) ** 2)),
      tone: (x, z) => {
        // Langs de muur en het hek, waar niemand loopt, wordt het groen.
        const edge = Math.min(x - strip.minX, z < left.maxZ ? strip.maxX - x : 9, z - strip.minZ);
        const green = (1 - smoothstep(edge + 0.18 * bumps(x * 1.7, z * 1.7), 0.05, 0.6)) * 0.8 + 0.3 * smoothstep(bumps(x * 0.7 + 4, z * 0.7), 0.4, 0.85);
        return tone.copy(bare).lerp(damp, 0.75 * rut(x, z)).lerp(moss, Math.min(1, green)).multiplyScalar(0.94 + 0.1 * bumps(x * 0.5, z * 0.6));
      },
    }, { soft: 0.1, wild: 0.4, patches: 0.2 }));

    // Losse tuinaarde in de borders, en een smalle rand langs de muren waar het gras het opgeeft.
    const [front, wall] = [0.2, 0.12];
    const borders: readonly (readonly [Rect, number])[] = [
      ...beds.map((bed) => [bed, 0.022] as const),
      [{ minX: left.minX, maxX: left.maxX + wall, minZ: left.maxZ, maxZ: left.maxZ + front }, 0.01],
      [{ minX: left.maxX, maxX: left.maxX + wall, minZ: passage.maxZ + 0.1, maxZ: left.maxZ + 0.1 }, 0.01],
      [{ minX: right.minX - wall, maxX: right.minX, minZ: terrace.maxZ, maxZ: right.maxZ + 0.1 }, 0.01],
      [{ minX: right.minX - wall, maxX: apron.minX, minZ: right.maxZ, maxZ: right.maxZ + front }, 0.01],
      [{ minX: apron.maxX, maxX: bounds.maxX, minZ: right.maxZ, maxZ: right.maxZ + front }, 0.01],
      [{ minX: left.maxX, maxX: terrace.minX, minZ: back.maxZ, maxZ: back.maxZ + 0.35 }, 0.01],
    ];
    for (const [area, high] of borders) {
      const box = areaOf(area);
      const inward = (x: number, z: number) => -awayFrom(box, x, z);
      soil.add(softGround('aarde', {
        minX: area.minX - 0.1, maxX: area.maxX + 0.1, minZ: area.minZ - 0.1, maxZ: area.maxZ + 0.1, step: 0.09, terrain, inward,
        lift: (x, z) => 0.005 + (high - 0.005) * smoothstep(inward(x, z), 0, 0.25) + 0.003 * bumps(x * 2, z * 2),
      }, { soft: 0.05, wild: 0.2 }));
    }

    // Onder de heg en langs het hek hoopt het blad uit het bos zich op, en onder de bomen blijft het liggen.
    const drifts: readonly (readonly [Rect, (x: number, z: number) => number])[] = [
      [{ minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.maxZ - 0.75, maxZ: bounds.maxZ }, (x, z) => z - (bounds.maxZ - 0.4 - 0.18 * bumps(x * 0.4, 2))],
      [{ minX: bounds.maxX - 0.7, maxX: bounds.maxX, minZ: right.maxZ, maxZ: bounds.maxZ }, (x, z) => x - (bounds.maxX - 0.3 - 0.15 * bumps(z * 0.5, 5))],
      [{ minX: bounds.minX, maxX: bounds.minX + 0.8, minZ: bounds.minZ, maxZ: bounds.maxZ }, (x, z) => bounds.minX + 0.34 + 0.2 * bumps(z * 0.45, 7) - x],
      [{ minX: bounds.minX, maxX: left.minX, minZ: bounds.minZ, maxZ: bounds.minZ + 0.9 }, (x, z) => bounds.minZ + 0.42 + 0.2 * bumps(x * 0.6, 3) - z],
      ...trees.map(({ x, z, size }) => [{ minX: x - 0.75, maxX: x + 0.75, minZ: z - 0.75, maxZ: z + 0.75 }, (px: number, pz: number) => 0.46 * size + 0.1 * bumps(px * 1.3, pz * 1.3) - Math.hypot(px - x, pz - z)] as const),
    ];
    for (const [area, inward] of drifts) {
      const inside = { minX: Math.max(area.minX, bounds.minX), maxX: Math.min(area.maxX, bounds.maxX), minZ: Math.max(area.minZ, bounds.minZ), maxZ: Math.min(area.maxZ, bounds.maxZ) };
      soil.add(softGround('bosgrond', { ...inside, step: 0.1, terrain, inward, lift: (x, z) => 0.016 + 0.004 * bumps(x * 2, z * 2) }, { soft: 0.09, wild: 0.36, tint: '#d8cfc0' }));
    }
  }

  /** Het schelpenpad ligt verzonken in het gras, met een rand van aarde eromheen. */
  function buildPath(): void {
    const { width } = falconLayout.path;
    const way = pathArea(0);
    const box = new THREE.Box3().setFromPoints(pathLine).expandByScalar(width);
    const area = { minX: box.min.x, maxX: box.max.x, minZ: pathLine[0]!.z, maxZ: box.max.z };
    const wander = (x: number, z: number) => 0.035 * bumps(x * 0.9, z * 0.9);
    // Hoogte, rand en kleur vragen steeds naar dezelfde plek.
    let known = { x: NaN, z: NaN, away: 0 };
    const across = (x: number, z: number) => {
      if (known.x !== x || known.z !== z) known = { x, z, away: awayFrom(way, x, z) + wander(x, z) };
      return known.away;
    };
    const tone = new THREE.Color();
    soil.add(softGround('aarde', { ...area, step: 0.11, terrain, inward: (x, z) => Math.min(width / 2 + 0.07 - across(x, z), 0.12 - inStrip(x, z)), lift: () => 0.005 }, { soft: 0.05, wild: 0.16 }));
    const shells = softGround('schelpenpad', {
      ...area, step: fine ? 0.07 : 0.16, terrain,
      // In de strook raakt het pad langzaam onder het zand.
      inward: (x, z) => Math.min(width / 2 - 0.02 - across(x, z), 0.5 - inStrip(x, z) * 0.6),
      lift: (x, z) => 0.009 + 0.011 * (1 - smoothstep(across(x, z), 0.05, width / 2)) + 0.002 * bumps(x * 3, z * 3),
      // Waar iedereen loopt zijn de schelpen fijngetrapt.
      tone: (x, z) => tone.setScalar(0.92 - 0.14 * Math.exp(-((across(x, z) / 0.14) ** 2)) + 0.07 * bumps(x * 0.8, z * 0.8)),
    }, { soft: 0.06, wild: 0.13 });
    shells.renderOrder += 0.1;
    soil.add(shells);
  }

  /** Flagstones van hardsteen op het terras, en oude klinkers in de doorgang en voor de garage. Elke steen ligt los. */
  function buildPaving(): void {
    const stones: THREE.BufferGeometry[] = [];
    const lay = (into: THREE.BufferGeometry[], w: number, d: number, x: number, z: number, turn: number, top: number, cuts: number, tone: THREE.Color) => {
      const stone = inMetres(flagstone(wornRect(w, d, random, fine ? cuts : 0, cuts ? 0.003 : 0.0012), 0.03, cuts ? 0.007 : 0.005), 'flat', true);
      into.push(toned(stone.rotateY(turn + between(-0.006, 0.006)).rotateX(between(-0.006, 0.006)).rotateZ(between(-0.006, 0.006)).translate(x, top + between(-0.003, 0.003), z), tone));
    };

    // Een wild verband van grote en kleine stukken.
    const [columns, rows] = [14, 13];
    const [w, d] = [(terrace.maxX - terrace.minX) / columns, (terrace.maxZ - terrace.minZ) / rows];
    const taken = new Set<number>();
    const isFree = (c: number, r: number, wide: number, deep: number) => {
      if (c + wide > columns || r + deep > rows) return false;
      for (let i = 0; i < wide; i++) for (let j = 0; j < deep; j++) if (taken.has((r + j) * columns + c + i)) return false;
      return true;
    };
    const sizes = [[3, 2], [2, 3], [2, 2], [3, 3], [4, 2], [2, 1], [1, 2], [1, 1]] as const;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        if (taken.has(r * columns + c)) continue;
        const first = Math.floor(random() * 5);
        const [wide, deep] = [...sizes.slice(first, 5), ...sizes.slice(0, first), ...sizes.slice(5)].find(([a, b]) => isFree(c, r, a, b))!;
        for (let i = 0; i < wide; i++) for (let j = 0; j < deep; j++) taken.add((r + j) * columns + c + i);
        const warm = between(-0.06, 0.1);
        lay(stones, wide * w - 0.014, deep * d - 0.014, terrace.minX + (c + wide / 2) * w, terrace.minZ + (r + deep / 2) * d, 0, 0.019, 4, new THREE.Color(1.3 + warm, 1.2, 1.06 - warm).multiplyScalar(between(0.8, 1.2)));
      }
    }
    flat(mergeGeometries(stones), surface('hardsteen', { vertexColors: true, patches: 0.25, relief: 0.35 }));

    const bricks: THREE.BufferGeometry[] = [];
    const [long, thin] = [0.2, 0.1];
    const inRect = ({ minX, maxX, minZ, maxZ }: Rect, x: number, z: number) => x > minX && x < maxX && z > minZ && z < maxZ;
    // Halfsteensverband dwars door de doorgang.
    for (let row = 0, x = lane.minX + thin / 2; x < lane.maxX; x += thin, row++) {
      for (let z = lane.minZ - (row % 2 ? thin : 0) + long / 2; z < lane.maxZ + thin; z += long) {
        const [z0, z1] = [Math.max(lane.minZ, z - long / 2), Math.min(lane.maxZ, z + long / 2)];
        if (z1 - z0 < 0.05 || (x < lane.minX + 0.12 && random() < 0.35)) continue;
        lay(bricks, thin - 0.009, z1 - z0 - 0.009, x, (z0 + z1) / 2, 0, 0.016, 0, firedTone(random));
      }
    }
    // Keperverband voor de garage, aan de randen afgebrokkeld.
    for (let i = -14; i < 30; i++) {
      for (let j = -14; j < 30; j++) {
        const turnOf = THREE.MathUtils.euclideanModulo(i - j, 4);
        if (turnOf !== 0 && turnOf !== 3) continue;
        const lies = turnOf === 0;
        const [x, z] = [apron.minX + (i + (lies ? 1 : 0.5)) * thin, apron.minZ + (j + (lies ? 0.5 : 1)) * thin];
        if (!inRect(apron, x, z) || (z > apron.maxZ - 0.08 && random() < 0.3)) continue;
        lay(bricks, lies ? long - 0.008 : thin - 0.008, lies ? thin - 0.008 : long - 0.008, x, z, 0, 0.017, 0, firedTone(random));
      }
    }
    flat(mergeGeometries(bricks), clay());

    // Sprieten en mos in de voegen en langs de randen.
    const tufts: Spot[] = [];
    const sprout = (x: number, z: number, size: number) => tufts.push({ at: new THREE.Vector3(x, terrain(x, z) + 0.004, z), size: size * between(0.7, 1.2) });
    for (let i = 0; i < 12 * detail; i++) sprout(terrace.minX + Math.round(between(0, columns)) * w, between(terrace.minZ + 0.4, terrace.maxZ), 0.28);
    for (let i = 0; i < 14 * detail; i++) sprout(between(terrace.minX, terrace.maxX), terrace.maxZ + between(-0.03, 0.06), 0.42);
    for (let i = 0; i < 12 * detail; i++) sprout(between(apron.minX - 0.05, apron.maxX + 0.05), apron.maxZ + between(-0.06, 0.05), 0.4);
    for (let i = 0; i < 10 * detail; i++) sprout(random() < 0.5 ? between(lane.minX - 0.1, lane.minX + 0.25) : between(left.maxX + 0.05, lane.maxX), random() < 0.5 ? lane.minZ - 0.02 : lane.maxZ + 0.02, 0.4);
    // Onkruid aan de voet van de muren.
    for (let i = 0; i < 10 * detail; i++) sprout(between(left.minX + 0.1, left.maxX - 0.1), left.maxZ + between(0.05, 0.14), 0.6);
    for (let i = 0; i < 12 * detail; i++) sprout(between(right.minX + 0.1, apron.minX - 0.2), right.maxZ + between(0.05, 0.14), 0.6);
    for (let i = 0; i < 9 * detail; i++) sprout(between(apron.maxX + 0.2, bounds.maxX - 0.1), right.maxZ + between(0.05, 0.14), 0.6);
    for (let i = 0; i < 12 * detail; i++) sprout(left.minX - between(0.05, 0.2), random() < 0.25 ? between(-7.2, -4.1) : between(-2.5, 2.7), 0.62);
    for (let i = 0; i < 13 * detail; i++) sprout(bounds.minX + between(0.06, 0.22), between(bounds.minZ + 0.2, bounds.maxZ - 0.2), 0.75);
    for (let i = 0; i < 10 * detail; i++) sprout(between(bounds.minX + 0.2, left.minX - 0.2), bounds.minZ + between(0.06, 0.2), 0.75);
    const weeds = plants('grasrand', tufts);
    // Zo laag bij de grond zie je hun schaduw niet.
    weeds.traverse((part) => { part.castShadow = false; });
    weeds.name = 'onkruid';
    patchwork(weeds, (x, z) => (x < left.minX ? 'strook' : z < right.maxZ - 0.1 && x > left.maxX ? 'patio' : 'gras'));
    root.add(weeds);
  }

  /** Steentjes, wortels en gevallen takken. Alles is zo plat dat je eroverheen loopt. */
  function buildLitter(): void {
    const pebble = inMetres(new THREE.IcosahedronGeometry(0.02, 1).scale(1.1, 0.7, 0.85));
    const pebbles: Spot[] = Array.from({ length: Math.round(95 * detail) }, (_, i): Spot => {
      const [x, z] = i % 5 ? [between(strip.minX + 0.3, strip.maxX - 0.2), between(strip.minZ + 0.3, strip.maxZ - 0.6)] : [between(-0.5, 3.4), between(-0.9, 1.7)];
      const size = 0.35 + 1.1 * random() ** 2.5;
      return { at: new THREE.Vector3(x, terrain(x, z) + 0.012 - 0.006 * size, z), spin: random() * 6.28, size, tint: new THREE.Color().setScalar(between(0.75, 1.15)) };
    });
    root.add(scatter(pebble, surface('kei'), pebbles, false));

    const bark = surface('schors', { tint: '#cbbfae' });
    const stick = (path: readonly THREE.Vector3[], thick: number, thin: number, sides: number) => {
      const mesh = new THREE.Mesh(limb(path, (i) => THREE.MathUtils.lerp(thick, thin, i / (path.length - 1)), sides, bark), bark);
      mesh.receiveShadow = true;
      root.add(mesh);
    };
    // Wortels die van elke boom weglopen en in de grond verdwijnen.
    for (const { x, z, size } of trees) {
      const count = 5;
      for (let r = 0; r < count; r++) {
        let heading = (r / count) * Math.PI * 2 + between(-0.4, 0.4);
        const reach = between(0.55, 1.05) * size;
        const steps = 9;
        const path: THREE.Vector3[] = [];
        let [px, pz] = [x + Math.sin(heading) * 0.2 * size, z + Math.cos(heading) * 0.2 * size];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          path.push(new THREE.Vector3(px, terrain(px, pz) + 0.004 - 0.03 * t * t, pz));
          heading += between(-0.28, 0.28);
          [px, pz] = [px + (Math.sin(heading) * reach) / steps, pz + (Math.cos(heading) * reach) / steps];
        }
        stick(path, 0.022, 0.008, 8);
      }
    }
    // Takjes uit het bos.
    for (let i = 0; i < 42 * detail; i++) {
      const [x, z] = i % 3 ? [between(strip.minX + 0.15, strip.maxX - 0.3), between(strip.minZ + 0.2, strip.maxZ)] : [between(-9, 9), between(6.2, 7.3)];
      const [heading, long] = [random() * 6.28, between(0.08, 0.34)];
      const thick = between(0.003, 0.006);
      stick(Array.from({ length: 4 }, (_, k) => {
        const [px, pz] = [x + Math.sin(heading + 0.12 * k) * long * (k / 3), z + Math.cos(heading + 0.12 * k) * long * (k / 3)];
        return new THREE.Vector3(px, terrain(px, pz) + 0.014 + thick, pz);
      }), thick, thick * 0.5, 5);
    }
  }

  /** Gras, niet door pad, tegels en voorwerpen heen. Op kale grond staat er hier en daar een spriet. */
  function buildLawn(): void {
    const thin = { density: 0.1, height: 0.045, dryness: 0.35 };
    const middle = Array.from({ length: 14 }, (_, i) => ({ x: rutAt(-3.4 + i * 0.55), z: -3.4 + i * 0.55 }));
    root.add(new Lawn({
      bounds,
      terrain,
      bare: [...[terrace, apron, lane].map((area) => areaOf(area, -0.02)), areaOf(start), pathArea(falconLayout.path.width - 0.1)],
      obstacles: falcon.colliders.filter(growsAround),
      patches: [
        // De strook loopt schuin uit in het gras, met een groene rug tussen de karrensporen.
        { ...thin, area: areaOf({ ...strip, maxZ: left.maxZ }), soft: 0.3 },
        { ...thin, area: areaOf({ minX: strip.minX + 0.3, maxX: strip.maxX - 0.9, minZ: left.maxZ - 0.5, maxZ: strip.maxZ + 0.2 }), soft: 0.8 },
        { density: 0.4, height: 0.04, dryness: 0.2, area: { kind: 'line', points: middle, width: 0.18 }, soft: 0.3 },
        ...beds.map((bed) => ({ ...thin, density: 0.05, area: areaOf(bed), soft: 0.2 })),
        // Onder een boom en onder de heg krijgt het gras te weinig licht.
        ...trees.map(({ x, z, size }) => ({ density: 0.55, height: 0.05, dryness: -0.3, area: { kind: 'circle' as const, x, z, r: 0.75 * size }, soft: 0.7 })),
        { density: 0.35, height: 0.07, dryness: -0.35, area: areaOf({ minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.maxZ - 0.35, maxZ: bounds.maxZ }), soft: 0.5 },
        // Platgelopen voor de garage en waar het pad op het terras komt.
        { density: 0.6, height: 0.028, dryness: 0.4, area: { kind: 'circle', x: start.door.x, z: apron.maxZ + 0.25, r: 0.7 }, soft: 0.7 },
        { density: 0.55, height: 0.03, dryness: 0.3, area: { kind: 'circle', x: 0.85, z: -0.8, r: 0.5 }, soft: 0.5 },
      ],
      // Uit het bos waait dor blad aan, vooral op de strook.
      flora: {
        trees,
        litter: [
          { ...strip, count: 420 }, { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.maxZ - 1.6, maxZ: bounds.maxZ - 0.1, count: 150 },
          ...beds.map((bed) => ({ ...bed, count: 60 })),
        ],
      },
      seed: 37,
    }));
  }
}
