import * as THREE from 'three';
import { Bones } from '../bones';
import { closeUp } from './closeUp';
import { ABOVE_SHADOW } from '../groundShadow';
import { quality } from '../quality';
import { surface } from '../surface';
import { CELLS, PLUMAGE_GRID } from '../surfaces/plumage';
import type { BirdShape } from './coat';

let material: THREE.MeshStandardMaterial | null = null;

/** Zoveel omgevingsschaduw mag de nabewerking nog toevoegen. Veerpunten langs de rand zijn te dun om te meten en werden zwart. */
const SHADE_SHARE = 0.25;

/**
 * Alfa zegt hier hoeveel van een beeldpunt een veer of haar bedekt. Daarna is alfa ergens anders voor nodig, en dat hangt af van waar het
 * beeld naartoe gaat. Op een doorzichtige foto mengt een zachte rand met wat er al staat. In het spel kan dat niet, want de lucht
 * en het gras erachter zijn dan nog niet getekend.
 */
export function blendFor(this: THREE.Material, renderer: THREE.WebGLRenderer): void {
  const isPhoto = renderer.getClearAlpha() < 1;
  this.blendSrc = isPhoto ? THREE.SrcAlphaFactor : THREE.OneFactor;
  this.blendDst = isPhoto ? THREE.OneMinusSrcAlphaFactor : THREE.ZeroFactor;
  if (isPhoto) [this.blendSrcAlpha, this.blendDstAlpha] = [THREE.OneFactor, THREE.OneMinusSrcAlphaFactor];
  // De nabewerking leest alfa zoals bij `shadeShare`.
  else if (renderer.getRenderTarget()) [this.blendSrcAlpha, this.blendDstAlpha, this.blendAlpha] = [THREE.ConstantAlphaFactor, THREE.ZeroFactor, SHADE_SHARE];
  // Rechtstreeks op de pagina blijft het beeld dicht.
  else [this.blendSrcAlpha, this.blendDstAlpha] = [THREE.ZeroFactor, THREE.OneFactor];
}

