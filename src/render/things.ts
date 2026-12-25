import * as THREE from 'three';
import type { Part, Thing } from '../maps/thing';
import { markLoose } from './loose';
import { drum, inMetres, slab } from './metric';
import { grainOf } from './surface';

export { markLoose };

/** Bij elke naam uit de map hoort een materiaal. */
export type Looks<Look extends string> = Record<Look, THREE.Material>;

/** Met zoveel kanten oogt een pot of paal rond. Wat er vier of minder heeft, is met opzet hoekig. */
const roundSides = (sides: number, r: number) => (sides <= 4 ? sides : Math.max(sides, r < 0.03 ? 8 : r < 0.15 ? 16 : 28));

/** De vorm van een stuk, met een uv in meters en afgeronde randen. */
function geometryOf(part: Part, look: THREE.Material): THREE.BufferGeometry {
  if (part.shape === 'block') return slab(part.w, part.h, part.d, grainOf(look));
  if (part.shape === 'round') return drum(part.top, part.bottom, part.h, roundSides(part.sides, Math.max(part.top, part.bottom)), part.open);
  if (part.shape === 'bush') return inMetres(new THREE.IcosahedronGeometry(part.r, 2));
  throw new Error('Een schil teken je zelf, op naam. Zie src/render/yard/things.ts.');
}

/** Tekent een voorwerp uit de map zoals het daar beschreven staat. Voor iets eenvoudigs, zoals een lantaarn. `ground` is de hoogte van het gras eronder. */
export function buildThing<Look extends string>(thing: Thing<Look>, looks: Looks<Look>, ground = 0): THREE.Group {
  const group = new THREE.Group();
  group.name = thing.name;
  group.position.set(thing.x, ground + (thing.raise ?? 0), thing.z);
  group.rotation.y = thing.turn ?? 0;
  group.scale.setScalar(thing.size ?? 1);
  for (const part of thing.parts) {
    if (part.hidden) continue;
    const look = looks[part.look];
    const mesh = new THREE.Mesh(geometryOf(part, look), look);
    const [x, y, z] = part.at;
    mesh.position.set(x, y + part.h / 2, z);
    mesh.rotation.set(part.tilt?.[0] ?? 0, part.turn ?? 0, part.tilt?.[1] ?? 0);
    mesh.receiveShadow = true;
    // Wat zelf licht geeft, maakt geen schaduw.
    mesh.castShadow = !(look instanceof THREE.MeshBasicMaterial);
    if (part.loose) markLoose(mesh, part.loose);
    group.add(mesh);
  }
  return group;
}
