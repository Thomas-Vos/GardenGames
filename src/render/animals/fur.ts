import * as THREE from 'three';
import { seededRandom } from '../textures';
import { finish } from '../surface';
import { blendFor } from './plumage';
import { Gradual, type Steps } from './steps';

/** Zijde van het blok met haren, in beeldpunten, en hoeveel haren daar in elke richting in passen. */
const SIZE = 64;
const HAIRS = 16;

/** Vloeiende ruis op alle punten van het blok, met `cells` golven langs elke zijde. Sluit aan alle kanten op zichzelf aan. */
function* drift(random: () => number, cells: number): Steps<Float64Array> {
  const grid = Array.from({ length: cells ** 3 }, random);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  // Langs elke as is het voor elk punt hetzelfde: tussen welke golven het ligt en hoe ver.
  const spots = Array.from({ length: SIZE }, (_, n) => {
    const x = (n / SIZE) * cells;
    const [i, t] = [Math.floor(x), x - Math.floor(x)];
    return { low: i, high: (i + 1) % cells, t: t * t * (3 - 2 * t) };
  });
  const noise = new Float64Array(SIZE ** 3);
  let n = 0;
  for (const z of spots) {
    for (const y of spots) for (const x of spots) {
      const line = (row: number) => mix(grid[row + x.low]!, grid[row + x.high]!, x.t);
      const plane = (k: number) => mix(line(cells * (y.low + cells * k)), line(cells * (y.high + cells * k)), y.t);
      noise[n++] = mix(plane(z.low), plane(z.high), z.t);
    }
    yield;
  }
  return noise;
}

function* growHairs(): Steps<THREE.Data3DTexture> {
  const random = seededRandom(97);
  const length = new Float32Array(SIZE ** 3);
  const data = new Uint8Array(SIZE ** 3 * 4);
  const step = SIZE / HAIRS;
  const reach = step * 0.82;
  const at = (x: number, y: number, z: number) => (x & (SIZE - 1)) + SIZE * ((y & (SIZE - 1)) + SIZE * (z & (SIZE - 1)));
  for (let i = 0; i < HAIRS ** 3; i++) {
    const [cx, cy, cz] = [i % HAIRS, Math.floor(i / HAIRS) % HAIRS, Math.floor(i / HAIRS ** 2)].map((c) => (c + random()) * step) as [number, number, number];
    const [tall, tone] = [0.45 + random() * 0.55, Math.floor(random() * 256)];
    for (let z = Math.ceil(cz - reach); z <= cz + reach; z++) for (let y = Math.ceil(cy - reach); y <= cy + reach; y++) for (let x = Math.ceil(cx - reach); x <= cx + reach; x++) {
      const dx = x - cx, dy = y - cy, dz = z - cz;
      const far = dx * dx + dy * dy + dz * dz;
      if (far >= reach * reach) continue;
      const here = at(x, y, z);
      const value = tall * (1 - Math.sqrt(far) / reach);
      if (value <= length[here]!) continue;
      length[here] = value;
      data[here * 4 + 1] = tone;
    }
    if (i % 32 === 0) yield;
  }
  // Eerlijk verdelen: van alle plekken is er even veel kort, half en lang haar.
  const counts = new Uint32Array(1025);
  for (let i = 0; i < length.length; i++) {
    counts[Math.floor(length[i]! * 1024)]!++;
    if (i % 65536 === 0) yield;
  }
  for (let i = 1; i < counts.length; i++) counts[i]! += counts[i - 1]!;
  const [one, two] = [yield* drift(random, 5), yield* drift(random, 5)];
  for (let i = 0; i < length.length; i++) {
    data[i * 4] = (counts[Math.floor(length[i]! * 1024)]! / length.length) * 255;
    data[i * 4 + 2] = one[i]! * 255;
    data[i * 4 + 3] = two[i]! * 255;
    if (i % 16384 === 0) yield;
  }
  const block = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  block.wrapS = block.wrapT = block.wrapR = THREE.RepeatWrapping;
  block.magFilter = THREE.LinearFilter;
  block.minFilter = THREE.LinearMipmapLinearFilter;
  block.generateMipmaps = true;
  block.needsUpdate = true;
  return block;
}

