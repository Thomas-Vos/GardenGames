// Vaste plekken om het beeld te vergelijken, voor en na een verandering. Openen via /foto.html?plek=tuin-start,
// of alle foto's tegelijk maken met `npm run foto`. Deze pagina zit niet in de versie voor spelers.
import * as THREE from 'three';
import { falcon } from '../maps/falcon';
import { garden, layout } from '../maps/garden';
import { hideHouse } from '../maps/hideHouse';
import { orchard, petrykOrchard } from '../maps/orchard';
import type { GameMap } from '../maps/types';
import { yard } from '../maps/yard';
import { bakeAll } from '../render/baker';
import { candle, pendantLamp, standingLamp, wallLamp } from '../render/lamps';
import { drum, inMetres, slab } from '../render/metric';
import { buildWindow, type WindowOptions } from '../render/panes';
import { animalPortraits } from '../render/portraits';
import { SceneView, type AnimalView } from '../render/scene';
import { grainOf, surface } from '../render/surface';
import { recipes, type SurfaceName } from '../render/surfaces';
import { ANIMALS, type AnimalKind } from '../sim/animals';
import type { Emote } from '../sim/emotes';
import { groundHeight } from '../sim/pigeon';
import { GREEN } from './groen';

type Place = readonly [x: number, y: number, z: number];
interface Spot {
  kind: AnimalKind;
  x: number;
  z: number;
  yaw: number;
  speed?: number;
  act?: Act;
  /** Wat het dier doet op dit moment, bijvoorbeeld een emote. De foto is na iets meer dan drie seconden. */
  doing?: (time: number) => Partial<AnimalView>;
}
/** Wat een dier op de foto doet. */
interface Act { pecks?: number; attacks?: number; head?: number; emote?: Emote; carries?: boolean; up?: number; dead?: boolean }

interface Shot {
  map: GameMap;
  /** Zoals een speler het ziet: de camera volgt het eerste dier. Anders staat de camera vrij. */
  follow?: { pitch: number; side: -1 | 0 | 1 };
  from?: Place;
  to?: Place;
  /** Kijkhoek in graden, voor een close-up. */
  view?: number;
  animals: readonly Spot[];
  /** De schuurdeuren staan open, zoals wanneer de ronde begonnen is. */
  open?: boolean;
  /** Gebeurt vlak voor de foto. Daarna staat de tijd stil. */
  happens?: (view: SceneView) => void;
  /** Het kindje roept, en het slablaadje ligt op deze plek. */
  calls?: boolean;
  leaf?: { x: number; y: number; z: number };
  /** Laat in plaats van de tuin dit zien. */
  stage?: () => THREE.Object3D;
  /** Zet `stage` in de tuin neer in plaats van in het niets, bijvoorbeeld omdat de tuin erin spiegelt. */
  inGarden?: boolean;
  /** Zoveel seconden na het begin van een beweging staat het beeld stil. */
  freeze?: number;
}

/** Zoveel seconden bewegen de dieren voordat de foto gemaakt wordt. */
const SETTLED = 3;

const animal = (kind: AnimalKind, x: number, z: number, yaw: number, speed = 0): Spot => ({ kind, x, z, yaw, speed });
const crowd = (spots: readonly (readonly [number, number, number])[]) => {
  const kinds: readonly AnimalKind[] = ['rabbit-brown', 'chicken-white', 'hedgehog', 'rooster', 'frog', 'rabbit-dutch', 'chicken-brown', 'pigeon', 'rabbit-lop', 'chicken-black', 'rabbit-white'];
  return spots.map(([x, z, yaw], i) => animal(kinds[i % kinds.length]!, x, z, yaw, i % 3 === 0 ? 0.6 : 0));
};
/** Een muurtje op het gazon met allerlei ramen, met de voorkant naar de zon of ervan af. */
function windows(turn: number): THREE.Object3D {
  const stage = new THREE.Group();
  const wall = new THREE.Mesh(slab(5.6, 2.6, 0.2), surface('baksteenRood'));
  wall.position.set(0, 1.3, -0.1);
  wall.castShadow = wall.receiveShadow = true;
  stage.add(wall);
  const put = (options: WindowOptions, x: number, y: number) => {
    const window_ = buildWindow(options);
    window_.position.set(x, y, 0);
    stage.add(window_);
  };
  put({ width: 1.3, height: 1.25, columns: 2, rows: 2, style: 'keuken', seed: 4, curtains: 0.22, sash: '#1f3b2c' }, -1.9, 1.5);
  put({ width: 1.2, height: 1.45, columns: 2, seed: 2, curtains: 0.45, lit: true, sill: 'tegel' }, -0.35, 1.45);
  put({ width: 0.8, height: 1.1, bars: [2, 3], seed: 7, style: 'slaapkamer', curtains: 0.7, color: '#5d7f88' }, 0.95, 1.5);
  put({ width: 0.72, height: 0.84, bars: [2, 2], seed: 3, style: 'schuur', curtains: 0, color: '#3d4b35' }, 2.05, 1.45);
  stage.position.set(turn ? 2.2 : 0.4, 0, turn ? 1 : -0.6);
  stage.rotation.y = turn;
  return stage;
}
/** Een tafel met de lampen die op, boven en naast iets horen. */
function lamps(): THREE.Object3D {
  const stage = new THREE.Group();
  const put = (object: THREE.Object3D, x: number, y: number, z: number) => {
    object.position.set(x, y, z);
    object.traverse((part) => { if (part instanceof THREE.Mesh && !part.castShadow) part.receiveShadow = true; });
    stage.add(object);
  };
  const block = (w: number, h: number, d: number) => new THREE.Mesh(slab(w, h, d), surface('baksteenGeel'));
  put(block(2.6, 1.9, 0.2), 0, 0.95, -0.5);
  put(block(1.5, 0.6, 0.5), -0.3, 0.3, -0.1);
  put(wallLamp(), -0.62, 1.15, -0.4);
  put(pendantLamp({ drop: 0.6 }), 0.1, 1.75, -0.1);
  put(standingLamp(), -0.75, 0.6, -0.05);
  put(standingLamp({ height: 1.45, shade: { top: 0.1, bottom: 0.19, height: 0.24 }, foot: 0.13 }), 0.85, 0, -0.1);
  put(candle({ radius: 0.03, height: 0.12, seed: 3 }), 0.25, 0.6, 0.05);
  stage.position.set(0.2, 0, 1);
  return stage;
}
/** Een rijtje dieren van dichtbij, schuin van voren. */
const portrait = (...kinds: AnimalKind[]): Shot => ({
  map: garden,
  // Niet verder naar achteren dan de heg.
  from: [-0.1, 0.42, Math.min(4.65, 3.15 + 0.55 * kinds.length)],
  to: [0, 0.16, 2.3],
  view: 34,
  animals: kinds.map((kind, i) => animal(kind, (i - (kinds.length - 1) / 2) * 0.55, 2.3, Math.PI - 0.75 + i * 0.25)),
});

