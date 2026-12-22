import { gardenThings } from './gardenThings';
import { closedRooms, house, houseColliders } from './house';
import { closedDoorThings, facadeThings, kitchenThings } from './houseThings';
import { layout } from './layout';
import { createTerrain, type Hill } from './terrain';
import { MODES } from '../sim/modes';
import { collidersOf } from './thing';
import type { Collider, GameMap } from './types';

export { layout };

/**
 * Kleine glooiingen in het gras. Ze liggen tussen de voorwerpen en muren in, want daaronder
 * moet de grond vlak zijn. De tests controleren dat.
 */
const hills: Hill[] = [
  { x: 0.9, z: 2.9, height: 0.15, radius: 2 },
  { x: -3.2, z: 2.5, height: 0.22, radius: 1.95 },
  { x: 3.4, z: 2.9, height: 0.26, radius: 2 },
  { x: -2.4, z: -1.8, height: 0.22, radius: 2.1 },
  { x: 1.4, z: -2, height: 0.26, radius: 2 },
];

const { sign, bowls } = layout;
const terrain = createTerrain(hills);

const { minX, maxX, minZ, maxZ } = layout.bounds;
/** De map loopt door tot achter in de keuken. */
const bounds = { minX, maxX: house.kitchen.maxX, minZ, maxZ: house.kitchen.maxZ };

/** De keuken is dieper dan de tuin, dus de heg houdt je hier tegen in plaats van de rand van de map. */
const hedge: Collider = {
  kind: 'box',
  x: (minX + maxX) / 2,
  z: (maxZ + bounds.maxZ) / 2,
  halfW: (maxX - minX) / 2,
  halfD: (bounds.maxZ - maxZ) / 2,
  height: house.eaves,
};

/** Komt vanzelf uit de beschrijvingen: een nieuw voorwerp hoef je hier niet toe te voegen. */
const inGarden = gardenThings.flatMap((thing) => collidersOf(thing, terrain(thing.x, thing.z)));
const inHouse = [...facadeThings, ...kitchenThings].flatMap((thing) => collidersOf(thing));

/** De tuin en de keuken, zonder de dichte binnendeur. Een map waarin die open is, bouwt hierop verder. */
export const openGarden: readonly Collider[] = [...inGarden, hedge, ...houseColliders, ...inHouse];

export const garden: GameMap = {
  id: 'garden',
  bounds,
  terrain,
  colliders: [...openGarden, closedRooms, ...closedDoorThings.flatMap((thing) => collidersOf(thing))],
  interactables: [
    { id: 'sign', x: sign.x + 0.3, z: sign.z, reach: 1.1 },
    ...MODES.map(({ mode }) => ({ id: mode, ...bowls[mode], reach: 0.8 })),
    { id: 'animal', ...bowls.animal, reach: 0.8 },
    { id: 'settings', ...bowls.settings, reach: 0.8 },
    { id: 'start', ...bowls.start, reach: 0.8 },
  ],
  spawn: { x: layout.rug.x, z: layout.rug.z, radius: 0.7, yaw: 0 },
};
