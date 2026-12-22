/** Een zachte, ronde heuvel. Buiten de straal is hij helemaal weg. */
export interface Hill {
  x: number;
  z: number;
  height: number;
  radius: number;
}

/** Geeft de hoogte van de grond op elke plek, in meters. */
export type Terrain = (x: number, z: number) => number;

export function createTerrain(hills: readonly Hill[]): Terrain {
  return (x, z) => {
    let height = 0;
    for (const hill of hills) {
      const inside = 1 - ((x - hill.x) ** 2 + (z - hill.z) ** 2) / hill.radius ** 2;
      if (inside > 0) height += hill.height * inside * inside;
    }
    return height;
  };
}
