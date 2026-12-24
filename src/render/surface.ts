import * as THREE from 'three';
import { order, type Recipe } from './baker';
import type { Grain } from './metric';
import { recipes, type SurfaceName } from './surfaces';

/** Een kamer waar geen hemellicht komt. Binnen dit blok gelden een eigen kleur licht en een lamp. */
export interface Room {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  /** Licht van alle kanten, bijvoorbeeld door de ramen weerkaatst. */
  ambient: THREE.ColorRepresentation;
  strength: number;
  lamp?: { at: readonly [number, number, number]; color: THREE.ColorRepresentation; strength: number };
}

const MOST_ROOMS = 8;
/** Zoveel dieren tegelijk duwen het gras opzij. */
export const MOST_FEET = 24;

const vectors = (count: number) => Array.from({ length: count }, () => new THREE.Vector3(0, -99, 0));

/** Waarden die voor alle materialen hetzelfde zijn. Elke shader verwijst naar deze objecten zelf, dus één keer aanpassen is genoeg. */
export const WORLD = {
  time: { value: 0 },
  /** Richting en kracht van de wind, in meters per seconde. */
  wind: { value: new THREE.Vector2(0.8, 0.35) },
  /** Vanaf de grond naar de zon toe, lengte 1. */
  sunDirection: { value: new THREE.Vector3(0, 1, 0) },
  sunColor: { value: new THREE.Color() },
  /** Waar dieren staan: x, y, z en hoe breed ze zijn. Breedte 0 telt niet mee. */
  feet: { value: Array.from({ length: MOST_FEET }, () => new THREE.Vector4(0, -99, 0, 0)) },
  roomCount: { value: 0 },
  roomMin: { value: vectors(MOST_ROOMS) },
  roomMax: { value: vectors(MOST_ROOMS) },
  roomAmbient: { value: vectors(MOST_ROOMS) },
  roomLampAt: { value: vectors(MOST_ROOMS) },
  roomLamp: { value: vectors(MOST_ROOMS) },
};

/** Zet de kamers van deze map klaar. */
export function setRooms(rooms: readonly Room[]): void {
  WORLD.roomCount.value = Math.min(MOST_ROOMS, rooms.length);
  const color = new THREE.Color();
  rooms.slice(0, MOST_ROOMS).forEach(({ min, max, ambient, strength, lamp }, i) => {
    WORLD.roomMin.value[i]!.set(...min);
    WORLD.roomMax.value[i]!.set(...max);
    color.set(ambient).multiplyScalar(strength);
    WORLD.roomAmbient.value[i]!.set(color.r, color.g, color.b);
    WORLD.roomLampAt.value[i]!.set(...(lamp?.at ?? [0, -99, 0]));
    color.set(lamp?.color ?? '#000000').multiplyScalar(lamp?.strength ?? 0);
    WORLD.roomLamp.value[i]!.set(color.r, color.g, color.b);
  });
}

/** Ruis en kamerlicht, voor wie zelf een shader schrijft. `vPlace` is de plek in de wereld. */
export const WORLD_GLSL = /* glsl */`
uniform float worldTime;
uniform vec2 worldWind;
uniform vec3 worldSun;
uniform int roomCount;
uniform vec3 roomMin[${MOST_ROOMS}];
uniform vec3 roomMax[${MOST_ROOMS}];
uniform vec3 roomAmbient[${MOST_ROOMS}];
uniform vec3 roomLampAt[${MOST_ROOMS}];
uniform vec3 roomLamp[${MOST_ROOMS}];
float placeHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float placeNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(placeHash(i), placeHash(i + vec3(1, 0, 0)), f.x), mix(placeHash(i + vec3(0, 1, 0)), placeHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(placeHash(i + vec3(0, 0, 1)), placeHash(i + vec3(1, 0, 1)), f.x), mix(placeHash(i + vec3(0, 1, 1)), placeHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** Hoeveel hemellicht hier komt (1 is buiten) en welk licht er in de kamer zelf is. */
float skyShare(vec3 place, vec3 normal, out vec3 inside) {
  inside = vec3(0.0);
  float outdoors = 1.0;
  for (int i = 0; i < roomCount; i++) {
    vec3 within = smoothstep(vec3(-0.12), vec3(0.05), min(place - roomMin[i], roomMax[i] - place));
    float share = within.x * within.y * within.z;
    if (share <= 0.0) continue;
    vec3 toLamp = roomLampAt[i] - place;
    float d2 = dot(toLamp, toLamp);
    float facing = dot(normal, toLamp) / sqrt(d2 + 0.0001);
    // Een grote, zachte lamp: ook wat er schuin van af staat krijgt nog licht.
    vec3 light = roomAmbient[i] * (0.82 + 0.18 * normal.y) + roomLamp[i] * max(0.0, facing * 0.7 + 0.3) / (1.0 + d2);
    inside += light * share;
    outdoors *= 1.0 - share;
  }
  return outdoors;
}`;

