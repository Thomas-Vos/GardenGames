import { createTerrain } from './terrain';
import { collidersOf } from './thing';
import type { Collider, PetrykMap, RoundMap } from './types';
import { yardLayout } from './yardLayout';
import { yardThings } from './yardThings';

const { bounds, start, outbuilding, smallShed, child, leaf, hills } = yardLayout;
const { door, wall } = start;
/** Hier spring je nooit overheen, en ook de camera kijkt er niet overheen. */
const TALL = 4;

const terrain = createTerrain(hills);

const between = (minX: number, maxX: number, minZ: number, maxZ: number, height: number, base?: number): Collider => ({
  kind: 'box', x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, halfW: (maxX - minX) / 2, halfD: (maxZ - minZ) / 2, height, ...(base === undefined ? {} : { base }),
});

const doorLeft = door.x - door.width / 2;
const doorRight = door.x + door.width / 2;
const frontInside = start.maxZ - wall;

/** Gebouwen zijn te groot voor een los voorwerp; de render tekent ze met dezelfde maten. */
const buildings: Collider[] = [
  between(start.minX, start.minX + wall, start.minZ, start.maxZ, TALL),
  between(start.maxX - wall, start.maxX, start.minZ, start.maxZ, TALL),
  between(start.minX, start.maxX, start.minZ, start.minZ + wall, TALL),
  between(start.minX, doorLeft, frontInside, start.maxZ, TALL),
  between(doorRight, start.maxX, frontInside, start.maxZ, TALL),
  between(doorLeft, doorRight, frontInside, start.maxZ, TALL, door.height),
  // Het dak loopt door tot aan het huis: daaronder zit het gangetje.
  between(start.minX - start.eaves, bounds.maxX, start.minZ - start.eaves, start.maxZ + start.eaves, TALL, start.height),
  between(bounds.minX, outbuilding.maxX, outbuilding.minZ, bounds.maxZ, TALL),
  between(smallShed.minX, smallShed.maxX, bounds.minZ, smallShed.maxZ, TALL),
];

const colliders: Collider[] = [...buildings, ...yardThings.flatMap((thing) => collidersOf(thing, terrain(thing.x, thing.z)))];

const base = { id: 'yard', bounds, terrain, interactables: [], spawn: { x: 0, z: 0, radius: 1, yaw: 0 } };

/** De schuurtjestuin. Elke ronde begint in de lange schuur naast het huis. */
export const yard: RoundMap = {
  ...base,
  colliders: [...colliders, between(doorLeft, doorRight, frontInside, start.maxZ, door.height)],
  start: {
    slots: Array.from({ length: 15 }, (_, i) => ({ x: door.x + ((i % 5) - 2) * 0.85, z: frontInside - 0.95 - Math.floor(i / 5) * 0.7 })),
    // Met de kop naar de deur.
    yaw: Math.PI,
    exit: [{ x: door.x, z: frontInside - 0.4 }, { x: door.x, z: start.maxZ + 0.8 }],
    open: { ...base, colliders },
  },
};

const childBody: Collider = { kind: 'circle', x: child.x, z: child.z, r: child.r, height: child.height };

/** Dezelfde tuin, met het slablaadje en het kindje erbij. */
export const petrykYard: PetrykMap = {
  ...yard,
  colliders: [...yard.colliders, childBody],
  start: { ...yard.start, open: { ...yard.start.open, colliders: [...colliders, childBody] } },
  petryk: { leaf, child },
};
