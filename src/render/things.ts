import * as THREE from 'three';
import type { Part, Thing } from '../maps/thing';
import { box, lumpy } from './shapes';

/** Bij elke naam uit de map hoort een materiaal. */
export type Looks<Look extends string> = Record<Look, THREE.Material>;

const inside = new Map<THREE.Material, THREE.Material>();
/** Van een open vorm zie je ook de binnenkant. */
function bothSides(material: THREE.Material): THREE.Material {
  let copy = inside.get(material);
  if (!copy) {
    copy = material.clone();
    copy.side = THREE.DoubleSide;
    inside.set(material, copy);
  }
  return copy;
}

function geometryOf(part: Part): THREE.BufferGeometry {
  switch (part.shape) {
    case 'block':
      return box(part.w, part.h, part.d);
    case 'round':
      return new THREE.CylinderGeometry(part.top, part.bottom, part.h, part.sides, 1, part.open);
    case 'shell':
      return new THREE.CylinderGeometry(part.top, part.bottom, part.h, 8, 1, true, part.from, part.span);
    case 'bush':
      return part.lump ? lumpy(part.r, part.detail, part.lump) : new THREE.IcosahedronGeometry(part.r, part.detail);
  }
}

/** Tekent een voorwerp uit de map. `ground` is de hoogte van het gras eronder. */
export function buildThing<Look extends string>(thing: Thing<Look>, looks: Looks<Look>, ground = 0): THREE.Group {
  const group = new THREE.Group();
  group.name = thing.name;
  group.position.set(thing.x, ground + (thing.raise ?? 0), thing.z);
  group.rotation.y = thing.turn ?? 0;
  group.scale.setScalar(thing.size ?? 1);
  for (const part of thing.parts) {
    if (part.hidden) continue;
    const look = looks[part.look];
    const mesh = new THREE.Mesh(geometryOf(part), part.open || part.shape === 'shell' ? bothSides(look) : look);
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

/** Voor beeld dat niet uit de map komt en waar je bewust doorheen kunt. De reden staat in src/maps/loose.ts. */
export function markLoose<T extends THREE.Object3D>(object: T, why: NonNullable<Part['loose']>): T {
  object.userData.loose = why;
  return object;
}