/** De uniforms bij `WORLD_GLSL`. */
export const worldUniforms = () => ({
  worldTime: WORLD.time, worldWind: WORLD.wind, worldSun: WORLD.sunDirection,
  roomCount: WORLD.roomCount, roomMin: WORLD.roomMin, roomMax: WORLD.roomMax, roomAmbient: WORLD.roomAmbient,
  roomLampAt: WORLD.roomLampAt, roomLamp: WORLD.roomLamp,
});

export interface Finish {
  /** Grote lichte en donkere vlekken over het hele ding, zodat je de herhaling van een plaatje niet ziet. Standaard 0.12. */
  patches?: number;
  /** Vuil en aanslag vlak boven de grond, van 0 tot 1. Standaard 0. */
  grime?: number;
  /** Licht dat door dun materiaal heen schijnt, zoals blad of doek. Zwart is niets. */
  through?: THREE.ColorRepresentation;
  /** Eigen stukjes shader. Krijgt de shader nadat het gewone werk erin zit. */
  extend?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  /** Verplicht bij `extend`: een naam, zodat materialen met dezelfde shader hem delen. */
  key?: string;
}

/**
 * Laat een materiaal meedoen met de wereld: ingepakte plaatjes, vlekken, vuil bij de grond en licht in kamers.
 * Elk vast materiaal in het spel gaat hier doorheen.
 */
export function finish<M extends THREE.MeshStandardMaterial>(material: M, { patches = 0.12, grime = 0, through, extend, key = '' }: Finish = {}): M {
  const { isPacked = false, isPainted = false, fuzz = 0 } = material.userData as { isPacked?: boolean; isPainted?: boolean; fuzz?: number };
  const shine = through === undefined ? null : new THREE.Color(through);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, worldUniforms(), { patches: { value: patches }, grime: { value: grime }, through: { value: shine ?? new THREE.Color(0) }, fuzz: { value: fuzz } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 placeHere = vec4( transformed, 1.0 );
        #ifdef USE_BATCHING
          placeHere = batchingMatrix * placeHere;
        #endif
        #ifdef USE_INSTANCING
          placeHere = instanceMatrix * placeHere;
        #endif
        vPlace = ( modelMatrix * placeHere ).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace;
        uniform float patches;
        uniform float grime;
        uniform vec3 through;
        uniform float fuzz;
        ${WORLD_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float patchy = placeNoise( vPlace * 0.9 ) * 0.6 + placeNoise( vPlace * 3.7 + 9.0 ) * 0.4;
        diffuseColor.rgb *= 1.0 + ( patchy - 0.5 ) * 2.0 * patches;
        #ifdef HAS_GRIME
          float low = 1.0 - smoothstep( 0.0, 0.18 + 0.34 * placeNoise( vPlace * vec3( 5.0, 1.0, 5.0 ) ), vPlace.y );
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.42, 0.44, 0.33 ), low * grime );
        #endif`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        #if defined( SHINES_THROUGH ) && NUM_DIR_LIGHTS > 0
          // De zon van achteren door een blad heen.
          float behind = pow( saturate( dot( geometryViewDir, - directionalLights[ 0 ].direction ) ), 3.0 ) * 0.7 + 0.3;
          reflectedLight.directDiffuse += through * directLight.color * saturate( - dot( geometryNormal, directionalLights[ 0 ].direction ) ) * behind * RECIPROCAL_PI;
        #endif`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec3 roomLight;
        float outdoors = skyShare( vPlace, inverseTransformDirection( geometryNormal, viewMatrix ), roomLight );
        irradiance = irradiance * outdoors + roomLight * PI;
        #ifdef IS_FUZZY
          // Haartjes op de rand vangen licht van opzij.
          float rim = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
          irradiance *= 1.0 + fuzz * 1.6 * rim * rim * rim;
        #endif
        #ifdef USE_ENVMAP
          radiance = radiance * mix( 0.25, 1.0, outdoors ) * ( outdoors + ( 1.0 - outdoors ) * min( 1.0, dot( roomLight, vec3( 0.33 ) ) * 3.0 ) );
        #endif`);
    if (isPainted) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `vec4 painted = texture2D( map, vMapUv );
          diffuseColor.rgb = painted.rgb * mix( vec3( 1.0 ), diffuseColor.rgb, painted.a );`);
    }
    if (isPacked) {
      // Rood en groen de normaal, blauw de ruwheid, alfa het licht in de kieren. Zie `Baked`.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `vec4 packed = texture2D( normalMap, vNormalMapUv );
          float roughnessFactor = clamp( roughness * packed.b, 0.03, 1.0 );`)
        .replace('#include <normal_fragment_maps>', `vec2 bend = packed.xy * 2.0 - 1.0;
          normal = normalize( tbn * vec3( bend * normalScale, sqrt( saturate( 1.0 - dot( bend, bend ) ) ) ) );`)
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( packed.a, material.diffuseContribution );
          reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), packed.a, material.roughness );
          reflectedLight.directDiffuse *= mix( 1.0, packed.a, 0.45 );`);
    }
    extend?.(shader);
  };
  material.defines = { ...material.defines, ...(grime > 0 && { HAS_GRIME: '' }), ...(shine && { SHINES_THROUGH: '' }), ...(fuzz > 0 && { IS_FUZZY: '' }) };
  material.customProgramCacheKey = () => `wereld ${isPacked} ${isPainted} ${key}`;
  return material;
}

