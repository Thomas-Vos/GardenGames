import * as THREE from 'three';
import { falcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { bakeGarden } from './bake';
import { buildForest } from './falconForest';
import { buildGround } from './falconGround';
import { buildHouse } from './falconHouse';
import { buildObjects } from './falconObjects';
import { buildPlants } from './falconPlants';
import { quality } from './quality';
import { falconOak, falconStatue, falconStone } from './statue';

/** Hoe ver de garagedeuren opendraaien, en hoeveel seconden dat duurt. */
const DOOR_ANGLE = 1.9;
const DOOR_TIME = 0.8;

export interface FalconView {
  root: THREE.Group;
  setDoor(open: boolean): void;
  update(dt: number): void;
}

/** De Valkentuin, met alles wat stilstaat samengevoegd. Dat scheelt honderden keren tekenen. */
export function buildFalcon(): FalconView {
  const { hinges, ...view } = buildFalconParts();
  bakeGarden(view.root, hinges);
  return view;
}

/** Elk voorwerp nog los en met zijn naam, zodat de tests kunnen zeggen wat er mis is. Plekken en maten komen uit de map. */
export function buildFalconParts(): FalconView & { hinges: THREE.Group[] } {
  const root = new THREE.Group();
  buildGround(root);
  const hinges = buildHouse(root);
  buildObjects(root);
  buildStatues(root);
  buildPlants(root);
  buildForest(root);

  let wanted = 0;
  let opened = 0;
  return {
    root,
    hinges: hinges.map(({ hinge }) => hinge),
    setDoor: (open) => (wanted = Number(open)),
    update: (dt) => {
      if (opened === wanted) return;
      opened = wanted > opened ? Math.min(1, opened + dt / DOOR_TIME) : Math.max(0, opened - dt / DOOR_TIME);
      const turn = (1 - Math.cos(opened * Math.PI)) / 2;
      for (const { hinge, side } of hinges) hinge.rotation.y = side * turn * DOOR_ANGLE;
    },
  };
}

/** De twee valken waar de tuin naar heet. */
function buildStatues(root: THREE.Object3D): void {
  const { stone, wood } = falconLayout.statues;
  // De schaduw komt van een grove versie die je zelf niet ziet: aan de rand van een schaduw tellen de veren niet mee.
  // Op een langzaam apparaat is de valk zelf al zo grof.
  const unseen = quality().tier === 'laag' ? null : new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const [name, { x, z, turn, size, head, lean, foot }, material] of [['stenen valk', stone, falconStone()], ['houten valk', wood, falconOak()]] as const) {
    const statue = new THREE.Mesh(falconStatue({ head, lean }), material);
    const caster = unseen ? new THREE.Mesh(falconStatue({ head, lean }, true), unseen) : statue;
    statue.receiveShadow = caster.castShadow = true;
    for (const mesh of new Set([statue, caster])) {
      mesh.name = name;
      mesh.position.set(x, falcon.terrain(x, z) + foot, z);
      mesh.rotation.y = turn;
      mesh.scale.setScalar(size);
      root.add(mesh);
    }
  }
}
