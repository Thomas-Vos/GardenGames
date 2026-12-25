import * as THREE from 'three';
import { order, type Recipe } from './baker';
import { SUN_MAP, SUN_MAP_GLSL } from './shadows';
import { WORLD, WORLD_GLSL, worldUniforms } from './surface';

/** Een wolkje stof: rafelig aan de rand, met bobbels die aan één kant licht vangen. */
const CLOUD: Recipe = {
  metres: [1, 1],
  relief: 0.3,
  scale: 0.25,
  cavity: 0.3,
  glsl: /* glsl */`
    void paint(vec2 uv, inout Paint p) {
      vec2 d = uv * 2.0 - 1.0;
      vec2 bend = vec2(fbm(uv * 4.0, 4.0, 3), fbm(uv * 4.0 + 9.0, 4.0, 3)) - 0.5;
      float r = length(d + bend * 0.55);
      float lumps = 1.0 - cells(uv * 5.0 + bend * 1.5, vec2(5.0), 0.9).x;
      float fine = fbm(uv * 9.0 + bend * 2.0, 9.0, 4);
      float body = clamp(1.15 - r * 1.35 + (lumps - 0.5) * 0.5 + (fine - 0.5) * 0.7, 0.0, 1.0);
      p.alpha = body * body * (3.0 - 2.0 * body) * smoothstep(1.0, 0.72, length(d));
      p.height = clamp(sqrt(max(0.0, 1.0 - r * r)) * 0.55 + lumps * 0.25 + fine * 0.2, 0.0, 1.0);
      p.color = vec3(0.9 + 0.1 * fine);
    }`,
};

/** Eén stofje of wolkje. Maat 0 is niet te zien. */
export interface Speck {
  x: number;
  y: number;
  z: number;
  size: number;
  /** Dekking van 0 tot 1. */
  cover: number;
  turn: number;
  /** Hoogte van de grond hieronder. Daar vloeit een wolkje uit in plaats van een rechte rand te krijgen. */
  ground: number;
  color: THREE.Color;
}

let material: THREE.ShaderMaterial | null = null;
function smokeMaterial(): THREE.ShaderMaterial {
  const { color, detail } = order('stofwolk', CLOUD);
  return (material ??= new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...worldUniforms(), ...SUN_MAP, sunColor: WORLD.sunColor, colorMap: { value: color }, detailMap: { value: detail } },
    vertexShader: /* glsl */`
      attribute vec4 spot;
      attribute vec3 looks;
      attribute vec3 tint;
      varying vec2 at;
      varying vec2 vSide;
      varying vec3 vShow;
      varying vec3 vAt;
      varying vec3 vTint;
      varying vec3 vRoom;
      ${WORLD_GLSL}
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        at = position.xy + 0.5;
        float s = sin( looks.y ), c = cos( looks.y );
        vec2 corner = mat2( c, s, - s, c ) * position.xy;
        vSide = corner * 2.0;
        vec3 place = ( modelMatrix * vec4( spot.xyz, 1.0 ) ).xyz;
        vec4 mvPosition = viewMatrix * vec4( place, 1.0 );
        mvPosition.xy += corner * spot.w;
        gl_Position = projectionMatrix * mvPosition;
        vec3 here = place + ( vec4( corner * spot.w, 0.0, 0.0 ) * viewMatrix ).xyz;
        vAt = mix( place, here, 0.7 );
        vShow = vec3( looks.x, here.y - looks.z, skyShare( place, vec3( 0.0, 1.0, 0.0 ), vRoom ) );
        // Vlak voor de camera zou het hele beeld grijs worden.
        vShow.x *= smoothstep( 0.2, 0.7, - mvPosition.z );
        vTint = tint;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunColor;
      uniform sampler2D colorMap;
      uniform sampler2D detailMap;
      uniform vec3 worldSun;
      varying vec2 at;
      varying vec2 vSide;
      varying vec3 vShow;
      varying vec3 vAt;
      varying vec3 vTint;
      varying vec3 vRoom;
      ${SUN_MAP_GLSL}
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 paint = texture2D( colorMap, at );
        float cover = paint.a * vShow.x * smoothstep( - 0.01, 0.07, vShow.y );
        if ( cover < 0.004 ) discard;
        vec2 bend = texture2D( detailMap, at ).xy * 2.0 - 1.0;
        vec3 normal = normalize( vec3( vSide * 0.9 + bend * 0.8, 0.75 ) );
        vec3 toSun = ( viewMatrix * vec4( worldSun, 0.0 ) ).xyz;
        // Stof laat licht door, dus ook de kant in de schaduw is nog licht.
        float lit = 0.42 + 0.58 * dot( normal, toSun ) + 0.35 * pow( max( 0.0, - toSun.z ), 3.0 ) * ( 1.0 - paint.a );
        vec3 light = sunColor * max( lit, 0.06 ) * inSun( vAt ) * RECIPROCAL_PI * vShow.z;
        light += vec3( 0.34, 0.41, 0.5 ) * ( 0.75 + 0.25 * normal.y ) * vShow.z + vRoom;
        gl_FragColor = vec4( paint.rgb * vTint * light, cover );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
}

/** Een vaste voorraad stofjes, in één keer getekend. */
export class Smoke {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly spot: THREE.InstancedBufferAttribute;
  private readonly looks: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;

  constructor(count: number) {
    const geometry = new THREE.InstancedBufferGeometry();
    const { attributes, index } = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('position', attributes.position!);
    geometry.setIndex(index);
    const attribute = (name: string, size: number) => {
      const made = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, made);
      return made;
    };
    [this.spot, this.looks, this.tint] = [attribute('spot', 4), attribute('looks', 3), attribute('tint', 3)];
    geometry.instanceCount = count;
    this.mesh = new THREE.Mesh(geometry, smokeMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 960;
  }

  set(index: number, { x, y, z, size, cover, turn, ground, color }: Speck): void {
    this.spot.setXYZW(index, x, y, z, size);
    this.looks.setXYZ(index, cover, turn, ground);
    this.tint.setXYZ(index, color.r, color.g, color.b);
  }

  /** Na alle `set`s van dit beeld. */
  send(): void {
    this.spot.needsUpdate = this.looks.needsUpdate = this.tint.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
