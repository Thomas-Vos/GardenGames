import * as THREE from 'three';

/** Halve hoek waaronder je de zon ziet, in radialen. Iets groter dan echt, want dunne nevel maakt een schaduwrand zachter. */
const SUN_SIZE = 0.0085;
/** Zoveel meter diep kijkt de schaduwkaart, in elke tuin evenveel. */
export const SHADOW_DEPTH = 48;
/** Zoveel beeldpunten van de schaduwkaart is een rand minstens en hoogstens zacht. */
const SOFT = { least: 1.1, most: 7 };
/** Zoveel meter tussen een ding en zijn schaduw meten we. Verder weg is de rand toch al zo zacht als kan. */
const GAPS = [0, 0.15, 0.5, 1.2, 2.5, 4.4];

/** Punten die een schijf met straal `reach` gelijk vullen, van buiten naar binnen. */
const disc = (count: number, reach = 1) => {
  const points = Array.from({ length: count }, (_, i) => [Math.sqrt((i + 0.5) / count) * reach, i * 2.399963229728653] as const).reverse();
  return `vec2[]( ${points.map(([r, a]) => `vec2( ${(Math.cos(a) * r).toFixed(5)}, ${(Math.sin(a) * r).toFixed(5)} )`).join(', ')} )`;
};
/** Zoveel metingen neemt de zoektocht naar het ding dat de schaduw maakt. */
const SEARCHES = GAPS.length - 1;
/** Zoveel metingen op de buitenrand zeggen al of het hier helemaal licht of helemaal donker is. */
const FIRST = 4;
/** Zoveel metingen zijn genoeg voor een spriet, een blaadje of een haar. */
const THIN_TAPS = 3;
/** Voorbij deze afstand is een schaduwrand nog maar een paar beeldpunten breed. Dan volstaat een vaste rand. */
const FAR = { from: 9, taps: 5, wide: 3.2 };

/**
 * Een schaduw is scherp waar een ding de grond raakt en zachter verder weg. De schaduwkaart geeft alleen antwoord op
 * "is het hier donker?", dus vragen we eerst steeds een stukje dichter bij de zon: zolang het antwoord ja is, hangt het
 * ding dat de schaduw maakt nog verder weg. `shadowRadius` is hier de breedte van de rand per eenheid diepte.
 *
 * Bijna overal is het gewoon licht of gewoon donker. Dat zie je aan de eerste metingen, en dan is de rest niet nodig.
 */