/**
 * Een blok vol haren. Elk haar is een bolletje, en waar de huid door het blok snijdt zie je een stip. Zo heeft een
 * vacht geen uitgevouwen huid nodig, en dus ook geen naden of uitgerekte haren.
 * Rood: hoe lang het haar hier is; op elke lengte is precies dat deel van de haren er nog. Groen: een willekeurig getal
 * per haar. Blauw en alfa: vloeiende ruis, om haren in lokken bij elkaar te zetten.
 */
export const hairBlock = new Gradual(growHairs);
export const hairs = (): THREE.Data3DTexture => hairBlock.get();

export interface Coat {
  /** De tweede kleur, voor plekken met een scherpe grens. Zie `Look.mark`. */
  second?: THREE.ColorRepresentation;
  /** Zoveel meter is het van haar tot haar. */
  spacing?: number;
  /** Kleur van de ondervacht, vermenigvuldigd met de kleur van het haar. */
  deep?: THREE.ColorRepresentation;
  /** Wildkleur: een donkere band onder de lichte punt van elk haar, van 0 tot 1. */
  ticking?: number;
  /** Hoe sterk het haar glanst. */
  gloss?: number;
  /** Hoe ver haren in lokken bij elkaar staan, van 0 tot 1. */
  clumps?: number;
  /** Hoe ver licht onder blote huid door kruipt, van 0 tot 1. Dan wordt de rand van een schaduw warm rood, en is `Look.uv[0]` hoe diep een plek in een plooi ligt. */
  soft?: number;
}

/** Dezelfde vacht met maar een paar laagjes. Daar zie je tussen de lokken door de huid, dus die krijgt bijna de kleur van het haar. */
export const thinCoat = (coat: Coat, spacing: number): Coat => ({
  ...coat, spacing, clumps: 0.2, ticking: (coat.ticking ?? 0) * 0.45, deep: new THREE.Color(coat.deep ?? '#8a7f78').lerp(new THREE.Color('#ffffff'), 0.62),
});

/** Licht van de zon dat door iets duns heen komt, ook als het zichzelf in de schaduw zet. `thick` is ruim de dikte. */
export const SUN_THROUGH = /* glsl */`
#if NUM_DIR_LIGHTS > 0
  /** Of iets anders in de zon staat. Wat dichterbij is dan skip (als deel van de diepte van de schaduwkaart) telt niet. */
  float sunShade( float skip ) {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow lit = directionalLightShadows[ 0 ];
      return getShadow( directionalShadowMap[ 0 ], lit.shadowMapSize, lit.shadowIntensity, lit.shadowBias - skip, lit.shadowRadius, vDirectionalShadowCoord[ 0 ] );
    #else
      return 1.0;
    #endif
  }
  vec3 sunThrough( vec3 normal, vec3 viewDir ) {
    vec3 toSun = directionalLights[ 0 ].direction;
    float shade = sunShade( 0.0011 );
    float behind = 0.45 + 0.55 * pow( saturate( dot( viewDir, - toSun ) ), 2.0 );
    return directionalLights[ 0 ].color * shade * saturate( - dot( normal, toSun ) ) * behind * RECIPROCAL_PI;
  }
#else
  vec3 sunThrough( vec3 normal, vec3 viewDir ) { return vec3( 0.0 ); }
#endif`;

/** Licht dat de huid in gaat en er een stukje verderop weer uit komt: rood reikt het verst voorbij de rand van de schaduw. */
const SUN_UNDER = /* glsl */`
#if NUM_DIR_LIGHTS > 0
  vec3 sunUnder( vec3 normal ) {
    float facing = dot( normal, directionalLights[ 0 ].direction );
    vec3 wrapped = max( vec3( 0.0 ), ( facing + vec3( 0.32, 0.14, 0.09 ) ) / ( 1.0 + vec3( 0.32, 0.14, 0.09 ) ) );
    return directionalLights[ 0 ].color * max( vec3( 0.0 ), wrapped - saturate( facing ) ) * sunShade( 0.0001 ) * RECIPROCAL_PI;
  }
#else
  vec3 sunUnder( vec3 normal ) { return vec3( 0.0 ); }
#endif`;

