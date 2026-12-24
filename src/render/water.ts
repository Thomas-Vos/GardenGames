import * as THREE from 'three';
import { order } from './baker';
import { inMetres, slab } from './metric';
import { Mirror, SURROUNDINGS_GLSL, surroundingsDefines, surroundingsUniforms } from './mirror';
import { ownLight } from './ownLight';
import { quality } from './quality';
import { finish, plain, surface } from './surface';
import { recipes } from './surfaces';
import { seededRandom } from './textures';
import { markLoose } from './things';

type Size = { shape: 'round'; radius: number } | { shape: 'rect'; width: number; depth: number };

export type PondOptions = Size & {
  /** Hoogte van het water boven de grond. Dieren lopen over y = 0, dus hun poten staan er zo diep in. */
  level?: number;
  /** Zo diep lijkt het water, in meters. In het echt loop je er gewoon doorheen. */
  depthLook?: number;
  seed?: number;
  /** Hoe troebel het water is: 0 is kraanwater, 1 een gewone tuinvijver. */
  murk?: number;
  /** Deel van de rand waar kroos drijft, van 0 tot 1. */
  weed?: number;
  /** Waar de schuttingen staan, als dat niet de rand van de map is. Dan klopt hun spiegelbeeld. */
  walls?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Rond: een zachte oever van aarde en mos. Recht: een rand van hardsteen. */
  rim?: boolean;
};

/** Een vijver. Zet hem op zijn plek met `position`; draaien of schalen kan niet. */
export interface Pond extends THREE.Group {
  /** Dingen vlak bij of in het water die je erin wilt zien spiegelen. Zet ze eerst op hun plek. */
  mirror(...objects: readonly THREE.Object3D[]): void;
}

/** Zo ver golft de oever van een ronde vijver naar binnen en naar buiten. */
const WAVES = [[2, 0.035], [3, 0.03], [5, 0.022], [9, 0.012]] as const;
/** Zo ver steekt het water onder de oever door. */
const UNDER = 0.05;
/** Zo breed is de rand om een rechte vijver, en zo ver hangt hij over het water. */
const EDGE = { width: 0.17, over: 0.035, top: 0.024 };

const WATER_GLSL = /* glsl */`
varying vec2 vBasin;
uniform vec2 pondSize;
uniform float pondDepth;
uniform float pondMurk;
uniform float pondWeed;
uniform vec4 pondWave;
uniform vec3 pondFeet[ 6 ];
uniform sampler2D rippleMap;
uniform sampler2D bedMap;
uniform sampler2D bedDetail;
uniform sampler2D weedMap;
uniform sampler2D weedDetail;
uniform sampler2D wallMap;
#ifdef HAS_MIRROR
  uniform sampler2D mirrorPicture;
  uniform mat4 mirrorMatrix;
#endif
${SURROUNDINGS_GLSL}

/** Afstand tot de kant, positief in het water. */
float shoreAt( vec2 p ) {
  #ifdef IS_RECT
    vec2 inside = pondSize - abs( p );
    return min( inside.x, inside.y );
  #else
    float a = atan( p.y, p.x );
    float r = pondSize.x + ${WAVES.map(([count, size], i) => `${size.toFixed(3)} * sin( ${count.toFixed(1)} * a + pondWave[ ${i} ] )`).join(' + ')};
    return r - length( p );
  #endif
}
float bedAt( vec2 p ) {
  #ifdef IS_RECT
    return pondDepth;
  #else
    return pondDepth * ( 1.0 - exp( - max( shoreAt( p ), 0.0 ) * 4.2 ) );
  #endif
}
float netAt( vec2 p, float time ) {
  vec2 q = mod( p, 6.2831853 ) - 250.0;
  vec2 i = q;
  float c = 1.0;
  for ( int n = 0; n < CAUSTIC_STEPS; n ++ ) {
    float t = time * ( 1.0 - 3.5 / float( n + 1 ) );
    i = q + vec2( cos( t - i.x ) + sin( t + i.y ), sin( t - i.y ) + cos( t + i.x ) );
    c += 1.0 / length( vec2( q.x * 0.005 / sin( i.x + t ), q.y * 0.005 / cos( i.y + t ) ) );
  }
  c = 1.17 - pow( c / float( CAUSTIC_STEPS ), 1.4 );
  return pow( abs( c ), 7.0 );
}
/** Het net van licht dat golfjes op de bodem tekenen. Twee netten door elkaar, dan zie je geen herhaling. */
float causticAt( vec2 p, float time ) {
  return sqrt( netAt( p * 10.0, time ) * netAt( mat2( 0.8, 0.6, - 0.6, 0.8 ) * p * 7.3 + 1.7, time * 0.83 + 4.0 ) );
}
vec2 rippleAt( vec2 uv ) { return texture2D( rippleMap, uv ).xy * 2.0 - 1.0; }
`;

