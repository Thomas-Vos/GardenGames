import type { GameMode } from '../sim/modes';
import type { Terrain } from './terrain';

/** Een obstakel waar duiven en de camera tegenaan botsen. Maten in meters. */
export type Collider = {
  x: number;
  z: number;
  /** Hoogte van de bovenkant, gemeten vanaf nul en dus met de heuvel erbij. Daar kun je op staan. */
  height: number;
  /** Hoogte van de onderkant, voor iets waar je onderdoor kunt. Zonder is dat de grond. */
  base?: number;
  /** Zacht doek dat meegeeft: daar stap je makkelijker op dan op iets hards. */
  cloth?: true;
} & ({ kind: 'box'; halfW: number; halfD: number; /** Gedraaid om zijn as, in radialen. */ turn?: number } | { kind: 'circle'; r: number });

/** Elke gamemode heeft een eigen voerbak met dezelfde naam. */
export type InteractableId = 'sign' | GameMode | 'animal' | 'settings' | 'start';

/** Iets waar je naartoe loopt om het te gebruiken. */
export interface Interactable {
  id: InteractableId;
  x: number;
  z: number;
  /** Hoe dichtbij je moet staan. */
  reach: number;
}

/**
 * Alles wat de spelregels van een map moeten weten. Het 3D-beeld staat hier los
 * van, zodat een nieuwe map erbij kan zonder de regels aan te passen.
 *
 * Assen: x loopt naar rechts, z loopt naar de kijker toe.
 */
export interface GameMap {
  id: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Hoogte van het gras. Nergens lager dan nul, anders komt er een kier onder de muren. */
  terrain: Terrain;
  colliders: readonly Collider[];
  interactables: readonly Interactable[];
  /** Spelers komen in een kring rond dit punt binnen. */
  spawn: { x: number; z: number; radius: number; yaw: number };
  /** Alleen als er Petryk gespeeld wordt: waar het slablaadje begint en waar het kindje staat. */
  petryk?: { leaf: { x: number; z: number }; child: { x: number; z: number; yaw: number } };
  /** Alleen als er Hide & seek gespeeld wordt. */
  hide?: {
    /** Wie binnen dit vlak staat, is in het huis. */
    inside: { minX: number; maxX: number; minZ: number; maxZ: number };
    spots: readonly HidingSpot[];
  };
}

/** Een plek waar een dier zich helemaal kan verstoppen. */
export interface HidingSpot {
  name: string;
  room: string;
  x: number;
  z: number;
  /** Hoogte van de poten, bijvoorbeeld boven op een kast. */
  y: number;
}

/** Een map waarop een ronde gespeeld kan worden. Iedereen begint in een dichte schuur. */
export interface RoundMap extends GameMap {
  start: {
    /** Eén plek in de schuur voor elk dier. */
    slots: readonly { x: number; z: number }[];
    yaw: number;
    /** Punten waar iedereen langs loopt om buiten te komen. */
    exit: readonly { x: number; z: number }[];
    /** Dezelfde map, maar met de schuurdeur open. */
    open: GameMap;
  };
}

export type HideMap = GameMap & Required<Pick<GameMap, 'hide'>>;
export type PetrykMap = RoundMap & Required<Pick<GameMap, 'petryk'>>;
