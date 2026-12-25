import * as THREE from 'three';
import { hideHouseThings, ROOM_HEIGHT, rooms } from '../maps/hideHouseThings';
import { PAINT, windows } from './houseRooms';
import { basket, bathroomWalls, bathTap, bathtub, crate, linenCupboard, showerCurtain, washbasin, washer } from './indoorBathroom';
import { bed, bedroomWindows, bedsideRug, desk, dresser, teddyBear, wardrobe } from './indoorBedroom';
import { boots, cardboardBox, ceilingLamp, coatRack, frontDoor, hallBench, hallWalls, openLeaf, painting, runner } from './indoorHall';
import { bigPlant, bookcase, fireplace, livingCurtain, livingWalls, logPile, pouf, rug, sideboard, sofa } from './indoorLiving';
import { architrave, floorShade, Piece, STUFF, trim, wallFace, windowNiche, type Hole, type Side } from './interior';
import { kitchenWall } from './kitchen';
import { lampshade, standingLamp } from './lamps';
import { inMetres, slab } from './metric';
import type { Daylight } from './rooms';
import { surface } from './surface';

const { hal, woonkamer, slaapkamer, badkamer } = rooms;
type Name = keyof typeof rooms;
type SideName = 'west' | 'oost' | 'noord' | 'zuid';

/** Een buitenmuur krijgt een dunne laag stuc, zo dik als in de map. */
const COAT = 0.01;
/** Zo dik zijn de stijlen van een kozijn. */
const POST = 0.05;

/** De deuropeningen in een muur uit de map: boven elk gat zit een witte plank die aan beide kanten drie centimeter uitsteekt. */
function openingsIn(name: string): Hole[] {
  const { parts } = hideHouseThings.find((thing) => thing.name === name)!;
  return parts.flatMap((part) => {
    if (part.shape !== 'block' || part.look !== 'white' || Math.abs(part.h - 0.06) > 1e-6) return [];
    const [along, wide] = part.w > part.d ? [part.at[0], part.w] : [part.at[2], part.d];
    const half = wide / 2 - 0.03 - POST;
    return [{ from: along - half, to: along + half, bottom: 0, top: part.at[1] }];
  });
}

const toKitchen = openingsIn('muur tussen hal en keuken');
const toRooms = openingsIn('muur langs de hal');
const betweenRooms = openingsIn('muur tussen woonkamer en slaapkamer');
const inside = (holes: readonly Hole[], { from, to }: { from: number; to: number }) => holes.filter((hole) => hole.from > from && hole.to < to);

interface Wall { side: Side; doors: readonly Hole[]; lights: readonly Daylight[] }

/** De vier muren van een kamer, van binnen gezien. Aan de buitenkant van het huis ligt er een laag stuc op. */
function wallsOf(name: Name): Record<SideName, Wall> {
  const { minX, maxX, minZ, maxZ } = rooms[name];
  const isOuter = { west: minX === hal.minX, oost: maxX === hal.maxX, noord: minZ === woonkamer.minZ, zuid: maxZ === badkamer.maxZ };
  const sides: Record<SideName, Side> = {
    west: { axis: 'x', at: minX + (isOuter.west ? COAT : 0), from: minZ, to: maxZ, inward: 1 },
    oost: { axis: 'x', at: maxX - (isOuter.oost ? COAT : 0), from: minZ, to: maxZ, inward: -1 },
    noord: { axis: 'z', at: minZ + (isOuter.noord ? COAT : 0), from: minX, to: maxX, inward: 1 },
    zuid: { axis: 'z', at: maxZ - (isOuter.zuid ? COAT : 0), from: minX, to: maxX, inward: -1 },
  };
  const doors: Record<Name, Partial<Record<SideName, readonly Hole[]>>> = {
    hal: { noord: toRooms, zuid: toKitchen },
    woonkamer: { zuid: inside(toRooms, sides.zuid), oost: betweenRooms },
    slaapkamer: { zuid: inside(toRooms, sides.zuid), west: betweenRooms },
    badkamer: { noord: inside(toKitchen, sides.noord) },
  };
  const wall = (side: SideName): Wall => {
    const { axis, from, to } = sides[side];
    const edge = { west: minX, oost: maxX, noord: minZ, zuid: maxZ }[side];
    const lights = Object.values<Daylight>(windows).filter((window) => window.axis === axis && window.at === edge && window.from > from && window.to < to);
    return { side: sides[side], doors: doors[name][side] ?? [], lights };
  };
  return { west: wall('west'), oost: wall('oost'), noord: wall('noord'), zuid: wall('zuid') };
}

