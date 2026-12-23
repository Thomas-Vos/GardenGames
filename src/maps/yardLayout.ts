/**
 * Plattegrond van de schuurtjestuin. Maten in meters; x loopt naar het huis toe en z naar de heg.
 * Alles wat je hier verplaatst, verhuist in het beeld en in de botsingen mee.
 */
export const yardLayout = {
  bounds: { minX: -9, maxX: 9, minZ: -7, maxZ: 7 },
  /** De lange schuur met een plat dak. Buitenmaten. Tussen de schuur en het huis zit een gangetje onder het dak. */
  start: {
    minX: 3.2, maxX: 8.2, minZ: -4.6, maxZ: -0.4,
    wall: 0.2, height: 2.3, eaves: 0.2,
    door: { x: 5.4, width: 1.5, height: 1.9 },
  },
  /** Het grote bijgebouw loopt buiten de tuin nog een stuk door. */
  outbuilding: { minX: -13.2, maxX: -6.4, minZ: 0.4, maxZ: 7.4, height: 2.7 },
  smallShed: { minX: -6, maxX: -2.2, minZ: -7, maxZ: -4.9, height: 2.3 },
  /** De overkapping naast het bijgebouw: daar loop je onderdoor. */
  carport: { minX: -9, maxX: -6.4, minZ: -3, maxZ: 0.4, height: 2.1 },
  /** Het huis staat tegen de rand van de tuin. */
  house: { front: 9, minZ: -7.6, maxZ: 14, depth: 12, eaves: 3.2, ridge: 7.6, doors: { z: 3, width: 1.9 } },
  terrace: { minX: 3.6, maxX: 9, minZ: -0.4, maxZ: 7 },
  /** Donkere tegels, met een ondiepe vijver erin. */
  dark: { minX: -3.2, maxX: 3.6, minZ: 3.2, maxZ: 7 },
  pond: { minX: -2, maxX: 1.2, minZ: 4.34, maxZ: 5.86 },
  /** Het lichte pad slingert van de kleine schuur naar het terras. */
  path: { width: 0.75, points: [[-3.9, -4.7], [-1.4, -4.3], [0.1, -2.7], [0.2, -0.5], [1.3, 1.5], [2.8, 1.8], [3.9, 1.2]] },
  /** Beeld van een zeilschip achter de vijver. `foot` is de hoogte van de sokkel; de boeg wijst naar `turn`. */
  brig: { x: 1.1, z: 6.68, turn: -Math.PI / 2, size: 1.15, foot: 0.5 },
  trees: [
    { x: -2.4, z: -2.2, size: 1, bench: true },
    { x: -5.2, z: 3.6, size: 0.85, bench: false },
    { x: -3.9, z: 5.9, size: 1, bench: false },
  ],
  bench: { radius: 0.75, height: 0.42 },
  /** Heg met een doorgang op dierhoogte. */
  hedge: { x: -2.8, z: 2.6, width: 3.2, depth: 0.5, height: 0.85, hole: { width: 0.8, height: 0.52 } },
  hills: [
    { x: 0.9, z: -2.1, height: 0.28, radius: 2 },
    { x: -0.6, z: 0.7, height: 0.18, radius: 1.5 },
    { x: 0.5, z: -5.6, height: 0.16, radius: 1.3 },
  ],
  /** Hoger dan de regenton kom je nergens. */
  highest: 1,
  /** Alleen bij Petryk. */
  leaf: { x: 0.4, z: 0.4 },
  child: { x: 2.3, z: 6.3, yaw: 0, r: 0.27, height: 1.1 },
} as const;
