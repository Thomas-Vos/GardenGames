/** Een obstakel waar duiven en de camera tegenaan botsen. Maten in meters. */
export type Collider =
  | { kind: 'box'; x: number; z: number; halfW: number; halfD: number; height: number }
  | { kind: 'circle'; x: number; z: number; r: number; height: number };

export type InteractableId = 'sign' | 'mode' | 'animal' | 'settings' | 'start';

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
  colliders: readonly Collider[];
  interactables: readonly Interactable[];
  /** Spelers komen in een kring rond dit punt binnen. */
  spawn: { x: number; z: number; radius: number; yaw: number };
}