/** Eén vogel drie keer van dichtbij: van voren, opzij en van achteren. */
const views = (kind: AnimalKind): Shot => ({
  map: garden, from: [0, 0.42, 3.65], to: [0, 0.225, 2.3], view: 32,
  animals: [2.75, Math.PI / 2 + 0.1, 0.35].map((yaw, i) => animal(kind, (i - 1) * 0.47, 2.3, yaw)),
});
/** Dezelfde vogel terwijl hij loopt, springt en pikt. */
const moves = (kind: AnimalKind): Shot => ({
  map: garden, from: [0, 0.5, 4.05], to: [0, 0.32, 2.3], view: 35, freeze: 0.215,
  animals: [
    animal(kind, -0.58, 2.3, Math.PI / 2 + 0.25, 1.7),
    { ...animal(kind, 0, 2.3, Math.PI - 0.7), act: { up: 0.22 } },
    { ...animal(kind, 0.58, 2.3, -Math.PI / 2 - 0.3), act: { pecks: 1 } },
  ],
});
/** Alleen de kop. */
const face = (kind: AnimalKind, y: number): Shot => ({
  map: garden, from: [-0.42, y + 0.09, 2.72], to: [-0.04, y + 0.06, 2.4], view: 22, animals: [animal(kind, 0.06, 2.42, Math.PI / 2 + 0.3)],
});

/** Wat een speler de hele tijd ziet: de rug van zijn eigen dier. */
const back = (kind: AnimalKind): Shot => ({ map: garden, from: [0.32, 0.76, 3.6], to: [0, 0.27, 2.3], view: 25, animals: [animal(kind, 0, 2.3, 0)] });

/** De bewegingen die je minder vaak ziet: zwaaien met een blaadje in de bek, aanvallen en iemand aankijken. */
const tricks = (kind: AnimalKind): Shot => ({
  map: garden, from: [0, 0.5, 4.05], to: [0, 0.25, 2.3], view: 35, freeze: 0.35,
  animals: [
    { ...animal(kind, -0.62, 2.3, Math.PI - 0.5), act: { emote: 1, carries: true } },
    { ...animal(kind, 0, 2.3, Math.PI / 2 + 0.4), act: { attacks: 1 } },
    { ...animal(kind, 0.62, 2.3, Math.PI / 2 - 0.3), act: { head: 1.3 } },
  ],
});

/** Alle beelden van één vogel, met zijn ogen op hoogte `y`. */
const bird = (name: string, kind: AnimalKind, y: number): Record<string, Shot> => ({
  [`vogel-${name}`]: views(kind), [`vogel-${name}-doet`]: moves(kind), [`vogel-${name}-kop`]: face(kind, y), [`vogel-${name}-rug`]: back(kind), [`vogel-${name}-kunst`]: tricks(kind),
});

/** Eén dier van heel dichtbij. `turn` 0 is van achteren, een halve slag is recht van voren. `against` kijkt tegen de zon in. */
const closeUp = (kind: AnimalKind, turn: number, { far = 0.72, up = 0.3, look = 0.15, against = false, speed = 0, doing = undefined as Spot['doing'] } = {}): Shot => ({
  map: garden,
  from: [0, up, 1.7 + (against ? -far : far)],
  to: [0, look, 1.7],
  view: 38,
  animals: [{ ...animal(kind, 0, 1.7, turn + (against ? Math.PI : 0), speed), doing }],
});
/** De foto valt midden in deze emote. */
const emoting = (emote: Emote, before = 1): Spot['doing'] => (time) => (time > SETTLED - before ? { emotes: 1, emote } : { emotes: 0, emote: 0 });
const allAround = (name: string, kind: AnimalKind, head = 0.21): Record<string, Shot> => ({
  [`${name}-voor`]: closeUp(kind, Math.PI - 0.45),
  [`${name}-zij`]: closeUp(kind, Math.PI / 2 + 0.1),
  [`${name}-achter`]: closeUp(kind, 0.35),
  [`${name}-tegenlicht`]: closeUp(kind, 2.4, { against: true }),
  [`${name}-kop`]: closeUp(kind, Math.PI - 0.9, { far: 0.42, up: head + 0.09, look: head }),
});

/** Het kindje in de boomgaard. `turn` 0 is recht van voren. */
const child = (turn: number, far: number, up: number, look: number, view = 38, calls = false): Shot => {
  const { x, z } = petrykOrchard.petryk!.child;
  return { map: petrykOrchard, from: [x + Math.sin(turn) * far, up, z - Math.cos(turn) * far], to: [x, look, z], view, animals: [], calls };
};

