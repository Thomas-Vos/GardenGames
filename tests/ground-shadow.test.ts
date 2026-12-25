import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { falcon } from '../src/maps/falcon';
import { garden } from '../src/maps/garden';
import { hideHouse } from '../src/maps/hideHouse';
import { orchard } from '../src/maps/orchard';
import type { GameMap } from '../src/maps/types';
import { yard } from '../src/maps/yard';
import { SHADOW_REACH, groundShadowMaterial } from '../src/render/groundShadow';
import { createAnimal } from '../src/render/animals';
import { ANIMALS } from '../src/sim/animals';
import { groundHeight } from '../src/sim/pigeon';
import { isOver } from '../src/sim/shape';
import { fakeCanvas } from './fakeCanvas';

/** Tot hier is de ronde schaduw goed te zien. Verder naar buiten is hij bijna doorzichtig. */
const RADIUS = 0.2;
const AROUND = [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]] as const;

/** Alles wat dun op de grond ligt, met de ruimte die het inneemt. Het gras zelf volgt uit `terrain`. */
function layers(roots: readonly THREE.Object3D[]): { mesh: THREE.Mesh; box: THREE.Box3 }[] {
  const found: { mesh: THREE.Mesh; box: THREE.Box3 }[] = [];
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.userData.loose !== undefined) return;
      const material = object.material as THREE.Material;
      const triangles = (object.geometry.index ?? object.geometry.attributes.position!).count / 3;
      if (!material.depthWrite || triangles > 20_000) return;
      found.push({ mesh: object, box: new THREE.Box3().setFromObject(object) });
    });
  }
  return found;
}

/** Zijde van een vak in meters, en vanaf hoeveel driehoeken een mesh in vakken gaat. */
const PATCH = 0.5;
const LARGE = 200;

/**
 * Three.js loopt bij elke straal alle driehoeken van een mesh na, en het gras heeft er duizenden. Daarom ligt hier per vak klaar
 * welke driehoeken erboven of eronder zitten. Een straal recht naar beneden kan alleen die raken, dus de uitkomst is dezelfde.
 */
function patches(mesh: THREE.Mesh): (x: number, z: number) => THREE.Mesh | undefined {
  const { geometry, matrixWorld } = mesh;
  const position = geometry.attributes.position!;
  const corners = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: position.count }, (_, i) => i);
  // Alleen gewone meshes. Kopieën, vellen met botten en half getekende vormen rekent Three.js zelf op hun plek.
  if (mesh.constructor !== THREE.Mesh || geometry.drawRange.count !== Infinity || corners.length / 3 < LARGE) return () => mesh;
  const cell = (at: number) => Math.floor(at / PATCH);
  const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld));
  const found = new Map<string, number[]>();
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const triangle = corners.slice(i, i + 3);
    const [xs, zs] = [triangle.map((corner) => points[corner]!.x), triangle.map((corner) => points[corner]!.z)];
    // Een millimeter extra, zodat afronden nooit een driehoek kost.
    for (let x = cell(Math.min(...xs) - 0.001); x <= cell(Math.max(...xs) + 0.001); x++) {
      for (let z = cell(Math.min(...zs) - 0.001); z <= cell(Math.max(...zs) + 0.001); z++) {
        const key = `${x},${z}`;
        if (!found.has(key)) found.set(key, []);
        found.get(key)!.push(...triangle);
      }
    }
  }
  geometry.computeBoundingSphere();
  const meshes = new Map([...found].map(([key, index]) => {
    const part = new THREE.Mesh(new THREE.BufferGeometry(), mesh.material);
    Object.assign(part.geometry, { attributes: geometry.attributes, boundingSphere: geometry.boundingSphere });
    part.geometry.setIndex(index);
    part.matrixWorld.copy(matrixWorld);
    return [key, part] as const;
  }));
  return (x, z) => meshes.get(`${cell(x)},${cell(z)}`);
}

