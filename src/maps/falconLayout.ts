/**
 * Plattegrond van de Valkentuin. Maten in meters. Het huis is een U met de open kant naar +z.
 * Daarbinnen ligt de patio. Het grasveld ervoor en de strook links van het huis vormen samen een L.
 * Alles wat je hier verplaatst, verhuist in het beeld en in de botsingen mee.
 */
export const falconLayout = {
  bounds: { minX: -9.5, maxX: 9.5, minZ: -7.5, maxZ: 7.5 },
  house: {
    /** Buitenmaten. Het achterhuis en de rechtervleugel lopen buiten de tuin nog een stukje door. */
    left: { minX: -5.7, maxX: -1.9, maxZ: 2.8 },
    back: { minZ: -8.6, maxZ: -4.4 },
    right: { minX: 3.7, maxX: 9.9, maxZ: 1.2 },
    /** Hoogte van de dakrand en van de nok, en hoe ver het dak oversteekt. */
    eaves: 2.42, ridge: 4.7, overhang: 0.3,
    /** De tuindeuren in het achterhuis. */
    doors: { x: 0.9, width: 1.8 },
  },
  /** De garage in de rechtervleugel, waar elke ronde begint. Buitenmaten. */
  start: {
    minX: 3.7, maxX: 9.5, minZ: -3, maxZ: 1.2,
    wall: 0.2, height: 2.3,
    door: { x: 6.6, width: 1.7, height: 1.9 },
  },
  /** De tweede route: een overdekte doorgang door de linkervleugel, van de strook naar de patio. */
  passage: { minZ: -3.9, maxZ: -2.7, height: 1.9 },
  terrace: { minX: 0.2, maxX: 3.7, minZ: -4.4, maxZ: -1.1 },
  /** Tegels voor de garagedeur. */
  apron: { minX: 5.4, maxX: 7.8, minZ: 1.2, maxZ: 2.4 },
  /** De lange strook roodbruine grond. Hij loopt voorbij de vleugel door in het gras. */
  strip: { minX: -9.5, maxX: -5.7, minZ: -7.5, maxZ: 4 },
  /** Donkere grond onder de struiken in de patio. */
  beds: [
    { minX: -1.9, maxX: -0.8, minZ: -2.4, maxZ: 1.75 },
    { minX: 1.75, maxX: 2.95, minZ: -1.05, maxZ: 1.75 },
  ],
  /** Het lichte pad loopt van het terras door de open kant naar de strook. */
  path: { width: 0.7, points: [[0.9, -1.08], [0.6, 0.3], [0.25, 1.7], [0.15, 3.1], [-1, 4.3], [-3, 4.7], [-5, 4.45], [-6.5, 3.85], [-7.4, 2.9]] },
  trees: [
    { x: 4.4, z: 5.3, size: 1, bench: true },
    { x: -3.2, z: 6.5, size: 0.9, bench: false },
    { x: -7.4, z: -5, size: 0.85, bench: false },
    { x: -8.3, z: 5.9, size: 1.05, bench: false },
  ],
  bench: { radius: 0.75, height: 0.42 },
  /** Een holle boomstam: je kunt eroverheen en erdoorheen. `hollow` is de halve breedte van de ruimte binnenin. */
  log: { x: 0.9, z: 6.2, turn: 0.22, length: 2.1, radius: 0.4, hollow: 0.28 },
  parasol: { x: 2, z: -2.7, radius: 1.15, height: 2.15 },
  /**
   * De beelden waar de tuin naar heet. `turn` is waar het lijf heen kijkt (0 is naar +z), `head` hoe ver de kop opzij staat,
   * `lean` hoe ver hij voorover zit en `foot` de hoogte van de sokkel.
   */
  statues: {
    stone: { x: -0.18, z: -0.55, turn: 0.25, size: 0.82, head: -0.6, lean: 0, foot: 0.55 },
    wood: { x: -4.7, z: 5.55, turn: 1.1, size: 0.98, head: -0.75, lean: 0.14, foot: 0.4 },
  },
  hills: [
    { x: 1.9, z: 3.35, height: 0.12, radius: 0.9 },
    { x: -2.6, z: 4.8, height: 0.18, radius: 1.25 },
    { x: 7, z: 4.3, height: 0.2, radius: 1.4 },
    { x: -7.6, z: -2.6, height: 0.2, radius: 1.2 },
    { x: -7.2, z: 1.95, height: 0.18, radius: 1.05 },
  ],
  /** Hoger dan de regenton kom je nergens. */
  highest: 1,
  /** Alleen bij Petryk. */
  leaf: { x: 1.6, z: 4.7 },
  child: { x: -1.6, z: 6.6, yaw: 0, r: 0.27, height: 1.1 },
} as const;
