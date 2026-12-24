import * as THREE from 'three';

/**
 * Van licht naar beeld: de curve van een filmcamera, met een warm tintje in het licht en iets koelere schaduwen.
 * Zowel het directe beeld (telefoon) als de nabewerking (computer) gebruiken deze functie, dus de kleuren zijn overal gelijk.
 */
export const FILM_GLSL = /* glsl */`
vec3 filmCurve( vec3 x ) {
  // Benadering van AgX: felle kleuren worden rustig wit in plaats van schreeuwerig.
  const mat3 toLog = mat3( 0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104 );
  const mat3 fromLog = mat3( 1.19687900512017, - 0.0528968517574562, - 0.0529716355144438, - 0.0980208811401368, 1.15190312990417, - 0.0980434501171241, - 0.0990297440797205, - 0.0989611768448433, 1.15107367264116 );
  x = toLog * max( x, vec3( 0.0 ) );
  x = clamp( ( log2( max( x, vec3( 1e-10 ) ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  // Meer contrast en kleur dan de vlakke basis.
  x = pow( max( x, vec3( 0.0 ) ), vec3( 1.5 ) ) * 1.155;
  float grey = dot( x, vec3( 0.2126, 0.7152, 0.0722 ) );
  x = mix( vec3( grey ), x, 1.12 );
  x = mix( x * vec3( 0.98, 0.995, 1.025 ), x * vec3( 1.012, 1.0, 0.985 ), smoothstep( 0.05, 0.7, grey ) );
  x = fromLog * x;
  return clamp( pow( max( x, vec3( 0.0 ) ), vec3( 2.2 ) ), 0.0, 1.0 );
}`;

/** Zet onze curve op de plek die Three.js daarvoor openhoudt. Kies daarna `THREE.CustomToneMapping`. */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `${FILM_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return filmCurve( color * toneMappingExposure ); }`,
);

/** Hoe licht de foto is. */
export const EXPOSURE = 1.45;
