import * as THREE from 'three';
import type { GameMap } from '../maps/types';
import { quality } from './quality';
import { WORLD } from './surface';

/** Warm licht in de late middag, van rechtsvoor. Zo hangt het bord aan de schutting in de zon. */
const SUN = new THREE.Vector3(3.6, 8.2, 7).normalize();
const SUN_COLOR = '#ffe6c8';
const SUN_STRENGTH = 5.2;
export const HAZE = new THREE.Color('#b9cad6');

WORLD.sunDirection.value.copy(SUN);
WORLD.sunColor.value.set(SUN_COLOR).multiplyScalar(SUN_STRENGTH);

/** Hoeveel licht er uit een richting van de hemel komt. */
export const SKY_GLSL = /* glsl */`
uniform vec3 worldSun;
uniform float worldTime;
float skyHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float skyNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( skyHash( i ), skyHash( i + vec2( 1, 0 ) ), f.x ), mix( skyHash( i + vec2( 0, 1 ) ), skyHash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float cloudAt( vec2 p ) {
  float sum = 0.0, weight = 0.5;
  for ( int i = 0; i < CLOUD_LAYERS; i ++ ) { sum += weight * skyNoise( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p + 3.1; weight *= 0.5; }
  return smoothstep( 0.46, 0.86, sum );
}
vec3 clearSky( vec3 dir ) {
  float up = max( dir.y, 0.0 );
  float toSun = max( dot( dir, worldSun ), 0.0 );
  vec3 color = mix( vec3( 0.68, 0.79, 0.9 ), vec3( 0.13, 0.28, 0.6 ), 1.0 - exp( - up * 3.2 ) );
  color = mix( color, vec3( 0.95, 0.86, 0.72 ), exp( - up * 9.0 ) * ( 0.35 + 0.45 * pow( toSun, 3.0 ) ) );
  return color + vec3( 1.0, 0.78, 0.5 ) * ( 0.22 * pow( toSun, 6.0 ) + 0.5 * pow( toSun, 60.0 ) );
}
vec3 skyLight( vec3 dir ) {
  vec3 color = clearSky( dir );
  if ( dir.y > 0.0 ) {
    vec2 p = dir.xz / ( dir.y + 0.16 ) * 1.15 + worldTime * vec2( 0.006, 0.002 );
    float thick = cloudAt( p );
    float shade = cloudAt( p + normalize( worldSun.xz ) * 0.16 );
    float toSun = max( dot( dir, worldSun ), 0.0 );
    vec3 lit = mix( vec3( 1.25, 1.17, 1.05 ), vec3( 0.55, 0.62, 0.74 ), clamp( shade * 0.85 + thick * 0.2, 0.0, 1.0 ) );
    lit += vec3( 1.2, 0.95, 0.65 ) * pow( toSun, 12.0 ) * ( 1.0 - thick );
    color = mix( color, lit, thick * smoothstep( 0.0, 0.16, dir.y ) * 0.9 );
  }
  // Onder de horizon ligt gras, dat het licht groen terugkaatst.
  return mix( color, vec3( 0.2, 0.235, 0.11 ), smoothstep( 0.02, - 0.06, dir.y ) );
}`;

function skyMaterial(layers: number, withSun: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    defines: { CLOUD_LAYERS: layers },
    uniforms: { worldSun: WORLD.sunDirection, worldTime: withSun ? WORLD.time : { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 direction;
      void main() {
        direction = position;
        // Altijd rond de camera en zo ver weg als kan.
        gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
        gl_Position.z = gl_Position.w * 0.999999;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 direction;
      ${SKY_GLSL}
      void main() {
        vec3 dir = normalize( direction );
        vec3 color = skyLight( dir );
        ${withSun ? 'color += vec3( 60.0, 48.0, 32.0 ) * smoothstep( 0.99985, 0.99996, dot( dir, worldSun ) );' : ''}
        gl_FragColor = vec4( color, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Het licht van de hele hemel, als omgeving voor alle materialen. Elke tekenaar heeft zijn eigen kopie nodig. */
export function skyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const generator = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial(4, false));
  dome.frustumCulled = false;
  scene.add(dome);
  const { texture } = generator.fromScene(scene, 0, 0.1, 100);
  generator.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return texture;
}

/** Meer metingen langs de rand van een schaduw. */
function softenShadows(taps: number): void {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = chunk.indexOf('shadow = (\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi )');
  const last = ') * 0.2;';
  const end = chunk.indexOf(last, start);
  if (start < 0 || end < 0) return;
  THREE.ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, start)}shadow = 0.0;
				for ( int i = 0; i < ${taps}; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${taps}, phi ) * radius, shadowCoord.z ) );
				shadow /= ${taps}.0;${chunk.slice(end + last.length)}`;
}

/** Zon, hemel en nevel. */
export class Daylight {
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, SUN_STRENGTH);

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    const { shadow, shadowTaps, tier } = quality();
    softenShadows(shadowTaps);
    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(shadow);
    sun.shadow.bias = -0.00012;
    sun.shadow.normalBias = 0.012;
    sun.shadow.radius = shadow / 1400;
    scene.add(sun, sun.target);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMaterial(tier === 'laag' ? 4 : 6, true));
    dome.name = 'hemel';
    dome.frustumCulled = false;
    // Na alles wat dicht is, dan hoeft de lucht alleen waar je hem ziet.
    dome.renderOrder = 900;
    scene.add(dome);
    scene.fog = new THREE.FogExp2(HAZE, 0.0065);
    this.light();
    // Een telefoon gooit het beeld soms weg als je even iets anders doet.
    renderer.domElement.addEventListener('webglcontextrestored', () => this.light());
  }

  private light(): void {
    this.scene.environment?.dispose();
    this.scene.environment = skyEnvironment(this.renderer);
  }

  /** Legt de schaduwkaart strak om de tuin, zodat er geen beeldpunt verloren gaat. */
  cover({ bounds: { minX, maxX, minZ, maxZ } }: GameMap): void {
    const { sun } = this;
    const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
    sun.target.position.set(x, 0, z);
    sun.position.copy(SUN).multiplyScalar(20).add(sun.target.position);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    const toLight = new THREE.Matrix4().lookAt(sun.position, sun.target.position, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert();
    const box = new THREE.Box3();
    // Een stukje buiten de tuin zie je de schaduw nog, en gevels tot deze hoogte ook.
    const margin = 2;
    for (const px of [minX - margin, maxX + margin]) for (const py of [0, 3.2]) for (const pz of [minZ - margin, maxZ + margin]) box.expandByPoint(new THREE.Vector3(px, py, pz).applyMatrix4(toLight));
    const { camera } = sun.shadow;
    Object.assign(camera, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: -12, far: -box.min.z + 1 });
    camera.updateProjectionMatrix();
  }
}
