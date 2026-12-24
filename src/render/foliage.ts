import * as THREE from 'three';
import { order } from './baker';
import { quality } from './quality';
import { WORLD, finish, grainOf, plain, surface } from './surface';
import { recipes, type SurfaceName } from './surfaces';
import { CELLS, CLUMPS, SPRAYS } from './surfaces/foliage';
import { seededRandom } from './textures';

/**
 * Alles wat groeit is gemaakt van losse blaadjes uit drie platen (zie src/render/surfaces/foliage.ts). Een `Weave` naait
 * blaadjes, takjes en stelen aan elkaar tot één vorm, en die vorm krijgt `leafMaterial()`, `sprayMaterial()` of `clumpMaterial()`.
 */
export type LeafName = keyof typeof CELLS;
export type SprayName = keyof typeof SPRAYS;
export type ClumpName = keyof typeof CLUMPS;

const { lerp } = THREE.MathUtils;

/** Hoe ver iets op deze plek opzij waait. `loose` is hoeveel meter dit stukje zelf kan fladderen. */
export const BREEZE_GLSL = /* glsl */`
vec3 breeze( vec3 p, float loose, float now, vec2 wind ) {
  float strength = length( wind );
  vec2 way = wind / max( strength, 0.001 );
  // Vlagen trekken door de tuin.
  float gust = 0.55 + 0.45 * sin( now * 0.8 - dot( p.xz, way ) * 0.7 ) * sin( now * 0.37 + p.x * 0.21 );
  // Alleen wat hoog zit zwaait: de stam van een boom staat stil.
  float high = smoothstep( 2.1, 6.5, p.y );
  float swing = 0.5 + 0.7 * sin( now * 1.15 + dot( p.xz, vec2( 0.35, 0.27 ) ) ) + 0.3 * sin( now * 2.7 + p.x * 0.9 + p.y * 0.6 );
  vec3 move = vec3( way.x, - 0.12, way.y ) * swing * gust * high * high * 0.05 * strength;
  vec3 phase = vec3( dot( p, vec3( 7.0, 11.0, 5.0 ) ), dot( p, vec3( - 9.0, 6.0, 12.0 ) ), dot( p, vec3( 4.0, - 8.0, 10.0 ) ) );
  return move + loose * gust * strength * ( sin( now * vec3( 4.1, 5.3, 4.7 ) + phase ) * vec3( 1.0, 0.7, 1.0 ) + 0.5 * vec3( way.x, 0.0, way.y ) );
}`;

/** Zet het waaien in een vertexshader. Een vorm zonder het gegeven `leaf` krijgt van WebGL de waarde 1: die staat dan stil. */
const VERTEX_HEAD = /* glsl */`
attribute vec4 leaf;
uniform float worldTime;
uniform vec2 worldWind;
${BREEZE_GLSL}`;
const LOOSE = '( leaf.w < 0.5 ? leaf.w : 0.0 )';

/** Kleine plaatjes maken blad dunner. Zo houdt een boom in de verte evenveel blad. */
const SAMPLE = /* glsl */`
vec4 sampledDiffuseColor = texture2D( map, vMapUv );
vec2 texels = vMapUv * vec2( textureSize( map, 0 ) );
float shrunk = max( 0.0, 0.5 * log2( max( dot( dFdx( texels ), dFdx( texels ) ), dot( dFdy( texels ), dFdy( texels ) ) ) ) );
sampledDiffuseColor.a = min( 1.0, sampledDiffuseColor.a * ( 1.0 + shrunk * 0.16 ) );
diffuseColor *= sampledDiffuseColor;`;

