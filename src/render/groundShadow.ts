import * as THREE from 'three';
import { quality } from './quality';
import { contactShadow } from './textures';

/**
 * Zo hoog mag iets boven de grond uitsteken en toch de ronde schaduw van een dier krijgen. Op het gras
 * liggen dunne lagen, zoals het kleed, de deurmat, tegels en een houten vloer, en op een helling bolt de
 * grond wat op. Zonder deze ruimte verdwijnt de schaduw daaronder.
 */
export const SHADOW_REACH = 0.035;

/** Alles wat zelf zo'n schaduw heeft, wordt na de schaduw getekend. Zo valt die nooit over de poten. */
export const ABOVE_SHADOW = 2;

/** De ronde schaduw onder een dier. Ligt op de grond, ook als daar nog iets dun op ligt. */
export function groundShadowMaterial(opacity: number): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    map: contactShadow(),
    // Met nabewerking is het onder een dier al echt donkerder.
    opacity: quality().post ? opacity * 0.4 : opacity,
    depthWrite: false,
    // Mengt met wat er al staat, maar wordt niet als doorzichtig gesorteerd: dan kwam hij na de dieren.
    blending: THREE.CustomBlending,
    // Het beeld zelf blijft dicht. Anders schijnt de lichtblauwe pagina achter het spel door de schaduw.
    blendSrcAlpha: THREE.OneFactor,
  });
  // Elk punt schuift over de kijklijn omhoog. In beeld blijft het op zijn plek, alleen de diepte verandert.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      float eyeHeight = -dot( mvPosition.xyz, viewMatrix[ 1 ].xyz );
      float lift = eyeHeight > 0.0 ? min( 0.5, ${SHADOW_REACH} / eyeHeight ) : 0.0;
      gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - lift ), 1.0 );`);
  };
  return material;
}

/** Tekent de schaduw na de grond en vóór de dieren. */
export function groundShadow(shape: THREE.PlaneGeometry, material: THREE.MeshBasicMaterial): THREE.Mesh {
  const mesh = new THREE.Mesh(shape, material);
  mesh.renderOrder = ABOVE_SHADOW - 1;
  return mesh;
}
