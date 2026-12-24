import type * as THREE from 'three';

/**
 * Voor water en glas klopt de gewone belichting niet: je kijkt er doorheen. Dit vervangt alleen dat stuk van een
 * MeshStandardMaterial. De schaduw, de nevel en de filmcurve blijven zoals bij de rest. Gebruik het in `extend` van `finish`.
 *
 * `code` krijgt `sun` (zonlicht hier, met schaduw), `sky` (licht van de hele hemel) en `look` (van je oog naar deze plek),
 * en zet het licht dat je ziet in `outgoingLight`.
 */
export function ownLight(shader: THREE.WebGLProgramParametersWithUniforms, declarations: string, code: string): void {
  const start = '#include <lights_physical_fragment>';
  const end = '#include <opaque_fragment>';
  const { fragmentShader } = shader;
  shader.fragmentShader = `${fragmentShader.slice(0, fragmentShader.indexOf(start))}
    vec3 sun = vec3( 0.0 );
    #if NUM_DIR_LIGHTS > 0
      sun = directionalLights[ 0 ].color;
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        if ( receiveShadow ) {
          DirectionalLightShadow shade = directionalLightShadows[ 0 ];
          sun *= getShadow( directionalShadowMap[ 0 ], shade.shadowMapSize, shade.shadowIntensity, shade.shadowBias, shade.shadowRadius, vDirectionalShadowCoord[ 0 ] );
        }
      #endif
    #endif
    vec3 sky = skyAround( vec3( 0.0, 1.0, 0.0 ), 1.0 );
    vec3 look = normalize( vPlace - cameraPosition );
    vec3 outgoingLight = vec3( 0.0 );
    ${code}
    ${fragmentShader.slice(fragmentShader.indexOf(end))}`
    .replace('void main() {', `
      /** Het licht dat uit deze richting van de hemel komt. Bij \`blur\` 1 is dat het gemiddelde van een halve bol. */
      vec3 skyAround( vec3 dir, float blur ) {
        #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
          return textureLod( envMap, envMapRotation * dir, roughnessToMip( blur ) ).rgb * envMapIntensity;
        #else
          return vec3( 0.6 );
        #endif
      }
      /** Hoeveel iets doorzichtigs van de achtergrond moet afdekken om er niet samen feller uit te zien dan de som. Minstens \`least\`. */
      float coverOf( vec3 light, float least ) {
        float most = max( light.r, max( light.g, light.b ) );
        return clamp( max( least, most / ( 1.0 + most ) ), 0.0, 1.0 );
      }
      ${declarations}
      void main() {`);
}
