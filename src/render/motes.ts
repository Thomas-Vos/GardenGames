import * as THREE from 'three';
import { layout } from '../maps/layout';
import type { GameMap } from '../maps/types';
import { quality } from './quality';
import { SUN_MAP, SUN_MAP_GLSL } from './shadows';
import { finish, WORLD, WORLD_GLSL, worldUniforms } from './surface';
import { seededRandom } from './textures';

/** Zoveel stofjes en pluisjes zweven er hoogstens om de camera. */
const MOTES = 300;
const SEEDS = 9;

/**
 * Stuifmeel en stof dat oplicht in de zon, en af en toe een pluisje van een paardenbloem. Alles beweegt op de videokaart.
 * Elk stofje hoort bij een blok lucht om de camera: gaat het er aan de ene kant uit, dan komt het er aan de andere kant in.
 */
function createDust(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const { detail } = quality();
  const random = seededRandom(77);
  const count = Math.round(MOTES * detail ** 1.6) + Math.round(SEEDS * detail);
  const geometry = new THREE.BufferGeometry();
  const seeds = Math.round(SEEDS * detail);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => random()), 3));
  geometry.setAttribute('kind', new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => (i < seeds ? 1 : 0) + random() * 0.99), 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...worldUniforms(), ...SUN_MAP, sunColor: WORLD.sunColor, tall: { value: 900 } },
    vertexShader: /* glsl */`
      attribute float kind;
      uniform float tall;
      varying float vShow;
      varying float vTurn;
      varying float vSeed;
      varying float vGlow;
      varying vec3 vAt;
      ${WORLD_GLSL}
      void main() {
        vSeed = step( 1.0, kind );
        float odd = fract( kind ) * 61.0;
        vec3 box = mix( vec3( 7.0, 3.4, 7.0 ), vec3( 13.0, 4.0, 13.0 ), vSeed );
        vec3 drift = vec3( worldWind.x, 0.0, worldWind.y ) * worldTime * mix( 0.1, 0.24, vSeed );
        drift += vec3( sin( worldTime * 0.31 + odd ), sin( worldTime * 0.23 + odd * 1.7 ) * 0.7, cos( worldTime * 0.27 + odd * 2.3 ) ) * mix( 0.22, 0.5, vSeed );
        drift.y -= worldTime * mix( 0.012, 0.05, vSeed );
        vec3 place = mod( position * box + drift - cameraPosition, box ) - box * 0.5 + cameraPosition;
        vec4 seen = viewMatrix * vec4( place, 1.0 );
        gl_Position = projectionMatrix * seen;
        float far = - seen.z;
        float size = mix( 0.002 + 0.0032 * pow( fract( odd * 7.3 ), 3.0 ), 0.03, vSeed ) * projectionMatrix[ 1 ][ 1 ] * tall / max( far, 0.05 );
        // Kleiner dan een beeldpunt gaat niet, dus dan wordt het flauwer.
        gl_PointSize = clamp( size, 1.6, 48.0 );
        vShow = min( 1.0, size * size / ( gl_PointSize * gl_PointSize ) * 2.2 );
        vShow *= smoothstep( 0.35, 0.9, far ) * smoothstep( 0.5, 0.36, abs( place.x - cameraPosition.x ) / box.x ) * smoothstep( 0.5, 0.36, abs( place.z - cameraPosition.z ) / box.z );
        vShow *= smoothstep( 0.02, 0.12, place.y );
        vec3 inside;
        vShow *= skyShare( place, vec3( 0.0, 1.0, 0.0 ), inside );
        vAt = place;
        if ( vShow < 0.01 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        vTurn = sin( worldTime * 0.6 + odd ) * 0.5;
        float toSun = 1.36 - 1.2 * dot( normalize( place - cameraPosition ), worldSun );
        vGlow = 0.12 + 0.13 / ( toSun * sqrt( toSun ) );
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunColor;
      varying float vShow;
      varying float vTurn;
      varying float vSeed;
      varying float vGlow;
      varying vec3 vAt;
      ${SUN_MAP_GLSL}
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float cover = smoothstep( 1.0, 0.15, length( p ) );
        if ( vSeed > 0.5 ) {
          // Een parapluutje van haartjes met een zaadje aan een steel.
          p = mat2( cos( vTurn ), sin( vTurn ), - sin( vTurn ), cos( vTurn ) ) * p;
          vec2 q = p + vec2( 0.0, 0.25 );
          float r = length( q * vec2( 1.0, 1.35 ) ), a = atan( q.x, - q.y );
          float hairs = 0.35 + 0.65 * smoothstep( 0.55, 0.95, abs( cos( a * 9.0 ) ) );
          cover = hairs * smoothstep( 0.78, 0.6, r ) * smoothstep( 1.9, 1.2, abs( a ) ) * 0.55;
          cover = max( cover, smoothstep( 0.05, 0.015, abs( q.x ) ) * step( 0.0, q.y ) * step( q.y, 0.95 ) * 0.7 );
          cover = max( cover, smoothstep( 0.13, 0.08, length( ( q - vec2( 0.0, 0.98 ) ) * vec2( 1.6, 0.8 ) ) ) );
        }
        // Pas hier opzoeken en niet per hoekpunt: anders begint de videokaart aan de hele tuin pas als de schaduwkaart af is.
        cover *= vShow * mix( inSun( vAt ), 1.0, vSeed * 0.35 );
        if ( cover < 0.004 ) discard;
        gl_FragColor = vec4( sunColor * vGlow * mix( 1.0, 1.4, vSeed ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4( gl_FragColor.rgb * cover, cover * mix( 0.55, 0.9, vSeed ) );
      }`,
  });
  const dust = new THREE.Points(geometry, material);
  dust.frustumCulled = false;
  dust.renderOrder = 950;
  return dust;
}