/** Tekent de schaduw: met dezelfde gaten en dezelfde wind als het blad of de tak zelf. */
function depthOf(map: THREE.Texture | null): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ map, alphaTest: map ? 0.5 : 0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { worldTime: WORLD.time, worldWind: WORLD.wind });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${VERTEX_HEAD}`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelMatrix * mvPosition;
        mvPosition.xyz += breeze( mvPosition.xyz, ${LOOSE}, worldTime, worldWind );
        mvPosition = viewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    if (map) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', SAMPLE);
  };
  material.customProgramCacheKey = () => 'groen schaduw';
  return material;
}

function growing(name: 'bladeren' | 'twijgen' | 'trossen'): THREE.MeshStandardMaterial {
  const { color, detail } = order(name, recipes[name]);
  const material = new THREE.MeshStandardMaterial({
    map: color, normalMap: detail, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 1,
    // Met gladde randen telt een half bedekt beeldpunt ook half mee.
    alphaToCoverage: quality().post,
  });
  material.name = name;
  material.userData.packed = true;
  material.userData.depth = depthOf(color);
  return finish(material, {
    patches: 0.07,
    key: name === 'bladeren' ? 'blad' : 'blad op een velletje',
    extend: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${VERTEX_HEAD}\nvarying vec4 vOutward;`)
        .replace('#include <defaultnormal_vertex>', /* glsl */`#include <defaultnormal_vertex>
          vec3 outward = leaf.xyz;
          #ifdef USE_INSTANCING
            outward = mat3( instanceMatrix ) * outward / max( length( instanceMatrix[ 1 ].xyz ), 0.0001 );
          #endif
          vOutward = vec4( normalMatrix * outward, length( leaf.xyz ) );`)
        .replace('vPlace = ( modelMatrix * placeHere ).xyz;', /* glsl */`vPlace = ( modelMatrix * placeHere ).xyz;
          vPlace += breeze( vPlace, ${LOOSE}, worldTime, worldWind );
          mvPosition = viewMatrix * vec4( vPlace, 1.0 );
          gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', /* glsl */`#include <worldpos_vertex>
          #ifdef USE_SHADOWMAP
            worldPosition = vec4( vPlace, 1.0 );
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vOutward;')
        // Een velletje met een heel takje erop zie je niet op zijn kant: dan is het geen takje meer, maar een streep.
        .replace('#include <map_fragment>', name === 'bladeren' ? SAMPLE : /* glsl */`${SAMPLE}
          diffuseColor.a *= smoothstep( 0.05, 0.3, abs( dot( normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ), normalize( vViewPosition ) ) ) );`)
        .replace('#include <clearcoat_normal_fragment_begin>', /* glsl */`
          // Een kruin vangt licht als één zachte bol, met de blaadjes als rimpels daarop.
          vec3 leafNormal = normal;
          normal = normalize( mix( normal, normalize( vOutward.xyz + 0.00001 ), min( vOutward.w, 0.9 ) ) );
          // Donker gekleurd blad zit diep in de plant: daar komt weinig hemel.
          float open = min( 1.0, max( vColor.r, max( vColor.g, vColor.b ) ) );
          #include <clearcoat_normal_fragment_begin>`)
        .replace('#include <lights_fragment_begin>', /* glsl */`#include <lights_fragment_begin>
          #if NUM_DIR_LIGHTS > 0
            // De zon schijnt door dun blad heen, geler dan het blad zelf. Tegen de zon in zie je dat het best.
            vec3 fromSun = directionalLights[ 0 ].direction;
            float behind = saturate( - dot( leafNormal, fromSun ) );
            float into = pow( saturate( - dot( geometryViewDir, fromSun ) ), 3.0 );
            float greenish = saturate( ( diffuseColor.g - max( diffuseColor.r * 0.8, diffuseColor.b ) ) * 12.0 );
            vec3 pass = diffuseColor.rgb * mix( vec3( 0.8 ), vec3( 1.05, 1.15, 0.42 ), greenish );
            reflectedLight.directDiffuse += pass * directLight.color * behind * ( 1.0 + 1.6 * into ) * RECIPROCAL_PI;
            // Van blad op blad komt er ook licht waar de zon zelf niet komt.
            reflectedLight.indirectDiffuse += pass * directionalLights[ 0 ].color * open * open * 0.075 * RECIPROCAL_PI;
          #endif`)
        .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
          reflectedLight.indirectDiffuse *= 0.7 + 0.7 * open;
          // Een kruin glimt niet als geheel: dan zou hij blauw worden van de lucht.
          reflectedLight.indirectSpecular *= open * open * max( 0.15, 1.0 - 1.7 * vOutward.w );
          reflectedLight.directSpecular *= open * ${name === 'trossen' ? '0.35' : '1.0'};`);
    },
  });
}

let single: THREE.MeshStandardMaterial | null = null;
let whole: THREE.MeshStandardMaterial | null = null;
let bunch: THREE.MeshStandardMaterial | null = null;
/** Voor vormen van losse blaadjes en bloemen (`Weave.leaf`). */
export const leafMaterial = (): THREE.MeshStandardMaterial => (single ??= growing('bladeren'));
/** Voor vormen van hele takjes (`Weave.card`). */
export const sprayMaterial = (): THREE.MeshStandardMaterial => (whole ??= growing('twijgen'));
/** Voor vormen van takken vol blad (`Weave.clump`). */
export const clumpMaterial = (): THREE.MeshStandardMaterial => (bunch ??= growing('trossen'));

const barks = new Map<string, THREE.MeshStandardMaterial>();
/** Bast van een stam en takken, die bovenin meewaait met het blad. De uv is in meters: zie `limb`. */
export function barkMaterial(name: 'schors' | 'schorsGlad', tint: THREE.ColorRepresentation = '#ffffff'): THREE.MeshStandardMaterial {
  const key = `${name} ${new THREE.Color(tint).getHexString()}`;
  let material = barks.get(key);
  if (!material) {
    material = surface((name in recipes ? name : 'houtDonker') as SurfaceName, {
      tint, key: 'schors',
      extend: (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>${VERTEX_HEAD}`)
          .replace('vPlace = ( modelMatrix * placeHere ).xyz;', /* glsl */`vPlace = ( modelMatrix * placeHere ).xyz;
            vPlace += breeze( vPlace, 0.0, worldTime, worldWind );
            mvPosition = viewMatrix * vec4( vPlace, 1.0 );
            gl_Position = projectionMatrix * mvPosition;`);
      },
    });
    material.userData.depth = depthOf(null);
    barks.set(key, material);
  }
  return material;
}

