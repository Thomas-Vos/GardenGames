import * as THREE from 'three';
import type { Part, Thing } from '../maps/thing';
import { bloomOf, foliageOf, growBlooms, growBush, type Bud } from './bushes';
import { markLoose } from './loose';
import { drum, inMetres, slab } from './metric';
import { lumpy } from './shapes';
import { grainOf } from './surface';

export { markLoose };

/** Bij elke naam uit de map hoort een materiaal. */
export type Looks<Look extends string> = Record<Look, THREE.Material>;

const inside = new Map<THREE.Material, THREE.Material>();
/** Van een open vorm zie je ook de binnenkant. */
function bothSides(material: THREE.Material): THREE.Material {
  let copy = inside.get(material);
  if (!copy) {
    copy = material.clone();
    // Een kopie neemt de aanpassingen aan de shader niet mee.
    copy.onBeforeCompile = material.onBeforeCompile;
    copy.customProgramCacheKey = material.customProgramCacheKey;
    copy.side = THREE.DoubleSide;
    inside.set(material, copy);
  }
  return copy;
}

/** Met zoveel kanten oogt een pot of paal rond. Wat er vier of minder heeft, is met opzet hoekig. */
const roundSides = (sides: number, r: number) => (sides <= 4 ? sides : Math.max(sides, r < 0.03 ? 8 : r < 0.15 ? 16 : 28));

/** De vorm van een stuk, met een uv in meters en afgeronde randen. */
export function geometryOf(part: Part, look: THREE.Material): THREE.BufferGeometry {
  switch (part.shape) {
    case 'block':
      return slab(part.w, part.h, part.d, grainOf(look));
    case 'round':
      return drum(part.top, part.bottom, part.h, roundSides(part.sides, Math.max(part.top, part.bottom)), part.open);
    case 'shell':
      return drum(part.top, part.bottom, part.h, 16, true, part.from, part.span);
    case 'bush':
      return inMetres(part.lump ? lumpy(part.r, part.detail, part.lump) : new THREE.IcosahedronGeometry(part.r, Math.max(2, part.detail)));
  }
}

/**
 * Tekent een voorwerp uit de map. `ground` is de hoogte van het gras eronder. Een `bush` waarvan het uiterlijk met
 * `leafy` of `blooming` is gemaakt, wordt een echte struik of bloem.
 */
export function buildThing<Look extends string>(thing: Thing<Look>, looks: Looks<Look>, ground = 0): THREE.Group {
  const group = new THREE.Group();
  group.name = thing.name;
  group.position.set(thing.x, ground + (thing.raise ?? 0), thing.z);
  group.rotation.y = thing.turn ?? 0;
  group.scale.setScalar(thing.size ?? 1);
  const buds: Bud[] = [];
  thing.parts.forEach((part, index) => {
    if (part.hidden) return;
    const look = looks[part.look];
    if (part.shape === 'bush' && bloomOf(look)) {
      buds.push({ look, at: new THREE.Vector3(part.at[0], part.at[1] + part.r, part.at[2]), radius: part.r });
      return;
    }
    if (part.shape === 'bush' && foliageOf(look)) {
      const bush = growBush(look, part.r, index + Math.round(Math.abs(thing.x * 7 + thing.z * 13)));
      bush.position.set(part.at[0], part.at[1] + part.r, part.at[2]);
      if (part.loose) bush.traverse((object) => object instanceof THREE.Mesh && markLoose(object, part.loose!));
      group.add(bush);
      return;
    }
    const mesh = new THREE.Mesh(geometryOf(part, look), part.open || part.shape === 'shell' ? bothSides(look) : look);
    const [x, y, z] = part.at;
    mesh.position.set(x, y + part.h / 2, z);
    mesh.rotation.set(part.tilt?.[0] ?? 0, part.turn ?? 0, part.tilt?.[1] ?? 0);
    mesh.receiveShadow = true;
    // Wat zelf licht geeft, maakt geen schaduw.
    mesh.castShadow = !(look instanceof THREE.MeshBasicMaterial);
    if (part.loose) markLoose(mesh, part.loose);
    group.add(mesh);
  });
  for (const flowers of growBlooms(buds)) group.add(flowers);
  return group;
}