const walls = Object.fromEntries((Object.keys(rooms) as Name[]).map((name) => [name, wallsOf(name)])) as Record<Name, Record<SideName, Wall>>;

/** Alleen een raam op de zon zit echt in een gat. De andere liggen op de muur. */
const holesFor = ({ lights }: Wall): Hole[] => lights.filter(({ sunny }) => sunny).map(({ from, to, bottom, top }) => ({ from, to, bottom, top }));

/** Vloer, plafond, muren, plinten en kozijnen van een kamer. */
function shell(p: Piece, name: Name, floor: THREE.Material, wall: (part: SideName) => { material: THREE.Material; color: string }): void {
  const { minX, maxX, minZ, maxZ } = rooms[name];
  const [w, d, x, z] = [maxX - minX, maxZ - minZ, (minX + maxX) / 2, (minZ + maxZ) / 2];
  p.put(inMetres(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0, z), 'flat'), floor, [0, 0, 0]);
  p.put(inMetres(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).translate(x, 0, z), 'flat'), STUFF.stuc(), [0, ROOM_HEIGHT, 0], { color: '#ebe7dc' });
  floorShade(p, rooms[name]);
  for (const part of ['west', 'oost', 'noord', 'zuid'] as const) {
    const { side, doors, lights } = walls[name][part];
    const { material, color } = wall(part);
    p.put(wallFace(side, 0, ROOM_HEIGHT, [...doors, ...holesFor(walls[name][part])]), material, [0, 0, 0], { color });
    trim(p, side, doors, { height: ROOM_HEIGHT, skirt: name === 'badkamer' ? null : PAINT.wit });
    for (const door of doors) architrave(p, side, door, PAINT.wit);
    for (const light of lights) {
      // De ramen in de voordeur horen bij de deur zelf.
      if (name === 'hal') continue;
      windowNiche(p, side, light, light.sunny ? {} : { depth: -0.012, sill: null });
    }
  }
}

/** De dagkanten van de deuren, en de dorpels eronder. */
function doorways(p: Piece): void {
  const line = ({ from, to, top }: Hole, axis: 'x' | 'z', low: number, high: number) => {
    const [middle, thick, center] = [(from + to) / 2, high - low + 0.004, (low + high) / 2];
    const board = (w: number, h: number, along: number, y: number) => {
      const size: [number, number, number] = axis === 'z' ? [w, h, thick] : [thick, h, w];
      p.put(slab(...size, h > w ? 'up' : 'long', 0.002), STUFF.verf(), axis === 'z' ? [along, y, center] : [center, y, along], { color: PAINT.wit });
    };
    for (const [along, s] of [[from, -1], [to, 1]] as const) board(POST + 0.004, top, along + (s * (POST + 0.004)) / 2, top / 2);
    board(to - from + 0.06, 0.03, middle, top + 0.015);
    const sill = slab(to - from, 0.022, high - low + 0.02, 'long', 0.005);
    if (axis === 'x') sill.rotateY(Math.PI / 2);
    p.put(sill, STUFF.eiken(), axis === 'z' ? [middle, -0.004, center] : [center, -0.004, middle], { color: '#bfa27e' });
  };
  for (const hole of toKitchen) line(hole, 'z', hal.maxZ, badkamer.minZ);
  for (const hole of toRooms) line(hole, 'z', woonkamer.maxZ, hal.minZ);
  for (const hole of betweenRooms) line(hole, 'x', woonkamer.maxX, slaapkamer.minX);
}