export const SHOTS: Record<string, Shot> = {
  'tuin-start': { map: garden, follow: { pitch: 0.16, side: 1 }, animals: [animal('pigeon', 0, 3.3, 0), ...crowd([[-1.2, 1.9, 0.6], [1.5, 1.7, -0.5], [-2.2, 0.9, 1.4], [0.7, 1.2, 2.6], [-0.6, 0.9, -2], [2.9, 1.6, 1]])] },
  // Iedereen bij elkaar op het kleed, voor public/delen.jpg.
  delen: {
    map: garden, from: [0.1, 0.9, 5.05], to: [0.05, 0.32, 2], view: 60, animals: [
      animal('pigeon', -0.42, 3.62, 0.5), animal('hedgehog', 0.1, 3.1, 2.7), animal('frog', 0.72, 3.45, 2.5), animal('chicken-white', -1.95, 2.6, -2.3), animal('rabbit-lop', -1.22, 3.2, -2.2),
      animal('chicken-brown', 0.42, 2.45, 2.9), animal('rooster', 1.12, 2.75, 2.3), animal('rabbit-dutch', 1.72, 3.3, 1.9), animal('rabbit-brown', -0.45, 2.35, -2.8),
    ],
  },
  // Voor het laadscherm (public/laden.jpg). Bovenin is plaats voor de naam, onderin voor het bord met het balkje.
  laden: {
    map: garden, from: [0.1, 0.55, 4.86], to: [0.02, 0.61, 2], view: 64, animals: [
      animal('pigeon', -0.5, 3.5, 2.6), animal('hedgehog', 0.02, 3.35, 2.75), animal('frog', 0.55, 3.55, 2.6), animal('chicken-white', -1.9, 2.7, -2.4), animal('rabbit-lop', -1.35, 3.45, -2.3),
      animal('chicken-brown', 0.55, 2.6, 2.9), animal('rooster', 1.3, 2.95, 2.4), animal('rabbit-dutch', 1.7, 3.6, 2.2), animal('rabbit-brown', -0.42, 2.7, -2.9),
    ],
  },
  // Voor het icoon op je beginscherm (public/icon-512.png).
  icoon: { map: falcon, from: [6.5, 0.3, 5.8], to: [6.425, 0.272, 4], view: 19.5, animals: [animal('pigeon', 6.43, 4, 2.35)] },
  'tuin-heg': { map: garden, from: [-2.6, 0.75, 0.6], to: [1.6, 0.55, 5], animals: crowd([[-0.4, 2.4, 2.4], [0.8, 3, -2], [1.6, 3.6, 1.2]]) },
  'tuin-huis': { map: garden, from: [0.6, 0.95, 4.2], to: [6, 1.35, 0.4], animals: crowd([[2.2, 3, 0.4], [3.6, 2.8, 2], [4.2, 1.6, -1.4]]) },
  'tuin-hoek': { map: garden, from: [1.2, 0.7, 0.4], to: [-5.4, 0.7, -3.4], animals: crowd([[-1.8, -1.6, 0.8], [-3.2, -2.4, 2.2]]) },
  // Dingen in de lobby van dichtbij, op de hoogte van een dier.
  'tuin-bak': { map: garden, from: [0.95, 0.5, 1.15], to: [0.45, 0.16, -0.05], view: 50, animals: [animal('chicken-white', -0.25, 0.35, 2.2)] },
  'tuin-bak-gloed': {
    map: garden, follow: { pitch: 0.16, side: 1 }, animals: [animal('pigeon', 0.35, 0.75, 0.05), animal('rabbit-brown', -0.6, 0.5, -1.4)],
    happens: (view) => { for (let i = 0; i < 90; i++) view.showNearBowl('start', 1 / 60); },
  },
  'tuin-bord': { map: garden, from: [-1.25, 0.62, 1.25], to: [-1.5, 0.42, 0], view: 48, animals: [] },
  'tuin-code': { map: garden, from: [-4.4, 0.7, 1.5], to: [-5.95, 0.7, 0.9], animals: [] },
  'tuin-kleed': { map: garden, from: [1.9, 0.5, 4.5], to: [0.2, 0, 2.6], animals: [animal('hedgehog', 0.4, 3, 2)] },
  'tuin-kleed-rand': { map: garden, from: [-0.9, 0.36, 1.55], to: [-0.5, 0, 2.2], view: 50, animals: [] },
  'tuin-zandbak': { map: garden, from: [2.1, 0.62, 2.75], to: [2.95, 0.02, 1.5], animals: [animal('chicken-brown', 3.2, 1.7, 0.8)] },
  'tuin-hangmat': { map: garden, from: [0.7, 0.75, -1.9], to: [-1.3, 0.85, -3.9], animals: [animal('frog', -0.9, -2.7, 0.6)] },
  'tuin-schuur': { map: garden, from: [-1.9, 0.8, -2.7], to: [-3.2, 1.35, -5], view: 70, animals: [] },
  'tuin-rek': { map: garden, from: [1.9, 1, -2.7], to: [2.2, 1.35, -5], animals: [] },
  'tuin-stoel': { map: garden, from: [-3.75, 0.78, -1.75], to: [-4.95, 0.55, -2.25], animals: [] },
  'tuin-bankje': { map: garden, from: [-4.3, 0.62, 3], to: [-5.4, 0.3, 3.8], animals: [] },
  'tuin-poort': { map: garden, from: [3.4, 0.8, -3], to: [4.9, 1.05, -5], animals: [] },
  'tuin-tafel': { map: garden, from: [3.2, 1.35, -1.3], to: [4.4, 1.05, -2.5], animals: [] },
  'tuin-stoep': { map: garden, from: [4.6, 0.6, 0.3], to: [5.9, 0.2, 1.7], animals: [] },
  'tuin-deur': { map: garden, from: [3.9, 0.85, 1.9], to: [6.1, 1.15, 3], animals: [] },
  'tuin-gevel': { map: garden, from: [-4.6, 0.7, 0.4], to: [6, 3.6, 0.4], animals: [] },
  /** Vanaf het hoogste plankje: daar mag je geen rand van de wereld zien. */
  'tuin-hoog-west': { map: garden, from: [2.6, 3.1, -4.2], to: [-6, 1.6, 0], animals: [] },
  'tuin-hoog-noord': { map: garden, from: [2.4, 3.2, -4], to: [1.4, 2.4, -9], animals: [] },
  'tuin-hoog-zuid': { map: garden, from: [2.6, 3.1, -4.6], to: [0, 1.4, 6], animals: [] },
  /** Omhoog, met de zon in de rug en recht tegen de zon in. */
  lucht: { map: garden, from: [2, 0.8, 3.5], to: [-1.5, 3.1, -2.5], view: 70, animals: [] },
  'lucht-tegenlicht': { map: garden, from: [-3, 0.8, -1], to: [-0.3, 3.9, 4.6], view: 70, animals: [] },
  /** Alleen de lucht, laag boven de horizon: naar het huisje achter de start, opzij en naar de zon. */
  'hemel-noord': { map: garden, from: [0, 2, 0], to: [0, 2.45, -1], view: 60, animals: [], stage: () => new THREE.Group() },
  'hemel-west': { map: garden, from: [0, 2, 0], to: [-1, 2.45, 0], view: 60, animals: [], stage: () => new THREE.Group() },
  'hemel-zon': { map: garden, from: [0, 2, 0], to: [0.5, 2.6, 1], view: 75, animals: [], stage: () => new THREE.Group() },
  tegenlicht: { map: orchard, from: [-2.4, 0.6, -4.2], to: [0.6, 0.75, 2.4], animals: crowd([[-1.4, -2.2, 0.6], [0.2, -1.4, 1.4], [-0.6, 0.4, 2.6]]) },
  voeten: { map: garden, from: [0.75, 0.24, 1.55], to: [0.1, 0.06, 0.9], view: 40, animals: [animal('chicken-white', 0.1, 0.9, 1.2), animal('rabbit-brown', -0.35, 1.05, 0.4)] },
  /** Een dier dat verandert, en twee dieren in het zandbad. */
  stof: {
    map: garden, from: [1.5, 0.55, 3.1], to: [2.75, 0.2, 1.5], view: 50,
    animals: [animal('chicken-white', 2.75, 1.45, 0.6), animal('rabbit-brown', 3.25, 1.75, 1.8), animal('pigeon', 1.7, 1.4, 2)],
    happens: (view) => view['puff']({ id: 9, x: 1.7, y: garden.terrain(1.7, 1.4), z: 1.4, yaw: 0, speed: 0, pecks: 0 }),
  },
  keuken: { map: hideHouse, from: [6.9, 0.75, 5.2], to: [9.4, 0.8, 2.2], animals: crowd([[8.3, 3.2, 1.2]]) },
  'keuken-aanrecht': { map: hideHouse, from: [8.9, 0.8, 3.3], to: [10.7, 0.75, 2.5], animals: [animal('chicken-brown', 9.6, 2.7, -1.2)] },
  'keuken-raam': { map: hideHouse, from: [6.75, 0.62, 2.3], to: [8.1, 0.7, 5.4], animals: [animal('rabbit-dutch', 7.1, 3.9, 0.6), animal('chicken-white', 8.4, 3, 2.4)] },
  'keuken-deur': { map: hideHouse, from: [6.85, 0.85, 4.75], to: [6.55, 0.98, 3.3], animals: [] },
  'keuken-tuin': { map: garden, from: [4.5, 0.62, 3.5], to: [7.5, 0.75, 3], animals: [animal('hedgehog', 5.4, 3.1, -1.4)] },
  'keuken-spel': { map: hideHouse, follow: { pitch: 0.15, side: 1 }, animals: [animal('rabbit-brown', 7.4, 2.4, -1.9), animal('pigeon', 8.1, 4.4, 1)] },
  hal: { map: hideHouse, from: [7.7, 0.75, 0.75], to: [11.5, 0.8, 0.1], animals: crowd([[9.4, 0.1, -1.2]]) },
  'hal-kapstok': { map: hideHouse, from: [9, 0.7, 0.35], to: [6.6, 0.75, -0.05], animals: [animal('rabbit-dutch', 6.48, -0.05, 1.6), animal('chicken-brown', 7.9, 0.1, 1.7)] },
  'hal-spel': { map: hideHouse, follow: { pitch: 0.15, side: 1 }, animals: [animal('rabbit-brown', 8.6, 0.2, 1.6), animal('pigeon', 12.92, -0.19, 0)] },
  woonkamer: { map: hideHouse, from: [9.75, 0.85, -3.25], to: [7.1, 0.62, -4.1], animals: crowd([[8.6, -3.7, 0.9]]) },
  'woonkamer-bank': { map: hideHouse, from: [6.95, 0.75, -4.35], to: [9, 0.55, -2.1], animals: [animal('chicken-white', 8.3, -2.6, 3.1), animal('rabbit-dutch', 7.9, -3.5, 2)] },
  'woonkamer-spel': { map: hideHouse, follow: { pitch: 0.15, side: 1 }, animals: [animal('chicken-brown', 9, -1.4, -0.5), animal('pigeon', 6.49, -2.1, 1.5)] },
  'woonkamer-haard': { map: hideHouse, from: [8.5, 0.5, -3.3], to: [7.9, 0.5, -5], animals: [animal('rabbit-brown', 8, -4.7, 3.1)] },
  slaapkamer: { map: hideHouse, from: [11.55, 0.95, -1.35], to: [12.6, 0.5, -4.4], animals: crowd([[11.6, -2.4, 0.4]]) },
  'slaapkamer-beer': { map: hideHouse, from: [11.5, 0.7, -3.3], to: [12.5, 0.6, -0.9], animals: [animal('chicken-white', 11.9, -1.9, 0.3), animal('rabbit-dutch', 13, -0.82, 3)] },
  'slaapkamer-kast': { map: hideHouse, from: [12.3, 0.75, -2.2], to: [10.6, 0.7, -2.2], animals: [animal('rabbit-brown', 10.64, -2.7, 1.6), animal('hedgehog', 10.7, -0.84, 1.8)] },
  'slaapkamer-spel': { map: hideHouse, follow: { pitch: 0.15, side: 1 }, animals: [animal('rabbit-brown', 11.8, -1.6, 0.3), animal('pigeon', 12.75, -4.3, 2.6)] },
  badkamer: { map: hideHouse, from: [11.35, 0.95, 2.7], to: [12.6, 0.45, 5], animals: crowd([[12.1, 4, 0.4]]) },
  'badkamer-was': { map: hideHouse, from: [11.9, 0.75, 4.3], to: [12.3, 0.6, 2], animals: [animal('chicken-brown', 12.3, 3, 3), animal('hedgehog', 11.28, 3.45, 1)] },
  'badkamer-spel': { map: hideHouse, follow: { pitch: 0.15, side: 1 }, animals: [animal('rabbit-brown', 11.8, 2.4, 3.1), animal('pigeon', 11.12, 5.05, 3)] },
  'boomgaard-start': { map: orchard, follow: { pitch: 0.15, side: 1 }, animals: [animal('rabbit-brown', -1, -5.4, Math.PI), ...crowd([[0.6, -3, 0.6], [-2.4, -2.2, 1.4], [1.8, -1.4, 2.6], [-0.6, -0.6, -2], [3, 0.2, 1]])] },
  'boomgaard-vijver': { map: orchard, from: [1.7, 0.75, -1.4], to: [5.6, 0.25, -4.2], animals: crowd([[3.2, -2.6, 0.6], [4.2, -1.2, 2.4]]) },
  'boomgaard-schuur': { map: orchard, from: [2.4, 0.85, -1.2], to: [-1.6, 1.15, -8], animals: crowd([[-0.4, -4.4, 0.4], [-1.6, -5.4, 2.6]]) },
  'boomgaard-moestuin': { map: orchard, from: [-2.6, 0.85, 0.2], to: [-6.8, 0.45, -4.4], animals: crowd([[-4.6, -1.4, 0.8]]) },
  'boomgaard-leeg': { map: orchard, from: [-1.2, 0.66, -6.9], to: [-0.9, 0.5, -3], animals: [] },
  // De zwaarste plek van het spel: iedereen op een kluitje, vlak voor de deur opengaat.
  'boomgaard-drukte': {
    map: orchard, open: true, follow: { pitch: 0.1, side: 1 },
    animals: crowd(Array.from({ length: 15 }, (_, i) => [((i % 5) - 2) * 0.85 - 1, orchard.bounds.minZ + 2.05 - Math.floor(i / 5) * 0.7, Math.PI + ((i * 7) % 5) * 0.12] as const).sort((a, b) => a[1] - b[1])),
  },
  'boomgaard-binnen': { map: orchard, open: true, from: [-1.7, 0.65, -10.7], to: [-0.6, 0.62, -6], animals: crowd([[-1.4, -9.3, 2.9], [-0.5, -8.6, 3.3], [-0.2, -6.6, 2.6]]) },
  'boomgaard-dicht': { map: orchard, from: [0.9, 0.7, -10.6], to: [-1.8, 0.85, -8.2], animals: crowd([[-1, -9.2, 2.9], [-0.3, -9.7, 3.3], [-2, -9.5, 2.6]]) },
  'boomgaard-achterwand': { map: orchard, open: true, from: [0.3, 0.75, -8.8], to: [-1.6, 0.95, -11.2], animals: crowd([[-0.9, -10.1, 0.4], [-2.1, -10.4, 5.4]]) },
  'boomgaard-gevel': { map: orchard, open: true, from: [-2.6, 0.75, -4.9], to: [-1, 1.5, -8], animals: crowd([[-1.6, -6.4, 0.4], [-0.7, -7.1, 2.8]]) },
  'boomgaard-appelboom': { map: orchard, from: [5.9, 0.5, 1.75], to: [7.3, 1.35, 4.8], animals: crowd([[6.2, 3.1, 1.2], [7.6, 3.9, -2.2]]) },
  'boomgaard-verschrikker': { map: orchard, from: [-4.5, 0.75, -1.35], to: [-5.2, 1.05, -2.9], animals: [] },
  'boomgaard-gezicht': { map: orchard, from: [-4.85, 1.35, -2.25], to: [-5.2, 1.4, -2.9], view: 46, animals: [] },
  'boomgaard-bakken': { map: orchard, from: [-5.75, 0.75, -0.55], to: [-7.7, 0.25, -2.5], animals: crowd([[-6.6, -2.05, 0.5]]) },
  'boomgaard-kolen': { map: orchard, from: [-6.6, 0.66, -3.75], to: [-7.3, 0.35, -4.75], animals: [] },
  'boomgaard-kruiwagen': { map: orchard, from: [-3.9, 0.7, -5.3], to: [-5.05, 0.3, -6.45], animals: [] },
  'boomgaard-stapel': { map: orchard, from: [3.2, 0.6, -5.9], to: [4.1, 0.3, -7.4], animals: [] },
  'boomgaard-hooi': { map: orchard, from: [7.1, 0.7, -5.3], to: [8.2, 0.5, -7.2], animals: crowd([[7.8, -6, 0.5]]) },
  'boomgaard-uitzicht': { map: orchard, from: [8.7, 2.05, -6.6], to: [-2, 1.2, 2.5], animals: crowd([[8.1, -7.2, 2.6]]) },
  'boomgaard-achterom': { map: orchard, from: [6.6, 1.95, -6.2], to: [10, 1.75, -11], animals: crowd([[8.1, -7.2, 2.6]]) },
  'boomgaard-tafel': { map: orchard, from: [3.7, 0.7, 5], to: [5.6, 0.5, 6.4], animals: crowd([[4.9, 5, 0.5]]) },
  'boomgaard-zonnebloemen': { map: orchard, from: [7.6, 0.7, -2.4], to: [10, 0.95, 0.6], animals: crowd([[8.9, -0.6, 2.4]]) },
  'schuurtjes-gazon': { map: yard, follow: { pitch: 0.15, side: 1 }, animals: [animal('chicken-brown', -0.2, 1.4, 0.4), ...crowd([[-1.4, -0.6, 0.6], [1.3, -0.8, 1.4], [-0.4, -1.8, 2.6], [2.2, -1.8, -2]])] },
  'schuurtjes-vijver': { map: yard, from: [-0.95, 0.8, 2.75], to: [0.4, 0.35, 5.6], animals: crowd([[0.6, 3.8, 0.6], [1.9, 4.6, 2.4]]) },
  'schuurtjes-schuren': { map: yard, from: [1, 0.85, 0.4], to: [-4, 1, -5], animals: crowd([[-0.6, -1.8, 0.6], [-2.4, -3.6, 2.4]]) },
  'schuurtjes-terras': { map: yard, from: [2.6, 0.9, 1.2], to: [8.6, 1.05, 3.6], animals: crowd([[4.4, 1.8, 0.6], [5.6, 2.6, 2.4]]) },
  'schuurtjes-binnen': { map: yard, open: true, follow: { pitch: 0.1, side: 1 }, animals: [animal('rabbit-brown', 5.4, -2.6, Math.PI), ...crowd([[4.6, -1.7, 2.8], [6.3, -1.5, 3.4], [5.9, 0.7, 0.4], [4.4, 1.6, 1.2]])] },
  'schuurtjes-werkbank': { map: yard, open: true, from: [6.9, 0.75, -0.9], to: [4.9, 0.95, -4.4], animals: crowd([[5.6, -2.8, 0.4], [4.4, -2.2, 2]]) },
  'schuurtjes-begin': { map: yard, follow: { pitch: 0.1, side: 1 }, animals: [animal('pigeon', 5.4, -2.6, Math.PI), ...crowd([[4.6, -1.7, 2.8], [6.3, -1.5, 3.4]])] },
  'schuurtjes-heg': { map: yard, from: [-2.75, 0.3, 1.15], to: [-2.5, 0.28, 4.6], animals: [animal('hedgehog', -2.7, 3.6, 2.8)] },
  'schuurtjes-brik': { map: yard, from: [0.35, 0.95, 5.15], to: [1.12, 0.98, 6.7], view: 52, animals: [] },
  'schuurtjes-brik-dichtbij': { map: yard, from: [0.75, 1.02, 5.95], to: [1.1, 0.96, 6.68], view: 44, animals: [] },
  'schuurtjes-overkapping': { map: yard, from: [-4.4, 0.75, -4.1], to: [-8.6, 0.8, -0.6], animals: crowd([[-6.9, -2.4, 0.6], [-7.4, -0.6, 2.4]]) },
  'schuurtjes-lang': { map: yard, from: [0.4, 0.75, -4.6], to: [4.2, 0.9, -1.4], animals: crowd([[1.8, -3.4, 0.6]]) },
  'schuurtjes-hoek': { map: yard, from: [5.2, 1.4, 3.9], to: [-3, 1, 4.9], animals: crowd([[2.2, 5.4, 0.6], [2.7, 3.6, 2.4]]) },
  'schuurtjes-gangetje': { map: yard, from: [8.5, 0.5, 0.05], to: [8.62, 0.62, -5], animals: crowd([[8.6, -1.2, 0.4]]) },
  'schuurtjes-ton': { map: yard, from: [8.3, 1.62, 6.3], to: [-4, 0.9, 1.4], animals: [] },
  'valk-patio': { map: falcon, follow: { pitch: 0.15, side: 1 }, animals: [animal('rooster', 0.6, 2.3, 0.05), ...crowd([[0.2, 0.7, 0.6], [1.3, 0.2, 1.4], [0.6, -1.6, 2.6]])] },
  'valk-gazon': { map: falcon, from: [1.6, 0.8, 4.2], to: [-5.2, 0.7, 5.8], animals: crowd([[-1, 5, 0.6], [-2.6, 4.2, 2.4], [-0.2, 5.9, 1.2]]) },
  'valk-strook': { map: falcon, from: [-7.4, 0.8, 4.4], to: [-7.6, 0.7, -5], animals: crowd([[-7, 1.2, 0.6], [-8, -0.8, 2.4]]) },
  'valk-huis': { map: falcon, from: [6.2, 0.9, 6.4], to: [1, 1.5, -3], animals: crowd([[3.6, 3.6, 0.6], [2.2, 2.8, 2.4]]) },
  'valk-terras': { map: falcon, from: [0.4, 0.62, -0.6], to: [3, 0.75, -3.6], animals: crowd([[1.2, -1.7, 0.6], [2.9, -2.4, 2.2]]) },
  'valk-gevel': { map: falcon, from: [3.1, 0.7, 5.4], to: [-2.4, 1.7, 1.2], animals: crowd([[0.6, 3.6, 2.4]]) },
  'valk-garage': { map: falcon, from: [5.2, 0.7, 4.2], to: [6.5, 1.1, 1.2], animals: crowd([[6, 2.6, 0.6]]) },
  'valk-garage-binnen': { map: falcon, from: [6.3, 0.62, -2.5], to: [6.7, 0.75, 1.2], animals: crowd([[6, -0.6, 2.8], [7.2, 0.2, 3.4], [5.3, -1, 3]]), open: true },
  'valk-garage-wand': { map: falcon, from: [6.9, 0.65, 0.6], to: [6.2, 1.1, -2.8], animals: crowd([[5.6, -1.6, 0.6]]), open: true },
  'valk-doorgang': { map: falcon, from: [-7, 0.62, -3.35], to: [-1.5, 0.7, -3.25], animals: crowd([[-4.4, -3.4, 1.7], [-1.2, -3.1, -1.4]]) },
  'valk-doorgang-binnen': { map: falcon, from: [-5, 0.6, -3.5], to: [-1.6, 0.6, -3.1], animals: crowd([[-2.9, -3.4, 1.4]]) },
  'valk-stam': { map: falcon, from: [-0.9, 0.5, 6.95], to: [1.1, 0.33, 6.1], animals: crowd([[0.6, 5.4, 1.2]]) },
  'valk-stam-door': { map: falcon, from: [-0.62, 0.34, 6.54], to: [0.9, 0.3, 6.2], view: 70, animals: [animal('hedgehog', 0.9, 6.2, -1.6), animal('chicken-white', 2.7, 5.8, -1.2)] },
  'valk-stam-zij': { map: falcon, from: [2.6, 0.75, 4.3], to: [0.9, 0.3, 6.2], view: 48, animals: crowd([[0.4, 5.1, 1.2]]) },
  'valk-steen': { map: falcon, from: [0.35, 0.95, 0.35], to: [-0.18, 0.98, -0.55], view: 48, animals: [] },
  'valk-steen-kop': { map: falcon, from: [0.02, 1.3, 0.22], to: [-0.2, 1.24, -0.52], view: 34, animals: [] },
  'valk-steen-rug': { map: falcon, from: [-0.6, 0.85, -1.9], to: [-0.18, 0.95, -0.55], view: 48, animals: [] },
  'valk-hout': { map: falcon, from: [-3.75, 0.85, 5.9], to: [-4.7, 0.85, 5.55], view: 58, animals: [] },
  'valk-hout-kop': { map: falcon, from: [-4, 1.25, 5.95], to: [-4.68, 1.2, 5.58], view: 38, animals: [] },
  'valk-hout-rug': { map: falcon, from: [-5.75, 0.8, 4.9], to: [-4.7, 0.85, 5.55], view: 58, animals: [] },
  'valk-bosrand': { map: falcon, from: [-6.6, 0.75, 1.6], to: [-9.6, 1.05, -2.4], animals: crowd([[-8, 0.6, 2.2]]) },
  'valk-poort': { map: falcon, from: [6.9, 0.75, 3.6], to: [9.5, 0.6, 4.6], animals: crowd([[8.4, 4.9, -1.2]]) },
  'valk-tegels': { map: falcon, from: [0.9, 0.5, -0.9], to: [1.5, 0.05, -2.3], animals: [] },
  'valk-border': { map: falcon, from: [0.35, 0.55, 0.9], to: [-1.5, 0.35, 0.1], animals: [] },
  'valk-achterin': { map: falcon, from: [-6.9, 0.7, -4], to: [-8.7, 0.45, -7], animals: crowd([[-7.6, -5.9, 2.2]]) },
  'valk-hakblok': { map: falcon, from: [-7.2, 0.72, 0.4], to: [-8.9, 0.35, -1.3], animals: [] },
  'valk-pad': { map: falcon, from: [-1.6, 0.42, 3.5], to: [-3.4, 0, 4.7], animals: [animal('frog', -2.6, 4.3, 0.6)] },
  // Gras van dichtbij: tegen de zon in, met de zon mee, langs een rand, en recht naar beneden.
  'gras-tegen-zon': { map: garden, from: [-3.6, 0.6, -0.9], to: [-1.6, 0.05, 1.9], animals: [animal('frog', -2.7, 0.75, 0.6), animal('chicken-white', -1.7, 1.3, 2.2)] },
  'gras-met-zon': { map: garden, from: [-0.6, 0.6, 2.2], to: [-2.6, 0.05, -0.9], animals: [animal('hedgehog', -1.7, 0.9, 0.6)] },
  'gras-rand': { map: garden, from: [2.2, 0.42, 4.3], to: [1.3, 0, 3.2], animals: [] },
  'gras-schutting': { map: garden, from: [-4.3, 0.55, -3], to: [-5.9, 0.1, -4.3], animals: [animal('frog', -5.2, -3.6, 0.6)] },
  'gras-dichtbij': { map: garden, from: [-3, 0.3, 1.1], to: [-3, 0, 0.72], view: 45, animals: [] },
  // De zon staat in de richting +x en +z.
  'water-tegen-zon': { map: orchard, from: [3, 0.62, -5.7], to: [5, 0, -3.7], animals: [animal('chicken-white', 5.1, -2.9, 0.8, 0.5), animal('frog', 4.1, -4.1, 2)] },
  'water-met-zon': { map: orchard, from: [7.4, 0.62, -1.7], to: [5.2, -0.1, -3.7], animals: [animal('rabbit-brown', 4.7, -3.9, 2.4)] },
  'water-dichtbij': { map: orchard, from: [3.6, 0.42, -2.5], to: [4.5, -0.05, -3.3], animals: [] },
  'water-recht': { map: yard, from: [-1.1, 0.55, 3.7], to: [-0.2, -0.05, 5.2], animals: [animal('pigeon', 0.35, 4.62, 2.6)] },
  'water-stenen': { map: yard, from: [2.2, 0.6, 6.1], to: [0.2, 0, 4.9], animals: [animal('hedgehog', -1.3, 5, 1.2)] },
  'water-vogelbad': { map: falcon, from: [-3.75, 1.05, 4.2], to: [-4.3, 0.6, 3.5], animals: [] },
  'raam-zon': { map: garden, from: [0.9, 1.35, 3], to: [0.2, 1.3, -0.6], animals: [], inGarden: true, stage: () => windows(0) },
  'raam-dichtbij': { map: garden, from: [-0.55, 1.45, 0.75], to: [0.15, 1.42, -0.6], animals: [], inGarden: true, stage: () => windows(0) },
  'raam-schaduw': { map: garden, from: [-1, 0.9, 2.2], to: [2.2, 1.35, 0.6], animals: [], inGarden: true, stage: () => windows(-Math.PI / 2) },
  'raam-binnen': { map: hideHouse, from: [11.9, 1.4, -2.9], to: [11.2, 1.45, -5], animals: [] },
  'lampen-schutting': { map: garden, from: [-5.1, 1.55, 0.55], to: [-5.95, 1.62, -0.35], animals: [] },
  'lampen-lantaarn': { map: garden, from: [layout.lanterns[0]!.x + 0.55, 0.5, layout.lanterns[0]!.z + 0.55], to: [layout.lanterns[0]!.x, 0.25, layout.lanterns[0]!.z], animals: [] },
  'lampen-huis': { map: garden, from: [0.3, 1.15, 2.75], to: [0.15, 1, 0.8], animals: [], inGarden: true, stage: lamps },
  'dieren-vogels': portrait('pigeon', 'chicken-brown', 'rooster'),
  'dieren-kippen': portrait('chicken-white', 'chicken-black'),
  'dieren-konijnen': portrait('rabbit-brown', 'rabbit-dutch', 'rabbit-lop', 'rabbit-white'),
  'dieren-klein': portrait('hedgehog', 'frog'),
  ...bird('duif', 'pigeon', 0.37),
  ...bird('kip-bruin', 'chicken-brown', 0.425),
  ...bird('kip-wit', 'chicken-white', 0.425),
  ...bird('kip-zwart', 'chicken-black', 0.425),
  ...bird('haan', 'rooster', 0.425),
  'vogel-zandbad': { map: garden, from: [2.3, 0.62, 3.05], to: [2.85, 0.12, 1.65], view: 34, animals: [animal('chicken-brown', 2.6, 1.75, 2.2), animal('chicken-white', 3.1, 1.6, 0.6)] },
  'vogel-drukte': {
    map: garden, from: [0, 1.25, 4.6], to: [0, 0.1, 2], view: 62,
    animals: Array.from({ length: 24 }, (_, i) => animal((['pigeon', 'chicken-brown', 'chicken-white', 'chicken-black', 'rooster'] as const)[i % 5]!, ((i % 6) - 2.5) * 0.62, 3.4 - Math.floor(i / 6) * 0.75, i * 2.4)),
  },
  'vogel-veren': { map: garden, from: [2.8, 0.75, 2.35], to: [2.9, 0.02, 1.55], view: 50, animals: [] },
  'vogel-om': {
    map: garden, from: [0, 0.6, 4.05], to: [0, 0.12, 2.3], view: 35, freeze: 1.4,
    animals: (['pigeon', 'chicken-black', 'rooster'] as const).map((kind, i) => ({ ...animal(kind, (i - 1) * 0.6, 2.3, 2.2 - i * 0.6), act: { dead: true } })),
  },
  ...allAround('konijn-bruin', 'rabbit-brown'),
  ...allAround('konijn-wit', 'rabbit-white'),
  ...allAround('konijn-hollander', 'rabbit-dutch'),
  ...allAround('konijn-hangoor', 'rabbit-lop'),
  ...allAround('egel', 'hedgehog', 0.1),
  'egel-loopt': closeUp('hedgehog', Math.PI - 0.9, { speed: 1 }),
  'egel-snuffelt': closeUp('hedgehog', Math.PI - 0.9, { doing: emoting(3) }),
  'egel-valt': closeUp('hedgehog', Math.PI - 0.6, { up: 0.5, look: 0.08, doing: (time) => ({ dead: time > SETTLED - 1 }) }),
  ...allAround('kikker', 'frog', 0.17),
  'kikker-springt': closeUp('frog', Math.PI / 2 + 0.5, { up: 0.45, look: 0.35, far: 0.9, doing: () => ({ y: 0.25 }) }),
  'kikker-huppelt': closeUp('frog', Math.PI / 2 + 0.4, { speed: 1.2, far: 0.9 }),
  'kikker-tong': closeUp('frog', Math.PI - 0.7, { doing: emoting(3) }),
  'kindje-voor': child(0.4, 1.75, 0.75, 0.56),
  'kindje-zij': child(1.5, 1.75, 0.75, 0.56),
  'kindje-achter': child(2.7, 1.6, 0.9, 0.56),
  'kindje-roept': child(-0.35, 1.9, 0.5, 0.6, 42, true),
  'kindje-gezicht': child(0.35, 0.75, 0.86, 0.9, 30),
  'kindje-gezicht-roept': child(-0.5, 0.75, 0.8, 0.9, 32, true),
  'kindje-gezicht-recht': child(0, 0.75, 0.9, 0.92, 28),
  'kindje-gezicht-zij': child(1.45, 0.75, 0.9, 0.92, 28),
  /** Zoals een dier het kindje ziet, van een paar meter en van ver. */
  'kindje-3m': child(0.25, 3, 0.42, 0.6, 50),
  'kindje-7m': child(0.5, 7, 0.55, 0.7, 50),
  'kindje-romp': child(0.5, 0.75, 0.62, 0.56, 38),
  'kindje-laarzen': child(0.7, 0.75, 0.35, 0.16, 36),
  /** Zoals een dier het ziet. */
  'kindje-dier': child(0.25, 1.1, 0.24, 0.6, 60, true),
  'sla-los': { map: petrykOrchard, from: [0.35, 0.42, -0.75], to: [0, 0.2, 0], view: 36, animals: [], calls: false, leaf: { x: 0, y: 0, z: 0 } },
  'sla-tegenlicht': { map: petrykOrchard, from: [-0.3, 0.3, -0.7], to: [0, 0.22, 0], view: 34, animals: [], calls: false, leaf: { x: 0, y: 0, z: 0 } },
  'sla-ver': { map: petrykOrchard, from: [-0.8, 0.6, -4.5], to: [0, 0.2, 0], view: 50, animals: [animal('rabbit-brown', -1, -1.6, Math.PI)], calls: false, leaf: { x: 0, y: 0, z: 0 } },
  'kikker-sla': closeUp('frog', Math.PI - 0.6, { doing: () => ({ carries: true }) }),
  'egel-sla': closeUp('hedgehog', 0.4, { doing: () => ({ carries: true }) }),
  /** Net zo ver dat elk dier zijn eenvoudige versie laat zien. */
  'dieren-ver': {
    map: garden, from: [0, 0.6, 4.6], to: [0, 0.2, -0.8], view: 16,
    animals: (['rabbit-brown', 'rabbit-white', 'hedgehog', 'frog', 'rabbit-dutch', 'rabbit-lop'] as const).map((kind, i) => animal(kind, -0.95 + i * 0.38, -0.8, Math.PI - 0.8)),
  },
  'konijn-huppelt': closeUp('rabbit-brown', Math.PI / 2 + 0.3, { speed: 1.2 }),
  'konijn-springt': closeUp('rabbit-dutch', Math.PI / 2 + 0.4, { up: 0.45, look: 0.35, doing: () => ({ y: 0.25 }) }),
  'konijn-graaft': { map: garden, from: [2.35, 0.32, 2.15], to: [2.9, 0.13, 1.6], view: 38, animals: [animal('rabbit-dutch', 2.9, 1.6, -2.1)] },
  'konijn-oren': closeUp('rabbit-lop', Math.PI - 0.5, { doing: emoting(3) }),
  'konijn-danst': closeUp('rabbit-white', Math.PI - 0.3, { doing: emoting(2, 1.3) }),
  'konijn-valt': closeUp('rabbit-brown', Math.PI - 0.6, { up: 0.5, look: 0.08, doing: (time) => ({ dead: time > SETTLED - 1 }) }),
  'konijn-sla': closeUp('rabbit-brown', Math.PI - 0.6, { doing: () => ({ carries: true }) }),
};

