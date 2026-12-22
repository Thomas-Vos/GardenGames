/**
 * Alles in beeld is solide, behalve wat hier staat. Elke uitzondering heeft een reden.
 * De test in tests/solid.test.ts faalt als er iets anders staat waar je doorheen kunt.
 * Wat plat op de grond ligt, zoals het kleed, de deurmat en schaduwvlekken, hoeft hier niet bij.
 */
export const LOOSE = {
  grass: 'gras buigt mee',
  leaves: 'bladeren en bloemen buigen mee; de kern van de plant en de heg zelf zijn wel solide',
  cords: 'touw, snoer en lampjes zijn te dun',
  water: 'door de ondiepe vijver kun je waden',
} as const;

export type Loose = keyof typeof LOOSE;