/** De kamers die er alleen bij Hide & seek zijn. Plekken en maten komen uit de map. */
export function buildHideHouse(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'de rest van het huis';
  const make = (thing: ConstructorParameters<typeof Piece>[0], casts = false) => {
    const piece = new Piece(thing, casts);
    root.add(piece.root);
    return piece;
  };
  /** Zet alles met deze naam uit de map neer. Wat in de zon staat geeft schaduw. */
  const place = (name: string, build: (piece: Piece) => void, casts = false) => {
    for (const thing of hideHouseThings.filter((other) => other.name === name)) build(make(thing, casts));
  };
  const parquet = surface('parket', { rough: 0.85, patches: 0.08 });
  const stuc = STUFF.stuc();
  const cloth = surface('gordijn', { vertexColors: true, side: THREE.DoubleSide, through: '#8a5a42' });

  const shellOf = (name: Name) => make({ name: `muren van de ${name}` });
  const hallShell = shellOf('hal');
  shell(hallShell, 'hal', parquet, () => ({ material: stuc, color: PAINT.hal }));
  doorways(hallShell);
  frontDoor(hallShell);
  // Een open deur ligt plat tegen de muur, waar niets staat.
  openLeaf(hallShell, { side: walls.hal.zuid.side, from: 10.29, to: 11.13, hinge: 'to' });
  place('kapstok met jassen', coatRack);
  place('halbankje', hallBench);
  place('laarzen', boots);
  place('kartonnen doos', cardboardBox);
  place('schilderij', painting);
  hallWalls(make({ name: 'aan de muur van de hal' }));
  runner(make({ name: 'loper' }), [9.9, 0.2], 3.6, 0.7, ['#5f6f7a', '#d3c6a8', '#8f5f50', '#4a4f56']);
  const kitchenSide = make({ name: 'muur naar de hal' });
  kitchenWall(kitchenSide);

  const livingShell = shellOf('woonkamer');
  shell(livingShell, 'woonkamer', parquet, () => ({ material: stuc, color: PAINT.woonkamer }));
  openLeaf(livingShell, { side: walls.woonkamer.zuid.side, from: 7.31, to: 8.37, hinge: 'to' });
  openLeaf(livingShell, { side: walls.woonkamer.oost.side, from: -3.4, to: -2.57, hinge: 'from' });
  place('open haard', fireplace);
  place('houtstapel', logPile);
  place('staande lamp', (p) => p.take(standingLamp({ height: 1.64, shade: { top: 0.1, bottom: 0.19, height: 0.24 }, foot: 0.13 }), [0, 0, 0]));
  place('lage kast', sideboard);
  place('boekenkast', bookcase);
  place('bank', sofa);
  place('poef', pouf);
  livingCurtain(make({ name: 'gordijn' }), cloth);
  place('grote plant', bigPlant);
  rug(make({ name: 'vloerkleed' }));
  livingWalls(make({ name: 'aan de muur van de woonkamer' }));

  const bedroomShell = shellOf('slaapkamer');
  const paper = surface('behang');
  shell(bedroomShell, 'slaapkamer', surface('tapijt', { tint: '#c2b8aa' }), () => ({ material: paper, color: '#ffffff' }));
  openLeaf(bedroomShell, { side: walls.slaapkamer.zuid.side, from: 12.41, to: 13.22, hinge: 'from' });
  bedroomWindows(make({ name: 'gordijnen van de slaapkamer' }));
  place('bed', bed, true);
  place('ladekast', dresser);
  place('kledingkast', wardrobe);
  place('bureau', desk);
  place('grote knuffelbeer', teddyBear);
  bedsideRug(make({ name: 'kleedje' }));

  shell(shellOf('badkamer'), 'badkamer', surface('badkamervloer', { rough: 0.9 }), () => ({ material: STUFF.tegel(), color: '#f1f1ec' }));
  place('wasmachine', washer);
  place('linnenkast', linenCupboard);
  place('krat', crate);
  place('wasmand', basket, true);
  place('bad', bathtub, true);
  place('kraan van het bad', bathTap, true);
  showerCurtain(make({ name: 'douchegordijn' }, true), surface('gordijn', { vertexColors: true, side: THREE.DoubleSide, through: '#a5a9a4' }));
  place('wastafel', washbasin);
  bathroomWalls(make({ name: 'aan de muur van de badkamer' }));

  const milk = lampshade({ color: '#fff0d2', strength: 1.6, weave: 0 });
  place('plafondlamp', (p) => ceilingLamp(p, milk, ROOM_HEIGHT));
  return root;
}
