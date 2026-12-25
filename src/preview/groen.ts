// Vaste plekken om de planten te bekijken, op een kaal grasveld. Hoort bij foto.ts.
import * as THREE from 'three';
import { clumpMaterial, leafMaterial, sprayMaterial, withShadow } from '../render/foliage';
import { shrub } from '../render/bushes';
import { ivy } from '../render/climbers';
import { fence } from '../render/fences';
import { buildHedge, hedgeBlock } from '../render/hedge';
import { inMetres, slab } from '../render/metric';
import { neighbourHouse } from '../render/neighbours';
import { buildPlant, plant, pumpkin, type PlantKind } from '../render/plants';
import { surface } from '../render/surface';
import { farTrees, tree, type TreeKind } from '../render/trees';

type Place = readonly [x: number, y: number, z: number];
export interface GreenShot { from: Place; to: Place; view?: number; stage: () => THREE.Object3D }

const field = (...things: THREE.Object3D[]) => {
  const root = new THREE.Group();
  const floor = new THREE.Mesh(inMetres(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2)), surface('grasgrond'));
  floor.receiveShadow = true;
  root.add(floor, ...things);
  return root;
};

/** De drie platen zelf, rechtop in de zon. */
function plates(): THREE.Object3D {
  const make = (material: THREE.Material, x: number) => {
    const geometry = new THREE.PlaneGeometry(1.6, 1.6);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array<number>(12).fill(1), 3));
    geometry.setAttribute('leaf', new THREE.Float32BufferAttribute(new Array<number>(16).fill(0), 4));
    const mesh = withShadow(new THREE.Mesh(geometry, material));
    mesh.position.set(x, 0.95, 0);
    return mesh;
  };
  return field(make(leafMaterial(), -1.7), make(sprayMaterial(), 0), make(clumpMaterial(), 1.7));
}

const at = <T extends THREE.Object3D>(object: T, x: number, z: number): T => {
  object.position.x = x;
  object.position.z = z;
  return object;
};
const trees = (...kinds: TreeKind[]) => () => field(...kinds.map((kind, i) => at(tree({ kind, seed: i }), (i - (kinds.length - 1) / 2) * 5, 0)));

/** Links en in het midden bomen verderop, rechts een spar van dichtbij. */
function forest(): THREE.Object3D {
  const kinds: readonly TreeKind[] = ['spar', 'esdoorn', 'spar', 'linde', 'berk', 'den'];
  const spots = Array.from({ length: 60 }, (_, i) => ({ kind: kinds[i % 6]!, x: ((i * 7.3) % 40) - 22, z: -5 - ((i * 3.7) % 14), size: 1.3 + ((i * 0.37) % 0.6) }));
  return field(farTrees(spots, undefined, false), farTrees([{ kind: 'esdoorn', x: -5, z: 0 }, { kind: 'linde', x: -1, z: -1 }], 300), at(tree({ kind: 'spar' }), 3.4, 0));
}

/** Vooraan de geknipte heggen, daarachter de wilde heg. */
const hedges = () => field(
  buildHedge(-4.5, 4.5, 1.5),
  at(hedgeBlock({ width: 3.2, height: 0.85, depth: 0.5, hole: { width: 0.8, height: 0.52 } }), -1.9, -1.2),
  at(hedgeBlock({ width: 1.6, height: 0.85, depth: 0.6, kind: 'beuk' }), 1.2, -1.2),
  at(hedgeBlock({ width: 0.7, height: 0.5, depth: 0.5, kind: 'buxus' }), 2.8, -1.2),
);

/** Een rij planten naast elkaar, met zo'n ruimte ertussen. */
const row = (gap: number, ...kinds: PlantKind[]) => () => field(...kinds.map((kind, i) => at(plant(kind, { seed: i }), (i - (kinds.length - 1) / 2) * gap, 0)));

function shrubs(): THREE.Object3D {
  return field(
    at(shrub({ kind: 'buxus', radius: 0.3 }), -2, 0), at(shrub({ kind: 'hortensia', radius: 0.42, height: 0.75, bloom: '#c98aa6' }), -1.05, 0),
    at(shrub({ kind: 'roos', radius: 0.4, bloom: '#c23a4e' }), 0, 0), at(shrub({ kind: 'laurier', radius: 0.45, bloom: '#ffffff' }), 1.05, 0), at(shrub({ kind: 'struik', radius: 0.42 }), 2.1, 0),
  );
}

function tubs(): THREE.Object3D {
  return field(...[0, 1].map((i) => {
    const { tub, leaves } = buildPlant(i);
    return at(new THREE.Group().add(tub, leaves), i * 1.5 - 0.75, 0);
  }));
}

function patch(): THREE.Object3D {
  return field(
    at(plant('kool'), -1.05, 0), at(plant('kool', { seed: 1 }), -0.62, 0.1), at(plant('sla'), -0.2, 0), at(plant('sla', { seed: 1 }), 0.08, 0.08),
    ...[0, 1, 2, 3].map((i) => at(plant('wortel', { seed: i }), 0.36 + i * 0.13, (i % 2) * 0.1)), at(plant('pompoenblad'), 1.4, 0.2), at(pumpkin(0.17), 1.25, -0.12), at(pumpkin(0.12, 1), 1.6, -0.05),
  );
}