export interface SurfaceOptions extends Finish {
  /** Kleurt het plaatje. Wit laat het zoals het is. */
  tint?: THREE.ColorRepresentation;
  /** Vermenigvuldigt de ruwheid van het plaatje: onder 1 glimt meer. */
  rough?: number;
  /** Standaard zoals het recept zegt. */
  metal?: number;
  /** Hoe sterk het reliëf is. Standaard 1. */
  relief?: number;
  /** Kleur per hoekpunt gebruiken. */
  vertexColors?: boolean;
  side?: THREE.Side;
}

/** Hoe de nerf van dit materiaal loopt, voor de functies in src/render/metric.ts. */
export const grainOf = (material: THREE.Material): Grain => (material.userData.grain as Grain | undefined) ?? 'flat';

const shared = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Een echt oppervlak, zoals `surface('baksteen')`. De vorm heeft een uv in meters nodig: zie src/render/metric.ts.
 * Twee keer hetzelfde vragen geeft hetzelfde materiaal, dan kan het samen getekend worden.
 */
export function surface(name: SurfaceName, options: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  const recipe: Recipe = recipes[name];
  const { tint = '#ffffff', rough = 1, metal = recipe.metal ?? 0, relief = 1, vertexColors = false, side = THREE.FrontSide, ...rest } = options;
  const key = options.extend ? null : JSON.stringify([name, new THREE.Color(tint).getHexString(), rough, metal, relief, vertexColors, side, rest]);
  const known = key && shared.get(key);
  if (known) return known;
  const { color, detail } = order(name, recipe);
  const material = new THREE.MeshStandardMaterial({
    map: color, normalMap: detail, normalScale: new THREE.Vector2(relief, relief), color: tint, roughness: rough, metalness: metal, vertexColors, side,
  });
  material.name = name;
  Object.assign(material.userData, { isPacked: true, isPainted: recipe.painted ?? false, fuzz: recipe.fuzz ?? 0, grain: recipe.grain });
  finish(material, rest);
  if (key) shared.set(key, material);
  return material;
}

/** Een effen materiaal zonder plaatje, voor iets kleins of glads zoals geverfd metaal. */
export function plain(color: THREE.ColorRepresentation, rough = 0.7, metal = 0, options: Finish & { side?: THREE.Side; vertexColors?: boolean } = {}): THREE.MeshStandardMaterial {
  const { side = THREE.FrontSide, vertexColors = false, ...rest } = options;
  const key = options.extend ? null : JSON.stringify(['effen', new THREE.Color(color).getHexString(), rough, metal, side, vertexColors, rest]);
  const known = key && shared.get(key);
  if (known) return known;
  const material = finish(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side, vertexColors }), rest);
  if (key) shared.set(key, material);
  return material;
}