const WATER_LIGHT = /* glsl */`
  float away = distance( vPlace, cameraPosition );
  float shore = shoreAt( vBasin );
  vec2 at = vPlace.xz;
  float t = worldTime;

  // --- Rimpels: vlagen wind over een bijna glad vlak ---
  vec2 windward = normalize( worldWind + 0.001 );
  float gust = smoothstep( 0.3, 0.75, placeNoise( vec3( at * 0.8 - worldWind * t * 0.4, t * 0.06 ) ) );
  vec2 fine = rippleAt( mat2( 0.8, 0.6, - 0.6, 0.8 ) * at * 1.37 - vec2( 0.1, 0.03 ) * t );
  vec2 slope = rippleAt( at * 0.61 - windward * t * 0.075 ) * 0.55 + fine * 0.4
    + rippleAt( mat2( 0.28, - 0.96, 0.96, 0.28 ) * at * 0.31 + vec2( 0.011, - 0.017 ) * t ) * 0.18;
  float ruffled = RIPPLE * ( 0.12 + 1.0 * gust ) * smoothstep( - 0.05, 0.25, shore );
  slope *= ruffled;
  // Kringen rond wie erin staat.
  for ( int i = 0; i < 6; i ++ ) {
    vec3 foot = pondFeet[ i ];
    if ( foot.z <= 0.0 ) continue;
    vec2 d = at - foot.xy;
    float r = length( d ) + 0.0001;
    float wave = sin( r * 62.0 - t * 9.0 ) * exp( - r * 3.4 ) * smoothstep( 0.03, 0.12, r );
    slope += d / r * wave * 0.2 * foot.z;
  }
  vec3 bump = normalize( vec3( slope.x, 1.0, slope.y ) );

  // --- Door het water heen kijken: waar raakt de gebroken blik de bodem? ---
  vec3 down = refract( look, bump, 0.75 );
  float reach = bedAt( vBasin ) / - down.y;
  #ifndef IS_RECT
    for ( int i = 0; i < 3; i ++ ) reach = mix( reach, bedAt( vBasin + down.xz * reach ) / - down.y, 0.8 );
  #endif
  vec2 bedPlace = vBasin + down.xz * reach;
  vec3 bedNormal = vec3( 0.0, 1.0, 0.0 );
  vec4 bed = vec4( 0.0 );
  float open = 1.0;
  vec2 atBed = bedPlace + at - vBasin;
  #ifdef IS_RECT
    // Een rechte bak heeft wanden, en aan de overkant kijk je daar tegenaan.
    vec2 toWall = ( pondSize * sign( down.xz ) - vBasin ) / ( down.xz + sign( down.xz ) * 0.0001 );
    float wallReach = min( toWall.x, toWall.y );
    if ( wallReach < reach ) {
      reach = wallReach;
      bool sideways = toWall.x < toWall.y;
      vec2 across = vBasin + down.xz * reach;
      float low = - down.y * reach;
      bed = texture2D( wallMap, vec2( sideways ? across.y : across.x, low ) * 1.1 );
      // Aanslag: onder water groen, vlak onder het oppervlak lichter.
      float slime = placeNoise( vec3( across * 14.0, low * 9.0 ) );
      bed.rgb *= mix( vec3( 0.5, 0.55, 0.32 ), vec3( 0.85, 0.9, 0.7 ), slime * smoothstep( 0.2, 0.0, low ) );
      bedNormal = sideways ? vec3( - sign( down.x ), 0.35, 0.0 ) : vec3( 0.0, 0.35, - sign( down.z ) );
      bedPlace = across;
      open = 0.75;
    } else
  #endif
  {
    bed = texture2D( bedMap, atBed * BED_SCALE );
    vec4 detail = texture2D( bedDetail, atBed * BED_SCALE );
    vec2 lean = detail.xy * 2.0 - 1.0;
    bedNormal = normalize( vec3( lean.x, 1.0, lean.y ) );
    open = detail.a;
    // Aan de kant is het ondiep en ligt er zand in plaats van bladeren.
    float patchy = placeNoise( vec3( atBed * 1.7, 4.0 ) );
    bed.rgb *= mix( vec3( 0.62, 0.66, 0.5 ), vec3( 1.12, 1.05, 0.92 ), patchy );
    #ifdef IS_RECT
      open *= 0.45 + 0.55 * smoothstep( 0.0, 0.16, shoreAt( bedPlace ) );
    #endif
  }
  float deep = max( 0.0, - down.y * reach );

  // --- Licht op de bodem ---
  const vec3 swallow = vec3( 2.2, 1.75, 3.1 );
  vec3 sunDown = refract( - worldSun, vec3( 0.0, 1.0, 0.0 ), 0.75 );
  float sunPath = deep / - sunDown.y;
  float focus = causticAt( atBed - sunDown.xz * sunPath + slope * 0.4, t * 0.55 + 20.0 );
  float caustic = mix( 1.0, 0.42 + focus * 4.0, smoothstep( 0.015, 0.12, deep ) * exp( - away * 0.16 ) );
  // Drijvend kroos en stof.
  float film = placeNoise( vec3( at * 2.1 - windward * t * 0.004, 2.0 ) ) * 0.6 + placeNoise( vec3( at * 7.0, 7.0 ) ) * 0.4;
  float lee = smoothstep( 0.42, 0.02, shore + ( film - 0.5 ) * 0.5 );
  float weedy = smoothstep( 1.0 - pondWeed * 0.75, 1.08 - pondWeed * 0.6, film * 0.7 + lee * 0.42 );
  vec4 weed = texture2D( weedMap, at * WEED_SCALE + slope * 0.03 );
  float cover = weed.a * weedy;
  float shaded = 1.0 - 0.8 * weedy * texture2D( weedMap, ( atBed - sunDown.xz * sunPath ) * WEED_SCALE ).a;
  vec3 bedLight = sun * RECIPROCAL_PI * max( 0.0, dot( bedNormal, - sunDown ) ) * caustic * shaded * exp( - swallow * pondMurk * sunPath )
    + sky * 0.85 * open * exp( - swallow * pondMurk * deep * 1.15 );
  vec3 through = exp( - swallow * pondMurk * reach );
  // Slib dat in het water zweeft vangt zelf ook licht.
  vec3 haze = vec3( 0.05, 0.05, 0.024 ) * ( sun * RECIPROCAL_PI * ( 0.6 + 0.25 * focus ) * shaded + sky );
  vec3 under = mix( vec3( dot( bed.rgb, vec3( 0.3, 0.6, 0.1 ) ) ), bed.rgb, 0.85 ) * bedLight * through + haze * ( 1.0 - exp( - reach * 2.6 * pondMurk ) );

  // --- Spiegeling ---
  float facing = clamp( - dot( look, bump ), 0.0, 1.0 );
  float fresnel = 0.02 + 0.98 * pow( 1.0 - facing, 5.0 );
  vec3 bounce = reflect( look, bump );
  bounce.y = abs( bounce.y ) + 0.004;
  bounce = normalize( bounce );
  vec3 seen = skyAround( bounce, 0.06 );
  #ifdef HAS_SURROUNDINGS
    #ifdef HAS_MIRROR
      seen = aroundFrom( vPlace, bounce, clamp( away * 0.22, 0.0, 2.0 ) );
      vec4 spot = mirrorMatrix * vec4( vPlace + bounce * 0.3, 1.0 );
      vec4 close = texture2D( mirrorPicture, spot.xy / spot.w );
      seen = seen * ( 1.0 - close.a ) + close.rgb;
    #endif
  #else
    // Zonder foto van de tuin: een donkere rand van schutting en struiken.
    float hedge = 0.2 + 0.16 * placeNoise( vec3( bounce.xz * 5.0, 1.0 ) );
    seen = mix( vec3( 0.1, 0.105, 0.05 ) * ( sky + 0.35 ), seen, smoothstep( hedge - 0.02, hedge + 0.05, bounce.y ) );
  #endif
  outgoingLight = mix( under, seen, fresnel );

  // --- De zon zelf, in scherfjes ---
  vec3 between = normalize( worldSun - look );
  // De allerkleinste golfjes staan het schuinst: die vonken.
  vec2 spark = slope + ( rippleAt( at * 2.9 + vec2( 0.31, - 0.22 ) * t ) + rippleAt( at.yx * 2.3 - vec2( 0.27, 0.19 ) * t ) ) * ( ruffled + 0.03 ) * 2.2;
  vec3 facet = normalize( vec3( spark.x, 1.0, spark.y ) );
  float gloss = 0.09 + away * 0.006;
  float a2 = gloss * gloss * gloss * gloss;
  float peak = max( 0.0, dot( facet, between ) );
  float spread = peak * peak * ( a2 - 1.0 ) + 1.0;
  float glint = a2 / ( PI * spread * spread ) * 0.25 * ( 0.02 + 0.98 * pow( 1.0 - max( 0.0, dot( between, worldSun ) ), 5.0 ) );
  outgoingLight += sun * min( glint, 6.0 );

  // --- Wat er bovenop drijft ---
  vec2 weedLean = texture2D( weedDetail, at * WEED_SCALE + slope * 0.03 ).xy * 2.0 - 1.0;
  vec3 weedNormal = normalize( vec3( weedLean.x, 1.0, weedLean.y ) );
  outgoingLight = mix( outgoingLight, weed.rgb * ( sun * RECIPROCAL_PI * max( 0.0, dot( weedNormal, worldSun ) ) + sky ) + 0.04 * seen, clamp( cover, 0.0, 1.0 ) );
`;