/** Waar de grond verder boven de schaduw uitsteekt dan mag. Daar zie je een lichte vlek onder een dier. */
function lightSpots(map: GameMap, roots: readonly THREE.Object3D[]): string[] {
  const { terrain, bounds: { minX, maxX, minZ, maxZ } } = map;
  const all = layers(roots).map(({ mesh, box }) => ({ box, partAt: patches(mesh) }));
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const spots: string[] = [];
  for (let x = minX + 0.3; x < maxX - 0.3; x += 0.37) {
    for (let z = minZ + 0.3; z < maxZ - 0.3; z += 0.37) {
      const floor = groundHeight(x, z, terrain(x, z) + 0.01, map);
      const [slopeX, slopeZ] = floor > terrain(x, z) ? [0, 0] : [(terrain(x + 0.12, z) - terrain(x - 0.12, z)) / 0.24, (terrain(x, z + 0.12) - terrain(x, z - 0.12)) / 0.24];
      for (const [dx, dz] of AROUND) {
        const [atX, atZ] = [x + dx, z + dz];
        // Tegen een voorwerp aan hoort de schaduw op te houden.
        if (map.colliders.some((c) => c.height > floor + 0.02 && (c.base ?? 0) < floor + 0.1 && isOver(c, atX, atZ, 0.1))) continue;
        const shadow = floor + slopeX * dx + slopeZ * dz;
        ray.set(new THREE.Vector3(atX, shadow + 0.1, atZ), down);
        const near = all.filter(({ box }) => atX >= box.min.x && atX <= box.max.x && atZ >= box.min.z && atZ <= box.max.z && box.min.y < shadow + 0.1);
        const hit = ray.intersectObjects(near.flatMap(({ partAt }) => partAt(atX, atZ) ?? []), false)[0];
        const above = Math.max(terrain(atX, atZ), hit?.point.y ?? 0) - shadow;
        if (above > SHADOW_REACH) spots.push(`${map.id} x ${atX.toFixed(2)}, z ${atZ.toFixed(2)}: ${(above * 1000).toFixed(0)} mm`);
      }
    }
  }
  return spots;
}

describe('de schaduw onder een dier', () => {
  const roots: Record<string, THREE.Object3D> = {};

  beforeAll(async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    roots.garden = (await import('../src/render/garden')).buildGardenParts().root;
    roots.house = (await import('../src/render/hideHouse')).buildHideHouse();
    roots.orchard = (await import('../src/render/orchard')).buildOrchardParts().root;
    roots.falcon = (await import('../src/render/falcon')).buildFalconParts().root;
    roots.yard = (await import('../src/render/yard')).buildYardParts().root;
  }, 30_000);
  afterAll(() => vi.unstubAllGlobals());

  it.each([
    ['de tuin en de keuken', garden, ['garden']],
    ['het huis', hideHouse, ['garden', 'house']],
    ['de boomgaard', orchard, ['orchard']],
    ['de schuurtjestuin', yard, ['yard']],
    ['de Valkentuin', falcon, ['falcon']],
  ] as const)('verdwijnt in %s nergens onder een kleed, tegel of helling', (_, map, names) => {
    expect(lightSpots(map, names.map((name) => roots[name]!))).toEqual([]);
  });

  it('merkt een te dik kleed op', () => {
    const rug = new THREE.Mesh(new THREE.BoxGeometry(2, 0.1, 2), new THREE.MeshBasicMaterial());
    rug.position.set(0, 0, 3);
    expect(lightSpots(garden, [rug])).not.toEqual([]);
  });

  it('wordt vóór elk deel van het dier getekend, dus valt nooit over de poten', () => {
    for (const { kind } of ANIMALS) {
      const orders: Record<'shadow' | 'body', number[]> = { shadow: [], body: [] };
      createAnimal(kind).root.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        orders[part.castShadow ? 'body' : 'shadow'].push(part.renderOrder);
        if (!part.castShadow) expect((part.material as THREE.Material).transparent).toBe(false);
      });
      expect(orders.shadow, kind).toHaveLength(1);
      expect(Math.min(...orders.body), kind).toBeGreaterThan(orders.shadow[0]!);
    }
  });

  it('maakt het beeld nergens doorzichtig, anders schijnt de blauwe pagina erdoorheen', () => {
    const { blending, blendSrc, blendDst, blendSrcAlpha, blendDstAlpha } = groundShadowMaterial(0.45);
    expect(blending).toBe(THREE.CustomBlending);
    expect([blendSrc, blendDst]).toEqual([THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor]);
    // Zonder eigen waarde neemt Three.js voor de dekking dezelfde als voor de kleur.
    expect([blendSrcAlpha ?? blendSrc, blendDstAlpha ?? blendDst]).toEqual([THREE.OneFactor, THREE.OneMinusSrcAlphaFactor]);
  });

  it('past de diepte echt aan in de shader van deze versie van Three.js', () => {
    const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader };
    groundShadowMaterial(1).onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('float lift');
  });
});
