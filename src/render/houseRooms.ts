import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { hideHouse } from '../maps/hideHouse';
import { hideHouseThings, ROOM_HEIGHT, rooms, type HouseLook } from '../maps/hideHouseThings';
import { doorLeaf, house, houseColliders } from '../maps/house';
import { collidersOf, type Thing } from '../maps/thing';
import type { Collider, GameMap } from '../maps/types';
import { orchard } from '../maps/orchard';
import { yard } from '../maps/yard';
import { BARN_LIGHT } from './barn';
import type { Daylight, Indoors, Lamp, Room, Solid } from './rooms';
import { SHED_LIGHT } from './yard/sheds';

/** Kleuren van muren, vloeren en meubels: om te schilderen, en voor het licht dat ze terugkaatsen. */
export const PAINT = {
  keuken: '#e3dccd', hal: '#dcd6ca', woonkamer: '#bcc1b4', slaapkamer: '#c6c5bb', badkamer: '#e3e4df',
  wit: '#e8e4da', salie: '#8b9585', gordijn: '#a3664f', bank: '#8a9a94', kussen: '#c4a470', deken: '#6b7f97', beer: '#a5876a',
} as const;

const { wall, door, kitchen } = house;

/**
 * Ramen die alleen in het beeld bestaan: een gat in een muur waar je toch al niet doorheen kunt. De zon komt van achter het
 * huis en van de kant van de keuken, dus alleen in die twee muren schijnt hij naar binnen.
 */
export const windows = {
  keuken: { axis: 'z', at: kitchen.maxZ, from: 7.05, to: 8.95, bottom: 1.02, top: 2.2, sunny: wall },
  badkamer: { axis: 'z', at: rooms.badkamer.maxZ, from: 12.02, to: 13, bottom: 1.2, top: 2.2, sunny: wall },
  slaapkamer: { axis: 'x', at: rooms.slaapkamer.maxX, from: -4.4, to: -3.15, bottom: 0.98, top: 2.25, sunny: wall },
  /** Het glas in de voordeur, en het bovenlicht. */
  voordeur: { axis: 'x', at: rooms.hal.maxX, from: 0.32, to: 0.84, bottom: 1.02, top: 1.86, strength: 1.5 },
  bovenlicht: { axis: 'x', at: rooms.hal.maxX, from: 0.19, to: 0.97, bottom: 2.16, top: 2.46, strength: 1.5 },
  /** Aan weerszijden van de schoorsteen. */
  haardLinks: { axis: 'z', at: rooms.woonkamer.minZ, from: 6.42, to: 7.1, bottom: 0.98, top: 2.2 },
  haardRechts: { axis: 'z', at: rooms.woonkamer.minZ, from: 8.9, to: 9.56, bottom: 0.98, top: 2.2 },
  /** Deze twee staan in de map. */
  gordijn: { axis: 'x', at: rooms.woonkamer.minX, from: -2.75, to: -1.45, bottom: 0.95, top: 2.15, strength: 1.6 },
  tuinkant: { axis: 'z', at: rooms.slaapkamer.minZ, from: 10.65, to: 11.75, bottom: 1, top: 2.1 },
} satisfies Record<string, Daylight>;

/** De open keukendeur. */
const doorway: Daylight = { axis: 'x', at: kitchen.minX, from: door.z - door.width / 2 + door.post, to: door.z + door.width / 2 - door.post, bottom: 0, top: door.height - door.post, strength: 1.1 };

const room = ({ minX, maxX, minZ, maxZ }: { minX: number; maxX: number; minZ: number; maxZ: number }, walls: string, floor: string): Room =>
  ({ min: [minX, 0, minZ], max: [maxX, ROOM_HEIGHT, maxZ], walls, floor });
const kitchenRoom = room(kitchen, PAINT.keuken, '#96897a');

const { table } = kitchen;
export const lamps = {
  tafel: { at: [table.x, kitchen.height - 0.86, table.z], color: '#ffbe78', strength: 0.3, isDown: true },
  staande: { at: [6.5, 1.5, -4.1], color: '#ffb469', strength: 0.17 },
  bureau: { at: [10.57, 1.1, -0.83], color: '#ffb469', strength: 0.08 },
  badkamer: { at: [11.9, ROOM_HEIGHT - 0.15, 3.3], color: '#ffe0b8', strength: 0.16 },
  hal: { at: [9.6, ROOM_HEIGHT - 0.15, 0.3], color: '#ffdcb0', strength: 0.26 },
  woonkamer: { at: [8.2, ROOM_HEIGHT - 0.15, -3.2], color: '#ffdcb0', strength: 0.2 },
  slaapkamer: { at: [11.7, ROOM_HEIGHT - 0.15, -2.7], color: '#ffdcb0', strength: 0.12 },
} satisfies Record<string, Lamp>;

/** Een botsvorm als blok langs de assen. Een ronde wordt een vierkant dat evenveel licht tegenhoudt. */
function solid(c: Collider, color: string, through?: number): Solid {
  const [w, d] = c.kind === 'circle' ? [c.r * 0.88, c.r * 0.88] : [c.halfW, c.halfD];
  return { min: [c.x - w, c.base ?? 0, c.z - d], max: [c.x + w, Math.min(ROOM_HEIGHT, c.height), c.z + d], color, ...(through && { through }) };
}
/** Te klein om licht tegen te houden. */
const isBig = ({ min, max }: Solid) => max.map((v, i) => v - min[i]!).sort((a, b) => b - a)[1]! > 0.1;