/**
 * Eén oppervlak op een vloer, een muur, een bol, een balk en een paal. Alles op ware grootte.
 * Met een tint bekijken kan ook: `npm run foto -- --vraag tint=5a875e oppervlak-keramiek`.
 */
function samples(name: SurfaceName): THREE.Object3D {
  const stage = new THREE.Group();
  const material = surface(name, { tint: `#${new URLSearchParams(location.search).get('tint') ?? 'ffffff'}` });
  const grain = grainOf(material);
  const show = (shape: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    stage.add(mesh);
    return mesh;
  };
  if (grain === 'flat') {
    show(slab(6, 0.1, 5), 0, -0.05, 0);
    show(slab(6, 2.4, 0.2), 0, 1.2, -1.2);
  } else {
    // Iets met een nerf is in het echt een plank.
    for (let i = 0; i < 40; i++) show(slab(0.146, 2.4, 0.03, grain), (i - 19.5) * 0.15, 1.2, -1.2);
    for (let i = 0; i < 30; i++) show(slab(6, 0.03, 0.146, 'long'), 0, -0.015, 2 - i * 0.15);
  }
  show(inMetres(new THREE.SphereGeometry(0.3, 64, 48), grain, false), -0.75, 0.3, 0).geometry.computeVertexNormals();
  show(slab(1, 0.16, 0.16, 'long'), 0.35, 0.08, 0.35).rotation.y = 0.4;
  const post = drum(0.14, 0.14, 0.7);
  if (grain !== 'flat') {
    // Op een paal loopt u omhoog.
    const uv = post.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
  }
  const log = show(post, 0.9, 0.35, -0.4);
  if (name === 'kopshout') log.rotation.x = 1.2;
  return stage;
}
for (const name of Object.keys(recipes) as SurfaceName[]) {
  SHOTS[`oppervlak-${name}`] = { map: garden, from: [0.2, 0.85, 2], to: [0, 0.42, -0.4], view: 48, animals: [], stage: () => samples(name) };
  // Zoals een dier het ziet: met de neus erop.
  SHOTS[`dichtbij-${name}`] = { map: garden, from: [0.5, 0.42, 1.25], to: [0.2, 0.06, 0.15], view: 40, animals: [], stage: () => samples(name) };
}

