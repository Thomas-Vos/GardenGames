import * as THREE from 'three';
import { mix } from './animals/clay';
import { skeletonOf } from './animals/pelt';
import { BLINK, EYE, HINGE, SHUT, childSkin } from './childHead';
import { ELBOW, SHOULDER, WRIST, bodyClothes, sleeveClothes, type Garment } from './childClothes';
import { ABOVE_SHADOW, groundShadow, groundShadowMaterial } from './groundShadow';

/** Hoe ver de bovenarm omhoog gaat bij het zwaaien, in radialen vanaf recht naar beneden. */
const WAVE = 2.45;
const NECK = { y: 0.782, z: 0 };
/** Een kindje heeft een groot hoofd voor zijn lijf. */
const HEAD = 1.2;

export interface ChildView {
  root: THREE.Group;
  /** `calling` is waar zolang het kindje roept. */
  update(dt: number, calling: boolean): void;
}

interface Arm {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
}

/** Hangt een vorm ergens aan. Met een skelet buigt hij mee. */
function hang(parent: THREE.Object3D, { shape, material }: Garment, skeleton?: THREE.Skeleton): THREE.Mesh {
  const mesh = skeleton ? new THREE.SkinnedMesh(shape, material) : new THREE.Mesh(shape, material);
  if (mesh instanceof THREE.SkinnedMesh) mesh.bind(skeleton!, new THREE.Matrix4());
  mesh.name = 'kindje';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.renderOrder = ABOVE_SHADOW;
  parent.add(mesh);
  return mesh;
}

function joint(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

/** Het kindje dat om het slablaadje roept, in een trui, een tuinbroek en laarsjes. Kijkt net als de dieren naar -z. */
export function createChild(): ChildView {
  const root = new THREE.Group();
  root.name = 'kindje';
  const shadow = groundShadow(new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2), groundShadowMaterial(0.5));
  shadow.position.y = 0.012;
  const body = new THREE.Group();
  root.add(shadow, body);
  for (const garment of bodyClothes()) hang(body, garment);

  const { skin, head: face, hand: handShape, eyes, hair } = childSkin();
  const head = new THREE.Group();
  const jaw = joint(head, ...HINGE);
  const lids = joint(head, 0, EYE.at[1], EYE.at[2]);
  hang(head, { shape: face, material: skin }, skeletonOf(head, [head, jaw, lids], []));
  hang(head, eyes);
  // Lokken die op elkaar schaduw geven, worden vlekkerig. Het hoofd eronder geeft al schaduw.
  hang(head, hair).castShadow = false;
  head.position.set(0, NECK.y, NECK.z);
  head.scale.setScalar(HEAD);
  body.add(head);

  const sleeve = sleeveClothes();
  const [left, right] = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    const elbow = joint(shoulder, ...ELBOW);
    const wrist = joint(elbow, WRIST[0] - ELBOW[0], WRIST[1] - ELBOW[1], WRIST[2] - ELBOW[2]);
    hang(shoulder, sleeve, skeletonOf(shoulder, [shoulder, elbow], []));
    hang(wrist, { shape: handShape, material: skin });
    // De linkerarm is het spiegelbeeld van de rechter.
    const mirror = joint(body, SHOULDER.x * side, SHOULDER.y, 0.004);
    mirror.scale.x = side;
    mirror.add(shoulder);
    return { shoulder, elbow, wrist };
  }) as [Arm, Arm];

  let time = 0;
  let excited = 0;
  return {
    root,
    update(dt, calling) {
      time += dt;
      excited += (Number(calling) - excited) * Math.min(1, dt * 8);
      body.position.y = Math.abs(Math.sin(time * 7)) * 0.045 * excited;
      right.shoulder.rotation.z = mix(0.17, WAVE + Math.sin(time * 11) * 0.06, excited);
      right.elbow.rotation.z = (0.3 + Math.sin(time * 11 + 0.4) * 0.38) * excited;
      // Bij het zwaaien draait de handpalm naar voren.
      right.wrist.rotation.y = mix(0.35, Math.PI / 2, excited);
      left.shoulder.rotation.z = 0.17 + Math.sin(time * 1.6) * 0.03;
      left.wrist.rotation.y = 0.35;
      head.rotation.z = Math.sin(time * 1.3) * 0.05 + Math.sin(time * 7) * 0.06 * excited;
      head.rotation.y = Math.sin(time * 0.7) * 0.25 * (1 - excited);
      // Dicht is een glimlach, open is roepen.
      const open = (0.45 + 0.55 * Math.abs(Math.sin(time * 9))) * excited;
      jaw.rotation.x = SHUT * (1 - open);
      // Om de paar seconden even knipperen.
      const since = (time * 0.29 + Math.sin(time * 0.11) * 0.3) % 1;
      lids.rotation.x = -BLINK * Math.max(0, 1 - Math.abs(since - 0.03) / 0.025);
    },
  };
}