function kitchenSolids(): Solid[] {
  const inKitchen = houseColliders.filter((c) => c.x > kitchen.minX - 0.1 && c.x < kitchen.maxX && c.z > kitchen.minZ && c.height < kitchen.height && c.height !== door.height);
  const along = doorLeaf.length / 2;
  const cupboards = kitchen.maxX - kitchen.counter.depth;
  return [
    ...inKitchen.map((c) => solid(c, c.x > cupboards ? PAINT.salie : '#a5825c')),
    // De keukendeur staat schuin. Twee blokken die elkaar raken komen dicht genoeg in de buurt.
    ...[0.5, 1.5].map((part): Solid => {
      const [x, z] = [doorLeaf.x + Math.sin(door.angle) * along * part, doorLeaf.z - Math.cos(door.angle) * along * part];
      return { min: [x - 0.17, 0, z - 0.1], max: [x + 0.17, door.height, z + 0.1], color: '#8fa58f' };
    }),
  ];
}

const COLORS: Partial<Record<HouseLook, string>> = {
  plaster: PAINT.keuken, warmPlaster: PAINT.hal, coolPlaster: PAINT.woonkamer, tilePlaster: PAINT.badkamer, white: PAINT.wit,
  wood: '#a5825c', darkWood: '#6b4f3a', brick: '#8f5a48', soot: '#26231f', sofa: PAINT.bank, cushion: PAINT.kussen,
  blanket: PAINT.deken, sheet: '#dcd8cc', carton: '#b08a5c', wicker: '#a8895f', leaf: '#4c6a35', terracotta: '#a8694f', bear: PAINT.beer,
  coatRed: '#9c4a3b', coatBlue: '#4a6078', coatYellow: '#c2a04a',
};
/** Doek is dun: daar komt licht doorheen. */
const CLOTH: Record<string, { color: string; through: number }> = { gordijn: { color: PAINT.gordijn, through: 0.5 }, douchegordijn: { color: '#dfe3df', through: 0.6 } };

function houseSolids(): Solid[] {
  return hideHouseThings.flatMap((thing: Thing<HouseLook>): Solid[] => {
    if (/^(plafond|raam|schilderij)/.test(thing.name)) return [];
    const cloth = CLOTH[thing.name];
    if (cloth) return collidersOf({ ...thing, whole: true }).map((c) => solid(c, cloth.color, cloth.through));
    return thing.parts.filter(({ look }) => look !== 'glow').flatMap((part) => collidersOf({ ...thing, parts: [part] }).map((c) => solid(c, COLORS[part.look] ?? '#8a8580')));
  });
}

/**
 * De garage en de doorgang van de Valkentuin. Daar is het schemerig, maar je ziet er elk dier nog. Het licht rekent met een
 * open garagedeur: zolang hij dicht is staat iedereen daar binnen te wachten, en dan moet je elkaar ook kunnen zien.
 */
function falconRooms(): Indoors {
  const { house: { left }, start: { minX, maxX, minZ, maxZ, wall: thick, height, door: gate }, passage } = falconLayout;
  const through = { axis: 'x', from: passage.minZ, to: passage.maxZ, bottom: 0, top: passage.height, strength: 0.42, shine: 0 } as const;
  return {
    rooms: [
      { min: [minX + thick, 0, minZ + thick], max: [maxX - thick, height, maxZ - thick], wall: thick, walls: '#8a4a38', floor: '#77726a' },
      { min: [left.minX, 0, passage.minZ], max: [left.maxX, passage.height, passage.maxZ], wall: thick, walls: '#8a4a38', floor: '#6f4034' },
    ],
    daylight: [
      { axis: 'z', at: maxZ - thick, from: gate.x - gate.width / 2, to: gate.x + gate.width / 2, bottom: 0, top: gate.height, strength: 1.4, shine: 0, sunny: thick },
      { ...through, at: left.minX }, { ...through, at: left.maxX },
    ],
    lamps: [],
    solids: [],
  };
}

let small: Indoors | null = null;
let large: Indoors | null = null;
let garage: Indoors | null = null;

/** De kamers van deze map: in de lobby alleen de keuken, bij Hide & seek het hele huis, en in een tuin het gebouw waar je begint. */
export function indoorsOf(map: GameMap): Indoors | null {
  if (map.id === hideHouse.id) {
    return (large ??= {
      rooms: [
        kitchenRoom, room(rooms.hal, PAINT.hal, '#7a6450'), room(rooms.woonkamer, PAINT.woonkamer, '#94785a'),
        room(rooms.slaapkamer, PAINT.slaapkamer, '#8d8390'), room(rooms.badkamer, PAINT.badkamer, '#a9b3b2'),
      ],
      daylight: [doorway, ...Object.values(windows)],
      lamps: Object.values(lamps),
      solids: [...kitchenSolids(), ...houseSolids()].filter(isBig),
    });
  }
  if (map.id === orchard.id) return BARN_LIGHT;
  if (map.id === yard.id) return SHED_LIGHT;
  if (map.id === falcon.id) return (garage ??= falconRooms());
  if (map.id !== 'garden') return null;
  return (small ??= { rooms: [kitchenRoom], daylight: [doorway, windows.keuken], lamps: [lamps.tafel], solids: kitchenSolids().filter(isBig) });
}

/** Alle gaten in de buitenmuren waar de zon door naar binnen schijnt. */
export const sunnyWindows: readonly Daylight[] = Object.values<Daylight>(windows).filter(({ sunny }) => sunny);