for (const [name, shot] of Object.entries(GREEN)) SHOTS[name] = { map: garden, animals: [], ...shot };

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const view = new SceneView(canvas, garden);
const camera = view['camera'] as THREE.PerspectiveCamera;
const scene = view['scene'] as THREE.Scene;
let shown: Shot | null = null;
let stage: THREE.Object3D | null = null;
const PORTRAITS = 'portretten';
let grid: HTMLElement | null = null;
/** Zoveel seconden is deze plek al te zien. */
let passed = 0;

/** Eén beeld van deze plek. */
function draw(shot: Shot, dt: number, time: number, acts = false): void {
  passed += dt;
  const poses = shot.animals.map(({ kind, x, z, yaw, speed = 0, act = {}, doing }, id): AnimalView => {
    const y = groundHeight(x, z, shot.map.terrain(x, z) + 0.02, shot.map);
    const pose = { id, kind, x, z, yaw, speed, y, pecks: 0, attacks: 0, emotes: 0, head: act.head, carries: act.carries };
    const now = acts ? { ...pose, y: y + (act.up ?? 0), pecks: act.pecks ?? 0, attacks: act.attacks ?? 0, dead: act.dead, ...(act.emote && { emote: act.emote, emotes: 1 }) } : pose;
    return { ...now, ...doing?.(passed) };
  });
  view.updateAnimals(poses, dt);
  const [first] = poses;
  if (shot.follow && first) view.updateCamera(first.x, first.y, first.z, first.yaw, shot.follow.pitch, shot.follow.side, dt);
  else {
    camera.position.set(...shot.from!);
    camera.lookAt(...shot.to!);
  }
  const before = camera.fov;
  if (shot.view) {
    camera.fov = shot.view;
    camera.updateProjectionMatrix();
  }
  view.render(time, true);
  camera.fov = before;
  camera.updateProjectionMatrix();
}

