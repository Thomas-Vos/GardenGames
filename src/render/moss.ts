import type * as THREE from 'three';
import { surface, type SurfaceOptions } from './surface';
import type { SurfaceName } from './surfaces';

/** Buigt de normaal met een hoogte in meters die de shader zelf uitrekent. `carvedNormal` krijgt het verschil met het beeldpunt ernaast en erboven. */
export const BUMP_GLSL = /* glsl */`
vec3 carvedNormal( vec3 n, float changeX, float changeY ) {
  vec3 across = dFdx( - vViewPosition ), up = dFdy( - vViewPosition );
  vec3 r1 = cross( up, n ), r2 = cross( n, across );
  float size = dot( across, r1 );
  return normalize( abs( size ) * n - sign( size ) * ( changeX * r1 + changeY * r2 ) );
}
vec3 bumped( vec3 n, float height ) { return carvedNormal( n, dFdx( height ), dFdy( height ) ); }`;

const made = new Map<string, THREE.MeshStandardMaterial>();

/** Een oppervlak met mos erop, het meest op wat naar boven kijkt. `amount` loopt van 0 (hier en daar een toefje) tot 1 (bijna dicht). */
export function mossy(name: SurfaceName, amount: number, options: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  const key = JSON.stringify([name, amount, options]);
  const known = made.get(key);
  if (known) return known;
  const material = surface(name, {
    ...options, key: 'mos',
    extend: (shader) => {
      shader.uniforms.mossAmount = { value: amount };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float mossAmount;`)
        .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${BUMP_GLSL}`)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          vec3 lying = inverseTransformDirection( normalize( vNormal ), viewMatrix );
          float cushion = placeNoise( vPlace * 48.0 ) * 0.5 + placeNoise( vPlace * 121.0 + 5.0 ) * 0.5;
          float grows = placeNoise( vPlace * 3.3 + 11.0 ) * 0.55 + placeNoise( vPlace * 10.0 ) * 0.45;
          float moss = smoothstep( 0.0, 0.14, lying.y * 0.42 + grows + mossAmount - 1.12 + ( cushion - 0.5 ) * 0.34 );
          vec3 mossColor = mix( vec3( 0.02, 0.034, 0.007 ), mix( vec3( 0.085, 0.125, 0.022 ), vec3( 0.15, 0.17, 0.04 ), placeNoise( vPlace * 6.0 ) ), cushion );
          diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 - 0.3 * smoothstep( 0.0, 0.5, moss ) ), mossColor, moss );`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 1.0, moss );')
        .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nnormal = bumped( normalize( mix( normal, normalize( vNormal ), moss * 0.7 ) ), moss * ( 0.004 + 0.007 * cushion ) );');
    },
  });
  made.set(key, material);
  return material;
}
