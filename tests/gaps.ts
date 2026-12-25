import * as THREE from 'three';
import { falcon } from '../src/maps/falcon';
import { falconLayout } from '../src/maps/falconLayout';
import { garden } from '../src/maps/garden';
import { LOOSE } from '../src/maps/loose';
import { orchard, orchardLayout } from '../src/maps/orchard';
import type { Collider, GameMap } from '../src/maps/types';
import { yard } from '../src/maps/yard';
import { yardLayout } from '../src/maps/yardLayout';
import { JUMP_HEIGHT, PIGEON_HEIGHT } from '../src/sim/pigeon';
import { isOver } from '../src/sim/shape';

/** Zo ver mag beeld opzij en omhoog buiten zijn botsvorm steken: een plint, een klok, de rand onder een tafelblad. */
const SLACK = { side: 0.1, up: 0.07 };
/** Wat zo plat op de grond ligt, daar loop je overheen: kleed, deurmat, schaduwvlekken, gras. */
const FLAT = 0.03;
/** Doek geeft mee, en de randen krullen omhoog. */
const CLOTH_SLACK = { side: 0.1, up: 0.15 };
/** De hoogste plek waar je misschien op kunt staan is een plantje op het rek. Daarvandaan springend komt je kop hier. */
const REACH = 1.9 + JUMP_HEIGHT + PIGEON_HEIGHT;
/** In de boomgaard is de bovenste hooibaal de hoogste plek. */
const ORCHARD_REACH = 2 * orchardLayout.bale.height + JUMP_HEIGHT + PIGEON_HEIGHT;
/** In de schuurtjestuin is dat de regenton. */
const YARD_REACH = yardLayout.highest + JUMP_HEIGHT + PIGEON_HEIGHT;
/** Ook in de Valkentuin. */
const FALCON_REACH = falconLayout.highest + JUMP_HEIGHT + PIGEON_HEIGHT;
const reachOf = (map: GameMap) => (map.id === orchard.id ? ORCHARD_REACH : map.id === yard.id ? YARD_REACH : map.id === falcon.id ? FALCON_REACH : REACH);

/** Waar elk hoekpunt van een vorm staat: x, y, z achter elkaar. Bij een dier of het kindje buigt het mee met de botten. */
function cornersOf(mesh: THREE.Mesh, place: THREE.Matrix4): Float32Array {
  const { count } = mesh.geometry.attributes.position!;
  const corners = new Float32Array(count * 3);
  const corner = new THREE.Vector3();
  for (let i = 0; i < count; i++) mesh.getVertexPosition(i, corner).applyMatrix4(place).toArray(corners, i * 3);
  return corners;
}

/** Zoekt een punt van dit beeld waar een speler doorheen kan. Kijkt op elk vlak om de tien centimeter. */
function gapIn(mesh: THREE.Mesh, map: GameMap): THREE.Vector3 | null {
  if (!(mesh instanceof THREE.InstancedMesh)) return gapAt(mesh, mesh.matrixWorld, map);
  const place = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, place);
    const gap = gapAt(mesh, place.premultiply(mesh.matrixWorld), map);
    if (gap) return gap;
  }
  return null;
}

function gapAt(mesh: THREE.Mesh, place: THREE.Matrix4, map: GameMap): THREE.Vector3 | null {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const { colliders } = map;
  const reach = reachOf(map);
  const holds = (c: Collider, x: number, y: number, z: number) => {
    const slack = c.cloth ? CLOTH_SLACK : SLACK;
    return y < c.height + slack.up && y > (c.base ?? 0) - slack.up && isOver(c, x, z, slack.side);
  };
  // Buren liggen bijna altijd in dezelfde botsvorm, dus die proberen we het eerst.
  let last: Collider | undefined;
  const isGap = (x: number, y: number, z: number): boolean => {
    // Verder dan de rand van de map kom je niet.
    if (x < minX + SLACK.side || x > maxX - SLACK.side || z < minZ + SLACK.side || z > maxZ - SLACK.side) return false;
    if (y > reach || y < map.terrain(x, z) + FLAT) return false;
    if (last && holds(last, x, y, z)) return false;
    last = colliders.find((c) => holds(c, x, y, z));
    return last === undefined;
  };

  const corners = cornersOf(mesh, place);
  for (let i = 0; i < corners.length; i += 3) {
    const [x, y, z] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
    if (isGap(x, y, z)) return new THREE.Vector3(x, y, z);
  }
  const { index } = mesh.geometry;
  const count = index?.count ?? corners.length / 3;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const all = [a, b, c];
  const bounds = new THREE.Box3();
  for (let i = 0; i < count; i += 3) {
    all.forEach((corner, n) => corner.fromArray(corners, (index ? index.getX(i + n) : i + n) * 3));
    // Van een klein vlak zijn de hoeken genoeg, en die zijn al geweest.
    const steps = Math.min(150, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.1));
    if (steps <= 1) continue;
    bounds.setFromPoints(all);
    if (bounds.min.y > reach || bounds.max.x < minX || bounds.min.x > maxX || bounds.max.z < minZ || bounds.min.z > maxZ) continue;
    // Botsvormen hebben geen deuken: liggen alle hoeken in dezelfde vorm, dan ligt het hele vlak erin.
    if (colliders.some((shape) => all.every(({ x, y, z }) => holds(shape, x, y, z)))) continue;
    for (let u = 0; u <= steps; u++) {
      for (let v = 0; v <= steps - u; v++) {
        const [pa, pb, pc] = [1 - (u + v) / steps, u / steps, v / steps];
        const [x, y, z] = [a.x * pa + b.x * pb + c.x * pc, a.y * pa + b.y * pb + c.y * pc, a.z * pa + b.z * pb + c.z * pc];
        if (isGap(x, y, z)) return new THREE.Vector3(x, y, z);
      }
    }
  }
  return null;
}

/** Eén duidelijke regel voor elk voorwerp waar je doorheen kunt. */
export function findGaps(root: THREE.Object3D, map: GameMap = garden): string[] {
  root.updateMatrixWorld(true);
  const gaps: string[] = [];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const why: unknown = object.userData.loose;
    if (why !== undefined) {
      if (!(String(why) in LOOSE)) gaps.push(`De uitzondering "${String(why)}" staat niet in src/maps/loose.ts.`);
      return;
    }
    const gap = gapIn(object, map);
    if (!gap) return;
    const name = object.name || object.parent?.name || `Een voorwerp zonder naam (${object.geometry.type})`;
    const at = [gap.x, gap.y, gap.z].map((n) => n.toFixed(2)).join(', ');
    gaps.push(`${name} is niet solide: op x, y, z = ${at} loop je er doorheen. Zet het voorwerp in src/maps/gardenThings.ts, of geef met markLoose een reden uit src/maps/loose.ts.`);
  });
  return gaps;
}