const softShadow = (taps: number) => /* glsl */`
float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec3 spot = shadowCoord.xyz / shadowCoord.w;
  // Altijd 0, maar dat weet de videokaart vooraf niet. Daardoor schrijft hij deze lussen niet uit, en dat scheelt laadtijd.
  int first = int( min( shadowIntensity, 0.0 ) );
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, s = sin( phi ), c = cos( phi );
  vec2 texel = 1.0 / shadowMapSize;
  mat2 spin = mat2( c * texel.x, s * texel.y, - s * texel.x, c * texel.y );
  #ifdef THIN
    // Iets duns heeft zelf bijna geen oppervlak om een mooie rand op te zien, en er staan er heel veel van.
    if ( spot.x < 0.0 || spot.x > 1.0 || spot.y < 0.0 || spot.y > 1.0 || spot.z > 1.0 ) return 1.0;
    const vec2 NEAR[ ${THIN_TAPS} ] = ${disc(THIN_TAPS, 2.6)};
    float thinLight = 0.0;
    for ( int i = first; i < ${THIN_TAPS}; i ++ ) thinLight += textureLod( shadowMap, vec3( spot.xy + spin * NEAR[ i ], spot.z + shadowBias * 1.6 ), 0.0 );
    return mix( 1.0, thinLight / ${THIN_TAPS}.0, shadowIntensity );
  #else
  // Hoe scheef het oppervlak in de kaart ligt. Zonder dat valt er schaduw van een helling op zichzelf.
  vec3 across = dFdx( spot ), up = dFdy( spot );
  float turn = across.x * up.y - across.y * up.x;
  vec2 lean = abs( turn ) > 1e-14 ? vec2( up.y * across.z - across.y * up.z, across.x * up.z - up.x * across.z ) / turn : vec2( 0.0 );
  lean = clamp( lean * texel, vec2( shadowBias * 2.0 ), vec2( - shadowBias * 2.0 ) ) * shadowMapSize;
  spot.z += shadowBias;
  if ( spot.x < 0.0 || spot.x > 1.0 || spot.y < 0.0 || spot.y > 1.0 || spot.z > 1.0 ) return 1.0;
  float gap = 0.0, light = 0.0;
  #ifdef STANDARD
    if ( vViewPosition.z > ${FAR.from.toFixed(1)} ) {
      const vec2 DISTANT[ ${FAR.taps} ] = ${disc(FAR.taps, FAR.wide)};
      for ( int i = first; i < ${FAR.taps}; i ++ ) {
        vec2 o = spin * DISTANT[ i ];
        light += textureLod( shadowMap, vec3( spot.xy + o, spot.z + dot( o, lean ) ), 0.0 );
      }
      return mix( 1.0, light / ${FAR.taps}.0, shadowIntensity );
    }
  #endif
  const vec2 STEPS[ ${SEARCHES} ] = vec2[](${GAPS.slice(0, -1).map((from, i) => `vec2( ${(from / SHADOW_DEPTH).toFixed(6)}, ${((GAPS[i + 1]! - from) / SHADOW_DEPTH).toFixed(6)} )`).join(', ')});
  const vec2 AROUND[ ${SEARCHES} ] = ${disc(SEARCHES, SOFT.most * 0.8)};
  for ( int i = first; i < ${SEARCHES}; i ++ ) {
    vec2 o = spin * AROUND[ i ];
    gap += ( 1.0 - textureLod( shadowMap, vec3( spot.xy + o, spot.z + dot( o, lean ) - STEPS[ i ].x ), 0.0 ) ) * STEPS[ i ].y;
  }
  spin *= clamp( gap * shadowRadius, ${SOFT.least.toFixed(2)}, ${SOFT.most.toFixed(2)} );
  const vec2 SPOTS[ ${taps} ] = ${disc(taps)};
  for ( int i = first; i < ${FIRST}; i ++ ) {
    vec2 o = spin * SPOTS[ i ];
    light += textureLod( shadowMap, vec3( spot.xy + o, spot.z + dot( o, lean ) ), 0.0 );
  }
  if ( gap > 0.0 ? light < 0.001 : light > ${FIRST - 0.001} ) return mix( 1.0, light / ${FIRST}.0, shadowIntensity );
  for ( int i = first + ${FIRST}; i < ${taps}; i ++ ) {
    vec2 o = spin * SPOTS[ i ];
    light += textureLod( shadowMap, vec3( spot.xy + o, spot.z + dot( o, lean ) ), 0.0 );
  }
  return mix( 1.0, light / ${taps}.0, shadowIntensity );
  #endif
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
/**
 * Alleen voor de fragment-shader. Zoekt een hoekpunt hierin iets op, dan kan de videokaart pas aan de tuin beginnen als de
 * hele schaduwkaart af is. Dat kost een tiende van het beeld, ook als het maar om één stofje gaat.
 */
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
  // Wat van de zon af staat, krijgt toch geen zonlicht. Daar hoeven we de schaduw niet voor op te zoeken.
  if (THREE.ShaderChunk.lights_fragment_begin.includes('SUN_REACHES')) return;
  const asks = '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap';
  const lights = THREE.ShaderChunk.lights_fragment_begin;
  if (!lights.includes(asks)) throw new Error('Three.js vraagt de schaduw anders op dan we verwachten');
  THREE.ShaderChunk.lights_fragment_begin = lights.replace(asks, asks.replace('receiveShadow )', 'receiveShadow && SUN_REACHES )'))
    .replace(/^/, `
#if defined( LIT_FROM_BEHIND ) || defined( SHINES_THROUGH )
  #define SUN_REACHES true
#else
  #define SUN_REACHES ( dot( geometryNormal, directLight.direction ) > 0.0 )
#endif
`);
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
  shadow.map ??= shadowMap(shadow.mapSize);
}

/**
 * Three.js maakt een schaduwkaart van 8 bytes per punt: 4 voor de diepte en 4 voor een kleur waar niemand naar kijkt. Bij
 * miljoenen punten per beeld kost dat veel tijd. Met 2 bytes meet je de diepte nog steeds op minder dan een millimeter,
 * en een kleur moet er zijn, maar die mag zo klein als kan.
 */
function shadowMap({ x, y }: THREE.Vector2): THREE.WebGLRenderTarget {
  const depthTexture = new THREE.DepthTexture(x, y, THREE.UnsignedShortType);
  depthTexture.name = 'schaduwkaart';
  depthTexture.compareFunction = THREE.LessEqualCompare;
  depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter;
  return new THREE.WebGLRenderTarget(x, y, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthTexture });
}