/** Het water zelf. Elke vijver heeft een eigen materiaal, want elke vijver spiegelt iets anders. */
function waterMaterial(size: PondOptions, waves: readonly number[], mirror: Mirror): THREE.MeshStandardMaterial {
  const { depthLook = 0.32, murk = 1, weed = 0.35 } = size;
  const floor = mirror.own ? 'vijverbodem' : 'kei';
  const { metres } = recipes[floor];
  const bottom = order(floor, recipes[floor]);
  // Nu al bestellen: bij het vertalen van de shader is het bakken al geweest.
  const [kroos, ripples, stone] = [order('kroos', recipes.kroos), order('rimpels', recipes.rimpels), order('hardsteen', recipes.hardsteen)];
  const material = new THREE.MeshStandardMaterial({ roughness: 0.1 });
  material.defines = {
    ...material.defines, ...surroundingsDefines(),
    CAUSTIC_STEPS: quality().tier === 'laag' ? 2 : 4,
    BED_SCALE: (1 / metres[0]).toFixed(4), WEED_SCALE: (1 / recipes.kroos.metres[0]).toFixed(4),
    RIPPLE: mirror.own ? '0.085' : '0.04',
    ...(size.shape === 'rect' && { IS_RECT: '' }),
    ...(mirror.own && 'HAS_SURROUNDINGS' in surroundingsDefines() && { HAS_MIRROR: '' }),
  };
  return finish(material, {
    patches: 0,
    key: 'water',
    extend: (shader) => {
      Object.assign(shader.uniforms, surroundingsUniforms(mirror.around), {
        pondSize: { value: size.shape === 'round' ? new THREE.Vector2(size.radius, size.radius) : new THREE.Vector2(size.width / 2, size.depth / 2) },
        pondDepth: { value: depthLook }, pondMurk: { value: murk }, pondWeed: { value: weed }, pondWave: { value: new THREE.Vector4(...waves) }, pondFeet: mirror.feet,
        rippleMap: { value: ripples.detail },
        bedMap: { value: bottom.color }, bedDetail: { value: bottom.detail },
        weedMap: { value: kroos.color }, weedDetail: { value: kroos.detail },
        wallMap: { value: stone.color },
        mirrorPicture: mirror.picture, mirrorMatrix: mirror.matrix,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 basin;\nvarying vec2 vBasin;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBasin = basin;');
      ownLight(shader, WATER_GLSL, WATER_LIGHT);
    },
  });
}

type Wetted = 'oever' | 'hardsteen' | 'kei';
const wetSurfaces = new Map<string, THREE.MeshStandardMaterial>();

/** Nat bij de waterlijn, en verder weg droog. De oever weet zelf hoe ver het water is, de rest kijkt naar de hoogte. */
function wetSurface(name: Wetted, level: number): THREE.MeshStandardMaterial {
  const key = `${name} ${level}`;
  const known = wetSurfaces.get(key);
  if (known) return known;
  const isBank = name === 'oever';
  const material = surface(name, {
    key: `nat ${isBank}`, vertexColors: name === 'kei', patches: 0.2,
    extend: (shader) => {
      shader.uniforms.waterLevel = { value: level };
      if (isBank) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 ashore;\nvarying vec2 vAshore;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAshore = ashore;');
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${isBank ? 'varying vec2 vAshore;' : 'uniform float waterLevel;'}\nvoid main() {`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          float grit = placeNoise( vPlace * 55.0 ) * 0.6 + placeNoise( vPlace * 170.0 ) * 0.4;
          ${isBank ? `// De buitenrand valt in kruimels uiteen, tussen het gras.
          if ( vAshore.y > 0.35 + grit * 0.65 ) discard;
          float wet = 1.0 - smoothstep( 0.006, 0.05, vAshore.x - 0.035 * placeNoise( vPlace * 19.0 ) );`
          : 'float wet = 1.0 - smoothstep( 0.0005, 0.005, vPlace.y - waterLevel - 0.003 * grit );'}
          diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.46, 0.43, 0.4 ), wet );
          roughnessFactor *= mix( 1.0, 0.45, wet );`);
    },
  });
  wetSurfaces.set(key, material);
  return material;
}

/** Hoe ver de waterkant hier van het midden is. Dezelfde som staat in de shader van het water. */
const shoreline = (radius: number, waves: readonly number[], angle: number) => WAVES.reduce((sum, [count, size], i) => sum + size * Math.sin(count * angle + waves[i]!), radius);

/** Een rond vlak dat de waterkant volgt en er net onderdoor steekt. */
function sheet(radius: number, waves: readonly number[] | null, sides: number): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(radius, sides).rotateX(-Math.PI / 2);
  if (!waves) return geometry;
  const position = geometry.attributes.position!;
  for (let i = 1; i < position.count; i++) {
    const angle = Math.atan2(position.getZ(i), position.getX(i));
    const r = shoreline(radius, waves, angle) + UNDER;
    position.setXYZ(i, Math.cos(angle) * r, 0, Math.sin(angle) * r);
  }
  return geometry;
}

/** Doorsnede van de oever: afstand tot de waterlijn, en hoeveel hoger dan het water de grond daar is. */
const BANK = [[-0.13, -0.02], [-0.06, -0.012], [-0.025, -0.005], [0, 0.0005], [0.015, 0.0045], [0.04, 0.0075], [0.08, 0.007], [0.13, 0.002], [0.18, -0.006], [0.24, -0.011]] as const;

/** Een zachte oever: van onder het water omhoog, en dan het gazon in. */
function bank(radius: number, level: number, waves: readonly number[], seed: number): THREE.BufferGeometry {
  const around = Math.round(110 + radius * 60);
  const wobble = (x: number, z: number) => Math.sin(x * 9.1 + seed) * Math.sin(z * 8.3 + 2) + 0.6 * Math.sin(x * 23 - z * 17) + 0.4 * Math.sin(z * 41 + x * 13);
  const geometry = new THREE.PlaneGeometry(1, 1, around, BANK.length - 1);
  const { position, uv } = geometry.attributes as Record<string, THREE.BufferAttribute>;
  const ashore = new Float32Array(position!.count * 2);
  for (let i = 0; i < position!.count; i++) {
    const [out, up] = BANK[Math.floor(i / (around + 1))]!;
    // Tegen de klok in, dan wijst de bovenkant omhoog.
    const angle = (-(i % (around + 1)) / around) * Math.PI * 2;
    const r = shoreline(radius, waves, angle) + out;
    const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
    const bump = wobble(x, z);
    position!.setXYZ(i, x, Math.min(0.027, level + up + bump * 0.0018 * (out < 0 ? 0.5 : 1)), z);
    uv!.setXY(i, x, z);
    ashore.set([out, THREE.MathUtils.smoothstep(out, 0.02, 0.24) + bump * 0.09], i * 2);
  }
  geometry.setAttribute('ashore', new THREE.BufferAttribute(ashore, 2));
  geometry.computeVertexNormals();
  // Waar het begin en het eind van de ring elkaar raken, mag geen naad zitten.
  const { normal } = geometry.attributes;
  for (let row = 0; row < BANK.length; row++) {
    const [first, last] = [row * (around + 1), row * (around + 1) + around];
    const between = new THREE.Vector3().fromBufferAttribute(normal!, first).add(new THREE.Vector3().fromBufferAttribute(normal!, last)).normalize();
    for (const i of [first, last]) normal!.setXYZ(i, between.x, between.y, between.z);
  }
  return geometry;
}

/** Banden van hardsteen om een rechte vijver. Elke steen ligt net iets anders. */
function edging(width: number, depth: number, random: () => number): THREE.BufferGeometry[] {
  const { width: wide, over, top } = EDGE;
  const thick = 0.045;
  const stones: THREE.BufferGeometry[] = [];
  const row = (length: number, place: (geometry: THREE.BufferGeometry, along: number) => void) => {
    const count = Math.max(1, Math.round(length / 0.62));
    const each = length / count;
    for (let i = 0; i < count; i++) {
      const stone = slab(each - 0.006, thick, wide - random() * 0.004, 'flat', 0.006);
      stone.translate(0, top - thick / 2 - random() * 0.002, 0).rotateY((random() - 0.5) * 0.006);
      const { uv } = stone.attributes;
      const [du, dv] = [random() * 5, random() * 5];
      for (let j = 0; j < uv!.count; j++) uv!.setXY(j, uv!.getX(j) + du, uv!.getY(j) + dv);
      place(stone, (i + 0.5) * each - length / 2);
      stones.push(stone);
    }
  };
  for (const side of [-1, 1]) {
    const middle = side * (depth / 2 + wide / 2 - over);
    row(width + 2 * (wide - over), (stone, along) => stone.translate(along, 0, middle));
    row(depth - 2 * over, (stone, along) => stone.rotateY(Math.PI / 2).translate(side * (width / 2 + wide / 2 - over), 0, along));
  }
  return stones;
}

/**
 * Een vijver met een bodem die diep lijkt, ook al waad je er in werkelijkheid zo doorheen. De diepte, het gebroken licht
 * en de spiegeling zitten in de shader van het water. Op de rand na ligt alles plat op de grond.
 */
export function pond(options: PondOptions): Pond {
  const { level = 0.018, seed = 1, rim = true } = options;
  const random = seededRandom(seed * 77 + 5);
  const waves = WAVES.map(() => random() * Math.PI * 2);
  const root = new THREE.Group();
  root.name = 'vijver';
  // Het water heeft een eigen spiegeling en mag daarom niet met andere dingen samengevoegd worden.
  root.userData.apart = true;

  const isRound = options.shape === 'round';
  const isDish = isRound && options.radius < 0.5;
  const shape = isRound
    ? sheet(options.radius, isDish ? null : waves, isDish ? 48 : 128)
    : new THREE.PlaneGeometry(options.width, options.depth).rotateX(-Math.PI / 2);
  const { position } = shape.attributes;
  shape.setAttribute('basin', new THREE.BufferAttribute(Float32Array.from({ length: position!.count * 2 }, (_, i) => (i % 2 ? position!.getZ(i >> 1) : position!.getX(i >> 1))), 2));
  const water = new THREE.Mesh(shape, plain('#23301c', 0.1));
  const reach = isRound ? options.radius : Math.hypot(options.width, options.depth) / 2;
  const mirror = new Mirror(water, reach, !isDish, options.walls);
  water.material = waterMaterial(options, isDish ? [0, 0, 0, 0] : waves, mirror);
  water.name = 'water';
  water.position.y = level;
  water.receiveShadow = true;
  root.add(markLoose(water, 'water'));

  if (rim && isRound) {
    const shore = new THREE.Mesh(bank(options.radius, level, waves, seed), wetSurface('oever', level));
    shore.name = 'oever';
    shore.receiveShadow = true;
    root.add(shore);
  } else if (rim && !isRound) {
    for (const stone of edging(options.width, options.depth, random)) {
      const mesh = new THREE.Mesh(stone, wetSurface('hardsteen', level));
      mesh.name = 'vijverrand';
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
  return Object.assign(root, {
    mirror: (...objects: readonly THREE.Object3D[]) => mirror.add(root, objects),
  });
}

/** Maten van de schaal van een vogelbad, zoals hij in de map staat: hoe hoog de bovenkant is en hoe breed. */
const BATH = { top: 0.65, radius: 0.32 };

/** Water in een vogelbad, met een opstaande rand. `ground` is de plek op de grond waar het vogelbad staat. */
export function birdWater(ground: THREE.Vector3): THREE.Group {
  const { top, radius } = BATH;
  const bath = pond({ shape: 'round', radius: radius - 0.035, level: top + 0.006, depthLook: 0.06, murk: 2.4, weed: 0, rim: false, seed: 5 });
  bath.position.copy(ground);
  // Een ronde lip van steen, van binnen schuin naar het water toe.
  const lip = [[radius - 0.045, -0.004], [radius - 0.036, 0.012], [radius - 0.024, 0.02], [radius - 0.008, 0.021], [radius + 0.004, 0.013], [radius + 0.006, -0.002], [radius - 0.004, -0.02]];
  const ring = new THREE.LatheGeometry(lip.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 56);
  const { position, uv } = ring.attributes;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, uv!.getX(i) * Math.PI * 2 * radius, uv!.getY(i) * 0.09);
  ring.setAttribute('color', new THREE.BufferAttribute(new Float32Array(position!.count * 3).fill(0.8), 3));
  const stone = new THREE.Mesh(ring, wetSurface('kei', ground.y + top + 0.006));
  stone.position.y = top;
  stone.name = 'vogelbad';
  stone.castShadow = stone.receiveShadow = true;
  bath.add(stone);
  return bath;
}

/** Een zwerfkei die half in de grond ligt. De vorm past in een cirkel met straal `r` en komt `r` boven de grond. */
export function boulder(r: number, seed: number, level = 0.018): THREE.Mesh {
  const random = seededRandom(seed * 31 + 3);
  const geometry = new THREE.IcosahedronGeometry(1, quality().tier === 'laag' ? 5 : 12);
  const position = geometry.attributes.position!;
  // Een paar vlakke kanten: een kei is door ijs en andere stenen afgesleten.
  const cuts = Array.from({ length: 7 }, () => ({ side: new THREE.Vector3(random() - 0.5, random() * 0.8 - 0.15, random() - 0.5).normalize(), at: 0.72 + random() * 0.2 }));
  const waves = Array.from({ length: 5 }, (_, i) => ({ way: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(2.2 + i * 1.7), at: random() * 6 }));
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).normalize();
    const direction = point.clone();
    let reach = 1;
    for (const { side, at } of cuts) {
      const towards = direction.dot(side);
      if (towards > 0.01) reach = Math.min(reach, THREE.MathUtils.lerp(reach, at / towards, 0.82));
    }
    reach += waves.reduce((sum, { way, at }, k) => sum + (0.045 / (k + 1)) * Math.sin(direction.dot(way) + at), 0);
    point.copy(direction).multiplyScalar(reach * r);
    position.setXYZ(i, point.x * 1.08, point.y * 0.8 + r * 0.18, point.z);
  }
  geometry.computeVertexNormals();
  smooth(geometry);
  const shape = inMetres(geometry, 'flat', true);
  const { normal } = shape.attributes;
  const colors = new Float32Array(normal!.count * 3);
  const tone = 0.75 + random() * 0.4;
  for (let i = 0; i < normal!.count; i++) {
    // Mos en vocht aan de onderkant.
    const low = THREE.MathUtils.smoothstep(shape.attributes.position!.getY(i), 0, r * 0.5);
    colors.set([tone * (0.6 + 0.4 * low), tone * (0.66 + 0.34 * low), tone * (0.5 + 0.46 * low)], i * 3);
  }
  shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(shape, wetSurface('kei', level));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Laat de normalen van losse driehoeken in elkaar overlopen. */
function smooth(geometry: THREE.BufferGeometry): void {
  const { position, normal } = geometry.attributes as Record<string, THREE.BufferAttribute>;
  const sums = new Map<string, THREE.Vector3>();
  const keyOf = (i: number) => [position!.getX(i), position!.getY(i), position!.getZ(i)].map((n) => n.toFixed(5)).join();
  const own = new THREE.Vector3();
  for (let i = 0; i < position!.count; i++) {
    const key = keyOf(i);
    sums.set(key, (sums.get(key) ?? new THREE.Vector3()).add(own.fromBufferAttribute(normal!, i)));
  }
  for (let i = 0; i < position!.count; i++) {
    const { x, y, z } = own.copy(sums.get(keyOf(i))!).normalize();
    normal!.setXYZ(i, x, y, z);
  }
}