/** Kale aarde onder een heg of in een bak. */
export const earthMaterial = (): THREE.MeshStandardMaterial => surface(('aarde' in recipes ? 'aarde' : 'grasgrond') as SurfaceName, { tint: '#9a8674' });

/** Het donker binnenin een struik of heg. */
export const coreMaterial = (): THREE.MeshStandardMaterial => plain('#1d2811', 1, 0, { patches: 0.4 });

/** Een blad dat schaduw geeft, heeft daar zijn eigen tekenaar voor nodig. */
export function withShadow<M extends THREE.Mesh>(mesh: M, casts = true): M {
  mesh.castShadow = casts;
  mesh.receiveShadow = true;
  const { depth } = (mesh.material as THREE.Material).userData as { depth?: THREE.Material };
  if (depth) mesh.customDepthMaterial = depth;
  return mesh;
}

const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);

export interface LeafShape {
  /** Waar het blad vastzit, welke kant het op groeit en waar de bovenkant heen kijkt. */
  at: THREE.Vector3;
  along: THREE.Vector3;
  up: THREE.Vector3;
  length: number;
  width: number;
  /** Zoveel stukken in de lengte. Meer buigt mooier. */
  rows?: number;
  /** Hoe ver de randen omhoog staan, als deel van de halve breedte. */
  fold?: number;
  /** Zoveel radialen buigt het blad over zijn lengte naar achteren. */
  droop?: number;
  /** Golvende rand, als deel van de halve breedte. */
  wave?: number;
  tint?: THREE.Color;
  /** Kleur aan de voet, als die anders is: vaak donkerder. */
  foot?: THREE.Color;
  /** Zoveel van het vak ligt achter het punt waar de steel vastzit, zoals bij een hartvormig blad. */
  heel?: number;
  /** Waar het licht vandaan lijkt te komen: naar buiten, met de lengte (0 tot 1) als sterkte. */
  outward?: THREE.Vector3;
  /** Zoveel meter fladdert de punt. */
  loose?: number;
}