/** Klimop die tegen een bakstenen muur omhoog groeit, en rechts klimop die eroverheen hangt. */
function climbing(): THREE.Object3D {
  const wall = new THREE.Mesh(slab(5, 1.8, 0.2), surface('baksteenRood'));
  wall.position.set(0, 0.9, 0.1);
  wall.castShadow = wall.receiveShadow = true;
  const [up, down] = [ivy({ width: 2.2, height: 1.7, seed: 3 }), ivy({ width: 1.4, height: 0.9, seed: 5, coverage: 0.6, hanging: true })];
  up.position.set(-0.9, 0, 0.2);
  down.position.set(1.4, 0.92, 0.2);
  return field(wall, up, down);
}

const fences = () => field(
  at(fence({ length: 5.7, height: 1.6 }), -5.8, 0),
  at(fence({ length: 5.7, height: 1.6, look: 'houtDonker', seed: 2, base: 0.22 }), 0.1, 0),
);

function street(): THREE.Object3D {
  const turned = neighbourHouse({ width: 7, depth: 6, eaves: 4.8, rise: 2.4, brick: 'baksteenGeel', roof: 'dakpanAntraciet', seed: 5 });
  turned.rotation.y = -0.7;
  return field(
    at(neighbourHouse({ width: 5, depth: 5, eaves: 4.6, rise: 2, boards: '#6f8a72', seed: 2 }), -8, -1),
    at(neighbourHouse({ width: 9, depth: 6, eaves: 5.2, rise: 2.5, seed: 1 }), 0, -3),
    at(turned, 9, -2),
  );
}

export const GREEN: Record<string, GreenShot> = {
  'groen-platen': { from: [0, 0.95, 2.6], to: [0, 0.95, 0], view: 40, stage: plates },
  'groen-trossen': { from: [1.7, 0.95, 1.25], to: [1.7, 0.95, 0], view: 66, stage: plates },
  'groen-bomen': { from: [0, 0.7, 9], to: [0, 2.9, 0], view: 70, stage: trees('esdoorn', 'linde', 'berk') },
  'groen-boom': { from: [1.6, 0.6, 3.4], to: [0, 2.6, 0], view: 62, stage: trees('esdoorn') },
  'groen-appelboom': { from: [1.7, 0.7, 3], to: [0, 2.5, 0], view: 62, stage: trees('appel') },
  'groen-appels': { from: [1.2, 1, 2.6], to: [0.7, 2.55, 0.9], view: 24, stage: trees('appel') },
  'groen-bos': { from: [0, 0.8, 9], to: [0, 2.6, -4], view: 70, stage: forest },
  'groen-kruin': { from: [1.2, 0.7, 2.2], to: [0.4, 2.7, 0.2], view: 40, stage: trees('esdoorn') },
  'groen-schaduw': { from: [1.5, 0.75, -6.5], to: [-1.6, 0.1, -3.4], view: 62, stage: trees('linde', 'appel') },
  'groen-planten': { from: [0, 0.75, 2.3], to: [0, 0.35, 0], view: 62, stage: row(0.75, 'lavendel', 'siergras', 'geranium', 'rozen', 'vingerhoedskruid') },
  'groen-bak': { from: [0.1, 0.95, 1.9], to: [0, 0.55, 0], view: 52, stage: tubs },
  'groen-struiken': { from: [0, 0.75, 2.7], to: [0, 0.35, 0], view: 62, stage: shrubs },
  'groen-moestuin': { from: [0.2, 0.6, 1.5], to: [0.2, 0.08, 0], view: 60, stage: patch },
  'groen-kruiden': { from: [0, 0.3, 0.75], to: [0, 0.09, 0], view: 48, stage: row(0.27, 'basilicum', 'bieslook', 'tijm') },
  'groen-water': { from: [0, 0.7, 2.1], to: [0, 0.3, 0], view: 62, stage: row(0.8, 'riet', 'waterlelie', 'lisdodde', 'grasrand') },
  'groen-kamerplant': { from: [0.5, 1, 1.5], to: [0, 0.75, 0], view: 52, stage: row(1, 'gatenplant') },
  'groen-hoog': { from: [0.2, 0.85, 3], to: [0, 0.8, 0], view: 55, stage: row(1.4, 'zonnebloem', 'gatenplant', 'ondergroei') },
  'groen-klimop': { from: [0.5, 0.8, 2.9], to: [0, 0.8, 0.2], view: 58, stage: climbing },
  'groen-klimop-dichtbij': { from: [-0.5, 0.75, 1.15], to: [-0.8, 0.75, 0.2], view: 48, stage: climbing },
  'groen-heg': { from: [-0.4, 0.7, -0.7], to: [-1.8, 0.65, 1.5], view: 62, stage: hedges },
  'groen-heg-dichtbij': { from: [-3.2, 0.8, 0.75], to: [-3.6, 0.95, 1.6], view: 50, stage: hedges },
  'groen-heg-geknipt': { from: [0.2, 0.75, -4.2], to: [0, 0.4, -1.2], view: 55, stage: hedges },
  'groen-heg-zon': { from: [-0.6, 0.75, 0.6], to: [-0.9, 0.45, -1], view: 58, stage: hedges },
  'buren-schutting': { from: [0.2, 0.75, 3], to: [-0.1, 0.8, 0], view: 62, stage: fences },
  'buren-schutting-dichtbij': { from: [1, 0.8, 0.9], to: [1.5, 0.75, 0], view: 50, stage: fences },
  'buren-huizen': { from: [0, 0.8, 11], to: [0, 3.4, 0], view: 66, stage: street },
  'buren-huis-dichtbij': { from: [-1.5, 1.4, 5], to: [0.5, 3.4, 0], view: 62, stage: street },
  'groen-boom-tegenlicht': { from: [-1.8, 0.6, -3.4], to: [0.3, 2.9, 0], view: 62, stage: trees('linde') },
};