/** Twee glansstrepen dwars op het haar: een witte op de buitenkant en een warme die door het haar heen ging. */
export const HAIR_SHINE = /* glsl */`
float hairLobe( vec3 along, vec3 toSun, vec3 viewDir ) {
  float sun = dot( along, toSun ), eye = dot( along, viewDir );
  return max( 0.0, sqrt( max( 0.0, 1.0 - sun * sun ) ) * sqrt( max( 0.0, 1.0 - eye * eye ) ) - sun * eye );
}
vec3 hairShine( vec3 strand, vec3 normal, vec3 toSun, vec3 viewDir, vec3 color ) {
  return vec3( 0.05 ) * pow( hairLobe( normalize( strand + normal * 0.12 ), toSun, viewDir ), 48.0 )
    + color * 0.16 * pow( hairLobe( normalize( strand - normal * 0.2 ), toSun, viewDir ), 12.0 );
}`;

const PELT_VERTEX = /* glsl */`
  attribute vec2 extra;
  attribute vec4 fur;
  varying vec2 vExtra;
  varying float vLong;
  varying vec3 vRoot;`;

/** De huid onder de vacht en de kale plekken: neus, oogleden, het binnenste van een oor. */
export function skinMaterial({ second = '#ffffff', deep = '#8a7f78', soft = 0 }: Coat, veins: THREE.Texture | null = null): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), {
    patches: 0,
    alive: 'lijf',
    key: `huid ${veins !== null}`,
    extend: (shader) => {
      Object.assign(shader.uniforms, { second: { value: new THREE.Color(second) }, deep: { value: new THREE.Color(deep) }, veins: { value: veins }, soft: { value: soft } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${PELT_VERTEX}
          varying vec2 vSheet;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vExtra = extra; vLong = fur.w; vRoot = position; vSheet = uv;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 second;
          uniform vec3 deep;
          uniform float soft;
          ${veins ? 'uniform sampler2D veins;' : ''}
          varying vec2 vExtra;
          varying float vLong;
          varying vec3 vRoot;
          varying vec2 vSheet;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = mix( diffuseColor.rgb, second, smoothstep( - 0.0006, 0.0006, vExtra.x ) );
          float covered = smoothstep( 0.0006, 0.0028, vLong );
          diffuseColor.rgb *= mix( vec3( 1.0 ), deep, covered * smoothstep( - 0.001, 0.006, vLong ) );
          vec3 inside = diffuseColor.rgb;
          ${veins ? `if ( vExtra.y > 0.01 ) {
            inside = texture2D( veins, vSheet ).rgb;
            diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * inside * 1.35, vExtra.y * ( 1.0 - covered ) );
          }` : ''}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix( roughnessFactor, 0.24, saturate( - vExtra.y ) );`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          // Fijne poriën en plooitjes, zodat blote huid niet van plastic lijkt.
          vec3 pores = vec3( placeNoise( vRoot * 1700.0 ), placeNoise( vRoot * 1700.0 + 31.0 ), placeNoise( vRoot * 1700.0 + 57.0 ) ) - 0.5;
          normal = normalize( normal + pores * ( 0.22 - 0.24 * soft ) );`)
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SUN_THROUGH}${SUN_UNDER}`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          if ( vExtra.y > 0.01 ) reflectedLight.directDiffuse += sunThrough( geometryNormal, geometryViewDir ) * inside * vec3( 1.25, 0.5, 0.34 ) * vExtra.y * 1.5;
          // Onder mensenhuid zit overal bloed. Groen licht van het gras komt er niet groen of geel van terug.
          irradiance = mix( irradiance, dot( irradiance, vec3( 0.3, 0.5, 0.2 ) ) * vec3( 1.1, 0.97, 0.95 ), min( 1.0, 2.0 * soft ) );
          if ( soft > 0.0 ) reflectedLight.directDiffuse += sunUnder( geometryNormal ) * diffuseColor.rgb * soft;`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float open = mix( 1.0, mix( 0.72, 0.35, smoothstep( 0.002, 0.007, vLong ) ), covered );
          reflectedLight.indirectDiffuse *= open;
          reflectedLight.indirectSpecular *= open * 0.6;
          reflectedLight.directSpecular *= open * open;
          if ( soft > 0.0 ) {
            // In een plooi blijft vooral rood licht hangen, en er spiegelt geen lucht in. De schaduwkaart is te grof voor een mondhoek.
            float shut = saturate( vSheet.x );
            reflectedLight.indirectDiffuse *= pow( vec3( 1.0 - shut ), vec3( 0.75, 1.0, 1.05 ) );
            reflectedLight.indirectSpecular *= ( 1.0 - shut ) * ( 1.0 - shut );
            reflectedLight.directDiffuse *= 1.0 - shut;
            reflectedLight.directSpecular *= 1.0 - shut;
          }`);
    },
  });
}

/** De vacht: laagjes die elk een stukje verder van de huid af liggen, met gaatjes waar geen haar is. */
export function furMaterial(shells: number, { second = '#ffffff', spacing = 0.00105, deep = '#8a7f78', ticking = 0, gloss = 1, clumps = 1 }: Coat): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    // De rand van elk haar wordt zacht door een deel van de beeldpunten te vullen. Dan hoeft er niets gesorteerd te worden.
    alphaToCoverage: true,
    blending: THREE.CustomBlending,
  });
  material.onBeforeRender = blendFor;
  return finish(material, {
    patches: 0,
    thin: true,
    behind: true,
    alive: 'lijf',
    key: 'vacht',
    extend: (shader) => {
      Object.assign(shader.uniforms, {
        hairs: { value: hairs() }, second: { value: new THREE.Color(second) }, deep: { value: new THREE.Color(deep) },
        shells: { value: shells }, spacing: { value: 1 / (spacing * HAIRS) }, ticking: { value: ticking }, gloss: { value: gloss }, clumps: { value: clumps },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${PELT_VERTEX}
          uniform float shells;
          varying float vUp;
          varying vec3 vStrand;
          varying vec3 vSlip;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          // Het buitenste laagje eerst: wat daarachter zit, hoeft de videokaart dan niet meer te tekenen.
          vUp = ( shells - float( gl_InstanceID ) ) / shells;
          float flat2 = min( 0.72, dot( fur.xyz, fur.xyz ) * 0.45 );
          vec3 strandHere = normal * ( 1.0 - flat2 * vUp * 1.3 ) + fur.xyz * ( 0.35 + 1.3 * vUp );`)
        .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
          #ifdef USE_SKINNING
            strandHere = ( skinMatrix * vec4( strandHere, 0.0 ) ).xyz;
          #endif
          vStrand = normalize( normalMatrix * strandHere );`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vExtra = extra; vLong = fur.w; vRoot = position;
          // Zo ver schuift een haar opzij tussen twee laagjes in.
          vSlip = fur.xyz * fur.w * ( 0.35 + 1.3 * vUp ) / shells;
          transformed += fur.w * ( normal * vUp * ( 1.0 - flat2 * vUp * 0.65 ) + fur.xyz * vUp * ( 0.35 + 0.65 * vUp ) );`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler3D hairs;
          uniform vec3 second;
          uniform vec3 deep;
          uniform float shells;
          uniform float spacing;
          uniform float ticking;
          uniform float gloss;
          uniform float clumps;
          varying vec2 vExtra;
          varying float vLong;
          varying vec3 vRoot;
          varying float vUp;
          varying vec3 vStrand;
          varying vec3 vSlip;
          ${HAIR_SHINE}`)
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SUN_THROUGH}`)
        .replace('#include <color_fragment>', `
          if ( vLong < 0.0003 ) discard;
          vec3 root = vRoot * spacing;
          // Lokken: haren buigen naar elkaar toe, en de ene lok is langer dan de andere.
          float loose = clumps * smoothstep( 0.002, 0.008, vLong );
          vec4 lock = texture( hairs, root * 0.17 );
          vec4 wide = texture( hairs, root * 0.045 + 0.37 );
          root += ( vec3( lock.b, lock.a, wide.a ) - 0.5 ) * ( 0.03 + 0.16 * vUp ) * loose;
          // Twee keer kijken, net voor en net na dit laagje. Zo wordt een liggend haar een streep in plaats van een rij stippen.
          vec3 slip = vSlip * spacing * 0.27;
          vec4 hair = texture( hairs, root - slip );
          vec4 other = texture( hairs, root + slip );
          if ( other.r > hair.r ) hair = other;
          // Langs de rand van een kale plek houdt het ene haar eerder op dan het andere.
          if ( vLong < 0.0004 + 0.0018 * hair.g ) discard;
          float length01 = vUp / ( 1.0 + ( ( lock.b - 0.5 ) * 0.45 + ( wide.b - 0.5 ) * 0.12 ) * loose );
          // Een haar loopt spits toe: hoe hoger, hoe kleiner de stip.
          float cover = hair.r - ( 0.06 + 0.92 * pow( length01, 1.2 ) );
          float blur = max( fwidth( hair.r ), 0.04 );
          float dense = clamp( cover / blur + 0.5, 0.0, 1.0 );
          if ( dense < 0.05 ) discard;
          #include <color_fragment>
          diffuseColor.a = dense;
          diffuseColor.rgb = mix( diffuseColor.rgb, second, smoothstep( - 0.0012, 0.0012, vExtra.x + ( hair.g - 0.5 ) * 0.006 + ( lock.b - 0.5 ) * 0.008 ) );
          float tip = vUp + ( hair.g - 0.5 ) * 0.3;
          vec3 plainHair = diffuseColor.rgb;
          diffuseColor.rgb *= mix( deep, vec3( 1.0 ), max( smoothstep( 0.0, 0.6, tip ), 1.0 - smoothstep( 0.001, 0.006, vLong ) * 0.6 - 0.4 ) );
          diffuseColor.rgb *= 1.0 - ticking * mix( 0.3, 0.62, smoothstep( 0.002, 0.007, vLong ) ) * smoothstep( 0.42, 0.6, tip ) * ( 1.0 - smoothstep( 0.74, 0.9, tip ) );
          diffuseColor.rgb *= 1.0 + ( hair.g - 0.5 ) * mix( 0.2, 0.4, smoothstep( 0.002, 0.007, vLong ) ) + ( wide.b - 0.5 ) * 0.1;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          // Elk haar staat net iets anders. Bij lang haar doen hele lokken dat ook een beetje.
          // Zitten er een paar haren in één beeldpunt, dan zie je alleen nog hoe ze gemiddeld staan.
          vec3 across = fwidth( root ) * ${HAIRS}.0;
          float apart = 1.0 - 0.8 * smoothstep( 0.5, 1.5, max( across.x, max( across.y, across.z ) ) );
          vec3 tilt = ( vec3( hair.g, fract( hair.g * 5.7 ), fract( hair.g * 13.3 ) ) - 0.5 ) * apart;
          vec3 bundle = vec3( lock.b, lock.a, wide.a ) - 0.5;
          vec3 strand = normalize( vStrand + tilt * 0.6 + bundle * 0.35 * loose );
          // Haar vangt licht als een cilinder: alleen de kant dwars op de haar telt.
          normal = normalize( normal - strand * dot( normal, strand ) * 0.25 + tilt * 0.5 + bundle * 0.35 * loose );`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 toSun = directionalLights[ 0 ].direction;
            vec3 shine = hairShine( strand, normal, toSun, geometryViewDir, diffuseColor.rgb );
            float facing = saturate( dot( normalize( vNormal ), toSun ) * 0.8 + 0.2 );
            // Tegen de zon in lichten de punten op.
            float rim = pow( 1.0 - saturate( abs( dot( normalize( vNormal ), geometryViewDir ) ) ), 2.0 ) * pow( saturate( - dot( geometryViewDir, toSun ) * 0.7 + 0.3 ), 2.0 );
            reflectedLight.directSpecular = directLight.color * vUp * ( shine * facing * gloss + plainHair * rim * 0.32 );
          }
          #endif
          if ( vExtra.y > 0.01 ) reflectedLight.directDiffuse += sunThrough( normalize( vNormal ), geometryViewDir ) * plainHair * vec3( 1.25, 0.72, 0.5 ) * vExtra.y;`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float open = mix( 1.0, mix( 0.32, 1.0, smoothstep( 0.0, 0.8, vUp ) ), smoothstep( 0.001, 0.006, vLong ) * 0.75 + 0.25 );
          // Tussen lichte haren kaatst het licht vaker heen en weer, dus een witte vacht heeft bijna geen donkere kieren.
          open = mix( open, 1.0, max( 0.6 * dot( plainHair, vec3( 0.33 ) ), 0.6 * vExtra.y ) );
          reflectedLight.indirectDiffuse *= open;
          reflectedLight.indirectSpecular *= open * 0.35;
          reflectedLight.directDiffuse *= mix( open, 1.0, 0.35 );`);
    },
  });
}