/** Naait blaadjes en stelen aan elkaar tot één vorm. */
export class Weave {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly sway: number[] = [];
  private readonly index: number[] = [];

  get triangles(): number {
    return this.index.length / 3;
  }

  private point(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: THREE.Color, out: THREE.Vector3 | undefined, loose: number): void {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.color.push(c.r, c.g, c.b);
    this.sway.push(out?.x ?? 0, out?.y ?? 0, out?.z ?? 0, loose);
  }

  /** Eén blad uit de plaat `bladeren`. Zonder `fold` is het een plat velletje van twee driehoeken per stuk. */
  leaf(name: LeafName, shape: LeafShape): this {
    return this.sheet(CELLS[name], shape);
  }

  /** Eén takje uit de plaat `twijgen`. */
  card(name: SprayName, shape: LeafShape): this {
    return this.sheet(SPRAYS[name], shape);
  }

  /** Eén tak vol blad uit de plaat `trossen`. */
  clump(name: ClumpName, shape: LeafShape): this {
    return this.sheet(CLUMPS[name], shape);
  }

  private sheet([cx, cy, cw, ch]: readonly [number, number, number, number], shape: LeafShape): this {
    const { length, width, rows = 1, fold = 0, droop = 0, wave = 0, tint = WHITE, foot = tint, heel = 0, outward, loose = 0 } = shape;
    const along = shape.along.clone().normalize();
    const side = along.clone().cross(shape.up).normalize();
    const up = side.clone().cross(along);
    const columns = fold || wave ? [-1, 0, 1] : [-1, 1];
    const first = this.position.length / 3;
    const [p, n, spine, forward, top, tone] = [new THREE.Vector3(), new THREE.Vector3(), shape.at.clone(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    spine.addScaledVector(along, -heel * length);
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const bend = droop * Math.max(0, t - heel);
      forward.copy(along).multiplyScalar(Math.cos(bend)).addScaledVector(up, -Math.sin(bend));
      top.copy(up).multiplyScalar(Math.cos(bend)).addScaledVector(along, Math.sin(bend));
      if (row > 0) spine.addScaledVector(forward, length / rows);
      tone.copy(foot).lerp(tint, Math.min(1, t * 1.6));
      for (const x of columns) {
        const lift = Math.abs(x) * fold + (x === 0 ? 0 : wave * Math.sin(t * 9 + x * 2));
        p.copy(spine).addScaledVector(side, x * width * 0.5).addScaledVector(top, lift * width * 0.5);
        n.copy(top).addScaledVector(side, -x * fold * 0.8).normalize();
        this.point(p, n, (cx + cw * (x + 1) * 0.5) / 8, (cy + ch * t) / 8, tone, outward, loose * t * t);
      }
    }
    const wide = columns.length;
    for (let row = 0; row < rows; row++) {
      for (let c = 0; c < wide - 1; c++) {
        const a = first + row * wide + c;
        this.index.push(a, a + 1, a + wide, a + wide, a + 1, a + wide + 1);
      }
    }
    return this;
  }

  /**
   * Een ronde bloem of een rond blad dat midden in zijn vak staat, als schaaltje. `cup` is hoe ver de rand omhoog komt,
   * als deel van de straal; onder nul hangt hij.
   */
  disc(name: LeafName, { at, up, radius, cup = 0.3, spin = 0, sides = 7, tint = WHITE, heart = tint, outward, loose = 0 }: {
    at: THREE.Vector3; up: THREE.Vector3; radius: number; cup?: number; spin?: number; sides?: number;
    tint?: THREE.Color; heart?: THREE.Color; outward?: THREE.Vector3; loose?: number;
  }): this {
    const [cx, cy, cw, ch] = CELLS[name];
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, up.clone().normalize());
    const first = this.position.length / 3;
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    this.point(at, n.copy(UP).applyQuaternion(turn), (cx + cw / 2) / 8, (cy + ch / 2) / 8, heart, outward, loose);
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const [x, z] = [Math.sin(angle), Math.cos(angle)];
      p.set(Math.sin(angle + spin) * radius, cup * radius, Math.cos(angle + spin) * radius).applyQuaternion(turn).add(at);
      n.set(-Math.sin(angle + spin) * cup, 1, -Math.cos(angle + spin) * cup).normalize().applyQuaternion(turn);
      this.point(p, n, (cx + cw * (0.5 + x * 0.49)) / 8, (cy + ch * (0.5 + z * 0.49)) / 8, tint, outward, loose);
      if (i < sides) this.index.push(first, first + 1 + i, first + 2 + i);
    }
    return this;
  }

  /** Een steel langs punten, van dik naar dun. `name` is een effen vak uit de plaat `bladeren`. */
  stem(path: readonly THREE.Vector3[], thick: number, thin: number, tint = WHITE, name: LeafName = 'steel', sides = 5, loose = 0): this {
    const [cx, cy, cw, ch] = CELLS[name];
    const first = this.position.length / 3;
    const [along, right, back, n, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    path.forEach((at, i) => {
      along.copy(path[Math.min(path.length - 1, i + 1)]!).sub(path[Math.max(0, i - 1)]!).normalize();
      right.copy(Math.abs(along.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP).cross(along).normalize();
      back.copy(along).cross(right);
      const t = i / (path.length - 1);
      const radius = lerp(thick, thin, t);
      for (let s = 0; s <= sides; s++) {
        const angle = (s / sides) * Math.PI * 2;
        n.copy(right).multiplyScalar(Math.cos(angle)).addScaledVector(back, Math.sin(angle));
        p.copy(at).addScaledVector(n, radius);
        this.point(p, n, (cx + cw * (0.06 + 0.88 * (s / sides))) / 8, (cy + ch * (0.05 + 0.9 * t)) / 8, tint, undefined, loose * t * t);
      }
    });
    for (let i = 0; i < path.length - 1; i++) {
      for (let s = 0; s < sides; s++) {
        const a = first + i * (sides + 1) + s;
        this.index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
      }
    }
    return this;
  }

  /** Een buis die overal zijn eigen dikte heeft. `rings` is een rij van [hoogte, straal], van onder naar boven. */
  tube(name: LeafName, at: THREE.Vector3, turn: THREE.Quaternion, rings: readonly (readonly [number, number])[], sides: number, tint = WHITE, loose = 0): this {
    const [cx, cy, cw, ch] = CELLS[name];
    const first = this.position.length / 3;
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    rings.forEach(([y, radius], i) => {
      const [before, after] = [rings[Math.max(0, i - 1)]!, rings[Math.min(rings.length - 1, i + 1)]!];
      const v = 0.03 + 0.94 * (i / (rings.length - 1));
      for (let s = 0; s <= sides; s++) {
        const angle = (s / sides) * Math.PI * 2;
        p.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius).applyQuaternion(turn).add(at);
        n.set(Math.sin(angle) * (after[0] - before[0]), before[1] - after[1], Math.cos(angle) * (after[0] - before[0])).normalize().applyQuaternion(turn);
        this.point(p, n, (cx + cw * (0.03 + 0.94 * (s / sides))) / 8, (cy + ch * v) / 8, tint, undefined, loose * v);
        if (i < rings.length - 1 && s < sides) {
          const a = first + i * (sides + 1) + s;
          this.index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
        }
      }
    });
    return this;
  }

  /** Naait een andere vorm erbij, op zijn eigen plek. */
  add(source: THREE.BufferGeometry, place: THREE.Matrix4, tint = WHITE): this {
    const { position, normal, uv, color, leaf } = source.attributes as Record<string, THREE.BufferAttribute>;
    const first = this.position.length / 3;
    const turn = new THREE.Matrix3().setFromMatrix4(place);
    const size = Math.hypot(place.elements[4]!, place.elements[5]!, place.elements[6]!);
    const [p, n, o, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    for (let i = 0; i < position!.count; i++) {
      p.fromBufferAttribute(position!, i).applyMatrix4(place);
      n.fromBufferAttribute(normal!, i).applyMatrix3(turn).normalize();
      o.fromBufferAttribute(leaf!, i).applyMatrix3(turn).divideScalar(size);
      c.fromBufferAttribute(color!, i).multiply(tint);
      this.point(p, n, uv!.getX(i), uv!.getY(i), c, o, leaf!.getW(i) * size);
    }
    for (let i = 0; i < source.index!.count; i++) this.index.push(first + source.index!.getX(i));
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setAttribute('leaf', new THREE.Float32BufferAttribute(this.sway, 4));
    geometry.setIndex(this.index);
    return geometry;
  }
}

/** Een stuk stam of tak langs punten, met een uv in meters. `radius` mag per hoek verschillen, voor wortels en knoesten. */
export function limb(path: readonly THREE.Vector3[], radius: (index: number, angle: number) => number, sides: number, material: THREE.Material): THREE.BufferGeometry {
  const isAlong = grainOf(material) !== 'flat';
  const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
  const [along, right, back, p] = [new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(), new THREE.Vector3()];
  let far = 0;
  path.forEach((at, i) => {
    along.copy(path[Math.min(path.length - 1, i + 1)]!).sub(path[Math.max(0, i - 1)]!).normalize();
    // Draait de ring zo min mogelijk ten opzichte van de vorige.
    right.addScaledVector(along, -right.dot(along)).normalize();
    back.copy(along).cross(right);
    if (i) far += at.distanceTo(path[i - 1]!);
    const girth = radius(0, 0) * Math.PI * 2;
    for (let s = 0; s <= sides; s++) {
      const angle = ((s % sides) / sides) * Math.PI * 2;
      p.copy(at).addScaledVector(right, Math.cos(angle) * radius(i, angle)).addScaledVector(back, Math.sin(angle) * radius(i, angle));
      position.push(p.x, p.y, p.z);
      const around = (s / sides) * girth;
      uv.push(...(isAlong ? [far, around] : [around, far]));
    }
  });
  for (let i = 0; i < path.length - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * (sides + 1) + s;
      index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // De naad waar de bast rond is.
  const normal = geometry.attributes.normal!;
  for (let i = 0; i < path.length; i++) {
    const [a, b] = [i * (sides + 1), i * (sides + 1) + sides];
    p.fromBufferAttribute(normal, a).add(along.fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, p.x, p.y, p.z);
    normal.setXYZ(b, p.x, p.y, p.z);
  }
  return geometry;
}

export interface SprigShape {
  leaf: LeafName;
  /** Aantal bladeren, en hoe lang het twijgje is. */
  leaves: number;
  twig: number;
  leafLength: number;
  leafWidth: number;
  /** Hoe ver de onderste bladeren van het twijgje af staan, in radialen. */
  open?: number;
  /** Bladeren paarsgewijs tegenover elkaar in plaats van om en om. */
  paired?: boolean;
  /** 0: elk blad vangt licht zoals het staat, 1: het hele twijgje samen als één bol. */
  soft?: number;
  heel?: number;
  rows?: number;
  droop?: number;
  stem?: LeafName;
  seed?: number;
}

const sprigs = new Map<string, THREE.BufferGeometry>();

/** Een twijgje met echte blaadjes dat naar +y groeit. Heggen, struiken en kruinen bestaan uit veel van deze. */
export function sprig(shape: SprigShape): THREE.BufferGeometry {
  const key = JSON.stringify(shape);
  const known = sprigs.get(key);
  if (known) return known;
  const { leaf, leaves, twig, leafLength, leafWidth, open = 1.15, paired = false, soft = 0.45, heel = 0, droop = 0.5, stem = 'twijg', seed = 1 } = shape;
  const isRich = quality().detail > 0.5;
  const rows = isRich ? shape.rows ?? 1 : 1;
  const random = seededRandom(seed * 7919 + 13);
  const between = (from: number, to: number) => lerp(from, to, random());
  const weave = new Weave();
  const bend = [between(-0.12, 0.12), between(-0.12, 0.12)] as const;
  const at = (t: number) => new THREE.Vector3(bend[0] * t * t * twig, t * twig, bend[1] * t * t * twig);
  if (twig > 0) weave.stem(isRich ? [at(0), at(0.5), at(1)] : [at(0), at(1)], leafLength * 0.035, leafLength * 0.016, new THREE.Color(0.8, 0.75, 0.7), stem, isRich ? 3 : 2);
  const [out, along, up, outward, tint] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  let angle = random() * 6.28;
  for (let i = 0; i < leaves; i++) {
    const isLast = i === leaves - 1;
    angle += paired ? (i % 2 ? Math.PI : Math.PI / 2) : 2.4;
    const heading = angle + between(-0.35, 0.35);
    const t = isLast ? 1 : 0.18 + 0.78 * ((paired ? Math.floor(i / 2) * 2 : i) / Math.max(1, leaves - 1));
    const lean = isLast ? between(0, 0.35) : lerp(open, open * 0.55, t) + between(-0.3, 0.3);
    out.set(Math.sin(heading), 0, Math.cos(heading));
    along.copy(out).multiplyScalar(Math.sin(lean)).addScaledVector(UP, Math.cos(lean));
    up.copy(UP).multiplyScalar(Math.sin(lean)).addScaledVector(out, -Math.cos(lean));
    // Een blad staat zelden precies recht op zijn steel.
    up.applyAxisAngle(along, between(-0.5, 0.5));
    outward.copy(UP).multiplyScalar(0.7).addScaledVector(out, 0.5).normalize().multiplyScalar(soft);
    const size = between(0.72, 1.12) * (isLast ? 0.85 : 1);
    const shade = between(0.84, 1.08);
    tint.setRGB(shade * between(0.94, 1.1), shade, shade * between(0.8, 1.05));
    weave.leaf(leaf, {
      at: at(t).addScaledVector(along, leafLength * 0.1), along, up, heel, rows, tint, outward,
      length: leafLength * size, width: leafWidth * size * between(0.88, 1.1),
      foot: tint.clone().multiplyScalar(0.72),
      // Een heel klein blaadje is gewoon plat: dat scheelt de helft van de driehoeken.
      fold: isRich && leafLength > 0.05 ? between(0.12, 0.42) : 0,
      droop: between(droop * 0.4, droop * 1.6), loose: leafLength * 0.09,
    });
  }
  const built = weave.build();
  sprigs.set(key, built);
  return built;
}

/**
 * Waar een twijgje of plant staat. `grow` is de kant op die hij groeit; zonder is dat recht omhoog. Met `face` ligt vast
 * waar de bovenkant van een plat takje heen kijkt, anders is het willekeurig of met `spin` gedraaid.
 */
export interface Spot { at: THREE.Vector3; grow?: THREE.Vector3; face?: THREE.Vector3; spin?: number; size?: number; tint?: THREE.Color }

const [basis, across, facing, spin] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
/** De stand van een vorm die naar +y groeit en met zijn bovenkant naar +z kijkt. */
export function standing({ grow = UP, face, spin: turn = 0 }: Spot, result = new THREE.Quaternion()): THREE.Quaternion {
  if (!face) return result.setFromUnitVectors(UP, grow).multiply(spin.setFromAxisAngle(UP, turn));
  across.copy(grow).cross(face).normalize();
  return result.setFromRotationMatrix(basis.makeBasis(across, grow, facing.copy(across).cross(grow)));
}

/** Tekent één vorm op veel plekken in één keer. */
export function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, spots: readonly Spot[], casts = true): THREE.InstancedMesh {
  const mesh = withShadow(new THREE.InstancedMesh(geometry, material, spots.length), casts);
  const [place, turn, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
  spots.forEach((spot, i) => {
    mesh.setMatrixAt(i, place.compose(spot.at, standing(spot, turn), size.setScalar(spot.size ?? 1)));
    mesh.setColorAt(i, spot.tint ?? WHITE);
  });
  return mesh;
}
