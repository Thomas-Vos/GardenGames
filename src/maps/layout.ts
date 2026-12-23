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
  bench: { x: -5.4, z: 3.75 },
  /** Vastgeschroefd op een paal van de schutting; `x` is de voorkant van die paal. */
  sign: { x: -5.92, z: 1 },
  /**
   * `reach` is hoe dichtbij je moet staan. Die cirkels overlappen niet, dus je pikt altijd in de goede bak.
   * `turn` draait een bak met zijn bordje, zodat je het vanaf het kleed goed leest.
   * Vanaf het kleed staat geen bordje voor een ander; de tests controleren dat.
   */
  bowls: {
    // De gamemodes staan als los groepje links van het midden.
    petryk: { x: -3.44, z: -0.04, turn: 0.54, reach: 0.55 },
    hide: { x: -0.97, z: -0.98, turn: 0.15, reach: 0.55 },
    impostor: { x: -1.52, z: 0.24, turn: 0.29, reach: 0.55 },
    ffa: { x: -3.24, z: -1.22, turn: 0.42, reach: 0.55 },
    tag: { x: -4.81, z: -0.46, turn: 0.63, reach: 0.55 },
    // Langs de schutting, tussen het bord met de kamercode en het bankje. Je kunt er aan alle kanten langs.
    settings: { x: -5.15, z: 2.25, turn: 1.3, reach: 0.55 },
    // In het midden en een vijfde groter dan de rest, met ruimte voor iedereen eromheen.
    start: { x: 0.45, z: -0.01, turn: -0.09, size: 1.2, reach: 1 },
    animal: { x: 2.72, z: -0.23, turn: -0.43, reach: 0.65 },
  },
  /** Voor de kippen. De open kant wijst naar het kleed; tussen kleed en Dier loop je er vrij langs. */
  sandbox: { x: 2.9, z: 1.6, turn: -0.58, width: 1.6, depth: 1.15 },
  rug: { x: 0, z: 3.1, width: 3.2, depth: 2 },
  /** Langs de rechterkant, met de keuken erin. */
  house,
} as const;
