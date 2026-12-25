import * as THREE from 'three';

/** Halve hoek waaronder je de zon ziet, in radialen. Iets groter dan echt, want dunne nevel maakt een schaduwrand zachter. */
const SUN_SIZE = 0.0085;
/** Zoveel meter diep kijkt de schaduwkaart, in elke tuin evenveel. */
export const SHADOW_DEPTH = 48;
/** Zoveel beeldpunten van de schaduwkaart is een rand minstens en hoogstens zacht. */
const SOFT = { least: 1.1, most: 7 };
/** Zoveel meter tussen een ding en zijn schaduw meten we. Verder weg is de rand toch al zo zacht als kan. */
const GAPS = [0, 0.12, 0.35, 0.8, 1.6, 2.8, 4.4];

/**
 * Een schaduw is scherp waar een ding de grond raakt en zachter verder weg. De schaduwkaart geeft alleen antwoord op
 * "is het hier donker?", dus vragen we eerst steeds een stukje dichter bij de zon: zolang het antwoord ja is, hangt het
 * ding dat de schaduw maakt nog verder weg. `shadowRadius` is hier de breedte van de rand per eenheid diepte.
 */
const softShadow = (taps: number) => /* glsl */`
float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec3 spot = shadowCoord.xyz / shadowCoord.w;
  // Hoe scheef het oppervlak in de kaart ligt. Zonder dat valt er schaduw van een helling op zichzelf.
  vec3 across = dFdx( spot ), up = dFdy( spot );
  float turn = across.x * up.y - across.y * up.x;
  vec2 lean = abs( turn ) > 1e-14 ? vec2( up.y * across.z - across.y * up.z, across.x * up.z - up.x * across.z ) / turn : vec2( 0.0 );
  vec2 texel = 1.0 / shadowMapSize;
  lean = clamp( lean * texel, vec2( shadowBias * 2.0 ), vec2( - shadowBias * 2.0 ) );
  spot.z += shadowBias;
  if ( spot.x < 0.0 || spot.x > 1.0 || spot.y < 0.0 || spot.y > 1.0 || spot.z > 1.0 ) return 1.0;
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  float gap = 0.0;
  const vec2 STEPS[ ${GAPS.length - 1} ] = vec2[](${GAPS.slice(0, -1).map((from, i) => `vec2( ${(from / SHADOW_DEPTH).toFixed(6)}, ${((GAPS[i + 1]! - from) / SHADOW_DEPTH).toFixed(6)} )`).join(', ')});
  // Altijd 0, maar dat weet de videokaart vooraf niet. Daardoor schrijft hij deze lussen niet uit, en dat scheelt laadtijd.
  int first = int( min( shadowIntensity, 0.0 ) );
  for ( int i = first; i < ${GAPS.length - 1}; i ++ ) {
    vec2 o = vogelDiskSample( i, ${GAPS.length - 1}, phi ) * ${(SOFT.most * 0.8).toFixed(2)};
    gap += ( 1.0 - texture( shadowMap, vec3( spot.xy + o * texel, spot.z + dot( o, lean ) - STEPS[ i ].x ) ) ) * STEPS[ i ].y;
  }
  float soft = clamp( gap * shadowRadius, ${SOFT.least.toFixed(2)}, ${SOFT.most.toFixed(2)} );
  float light = 0.0;
  for ( int i = first; i < ${taps}; i ++ ) {
    vec2 o = vogelDiskSample( i, ${taps}, phi ) * soft;
    light += texture( shadowMap, vec3( spot.xy + o * texel, spot.z + dot( o, lean ) ) );
  }
  return mix( 1.0, light / ${taps}.0, shadowIntensity );
}`;

/** Een vaste, smalle rand. Goedkoop genoeg voor een telefoon. */
const plainShadow = (taps: number) => /* glsl */`
float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec3 spot = shadowCoord.xyz / shadowCoord.w;
  spot.z += shadowBias;
  if ( spot.x < 0.0 || spot.x > 1.0 || spot.y < 0.0 || spot.y > 1.0 || spot.z > 1.0 ) return 1.0;
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  float light = 0.0;
  for ( int i = 0; i < ${taps}; i ++ ) light += texture( shadowMap, vec3( spot.xy + vogelDiskSample( i, ${taps}, phi ) * 1.7 / shadowMapSize, spot.z ) );
  return mix( 1.0, light / ${taps}.0, shadowIntensity );
}`;

/** De schaduwkaart van de zon, voor wie zelf een shader schrijft. `Daylight` houdt hem bij. */
export const SUN_MAP = { sunMap: { value: null as THREE.DepthTexture | null }, toSunMap: { value: new THREE.Matrix4() } };
export const SUN_MAP_GLSL = /* glsl */`
uniform highp sampler2DShadow sunMap;
uniform mat4 toSunMap;
/** Schijnt de zon op deze plek in de wereld? */
float inSun( vec3 place ) {
  vec3 s = ( toSunMap * vec4( place, 1.0 ) ).xyz;
  if ( s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0 ) return 1.0;
  return textureLod( sunMap, vec3( s.xy, s.z - 0.0002 ), 0.0 );
}`;

/** Vervangt de schaduw van Three.js. Roep dit aan voordat er iets getekend is. */
export function useSoftShadows(taps: number, varied: boolean): void {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = chunk.indexOf('float getShadow(');
  const end = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', start);
  if (start < 0 || end < 0) throw new Error('Three.js rekent schaduw anders uit dan we verwachten');
  THREE.ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, start)}${varied ? softShadow(taps) : plainShadow(taps)}\n${chunk.slice(end)}`;
}

/**
 * Legt de schaduwkaart strak om `box` (de tuin, gezien vanaf de zon). Elk beeldpunt van de kaart is een vierkantje,
 * en er blijven er geen ongebruikt. `size` is de zijde van een vierkante kaart met evenveel beeldpunten.
 */
export function fitShadow(shadow: THREE.DirectionalLightShadow, box: THREE.Box3, size: number, largest: number): void {
  const [width, height] = [box.max.x - box.min.x, box.max.y - box.min.y];
  const texel = Math.max(Math.sqrt(width * height) / size, width / largest, height / largest);
  shadow.mapSize.set(Math.floor(width / texel), Math.floor(height / texel));
  // Van achteren naar voren: zo vallen ook hoge bomen en huizen aan de kant van de zon nog in de kaart.
  const far = 1 - box.min.z;
  Object.assign(shadow.camera, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: far - SHADOW_DEPTH, far });
  shadow.camera.updateProjectionMatrix();
  shadow.radius = (SUN_SIZE * SHADOW_DEPTH) / texel;
}