/** Het ene materiaal voor alles van alle vogels: veren, poten, snavel, kam en ogen. */
export function plumageMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  material = surface('veren', {
    vertexColors: true, side: THREE.DoubleSide, patches: 0, alive: 'lijf', behind: true, key: 'veren', extend: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 accent;\nattribute vec4 look;\nvarying vec3 vAccent;\nvarying vec4 vLook;\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvAccent = accent;\nvLook = look;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAccent;\nvarying vec4 vLook;\nvarying vec3 vRest;')
        .replace('#include <map_fragment>', `vec4 quill = texture2D( map, vMapUv );
          diffuseColor = vec4( mix( vColor.rgb, vAccent, quill.g ) * quill.r * 1.3333 * vLook.w, quill.a );`)
        .replace('#include <color_fragment>', '')
        // Een veer die op het lijf ligt, houdt van beide kanten het licht van het lijf.
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ?', 'gl_FrontFacing || vLook.z < 0.5 ?'))
        .replace('#include <lights_physical_fragment>', `float bare = smoothstep( 0.8, 0.95, vLook.y );
          if ( bare > 0.0 ) {
            // Een kale kop, kam en lellen zitten vol kleine bobbels.
            float bumps = placeNoise( vRest * 700.0 ) * 0.65 + placeNoise( vRest * 1500.0 + 7.0 ) * 0.35;
            vec3 right = dFdx( - vViewPosition ), down = dFdy( - vViewPosition );
            vec3 a = cross( down, normal ), b = cross( normal, right );
            float turned = dot( right, a );
            normal = normalize( abs( turned ) * normal - sign( turned ) * bare * 0.0011 * ( dFdx( bumps ) * a + dFdy( bumps ) * b ) );
            diffuseColor.rgb *= mix( 1.0, 0.62 + 0.75 * bumps, bare );
          }
          #include <lights_physical_fragment>
          {
            // Laagjes in de baarden weerkaatsen een andere kleur als je er schuiner op kijkt.
            float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
            vec3 film = vLook.x > 0.0
              ? mix( vec3( 0.13, 0.035, 0.12 ), vec3( 0.02, 0.13, 0.07 ), smoothstep( 0.3, 0.8, facing - ( 1.0 - vLook.x ) * 0.9 ) )
              : mix( vec3( 0.026, 0.023, 0.042 ), vec3( 0.014, 0.042, 0.027 ), smoothstep( 0.25, 0.75, facing ) );
            // Tussen de baarden zit lucht: een gewone veer spiegelt veel minder dan een snavel, een oog of blote huid.
            if ( vMapUv.y < ${(CELLS.skin[0] / (PLUMAGE_GRID[0] * PLUMAGE_GRID[1])).toFixed(2)} ) {
              material.specularColor *= 0.45;
              material.specularF90 = 0.2;
            }
            float amount = min( 1.0, abs( vLook.x ) * 1.4 ) * ( 1.0 - 0.4 * quill.b );
            material.specularColor = material.specularColorBlended = mix( material.specularColor, film, amount );
            material.roughness = mix( material.roughness, 0.42, amount * 0.7 );
          }`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
          #if NUM_DIR_LIGHTS > 0
            // Zonlicht dringt een stukje in dons en in een kam door, dus de overgang naar de schaduw is zacht. In een kam is hij ook warm.
            float sunny = dot( geometryNormal, directionalLights[ 0 ].direction );
            float sunk = saturate( ( sunny + vLook.y ) / ( 1.0 + vLook.y ) ) - saturate( sunny );
            reflectedLight.directDiffuse += directLight.color * sunk * RECIPROCAL_PI * diffuseColor.rgb * mix( vec3( 1.0 ), vec3( 1.5, 0.75, 0.6 ), bare );
          #endif`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            // Een uitgeslagen vleugel met de zon erachter licht op.
            reflectedLight.directDiffuse += outdoors * vLook.z * 0.55 * saturate( - sunny ) * directionalLights[ 0 ].color * RECIPROCAL_PI * diffuseColor.rgb;
          #endif`);
    },
  });
  material.alphaTest = 0.4;
  material.alphaToCoverage = true;
  material.blending = THREE.CustomBlending;
  material.onBeforeRender = blendFor;
  return material;
}

const focus = new THREE.Vector3();
const eye = new THREE.Vector3();

/**
 * Eén vogel in beeld: alles in één tekenopdracht. Alle vogels van een soort delen de vorm, en pas vlak voor het tekenen
 * kiezen we welk deel: alles van dichtbij, een eenvoudige versie van ver, en nog minder voor de schaduw.
 */
export function birdMesh({ geometry, box, ranges }: BirdShape, joints: readonly THREE.Object3D[], inverses: THREE.Matrix4[]): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(geometry, plumageMaterial());
  mesh.bind(new Bones(joints as THREE.Bone[], inverses), new THREE.Matrix4());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.renderOrder = ABOVE_SHADOW;
  mesh.boundingBox = box.clone();
  // Ruim genoeg voor open vleugels en een gebukte kop.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.22, 0), 0.55);
  const isPlain = quality().tier === 'laag';
  /** Was de vogel voor deze camera al ver weg? Met wat speling, anders verspringt hij steeds als hij op de grens loopt. */
  const wasFar = new WeakMap<THREE.Camera, boolean>();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const zoom = camera.projectionMatrix.elements[5]! / 1.66;
    const distance = focus.setFromMatrixPosition(mesh.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) / zoom;
    const isFar = distance > closeUp.reach * (wasFar.get(camera) ? 0.92 : 1);
    wasFar.set(camera, isFar);
    geometry.setDrawRange(...ranges[isPlain || isFar ? 'far' : 'near']);
  };
  mesh.onBeforeShadow = () => geometry.setDrawRange(...ranges.shadow);
  return mesh;
}
