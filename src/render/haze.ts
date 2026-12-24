import * as THREE from 'three';
import { AIR_GLSL, SUN } from './sky';

/**
 * Lucht tussen de camera en de dingen. Verre huizen en bomen worden lichter en blauwer, en in de richting van de zon
 * warmer. Dit vervangt de mist van Three.js, die één kleur heeft en pas na de filmcurve komt. Elk materiaal met `fog`
 * aan doet vanzelf mee, op een telefoon en op een computer.
 */
export function useHaze(): void {
  const { ShaderChunk } = THREE;
  if (ShaderChunk.tonemapping_fragment.includes('throughHaze')) return;
  ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vHazeRay;
#endif`;
  ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vHazeRay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;
  ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec3 vHazeRay;
  ${AIR_GLSL}
  vec3 throughHaze( vec3 color ) {
    float far = length( vHazeRay );
    float thick = far * fogDensity;
    // Blauw licht wordt het meest verstrooid.
    vec3 part = 1.0 - exp( - thick * thick * vec3( 0.8, 1.0, 1.3 ) );
    vec3 dir = vHazeRay / max( far, 0.001 );
    return mix( color, clearAir( vec3( dir.x, 0.05, dir.z ), vec3( ${SUN.toArray().map((v) => v.toFixed(5)).join(', ')} ) ) * fogColor, part );
  }
#endif`;
  ShaderChunk.fog_fragment = '';
  // Eerst de nevel, dan pas de filmcurve.
  ShaderChunk.tonemapping_fragment = `
#ifdef USE_FOG
  gl_FragColor.rgb = throughHaze( gl_FragColor.rgb );
#endif
${ShaderChunk.tonemapping_fragment}`;
}

/**
 * Met nabewerking gaat het licht samengeperst naar het tussenbeeld. Anders houdt de rand van een donker dak tegen een
 * felle lucht trapjes, want het gemiddelde van heel licht en donker is nog steeds heel licht.
 */
export function useSqueezedLight(): void {
  if (THREE.ShaderChunk.colorspace_fragment.includes('PLAIN_LIGHT')) return;
  THREE.ShaderChunk.colorspace_fragment += `
#if ! defined( TONE_MAPPING ) && ! defined( PLAIN_LIGHT )
  gl_FragColor.rgb = max( gl_FragColor.rgb, vec3( 0.0 ) );
  gl_FragColor.rgb /= 1.0 + max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) );
#endif`;
}
/** Haalt het licht uit het tussenbeeld weer uit elkaar. */
export const SPREAD_GLSL = /* glsl */`
vec3 spreadLight( vec3 c ) { return c / ( 1.0 - min( 0.99, max( c.r, max( c.g, c.b ) ) ) ); }`;
