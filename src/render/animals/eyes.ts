import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from '../surface';
import type { Point } from './clay';

interface Eye {
  /** Rond de pupil en aan de rand van de iris. */
  iris: string;
  rim: string;
  pupil: string;
  /** Het wit, dat bij de meeste dieren donker is. */
  white: string;
  /** Hoe diep de iris ligt: 1 is vlak achter het hoornvlies en heel klein, 0 is de halve bol. */
  depth: number;
  /** Halve breedte en halve hoogte van de pupil, als deel van de iris. */
  hole: readonly [number, number];
  /** Hoeveel licht de iris zelf teruggeeft, zoals bij een kikker of een wit konijn. */
  glow: number;
}

const EYES = {
  /** Bijna zwart, met tegen het licht een bruine iris. */
  dark: { iris: '#3c2415', rim: '#180d07', pupil: '#050404', white: '#120b08', depth: 0.42, hole: [0.56, 0.6], glow: 0.35 },
  /** Van een wit konijn: roze, met een rode pupil. */
  pink: { iris: '#c9868a', rim: '#9c3d48', pupil: '#7a1220', white: '#d9b3b0', depth: 0.42, hole: [0.46, 0.5], glow: 0.5 },
  bead: { iris: '#1c120d', rim: '#0a0706', pupil: '#030303', white: '#0a0706', depth: 0.3, hole: [0.8, 0.8], glow: 0.1 },
  frog: { iris: '#927540', rim: '#3a2810', pupil: '#060504', white: '#2c2411', depth: 0.36, hole: [0.54, 0.3], glow: 0.3 },
  child: { iris: '#8a6342', rim: '#38220f', pupil: '#070505', white: '#e2d9d1', depth: 0.845, hole: [0.46, 0.46], glow: 0.3 },
} satisfies Record<string, Eye>;

export type EyeKind = keyof typeof EYES;

const made = new Map<EyeKind, THREE.MeshPhysicalMaterial>();

/** Een nat oog: een bol hoornvlies met daarachter een iris die dieper ligt, en altijd een lichtje erin. */
export function eyeMaterial(kind: EyeKind): THREE.MeshPhysicalMaterial {
  const known = made.get(kind);
  if (known) return known;
  const { iris, rim, pupil, white, depth, hole, glow } = EYES[kind];
  const color = (value: string) => ({ value: new THREE.Color(value) });
  const material = finish(new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03 }), {
    patches: 0,
    behind: true,
    alive: 'kop',
    key: 'oog',
    extend: (shader) => {
      Object.assign(shader.uniforms, {
        iris: color(iris), rim: color(rim), pupil: color(pupil), white: color(white),
        depth: { value: depth }, hole: { value: new THREE.Vector2(...hole) }, glow: { value: glow },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 gaze;
          attribute vec3 above;
          varying vec3 vGaze;
          varying vec3 vAbove;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGaze = normalMatrix * gaze;
          vAbove = normalMatrix * above;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 iris;
          uniform vec3 rim;
          uniform vec3 pupil;
          uniform vec3 white;
          uniform float depth;
          uniform vec2 hole;
          uniform float glow;
          varying vec3 vGaze;
          varying vec3 vAbove;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 ball = normalize( vNormal );
          vec3 ahead = normalize( vGaze );
          vec3 upward = normalize( vAbove );
          vec3 toEye = normalize( vViewPosition );
          float width = sqrt( 1.0 - depth * depth );
          // Het licht breekt in het hoornvlies, dus de iris lijkt onder elke hoek dieper te liggen.
          vec3 ray = refract( - toEye, ball, 0.75 );
          float front = dot( ball, ahead );
          float reach = min( 2.0, ( depth - front ) / min( - 0.08, dot( ray, ahead ) ) );
          vec3 spot = ball + ray * max( reach, 0.0 ) - ahead * depth;
          vec2 flat2 = vec2( dot( spot, cross( upward, ahead ) ), dot( spot, upward ) ) / width;
          float far = length( flat2 );
          float around = atan( flat2.y, flat2.x );
          // Draadjes die van de pupil naar buiten lopen.
          float threads = placeNoise( vec3( cos( around ) * 9.0, sin( around ) * 9.0, far * 1.6 ) ) * 0.6 + placeNoise( vec3( cos( around ) * 24.0, sin( around ) * 24.0, far * 3.0 ) ) * 0.4;
          vec3 colored = mix( iris * ( 0.55 + threads * 0.95 ), rim, smoothstep( 0.72, 1.0, far + ( threads - 0.5 ) * 0.12 ) );
          float open = length( flat2 / hole );
          colored = mix( colored, iris * 1.35, ( 1.0 - smoothstep( 1.0, 1.35, open ) ) * 0.5 );
          colored = mix( pupil, colored, smoothstep( 0.93, 1.05, open ) );
          float inIris = 1.0 - smoothstep( 0.95, 1.06, far );
          diffuseColor.rgb = mix( white, colored, inIris );
          // Het bovenste ooglid geeft schaduw.
          float lid = mix( 0.3, 1.0, smoothstep( 0.95, 0.25, dot( ball, upward ) ) );
          diffuseColor.rgb *= lid;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          // Het zonlicht verzamelt zich achter in de iris, aan de kant tegenover de zon.
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * inIris * glow * RECIPROCAL_PI * saturate( 0.4 - dot( normalize( spot + 0.0001 ), directionalLights[ 0 ].direction ) );
          #endif
          // Er weerspiegelt altijd wel iets lichts in een nat oog. Zonder dat lichtje oogt het dood.
          vec3 mirror = reflect( - geometryViewDir, ball );
          float window = smoothstep( 0.965, 0.982, dot( mirror, normalize( vec3( - 0.42, 0.72, 0.55 ) ) ) );
          // Om het oog heen is vooral donker gras en vacht, geen open lucht.
          clearcoatSpecularIndirect *= 0.4;
          clearcoatSpecularIndirect += window * ( vec3( 1.7, 1.75, 1.8 ) * outdoors + roomLight * 3.0 );`);
    },
  });
  made.set(kind, material);
  return material;
}

/** Twee ogen, links en rechts, gezien vanuit de kop. `gaze` is waar het rechteroog (x boven nul) naartoe kijkt. */
export function eyeShape([x, y, z]: Point, radius: number, gaze: Point, detail = 1): THREE.BufferGeometry {
  return mergeGeometries([-1, 1].map((side) => {
    const ahead = new THREE.Vector3(gaze[0] * side, gaze[1], gaze[2]).normalize();
    const above = new THREE.Vector3(0, 1, 0).addScaledVector(ahead, -ahead.y).normalize();
    const shape = new THREE.SphereGeometry(radius, Math.round(24 * detail), Math.round(16 * detail)).translate(x * side, y, z);
    const count = shape.attributes.position!.count;
    for (const [name, value] of [['gaze', ahead], ['above', above]] as const) {
      shape.setAttribute(name, new THREE.Float32BufferAttribute(Array.from({ length: count }, () => value.toArray()).flat(), 3));
    }
    return shape;
  }));
}
