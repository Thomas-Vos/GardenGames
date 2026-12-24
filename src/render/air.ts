/** Zoveel meter ver zoekt een plek naar dingen die er licht wegnemen. */
const REACH = 0.4;
/** Zo ver kijken we langs de kijklijn naar zonnestralen. */
const SHAFT_LENGTH = 16;
/** Zoveel keer sterker dan de hemel schijnt de zon op iets dat er recht naar gekeerd is. */
const SUN_TO_SKY = 3.6;

/** Diepte in het beeld naar meters. `lens` is de halve breedte en hoogte van het beeld op één meter afstand. */
export const DEPTH_GLSL = /* glsl */`
uniform highp sampler2D depthMap;
uniform vec2 lens;
uniform vec2 range;
float metresAt( float d ) { return range.x * range.y / ( range.y - d * ( range.y - range.x ) ); }`;

/**
 * Vervangt `#include <opaque_fragment>` en vertelt de nabewerking hoeveel omgevingsschaduw hier nog bij mag, van 0 tot 1.
 * Sprieten van een beeldpunt breed zijn te dun om te meten: daar komen streepjes van. Die regelen hun schaduw dus zelf.
 * Zonder nabewerking gaat het beeld meteen naar de pagina, en dan zou alfa er een gat in maken.
 */
export const shadeShare = (share: string) => /* glsl */`#include <opaque_fragment>
#ifndef TONE_MAPPING
  gl_FragColor.a = ${share};
#endif`;

/**
 * Alles wat met de ruimte tussen de dingen te maken heeft, in één keer op halve grootte.
 * Rood: hoeveel hemellicht hier komt. Groen: afstand in meters. Blauw: meters zonlicht langs de kijklijn. Alfa: aandeel zon in het licht.
 */