/** Eén vleugel van een koolwitje, plat gelegd met het lijfje langs z. */
function wing(side: 1 | -1): THREE.BufferGeometry {
  const outline: readonly (readonly [x: number, z: number, light: number])[] = [
    [0, -0.004, 1], [0.012, -0.019, 0.95], [0.024, -0.021, 0.25], [0.027, -0.014, 0.4], [0.022, -0.002, 1], [0.021, 0.008, 1], [0.015, 0.017, 1], [0.006, 0.016, 1], [0, 0.006, 0.9],
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(outline.flatMap(([x, z]) => [x * side, 0, z]), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(outline.flatMap(([, , light]) => [light, light, light * 0.96]), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(outline.flatMap(() => [0, 1, 0]), 3));
  geometry.setIndex(outline.slice(2).flatMap((_, i) => (side > 0 ? [0, i + 2, i + 1] : [0, i + 1, i + 2])));
  return geometry;
}

/** Wat er door de lucht zweeft. Alleen beeld, en niet voor wie weinig beweging wil zien. */
export class Motes {
  readonly root = new THREE.Group();
  private readonly dust = createDust();
  private readonly butterfly = new THREE.Group();
  private readonly wings: readonly THREE.Mesh[];
  private readonly middle = new THREE.Vector2();
  private readonly reach = new THREE.Vector2();
  private readonly ahead = new THREE.Vector3();

  constructor() {
    const skin = finish(new THREE.MeshStandardMaterial({ color: '#f3efdf', vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { patches: 0, through: '#b9b59f' });
    this.wings = ([1, -1] as const).map((side) => new THREE.Mesh(wing(side), skin));
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.0016, 0.014, 3, 6).rotateX(Math.PI / 2), finish(new THREE.MeshStandardMaterial({ color: '#4a463c', roughness: 0.9 })));
    this.butterfly.add(body, ...this.wings);
    this.root.add(this.dust, this.butterfly);
  }

  /** De vlinder blijft boven deze tuin, en komt dus niet in huis. */
  cover({ id, bounds }: GameMap): void {
    const { minX, maxX, minZ, maxZ } = id === 'garden' || id === 'house' ? layout.bounds : bounds;
    this.middle.set((minX + maxX) / 2, (minZ + maxZ) / 2);
    this.reach.set((maxX - minX) * 0.36, (maxZ - minZ) * 0.36);
  }

  /** `tall` is de hoogte van het beeld in beeldpunten. */
  update(time: number, tall: number, isCalm: boolean): void {
    this.root.visible = !isCalm;
    if (isCalm) return;
    this.dust.material.uniforms.tall!.value = tall;
    const { butterfly, ahead } = this;
    this.path(time, butterfly.position);
    this.path(time + 0.15, ahead).sub(butterfly.position);
    butterfly.rotation.y = Math.atan2(-ahead.x, -ahead.z);
    // Klapt in vlagen, met tussendoor een stukje zweven.
    const flap = 0.35 + 0.95 * Math.abs(Math.sin(time * 21)) * (0.35 + 0.65 * Math.max(0, Math.sin(time * 1.9) * 0.5 + 0.5));
    this.wings.forEach((mesh, i) => (mesh.rotation.z = i === 0 ? flap : -flap));
  }

  private path(time: number, at: THREE.Vector3): THREE.Vector3 {
    const { middle, reach } = this;
    return at.set(
      middle.x + reach.x * (Math.sin(time * 0.071) * 0.8 + Math.sin(time * 0.37) * 0.2),
      1.35 + Math.sin(time * 0.23) * 0.45 + Math.sin(time * 1.9) * 0.09 + Math.abs(Math.sin(time * 5.2)) * 0.035,
      middle.y + reach.y * (Math.cos(time * 0.053) * 0.8 + Math.sin(time * 0.43 + 1) * 0.2),
    );
  }
}