/** Alle plaatjes uit het menu naast elkaar, op dezelfde kleur als daar. */
function showPortraits(): HTMLElement {
  const grid = document.createElement('div');
  grid.style.cssText = 'position: fixed; inset: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); place-content: center; justify-items: center; background: #efe6d6';
  const portraits = animalPortraits();
  grid.append(...ANIMALS.map(({ kind }) => portraits.canvas(kind)));
  for (const picture of grid.children) (picture as HTMLElement).style.cssText = 'width: 300px; height: auto';
  document.body.append(grid);
  return grid;
}

const api = {
  view,
  names: [...Object.keys(SHOTS).filter((name) => !/^(oppervlak|dichtbij|vogel|konijn|egel|kikker|kindje|sla)-/.test(name)), PORTRAITS],
  /** Zet een plek klaar: alle dieren zijn geland en alles is geladen. */
  async show(name: string): Promise<void> {
    grid?.remove();
    grid = name === PORTRAITS ? showPortraits() : null;
    if (grid) {
      bakeAll();
      return;
    }
    const shot = SHOTS[name];
    if (!shot) throw new Error(`Er is geen plek "${name}". Kies uit: ${Object.keys(SHOTS).join(', ')}`);
    shown = null;
    view.setMap(shot.map);
    view.clearAnimals();
    if (shot.calls !== undefined) view.showPetryk(shot.leaf ?? null, shot.calls);
    passed = 0;
    view.setShedDoor(shot.open === true);
    view['roundGarden']?.update(1);
    stage?.removeFromParent();
    stage = shot.stage?.() ?? null;
    if (stage) {
      view.garden.root.visible = shot.inGarden === true;
      scene.add(stage);
    } else if (shot.map === garden || shot.map === hideHouse) view.garden.root.visible = true;
    await document.fonts.ready;
    draw(shot, 1 / 30, 0);
    bakeAll();
    // Een kip schudt zand op als ze een kleine 2 seconden stilstaat.
    const last = shot.happens ? 66 : 80;
    for (let i = 0; i < last + 10; i++) {
      if (i === last) shot.happens?.(view);
      draw(shot, 1 / 30, i < last ? 0 : 1 / 60);
    }
    if (shot.freeze) for (let t = 0; t < shot.freeze; t += 1 / 60) draw(shot, 1 / 60, 1 / 60, true);
    shown = shot;
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  },
  /** Zoveel milliseconden kost één beeld, met wachten tot de videokaart klaar is. */
  measure(count = 60): { ms: number; calls: number; triangles: number } {
    const renderer = view['renderer'] as THREE.WebGLRenderer;
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (!shown) return { ms: 0, calls: 0, triangles: 0 };
    renderer.info.autoReset = false;
    renderer.info.reset();
    draw(shown, 0, 1 / 60, true);
    const { calls, triangles } = renderer.info.render;
    renderer.info.autoReset = true;
    finish();
    const start = performance.now();
    for (let i = 0; i < count; i++) {
      draw(shown, 0, 1 / 60, true);
      finish();
    }
    return { ms: (performance.now() - start) / count, calls, triangles };
  },
};
Object.assign(window, { foto: api });

const wanted = new URLSearchParams(location.search).get('plek');
if (wanted) void api.show(wanted);
function loop(): void {
  const step = shown?.happens || shown?.freeze ? 0 : 1 / 60;
  if (shown) draw(shown, step, step, true);
  requestAnimationFrame(loop);
}
loop();
