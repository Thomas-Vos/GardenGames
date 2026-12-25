import * as THREE from 'three';
import { order, type Recipe } from './baker';
import type { Grain } from './metric';
import { ROOMS_GLSL, roomUniforms } from './rooms';
import { recipes, type SurfaceName } from './surfaces';

/** Zoveel dieren tegelijk duwen het gras opzij. */
export const MOST_FEET = 24;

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
};

/** Een blokje van 32 bij 32 bij 32 willekeurige getallen dat zich herhaalt. Opzoeken is veel sneller dan uitrekenen. */
const DAPPLES = 32;
function dapples(): THREE.Data3DTexture {
  let seed = 7;
  const data = Uint8Array.from({ length: DAPPLES ** 3 }, () => (seed = (seed * 48271) % 2147483647) >>> 8);
  const texture = new THREE.Data3DTexture(data, DAPPLES, DAPPLES, DAPPLES);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
const DAPPLE_MAP = { value: dapples() };
/** Zoals `placeNoise`, maar opgezocht: voor vlekken over grote stukken beeld. Herhaalt zich na 32 vakjes. */
const DAPPLE_GLSL = /* glsl */`
uniform mediump sampler3D dappleMap;
float dapple( vec3 x ) { vec3 i = floor( x ), f = x - i; return texture( dappleMap, ( i + f * f * ( 3.0 - 2.0 * f ) + 0.5 ) / ${DAPPLES}.0 ).r; }`;

const NOISE_GLSL = /* glsl */`
float placeHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
/** Ruis van 0 tot 1. Rekent de acht hoekpunten van een vakje met vier tegelijk uit: dat scheelt veel bij het vertalen. */
float placeNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  vec3 low = fract(i * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0, high = fract((i + 1.0) * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0;
  vec4 a = vec4(low.x, high.x, low.x, high.x), b = vec4(low.yy, high.yy), ab = a * b, sum = a + b;
  vec4 at = mix(fract(ab * low.z * (sum + low.z)), fract(ab * high.z * (sum + high.z)), f.z);
  at.xy = mix(at.xy, at.zw, f.y);
  return mix(at.x, at.y, f.x);
}`;

/** Ruis en kamerlicht, voor wie zelf een shader schrijft. `vPlace` is de plek in de wereld. */
export const WORLD_GLSL = /* glsl */`
uniform float worldTime;
uniform vec2 worldWind;
uniform vec3 worldSun;
${NOISE_GLSL}
${ROOMS_GLSL}`;

/** De uniforms bij `WORLD_GLSL`. */
export const worldUniforms = () => ({ worldTime: WORLD.time, worldWind: WORLD.wind, worldSun: WORLD.sunDirection, ...roomUniforms() });

export interface Finish {
  /** Grote lichte en donkere vlekken over het hele ding, zodat je de herhaling van een plaatje niet ziet. Standaard 0.12. */
  patches?: number;
  /** Vuil en aanslag vlak boven de grond, van 0 tot 1. Standaard 0. */
  grime?: number;
  /** Licht dat door dun materiaal heen schijnt, zoals blad of doek. Zwart is niets. */
  through?: THREE.ColorRepresentation;
  /**
   * Gras, blad en ander klein spul waar er duizenden van in beeld staan. Vlekken komen dan per hoekpunt en schaduw met
   * weinig metingen: op iets zo smal zie je het verschil niet, en het scheelt de videokaart enorm veel werk.
   */
  thin?: boolean;
  /** Staat nooit in een kamer. Dan hoeft de shader niets van kamers te weten. */
  outdoors?: boolean;
  /** Een dier: komt de camera er bijna tegenaan, dan lost het op. Zie `FADES`. */
  alive?: keyof typeof FADES;
  /** De eigen shader gebruikt het zonlicht ook op vlakken die van de zon af staan. */
  behind?: boolean;
  /** Eigen stukjes shader. Krijgt de shader nadat het gewone werk erin zit. */
  extend?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  /** Verplicht bij `extend`: een naam, zodat materialen met dezelfde shader hem delen. */
  key?: string;
  /** Kleur, glans, metaal, vlekken en vuil komen per hoekpunt uit `color` en `gloss`. Zie `together`. */
  pooled?: boolean;
}

const PATCHES = 0.12;

/**
 * Een dier dat bijna tegen de camera aan zit, zie je van binnen. Klem in een hoek kijk je dan liever de tuin in. Tot de
 * eerste afstand is het helemaal weg, vanaf de tweede staat het er helemaal, en daartussen vallen er steeds meer
 * beeldpunten uit. Zijn schaduw houdt het. De derde is hoe hoog het midden zit boven waar het onderdeel vastzit. Ogen en
 * tong gaan iets eerder, anders zweven die nog even in de lucht.
 */
const FADES = { lijf: ['0.44', '0.64', '0.2'], kop: ['0.54', '0.74', '0.0'] } as const;

/**
 * Laat een materiaal meedoen met de wereld: ingepakte plaatjes, vlekken, vuil bij de grond en licht in kamers.
 * Elk vast materiaal in het spel gaat hier doorheen.
 */
export function finish<M extends THREE.MeshStandardMaterial>(material: M, { patches = PATCHES, grime = 0, through, thin = false, behind = false, outdoors = false, alive, extend, key = '', pooled = false }: Finish = {}): M {
  const { isPacked = false, isPainted = false, fuzz = 0 } = material.userData as { isPacked?: boolean; isPainted?: boolean; fuzz?: number };
  const shine = through === undefined ? null : new THREE.Color(through);
  const own = pooled ? { rough: 'vGloss.x', metal: 'vGloss.y', patches: 'vGloss.z', grime: 'vGloss.w' } : { rough: 'roughness', metal: 'metalness', patches: 'patches', grime: 'grime' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, worldUniforms(), { dappleMap: DAPPLE_MAP, patches: { value: patches }, grime: { value: grime }, through: { value: shine ?? new THREE.Color(0) }, fuzz: { value: fuzz } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;${thin ? `\nvarying float vPatchy;\n${NOISE_GLSL}` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 placeHere = vec4( transformed, 1.0 );
        #ifdef USE_BATCHING
          placeHere = batchingMatrix * placeHere;
        #endif
        #ifdef USE_INSTANCING
          placeHere = instanceMatrix * placeHere;
        #endif
        vPlace = ( modelMatrix * placeHere ).xyz;${thin ? '\nvPatchy = 0.2 + 0.6 * placeNoise( vPlace * 1.3 );' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPlace;
        ${thin ? 'varying float vPatchy;' : ''}
        uniform float patches;
        uniform float grime;
        uniform vec3 through;
        uniform float fuzz;
        ${WORLD_GLSL}
        ${DAPPLE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float patchy = ${thin ? 'vPatchy' : 'dapple( vPlace * 0.9 ) * 0.6 + dapple( vPlace * 3.7 + 9.0 ) * 0.4'};
        diffuseColor.rgb *= 1.0 + ( patchy - 0.5 ) * 2.0 * ${own.patches};
        if ( ${own.grime} > 0.0 ) {
          float low = 1.0 - smoothstep( 0.0, 0.18 + 0.34 * dapple( vPlace * vec3( 5.0, 1.0, 5.0 ) ), vPlace.y );
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.42, 0.44, 0.33 ), low * ${own.grime} );
        }`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        #if defined( SHINES_THROUGH ) && NUM_DIR_LIGHTS > 0
          // De zon van achteren door een blad heen.
          float behind = pow( saturate( dot( geometryViewDir, - directionalLights[ 0 ].direction ) ), 3.0 ) * 0.7 + 0.3;
          reflectedLight.directDiffuse += through * directLight.color * saturate( - dot( geometryNormal, directionalLights[ 0 ].direction ) ) * behind * RECIPROCAL_PI;
        #endif`)
      .replace('#include <lights_fragment_maps>', outdoors ? `#include <lights_fragment_maps>
        const float outdoors = 1.0;` : `#include <lights_fragment_maps>
        vec3 roomLight;
        vec3 outward = inverseTransformDirection( geometryNormal, viewMatrix );
        float outdoors = skyShare( vPlace, outward, roomLight );
        // Ook onder een bed of in een kast moet je een dier nog zien zitten. In het licht merk je hier niets van.
        roomLight = sqrt( roomLight * roomLight + ( 1.0 - outdoors ) * vec3( 0.034, 0.032, 0.03 ) );
        irradiance = irradiance * outdoors + roomLight * PI;
        // Haartjes op de rand vangen licht van opzij.
        float rim = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
        irradiance *= 1.0 + fuzz * 1.6 * rim * rim * rim;
        if ( outdoors < 1.0 ) {
          radiance = radiance * outdoors + roomMirror( vPlace, reflect( inverseTransformDirection( - geometryViewDir, viewMatrix ), outward ), material.roughness ) * ( 1.0 - outdoors );
          #ifdef SHINES_THROUGH
            // Het licht aan de andere kant van een gordijn.
            vec3 behindIt;
            skyShare( vPlace - outward * 0.12, - outward, behindIt );
            reflectedLight.indirectDiffuse += through * behindIt;
          #endif
        }`);
    if (alive) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vSolid;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vSolid = smoothstep( ${FADES[alive][0]}, ${FADES[alive][1]}, distance( cameraPosition, modelMatrix[ 3 ].xyz + vec3( 0.0, ${FADES[alive][2]}, 0.0 ) ) );
          if ( vSolid <= 0.0 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vSolid;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if ( vSolid < 1.0 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= vSolid ) discard;`);
    }
    if (pooled) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 gloss;\nvarying vec4 vGloss;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = gloss;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vGloss;')
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${own.metal};`);
      if (!isPacked) shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${own.rough};`);
      // Verf heeft de kleur alleen waar hij nog zit, dus daar gaat de kleur hieronder door het plaatje.
      if (isPainted) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '');
    }
    if (isPainted) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `vec4 painted = texture2D( map, vMapUv );
          diffuseColor.rgb = painted.rgb * mix( vec3( 1.0 ), diffuseColor.rgb${pooled ? ' * vColor.rgb' : ''}, painted.a );`);
    }
    if (isPacked) {
      // Rood en groen de normaal, blauw de ruwheid, alfa het licht in de kieren. Zie `Baked`.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `vec4 packed = texture2D( normalMap, vNormalMapUv );
          float roughnessFactor = clamp( ${own.rough} * packed.b, 0.03, 1.0 );`)
        .replace('#include <normal_fragment_maps>', `vec2 bend = packed.xy * 2.0 - 1.0;
          normal = normalize( tbn * vec3( bend * normalScale, sqrt( saturate( 1.0 - dot( bend, bend ) ) ) ) );`)
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( packed.a, material.diffuseContribution );
          reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), packed.a, material.roughness );
          reflectedLight.directDiffuse *= mix( 1.0, packed.a, 0.45 );`);
    }
    extend?.(shader);
  };
  // Elke andere shader kost bij het eerste bezoek een tiende seconde. Vuil en pluis zijn daarom een getal en geen aparte shader.
  if (shine || thin || behind) material.defines = { ...material.defines, ...(shine && { SHINES_THROUGH: '' }), ...(thin && { THIN: '' }), ...(behind && { LIT_FROM_BEHIND: '' }) };
  material.customProgramCacheKey = () => `wereld ${isPacked} ${isPainted} ${pooled} ${outdoors} ${alive} ${key}`;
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

/** Wat materialen met hetzelfde plaatje gemeen hebben. */
interface Family {
  key: string;
  patches: number;
  grime: number;
  /** Maakt het ene materiaal waar de hele familie mee getekend kan worden. */
  build: () => THREE.MeshStandardMaterial;
}
const families = new WeakMap<THREE.Material, Family>();

/** Welke materialen samen in één keer getekend kunnen worden. Materialen met een eigen shader of een gloed horen nergens bij. */
export function familyOf(material: THREE.Material): string | null {
  const family = families.get(material);
  if (!family || material.transparent || (material as THREE.MeshStandardMaterial).emissive.getHex() !== 0) return null;
  return family.key;
}

/** Zet wat dit materiaal eigen heeft in de hoekpunten van een vorm, en geeft het materiaal terug dat de hele familie deelt. */
export function together(material: THREE.MeshStandardMaterial, geometry: THREE.BufferGeometry): THREE.MeshStandardMaterial {
  const { key, patches, grime, build } = families.get(material)!;
  const { count } = geometry.attributes.position!;
  const own = material.vertexColors ? geometry.attributes.color : undefined;
  const { color: { r, g, b }, roughness, metalness } = material;
  const [colors, gloss] = [new Float32Array(count * 3), new Float32Array(count * 4)];
  for (let i = 0; i < count; i++) {
    colors.set(own ? [r * own.getX(i), g * own.getY(i), b * own.getZ(i)] : [r, g, b], i * 3);
    gloss.set([roughness, metalness, patches, grime], i * 4);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)).setAttribute('gloss', new THREE.BufferAttribute(gloss, 4));
  const known = shared.get(key) ?? build();
  shared.set(key, known);
  return known;
}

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
  // Bij verf met een kleur per hoekpunt gaat die kleur ook over de kale plekken. Dat kan een familie niet.
  if (key && !rest.through && !rest.pooled && !(recipe.painted && vertexColors)) {
    const build = () => surface(name, { relief, side, vertexColors: true, pooled: true });
    families.set(material, { key: `familie ${name} ${relief} ${side}`, patches: rest.patches ?? PATCHES, grime: rest.grime ?? 0, build });
  }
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
  if (key && !rest.through && !rest.pooled) {
    const build = () => plain('#ffffff', 1, 0, { side, vertexColors: true, pooled: true });
    families.set(material, { key: `familie effen ${side}`, patches: rest.patches ?? PATCHES, grime: rest.grime ?? 0, build });
  }
  if (key) shared.set(key, material);
  return material;
}
