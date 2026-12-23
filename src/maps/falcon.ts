import { falconLayout } from './falconLayout';
import { falconThings } from './falconThings';
import { createTerrain } from './terrain';
import { collidersOf } from './thing';
import type { Collider, PetrykMap, RoundMap } from './types';

const { bounds, house, start, passage, child, leaf, hills } = falconLayout;
const { left, back, right, overhang } = house;
const { door, wall } = start;
/** Hier spring je nooit overheen, en ook de camera kijkt er niet overheen. */
const TALL = 4;
/** De onderkant van de dakrand. Zo steekt de camera niet door de pannen. */
const UNDER_ROOF = house.eaves - 0.12;

const terrain = createTerrain(hills);

const between = (minX: number, maxX: number, minZ: number, maxZ: number, height: number, base?: number): Collider => ({
  kind: 'box', x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, halfW: (maxX - minX) / 2, halfD: (maxZ - minZ) / 2, height, ...(base === undefined ? {} : { base }),
});

const doorLeft = door.x - door.width / 2;
const doorRight = door.x + door.width / 2;
const frontInside = start.maxZ - wall;

/** Het huis is te groot voor een los voorwerp; de render tekent het met dezelfde maten. */
const buildings: Collider[] = [
  // Linkervleugel, met de doorgang erin.
  between(left.minX, left.maxX, bounds.minZ, passage.minZ, TALL),
  between(left.minX, left.maxX, passage.maxZ, left.maxZ, TALL),
  between(left.minX, left.maxX, passage.minZ, passage.maxZ, TALL, passage.height),
  // Achterhuis, en het stuk rechtervleugel achter de garage.
  between(left.maxX, bounds.maxX, bounds.minZ, back.maxZ, TALL),
  between(right.minX, bounds.maxX, back.maxZ, start.minZ, TALL),
  // De garage.
  between(start.minX, start.minX + wall, start.minZ, start.maxZ, TALL),
  between(start.maxX - wall, start.maxX, start.minZ, start.maxZ, TALL),
  between(start.minX, start.maxX, start.minZ, start.minZ + wall, TALL),
  between(start.minX, doorLeft, frontInside, start.maxZ, TALL),
  between(doorRight, start.maxX, frontInside, start.maxZ, TALL),
  between(doorLeft, doorRight, frontInside, start.maxZ, TALL, door.height),
  between(start.minX, start.maxX, start.minZ, start.maxZ, TALL, start.height),
  // De dakranden steken over.
  between(left.minX - overhang, left.maxX + overhang, bounds.minZ, left.maxZ + overhang, TALL, UNDER_ROOF),
  between(left.maxX, right.minX, bounds.minZ, back.maxZ + overhang, TALL, UNDER_ROOF),
  between(right.minX - overhang, bounds.maxX, back.maxZ, right.maxZ + overhang, TALL, UNDER_ROOF),
];

const colliders: Collider[] = [...buildings, ...falconThings.flatMap((thing) => collidersOf(thing, terrain(thing.x, thing.z)))];

const base = { id: 'falcon', bounds, terrain, interactables: [], spawn: { x: 1.4, z: 4.4, radius: 1, yaw: 0 } };

/** De Valkentuin. Elke ronde begint in de garage in de rechtervleugel. */
export const falcon: RoundMap = {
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
export const petrykFalcon: PetrykMap = {
  ...falcon,
  colliders: [...falcon.colliders, childBody],
  start: { ...falcon.start, open: { ...falcon.start.open, colliders: [...colliders, childBody] } },
  petryk: { leaf, child },
};
