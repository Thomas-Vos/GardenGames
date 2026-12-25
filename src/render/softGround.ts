import * as THREE from 'three';
import type { Terrain } from '../maps/terrain';
import { surface, type SurfaceOptions } from './surface';
import type { SurfaceName } from './surfaces';

/**
 * Grond die zonder harde rand in het gazon overgaat: een pad, een border, een strook zand. Hij ligt een paar millimeter
 * boven het gras en wordt naar de rand toe grillig doorzichtig. Hij wordt na alle vaste dingen getekend en vóór de
 * schaduw onder een dier, dus zet deze vormen in een groep met `userData.apart`.
 */

/** Na het gazon, voor de ronde schaduw onder een dier (zie `ABOVE_SHADOW`). */
const ORDER = 0.5;

export interface SoftOptions extends SurfaceOptions {
  /** Over zoveel meter wordt de grond doorzichtig. */
  soft?: number;
  /** Zo ver springt de rand heen en weer, in meters. */
  wild?: number;
}

const made = new Map<string, THREE.MeshStandardMaterial>();

function softSurface(name: SurfaceName, { soft = 0.07, wild = 0.16, ...options }: SoftOptions): THREE.MeshStandardMaterial {
  const key = JSON.stringify([name, soft, wild, options]);
  const known = made.get(key);
  if (known) return known;
  const material = surface(name, {
    ...options, vertexColors: true, key: 'zachte rand',
    extend: (shader) => {
      Object.assign(shader.uniforms, { edgeSoft: { value: soft }, edgeWild: { value: wild } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float inward;\nvarying float vInward;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInward = inward;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vInward;\nuniform float edgeSoft;\nuniform float edgeWild;')
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          float ragged = placeNoise( vPlace * 5.0 ) * 0.45 + placeNoise( vPlace * 17.0 + 3.0 ) * 0.33 + placeNoise( vPlace * 61.0 + 7.0 ) * 0.22;
          float shown = smoothstep( 0.0, edgeSoft, vInward + ( ragged - 0.5 ) * edgeWild );
          if ( shown < 0.01 ) discard;
          diffuseColor.a = shown;
          // Langs de rand is de grond vochtig en donker.
          diffuseColor.rgb *= mix( 0.62, 1.0, smoothstep( 0.0, edgeSoft * 2.5, vInward + ( ragged - 0.5 ) * edgeWild ) );`);
    },
  });
  material.depthWrite = false;
  // Mengt met het gazon eronder, maar telt niet als doorzichtig: dan kwam hij pas na de dieren. Zie groundShadow.ts.
  Object.assign(material, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  made.set(key, material);
  return material;
}

export interface Ground {
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Afstand tussen twee punten. */
  step: number;
  terrain: Terrain;
  /** Meters tot de rand: positief op deze grond, negatief ernaast. */
  inward: (x: number, z: number) => number;
  /** Hoogte boven het gras, in meters. Houd het onder 0.03, dan loop je eroverheen. */
  lift?: (x: number, z: number) => number;
  tone?: (x: number, z: number) => THREE.Color;
}

const PLAIN = new THREE.Color(1, 1, 1);

/** Een stuk grond als een raster van punten. Alleen de vakjes die je ziet, worden getekend. */
export function softGround(name: SurfaceName, { minX, maxX, minZ, maxZ, step, terrain, inward, lift = () => 0.008, tone = () => PLAIN }: Ground, options: SoftOptions = {}): THREE.Mesh {
  const [columns, rows] = [Math.ceil((maxX - minX) / step), Math.ceil((maxZ - minZ) / step)];
  const reach = (options.wild ?? 0.16) / 2;
  const [position, uv, color, edge, index]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const [x, z] = [minX + (column / columns) * (maxX - minX), minZ + (row / rows) * (maxZ - minZ)];
      position.push(x, terrain(x, z) + lift(x, z), z);
      uv.push(x, -z);
      edge.push(inward(x, z));
      const { r, g, b } = tone(x, z);
      color.push(r, g, b);
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column;
      const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2];
      if (Math.max(edge[a]!, edge[b]!, edge[c]!, edge[d]!) > -reach) index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [key, values, size] of [['position', position, 3], ['uv', uv, 2], ['color', color, 3], ['inward', edge, 1]] as const) geometry.setAttribute(key, new THREE.Float32BufferAttribute(values, size));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, softSurface(name, options));
  mesh.name = `grond: ${name}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = ORDER;
  return mesh;
}
