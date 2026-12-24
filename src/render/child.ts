import * as THREE from 'three';
import { mix } from './animals/clay';
import { skeletonOf } from './animals/pelt';
import { BLINK, EYE, HINGE, SHUT, childEyes, childSkin, handShape, headShape } from './childHead';
import { childHair, childHat } from './childHat';
import { ELBOW, SHOULDER, WRIST, bodyClothes, sleeveClothes, type Garment } from './childClothes';
import { ABOVE_SHADOW, groundShadow, groundShadowMaterial } from './groundShadow';
import { quality } from './quality';

/** Hoe ver de bovenarm omhoog gaat bij het zwaaien, in radialen vanaf recht naar beneden. */
const WAVE = 2.45;
const NECK = { y: 0.782, z: 0 };
/** Een kindje heeft een groot hoofd voor zijn lijf. */
const HEAD = 1.2;
/** Verder weg dan dit volstaat een eenvoudiger kindje. In meters. */
const FAR = 6;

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

/** Hangt iets ergens aan, met een eenvoudiger versie voor veraf. Met een skelet buigt het mee. */
function hang(parent: THREE.Object3D, make: (isFine: boolean) => readonly Garment[], skeleton?: THREE.Skeleton): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  const level = (isFine: boolean) => {
    const whole = new THREE.Object3D();
    for (const { shape, material } of make(isFine)) {
      const mesh = skeleton ? new THREE.SkinnedMesh(shape, material) : new THREE.Mesh(shape, material);
      if (mesh instanceof THREE.SkinnedMesh) mesh.bind(skeleton!, new THREE.Matrix4());
      mesh.name = 'kindje';
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = ABOVE_SHADOW;
      whole.add(mesh);
      meshes.push(mesh);
    }
    return whole;
  };
  const lod = new THREE.LOD();
  if (quality().tier === 'laag') lod.addLevel(level(false));
  else lod.addLevel(level(true)).addLevel(level(false), FAR, 0.08);
  parent.add(lod);
  return meshes;
}

/** Beide armen gebruiken dezelfde vormen. */
function shared(make: (isFine: boolean) => Garment): (isFine: boolean) => Garment {
  const made = new Map<boolean, Garment>();
  return (isFine) => {
    if (!made.has(isFine)) made.set(isFine, make(isFine));
    return made.get(isFine)!;
  };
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
  hang(body, bodyClothes);

  const skin = childSkin();
  const head = new THREE.Group();
  const jaw = joint(head, ...HINGE);
  const lids = joint(head, 0, EYE.at[1], EYE.at[2]);
  hang(head, (isFine) => [{ shape: headShape(isFine), material: skin }], skeletonOf(head, [head, jaw, lids], []));
  hang(head, (isFine) => [childEyes(isFine), childHat(isFine)]);
  // Lokken die op elkaar schaduw geven, worden vlekkerig. Het hoofd eronder geeft al schaduw.
  for (const hair of hang(head, (isFine) => [childHair(isFine)])) hair.castShadow = false;
  head.position.set(0, NECK.y, NECK.z);
  head.scale.setScalar(HEAD);
  body.add(head);

  const [sleeve, hand] = [shared(sleeveClothes), shared((isFine) => ({ shape: handShape(isFine), material: skin }))];
  const [left, right] = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    const elbow = joint(shoulder, ...ELBOW);
    const wrist = joint(elbow, WRIST[0] - ELBOW[0], WRIST[1] - ELBOW[1], WRIST[2] - ELBOW[2]);
    hang(shoulder, (isFine) => [sleeve(isFine)], skeletonOf(shoulder, [shoulder, elbow], []));
    hang(wrist, (isFine) => [hand(isFine)]);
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
      // Op een kier is een glimlach, open is roepen.
      const open = mix(0.26, 0.45 + 0.55 * Math.abs(Math.sin(time * 9)), excited);
      jaw.rotation.x = SHUT * (1 - open);
      // Om de paar seconden even knipperen.
      const since = (time * 0.29 + Math.sin(time * 0.11) * 0.3 + 0.3) % 1;
      const shut = Math.max(0, 1 - Math.abs(since - 0.03) / 0.025);
      lids.rotation.x = -BLINK * shut;
      // Halverwege rekken buigt een ooglid anders door de oogbol heen.
      lids.scale.set(1, 1 + 0.1 * shut, 1 + 0.1 * shut);
    },
  };
}
