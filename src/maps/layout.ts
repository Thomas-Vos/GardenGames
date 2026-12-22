import { house } from './house';

/** Plekken van alle voorwerpen. Botsingen en 3D-beeld gebruiken dezelfde getallen. */
export const layout = {
  /** Alleen de tuin zelf, zonder het huis. */
  bounds: { minX: -6, maxX: 6, minZ: -5, maxZ: 5 },
  hammock: { x: -1, z: -3.7, length: 3.2 },
  plants: [
    { x: -3.7, z: -4.2 },
    { x: 1.9, z: -4.3 },
  ],
  chair: { x: -4.9, z: -2.2 },
  table: { x: 4.3, z: -2.4, radius: 0.46, top: 1.13 },
  /** Staat op de tafel en is een stuk kleiner dan die op het gras. */
  tableLantern: { x: 4.4, z: -2.4, size: 0.75 },
  lanterns: [
    { x: 3.5, z: -1.7 },
    { x: 5, z: -1.6 },
  ],
  flowerPot: { x: 5.1, z: 1 },
  bench: { x: -5.4, z: 3.5 },
  /** Vastgeschroefd op een paal van de schutting; `x` is de voorkant van die paal. */
  sign: { x: -5.92, z: 1 },
  /** `reach` is hoe dichtbij je moet staan. Die cirkels overlappen niet, dus je pikt altijd in de goede bak. */
  bowls: {
    // De gamemodes staan bij elkaar aan de linkerkant.
    petryk: { x: -4.2, z: 0.35, reach: 0.65 },
    impostor: { x: -2.9, z: 0.35, reach: 0.65 },
    hide: { x: -1.6, z: 0.35, reach: 0.65 },
    ffa: { x: -0.3, z: 0.35, reach: 0.65 },
    // De andere bakken staan rechts.
    animal: { x: 1.6, z: 0.35, reach: 0.65 },
    settings: { x: 2.9, z: 0.35, reach: 0.65 },
    start: { x: 4.35, z: 0.5, reach: 0.8 },
  },
  rug: { x: 0, z: 3.1, width: 3.2, depth: 2 },
  /** Langs de rechterkant, met de keuken erin. */
  house,
} as const;
