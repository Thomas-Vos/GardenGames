import * as THREE from 'three';
import { yard } from '../maps/yard';
import { yardThings } from '../maps/yardThings';
import { bakeGarden } from './bake';
import { quality } from './quality';
import type { Indoors } from './rooms';
import { contactShadow } from './textures';
import { buildSurroundings } from './yard/around';
import { buildGround } from './yard/ground';
import { buildHouse } from './yard/house';
import { dye, lighten, slice } from './yard/kit';
import { SHED_LIGHT, brickBarn, carportRoof, startShed, tinyShed } from './yard/sheds';
import { placeThings, placeWater, plantBorders } from './yard/things';

/** Hoe ver de schuurdeuren opendraaien, en hoeveel seconden dat duurt. */
const DOOR_ANGLE = 1.9;
const DOOR_TIME = 0.8;

export interface YardView {
  root: THREE.Group;
  /** Waar geen hemellicht komt, en wat er wel naar binnen schijnt. */
  indoors: Indoors;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** De schuurtjestuin, met alles wat stilstaat samengevoegd. Dat scheelt honderden keren tekenen. */
export function buildYard(): YardView {
  const { hinges, ...view } = buildYardParts();
  dye(view.root);
  bakeGarden(view.root, hinges);
  slice(view.root);
  lighten(view.root, hinges);
  return view;
}

/** Elk voorwerp nog los en met zijn naam, zodat de tests kunnen zeggen wat er mis is. Plekken en maten komen uit de map. */
export function buildYardParts(): YardView & { hinges: THREE.Group[] } {
  const root = new THREE.Group();
  root.name = 'schuurtjestuin';
  buildGround(root);
  placeThings(root);
  if (!quality().post) spots(root);
  plantBorders(root);
  const doors = startShed(root);
  tinyShed(root);
  brickBarn(root);
  carportRoof(root);
  buildHouse(root);
  buildSurroundings(root);
  // Het water spiegelt wat ernaast staat, dus dat moet er al zijn.
  placeWater(root);

  let wanted = 0;
  let opened = 0;
  return {
    root,
    indoors: SHED_LIGHT,
    hinges: doors.map(({ hinge }) => hinge),
    setDoor: (open) => (wanted = Number(open)),
    update: (dt) => {
      if (opened === wanted) return;
      opened = wanted > opened ? Math.min(1, opened + dt / DOOR_TIME) : Math.max(0, opened - dt / DOOR_TIME);
      const turn = (1 - Math.cos(opened * Math.PI)) / 2;
      for (const { hinge, side } of doors) hinge.rotation.y = side * turn * DOOR_ANGLE;
    },
  };
}

/** Een zachte donkere vlek onder elk voorwerp, voor een telefoon die geen omgevingsschaduw kan rekenen. */
function spots(root: THREE.Group): void {
  const material = new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.35, depthWrite: false });
  for (const { x, z, turn = 0, shadow } of yardThings) {
    if (!shadow) continue;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...shadow).rotateX(-Math.PI / 2), material);
    mesh.position.set(x, yard.terrain(x, z) + 0.026, z);
    mesh.rotation.y = turn;
    root.add(mesh);
  }
}