export const AIR_FRAGMENT = /* glsl */`
${DEPTH_GLSL}
uniform sampler2DShadow sunMap;
uniform mat4 toSunMap;
uniform vec3 sunInView;
uniform float pixels; // hoogte van het hele beeld in beeldpunten
#define PI 3.14159265
vec3 placeAt( vec2 uv ) { float z = metresAt( texture( depthMap, uv ).r ); return vec3( ( uv * 2.0 - 1.0 ) * lens * z, - z ); }
vec3 placeOf( ivec2 p ) { return placeAt( ( vec2( p ) + 0.5 ) / vec2( textureSize( depthMap, 0 ) ) ); }
float dither( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
float inSun( vec3 p ) {
  vec3 s = ( toSunMap * vec4( p, 1.0 ) ).xyz;
  if ( s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0 ) return 1.0;
  return texture( sunMap, vec3( s.xy, s.z - 0.0002 ) );
}

#ifdef OCCLUSION
/** Van twee buren de dichtstbijzijnde: de andere ligt misschien op een heel ander ding. */
vec3 nearer( vec3 before, vec3 after ) { return abs( before.z ) < abs( after.z ) ? before : after; }

/** Hoeveel van de hemel je vanaf hier ziet. Zoekt in een paar richtingen hoe hoog de horizon is (GTAO). */
float skySeen( vec2 from, vec3 p, vec3 n, float turn, float shift ) {
  vec3 v = normalize( - p );
  float reach = ${REACH.toFixed(2)};
  float wide = min( reach * 0.5 / ( lens.y * - p.z ), 0.24 );
  float seen = 0.0;
  for ( int s = 0; s < SLICES; s ++ ) {
    float a = ( float( s ) + turn ) * PI / float( SLICES );
    vec2 dir = vec2( cos( a ), sin( a ) );
    vec3 flatDir = vec3( dir, 0.0 );
    vec3 axis = normalize( cross( flatDir, v ) );
    vec3 along = flatDir - v * dot( flatDir, v );
    vec3 bent = n - axis * dot( n, axis );
    float size = length( bent );
    float tilt = sign( dot( along, bent ) ) * acos( clamp( dot( bent, v ) / size, - 1.0, 1.0 ) );
    vec2 low = vec2( cos( tilt + PI * 0.5 ), cos( tilt - PI * 0.5 ) );
    vec2 high = low;
    for ( int i = 0; i < STEPS; i ++ ) {
      float t = ( float( i ) + shift ) / float( STEPS );
      // Kwadratisch: veel metingen dichtbij, want daar raken de dingen elkaar.
      vec2 o = dir * vec2( lens.y / lens.x, 1.0 ) * ( t * t * wide + 1.5 / pixels );
      vec3 d0 = placeAt( from + o ) - p, d1 = placeAt( from - o ) - p;
      vec2 far = vec2( length( d0 ), length( d1 ) );
      vec2 height = vec2( dot( d0, v ), dot( d1, v ) ) / max( far, vec2( 1e-4 ) );
      // Wat verder weg is telt steeds minder mee, anders krijgen dieren een donkere rand om zich heen.
      vec2 counts = clamp( ( reach - far ) / ( reach * 0.65 ), 0.0, 1.0 );
      high = max( high, mix( low, height, counts ) );
    }
    vec2 h = vec2( - acos( clamp( high.y, - 1.0, 1.0 ) ), acos( clamp( high.x, - 1.0, 1.0 ) ) );
    vec2 arc = ( cos( tilt ) + 2.0 * h * sin( tilt ) - cos( 2.0 * h - tilt ) ) * 0.25;
    seen += size * ( arc.x + arc.y );
  }
  return clamp( seen / float( SLICES ), 0.0, 1.0 );
}
#endif

void main() {
  ivec2 here = ivec2( gl_FragCoord.xy ) * 2;
  vec3 p = placeOf( here );
  float far = - p.z;
  float noise = dither( gl_FragCoord.xy );
  float seen = 1.0, share = 0.0, lit = 0.0;
  #ifdef OCCLUSION
    if ( far < 30.0 ) {
      vec3 dx = nearer( p - placeOf( here - ivec2( 1, 0 ) ), placeOf( here + ivec2( 1, 0 ) ) - p );
      vec3 dy = nearer( p - placeOf( here - ivec2( 0, 1 ) ), placeOf( here + ivec2( 0, 1 ) ) - p );
      vec3 n = normalize( cross( dx, dy ) );
      seen = skySeen( ( vec2( here ) + 0.5 ) / vec2( textureSize( depthMap, 0 ) ), p * 0.9995, n, noise, dither( gl_FragCoord.yx + 41.0 ) );
      seen = mix( seen, 1.0, smoothstep( 15.0, 30.0, far ) );
      float sun = max( 0.0, dot( n, sunInView ) ) * inSun( p + n * 0.015 ) * ${SUN_TO_SKY.toFixed(1)};
      share = sun / ( 1.0 + sun );
    }
  #endif
  #ifdef SHAFTS
    float reach = min( length( p ), ${SHAFT_LENGTH.toFixed(1)} );
    vec3 ray = normalize( p ) * reach / float( SHAFTS );
    for ( int i = 0; i < SHAFTS; i ++ ) lit += inSun( ray * ( float( i ) + noise ) );
    // Kwadratisch: zo zie je strepen licht tussen de bomen door, en wordt de tuin geen mistbank.
    lit *= lit / float( SHAFTS ) * reach / float( SHAFTS );
  #endif
  gl_FragColor = vec4( seen, far, lit, share );
}`;

/** Veegt de korrel weg zonder over randen heen te vegen: eerst opzij, dan omhoog. */
export const CALM_FRAGMENT = /* glsl */`
varying vec2 at;
uniform sampler2D source;
uniform vec2 way;
void main() {
  vec4 here = texture2D( source, at );
  float before = texture2D( source, at - way ).g, after = texture2D( source, at + way ).g;
  // Een grasveld loopt schuin van je af. Daar is dat verschil in diepte geen rand.
  float slope = abs( here.g - before ) < abs( after - here.g ) ? here.g - before : after - here.g;
  slope = clamp( slope, - 0.06 * here.g, 0.06 * here.g );
  vec3 sum = here.rba;
  float total = 1.0;
  for ( int i = 1; i <= 4; i ++ ) for ( int side = - 1; side <= 1; side += 2 ) {
    float o = float( i * side );
    vec4 there = texture2D( source, at + way * o );
    float weight = exp( - o * o * 0.13 ) * clamp( 1.5 - abs( there.g - here.g - slope * o ) / ( here.g * 0.012 ), 0.0, 1.0 );
    sum += there.rba * weight;
    total += weight;
  }
  sum /= total;
  gl_FragColor = vec4( sum.r, here.g, sum.g, sum.b );
}`;
