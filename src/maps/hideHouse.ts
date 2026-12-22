import { garden, openGarden } from './garden';
import { hideHouseThings, rooms } from './hideHouseThings';
import { house } from './house';
import { collidersOf } from './thing';
import type { HideMap, HidingSpot } from './types';

const { front, kitchen } = house;

/** Waar je je kunt verstoppen. AI-dieren zitten hier in een oefenronde, en de tests lopen ze allemaal na. */
const spots: readonly HidingSpot[] = [
  { room: 'keuken', name: 'onder de eettafel', x: 8.1, z: 4.5, y: 0 },
  { room: 'keuken', name: 'achter de keukendeur', x: 6.5, z: 3.95, y: 0 },
  { room: 'keuken', name: 'in de kartonnen doos', x: 6.62, z: 1.48, y: 0 },
  { room: 'hal', name: 'achter de jassen', x: 6.48, z: -0.05, y: 0 },
  { room: 'hal', name: 'onder het halbankje', x: 9.15, z: 0.85, y: 0 },
  { room: 'hal', name: 'in de kartonnen doos', x: 12.92, z: -0.19, y: 0 },
  { room: 'woonkamer', name: 'in de open haard', x: 8, z: -4.7, y: 0 },
  { room: 'woonkamer', name: 'onder de bank', x: 8.3, z: -2.6, y: 0 },
  { room: 'woonkamer', name: 'achter het gordijn', x: 6.49, z: -2.1, y: 0 },
  { room: 'woonkamer', name: 'boven op de boekenkast', x: 9.92, z: -4.79, y: 1.2 },
  { room: 'woonkamer', name: 'achter de grote plant', x: 9.98, z: -0.82, y: 0 },
  { room: 'slaapkamer', name: 'onder het bed', x: 12.75, z: -4.3, y: 0 },
  { room: 'slaapkamer', name: 'boven op de ladekast', x: 13.02, z: -2.6, y: 1.2 },
  { room: 'slaapkamer', name: 'in de kledingkast', x: 10.64, z: -2.7, y: 0 },
  { room: 'slaapkamer', name: 'onder het bureau', x: 10.7, z: -0.84, y: 0 },
  { room: 'slaapkamer', name: 'achter de knuffelbeer', x: 13, z: -0.82, y: 0 },
  { room: 'badkamer', name: 'boven op de linnenkast', x: 13.02, z: 3.22, y: 1.4 },
  { room: 'badkamer', name: 'in de wasmand', x: 11.28, z: 3.45, y: 0.03 },
  { room: 'badkamer', name: 'in het bad', x: 12.55, z: 5.08, y: 0.1 },
  { room: 'badkamer', name: 'achter het douchegordijn', x: 11.12, z: 5.05, y: 0 },
];

/** Dezelfde tuin als de lobby, maar met de binnendeur open en de rest van het huis erachter. */
export const hideHouse: HideMap = {
  id: 'house',
  bounds: { ...garden.bounds, maxX: rooms.hal.maxX },
  terrain: garden.terrain,
  colliders: [...openGarden, ...hideHouseThings.flatMap((thing) => collidersOf(thing))],
  interactables: [],
  // Op het kleed, met de kop naar de keukendeur.
  spawn: { ...garden.spawn, yaw: -Math.PI / 2 },
  hide: {
    inside: { minX: front, maxX: rooms.hal.maxX, minZ: house.minZ, maxZ: kitchen.maxZ },
    spots,
  },
};
