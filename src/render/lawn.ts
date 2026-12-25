import * as THREE from 'three';
import { shadeShare } from './air';
import { SHADE_GLSL, scatterFlora, type Flora } from './lawnFlora';
import { GAP, LawnMap, type LawnPlan } from './lawnMap';
import { quality } from './quality';
import { MOST_FEET, WORLD, finish, surface } from './surface';
import { markLoose } from './things';

/** Een tegel gras is zo breed. Alles wat buiten beeld valt, wordt per tegel overgeslagen. */
const TILE = 0.4;
/** Hoe ver onder de tuin de grond erbuiten ligt. */
const OUTSIDE_DROP = 0.03;
const OUTSIDE = 45;
/** In zoveel stukjes is een meter grond verdeeld. De heuvels zijn flauw, dus fijner zie je niet. */
const PER_METER = 6;

interface Reach {
  /** Sprieten per vierkante meter, vlak voor de camera. */
  crowd: number;
  /** Tot hier staan ze er allemaal. Verderop heel geleidelijk minder, en steeds bredere. */
  full: number;
  /** Voorbij deze afstand zie je alleen nog de grond, in dezelfde kleur. */
  end: number;
  /** Breedte van een spriet in meters. */
  wide: number;
  /** Hoe goed je de donkere grond tussen de sprieten ziet, van 0 tot 1. */
  soil: number;
}

/** Een telefoon tekent minder en bredere sprieten. Daar zie je meer van de grond, dus die lijkt dan ook dichtbij al op gras. */
function reachFor(detail: number): Reach {
  return {
    crowd: Math.round(22000 * detail ** 1.3),
    full: 0.75 + 0.27 * detail,
    end: 6 + 9 * detail,
    wide: 0.0029 + 0.0044 * (1 - detail),
    soil: detail ** 0.8,
  };
}

/** Voor de sprieten én de grond eronder: samen moeten ze één gazon zijn. */
const LAWN_GLSL = /* glsl */`
uniform sampler2D lawnGround;
uniform sampler2D lawnLook;
uniform vec4 lawnPlace;
uniform vec4 lawnReach; // sprieten per tegel, tot hier allemaal, einde, breedte
uniform float lawnSoil;
uniform vec3 lawnTint;
uniform vec4 lawnFeet[ ${MOST_FEET} ];
vec2 lawnSpot( vec2 at ) { return at * lawnPlace.zw + lawnPlace.xy; }
/** Welk deel van de sprieten er op deze afstand nog staat. Dezelfde formule staat in \`shareAt\`. */
float lawnShare( float away ) {
  float thin = min( 1.0, lawnReach.y / max( away, 0.01 ) );
  return thin * sqrt( thin ) * ( 1.0 - smoothstep( lawnReach.z * 0.7, lawnReach.z, away ) );
}
/** Hoe ver de grond al op het gras zelf lijkt in plaats van op de donkere aarde eronder. */
float lawnBlur( float away ) { return mix( 1.0, smoothstep( lawnReach.y * 0.5, lawnReach.z * 0.45, away ), lawnSoil ); }
/** Van donker en sappig (-1) naar hooi (1). */
vec3 lawnColor( float dry ) {
  vec3 color = mix( vec3( 0.045, 0.108, 0.014 ), vec3( 0.092, 0.172, 0.024 ), smoothstep( -0.9, 0.05, dry ) );
  color = mix( color, vec3( 0.19, 0.21, 0.055 ), smoothstep( 0.0, 0.65, dry ) );
  return mix( color, vec3( 0.4, 0.32, 0.155 ), smoothstep( 0.6, 1.1, dry ) ) * lawnTint;
}
/** De kleur van alle sprieten op één plek samen. Dat is geler dan de kleur van een gemiddelde spriet, want strootjes vallen op. */
vec3 lawnMean( float dry ) {
  vec3 most = lawnColor( dry - 0.36 ) + lawnColor( dry - 0.12 ) + lawnColor( dry + 0.12 ) + lawnColor( dry + 0.36 );
  return mix( most * 0.25, lawnColor( 1.1 ), 0.035 );
}
uvec3 lawnMix( uvec3 v ) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
/** Drie willekeurige getallen van 0 tot 1. Vlakbij elkaar is niets hetzelfde. */
vec3 lawnRandom( ivec3 at ) { return vec3( lawnMix( uvec3( at + 32768 ) ) >> 8u ) / 16777216.0; }
/** Gras groeit in polletjes. Sprieten en grond kennen dezelfde, dus van ver zie je ze op dezelfde plek. */
vec2 lawnBunch( vec2 at ) { return at / 0.055 + 0.35 * sin( at.yx * 31.0 ); }
${SHADE_GLSL}`;

/** Zon die door de sprieten heen schijnt. Tegen de zon in licht een gazon op. */
const GLOW_GLSL = /* glsl */`
vec3 lawnGlow( vec3 color, vec3 light, vec3 toEye, vec3 toSun ) {
  float against = saturate( - dot( toEye, toSun ) );
  return color * vec3( 1.5, 1.35, 0.55 ) * light * RECIPROCAL_PI * ( 0.2 + 1.5 * against * against );
}`;

const BLADE_GLSL = /* glsl */`
attribute vec2 tile;
uniform float lawnPixel;
centroid varying vec4 vBlade; // kleur, en hoe droog het puntje is
centroid varying vec4 vCare; // zon, hemel, plek over de breedte, hoe dichtbij
centroid varying vec4 vTall; // plek langs de spriet, hoogte boven de grond, hoe licht het polletje is, licht van opzij
uniform float lawnSimple;
/** Een spriet staat scheef en buigt verder door naar zijn punt. Zijn lengte blijft gelijk. */
vec3 lawnCurve( float t, vec2 lean, vec2 bend, float high ) {
  vec2 slope = lean + bend * t;
  slope *= min( 1.0, 0.97 / max( 0.001, length( slope ) ) );
  return vec3( slope.x, sqrt( 1.0 - dot( slope, slope ) ), slope.y ) * high * t;
}`;

const BLADE_MAIN = /* glsl */`
  float across = position.x, t = position.y;
  int number = int( position.z + 0.5 );
  ivec2 here = ivec2( floor( tile + 0.5 ) );
  // Deze reeks verdeelt elk aantal sprieten netjes, dus er kunnen er steeds minder staan zonder gaten.
  vec2 root = ( vec2( here ) + fract( float( number + 1 ) * vec2( 0.75487766625, 0.569840291 ) + lawnRandom( ivec3( here, -5 ) ).xy ) ) * ${TILE.toFixed(2)};
  float away = distance( root, cameraPosition.xz );
  float share = lawnShare( away );
  float small = saturate( ( share - ( position.z + 0.5 ) / lawnReach.x ) / ( share * 0.35 + 1e-5 ) );
  vec3 place = vec3( root.x, 0.0, root.y ), objectNormal = vec3( 0.0, 1.0, 0.0 );
  vBlade = vCare = vTall = vec4( 0.0 );
  // Wie hier niet mag staan, blijft een punt zonder grootte.
  if ( small > 0.0 ) {
    vec3 r = lawnRandom( ivec3( here, number ) ), q = lawnRandom( ivec3( here.yx, number + 8192 ) );
    root += ( r.xy - 0.5 ) * 0.024;
    // Gras groeit in polletjes: naar het hart toe geschoven en ervandaan gebogen.
    vec2 inBunch = lawnBunch( root ), bunch = floor( inBunch );
    vec3 b = lawnRandom( ivec3( ivec2( bunch ), 77 ) );
    vec2 fromHeart = inBunch - bunch - 0.2 - 0.6 * b.xy;
    root -= fromHeart * 0.055 * 0.32;

    vec4 ground = textureLod( lawnGround, lawnSpot( root ), 0.0 );
    vec4 look = textureLod( lawnLook, lawnSpot( root ), 0.0 );
    place = vec3( root.x, ground.x, root.y );
    // Waar weinig staat, staat het in losse pollen.
    float needs = mix( fract( b.x * 7.3 + b.z * 3.1 ), q.z, 0.25 + 0.75 * ground.w ) * 0.9;
    small *= smoothstep( ${GAP}, ${GAP} + 0.016, ground.y - 0.014 * r.z ) * smoothstep( needs, needs + 0.1, ground.w );
    float high = ground.z * ( 0.55 + 0.75 * q.y ) * ( 0.78 + 0.44 * b.z ) * ( b.z > 0.965 ? 1.45 : 1.0 );
    high = min( high, 0.115 );

    // Dieren duwen het gras plat en opzij, en nemen licht weg.
    vec2 push = vec2( 0.0 );
    float pressed = 0.0, under = 1.0;
    for ( int i = 0; i < ${MOST_FEET}; i ++ ) {
      vec4 foot = lawnFeet[ i ];
      if ( foot.w <= 0.0 ) break;
      vec2 off = root - foot.xz;
      float reach = length( off ) / foot.w, height = foot.y - ground.x;
      if ( reach > 1.4 ) continue;
      float force = ( 1.0 - smoothstep( 0.5, 1.2, reach ) ) * ( 1.0 - smoothstep( 0.04, 0.16, height ) );
      push += off / max( reach * foot.w, 0.02 ) * force;
      pressed = max( pressed, force );
      under *= lawnShade( reach, height );
    }
    high *= small * ( 1.0 - 0.55 * pressed );

    vec2 facing = normalize( fromHeart * 1.6 + ( r.xy - 0.5 ) * 1.7 + 1e-4 );
    vec2 lean = facing * ( 0.06 + 0.5 * q.x * q.x ) + push * 0.75;
    // Vlagen die langzaam over het gazon trekken.
    vec2 drift = root - worldWind * worldTime * 1.3;
    float gust = 0.5 + 0.5 * sin( drift.x * 1.9 + 1.7 * sin( drift.y * 1.3 ) ) * sin( drift.y * 1.6 + 1.3 * sin( drift.x * 0.8 + 2.0 ) );
    gust *= gust;
    float flutter = sin( worldTime * ( 5.0 + 3.0 * r.x ) + r.y * 6.28 + root.x * 7.0 );
    vec2 bend = facing * ( 0.12 + 0.75 * r.z ) + worldWind * ( 0.05 + 0.42 * gust + 0.05 * flutter * ( 0.3 + gust ) ) * ( 1.0 - pressed );
    // Ver weg is een spriet één driehoek. Vlak daarvoor krijgt hij die vorm al, anders zie je een kring waar dat begint.
    float simple = smoothstep( lawnSimple * 0.55, lawnSimple, away );
    vec3 spine = mix( lawnCurve( t, lean, bend, high ), lawnCurve( 1.0, lean, bend, high ) * t, simple );
    float along = mix( t, 0.5, simple );
    vec3 ahead = lawnCurve( along + 0.06, lean, bend, high + 1e-4 ) - lawnCurve( along, lean, bend, high + 1e-4 );

    // Verder weg draaien ze naar je toe en worden ze minstens een beeldpunt breed, anders gaat het beeld kriebelen.
    vec2 toEye = normalize( cameraPosition.xz - root );
    vec2 right = vec2( toEye.y, - toEye.x );
    // Alles wat met de afstand verandert, doet dat over het hele gazon heen. Gebeurt het op een kort stuk, dan zie je een kring.
    float far = smoothstep( lawnReach.y, lawnReach.z * 0.9, away );
    float turned = smoothstep( 0.0, lawnReach.z * 0.5, away );
    vec2 flank = normalize( vec2( - facing.y, facing.x ) + facing * ( q.z - 0.5 ) * 1.2 );
    flank *= dot( flank, right ) < 0.0 ? - 1.0 : 1.0;
    flank = normalize( mix( flank, right, turned * 0.85 ) + 1e-4 );
    float pixel = lawnPixel * distance( vec3( root.x, ground.x, root.y ), cameraPosition );
    float wide = max( lawnReach.w * ( 0.62 + 0.76 * r.x ), pixel * 1.35 ) * smoothstep( 0.0, 0.5, small );
    float shape = t < 0.5 ? mix( 0.8, 1.0, t * 2.0 ) : 1.0 - pow( ( t - 0.5 ) * 2.0, 1.7 );
    // Een driehoek met evenveel oppervlak.
    shape = mix( shape, 1.42 * ( 1.0 - t ), simple );
    place += vec3( 0.0, - 0.002, 0.0 ) + spine + vec3( flank.x, 0.0, flank.y ) * across * 0.5 * wide * shape;

    vec3 face = normalize( cross( vec3( flank.x, 0.0, flank.y ), ahead ) + vec3( 0.0, 1e-5, 0.0 ) );
    face *= dot( face, cameraPosition - place ) < 0.0 ? - 1.0 : 1.0;
    vec3 up = normalize( vec3( - look.x, 1.0, - look.y ) );
    face = normalize( face + vec3( flank.x, 0.0, flank.y ) * across * 0.55 );
    objectNormal = normalize( mix( face, up, mix( 0.5, 0.88, far ) ) );

    // Onderin is het donker: daar houden de andere sprieten het licht tegen. Langs een rand valt er licht van opzij in.
    float level = saturate( spine.y / ( ground.z * 0.85 ) );
    float side = 1.0 - smoothstep( 0.0, 0.05, ground.y );
    vTall = vec4( t, level, 0.75 + 0.5 * b.x, side * 0.35 );
    // Van opzij zie je vooral de lichte punten. Zonder dit wordt een gazon naar de verte toe steeds lichter.
    vCare = vec4( under * ( 1.0 - 0.2 * far ), look.w * under, across, 1.0 - far );
    float dry = look.z + ( r.y - 0.5 ) * 0.75 + ( b.x - 0.5 ) * 0.55;
    vec3 color = lawnColor( q.x > 0.965 ? 1.1 : dry ) * ( 0.84 + 0.32 * q.y );
    // De maaier laat droge puntjes achter.
    vBlade = vec4( mix( color, lawnMean( look.z ), far * 0.5 ), step( 0.6, r.z ) * 0.45 * ( 1.0 - far ) );
  }`;

/** Zoveel zon en hemel vangt het gazon van een afstand gemiddeld. Zo sluiten de sprieten zonder ring aan op de grond. */
const CANOPY = { sun: 0.66, sky: 0.74, glow: 0.45 };

type Uniforms = Record<string, THREE.IUniform>;

function bladeMaterial(uniforms: Uniforms): THREE.MeshStandardMaterial {
  const material = finish(new THREE.MeshStandardMaterial({ roughness: 0.52, side: THREE.DoubleSide }), {
    patches: 0.1,
    thin: true,
    behind: true,
    outdoors: true,
    key: 'gras',
    extend: (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float worldTime;
          uniform vec2 worldWind;
          ${LAWN_GLSL}
          ${BLADE_GLSL}`)
        .replace('#include <beginnormal_vertex>', BLADE_MAIN)
        .replace('#include <begin_vertex>', 'vec3 transformed = place;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <opaque_fragment>', shadeShare('0.0'))
        .replace('#include <common>', `#include <common>
          centroid varying vec4 vBlade;
          centroid varying vec4 vCare;
          centroid varying vec4 vTall;`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GLOW_GLSL}`)
        // Een lichte nerf in het midden.
        .replace('#include <color_fragment>', `diffuseColor.rgb = vBlade.rgb * ( 0.86 + 0.28 * vTall.x ) * ( 1.0 + vCare.w * 0.4 * ( 0.35 - abs( vCare.z ) ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.27, 0.24, 0.12 ), smoothstep( 0.8, 1.0, vTall.x ) * vBlade.a );
          // Per beeldpunt en niet per hoekpunt, want een spriet ver weg heeft bijna geen hoekpunten.
          float bladeSun = mix( smoothstep( - 0.25, 0.8, vTall.y * vTall.z ), 1.0, vTall.w ) * vCare.x;
          float bladeSky = mix( 0.36, 1.0, vTall.y ) * vCare.y;
          #include <color_fragment>`)
        // De normaal wijst al naar de kijker, ook op de achterkant.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;')
        .replace('vec3 totalDiffuse =', `
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += lawnGlow( diffuseColor.rgb, directLight.color, geometryViewDir, directLight.direction );
          #endif
          reflectedLight.directDiffuse *= bladeSun;
          reflectedLight.directSpecular *= bladeSun * ( 0.25 + 0.5 * vCare.w );
          reflectedLight.indirectDiffuse *= bladeSky;
          reflectedLight.indirectSpecular *= bladeSky * 0.3;
          vec3 totalDiffuse =`);
    },
  });
  material.name = 'gras';
  return material;
}

function groundMaterial(uniforms: Uniforms): THREE.MeshStandardMaterial {
  return surface('grasgrond', {
    patches: 0.1,
    behind: true,
    outdoors: true,
    key: 'gazon',
    extend: (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <opaque_fragment>', shadeShare('1.0 - covered'))
        .replace('#include <common>', `#include <common>\n${LAWN_GLSL}`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${GLOW_GLSL}`)
        .replace('#include <color_fragment>', `
          vec4 lawnHere = texture2D( lawnGround, lawnSpot( vPlace.xz ) ), lawnHow = texture2D( lawnLook, lawnSpot( vPlace.xz ) );
          float covered = smoothstep( -0.16, 0.01, lawnHere.y ) * lawnHere.w;
          // Van dichtbij kijk je tussen de sprieten door op donkere grond, van ver zie je alleen gras.
          float asGrass = covered * lawnBlur( distance( vPlace.xz, cameraPosition.xz ) );
          vec3 average = max( textureLod( map, vMapUv, 12.0 ).rgb, vec3( 0.01 ) );
          float fine = dapple( vPlace * 130.0 ) * 0.5 + dapple( vPlace * 47.0 ) * 0.5;
          vec3 speckle = mix( vec3( 1.0 ), diffuseColor.rgb / average, 0.4 ) * ( 0.55 + 0.9 * fine );
          // Dezelfde polletjes als de sprieten, tot ze kleiner zijn dan een beeldpunt.
          vec2 inBunch = lawnBunch( vPlace.xz );
          float seen = 1.0 - smoothstep( 0.35, 1.1, max( fwidth( inBunch.x ), fwidth( inBunch.y ) ) );
          float tuft = ( lawnRandom( ivec3( ivec2( floor( inBunch ) ), 77 ) ).x - 0.5 ) * seen;
          vec3 grass = lawnMean( lawnHow.z + tuft * 0.55 ) * speckle * ( 1.0 + tuft * 0.5 );
          vec3 litter = mix( diffuseColor.rgb, grass * 0.8, covered * 0.6 );
          diffuseColor.rgb = mix( litter, grass, asGrass );
          float under = 1.0;
          for ( int i = 0; i < ${MOST_FEET}; i ++ ) {
            vec4 foot = lawnFeet[ i ];
            if ( foot.w <= 0.0 ) break;
            under *= lawnShade( distance( vPlace.xz, foot.xz ) / foot.w, foot.y - vPlace.y );
          }
          float lawnSun = mix( 1.0, mix( 0.36, ${CANOPY.sun.toFixed(2)}, asGrass ), covered ) * under;
          float lawnSky = mix( 1.0, mix( 0.42, ${CANOPY.sky.toFixed(2)}, asGrass ), covered ) * lawnHow.w * under;
          #include <color_fragment>`)
        .replace('vec3 totalDiffuse =', `
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += lawnGlow( diffuseColor.rgb, directLight.color, geometryViewDir, directLight.direction ) * asGrass * ${CANOPY.glow.toFixed(2)};
          #endif
          reflectedLight.directDiffuse *= lawnSun;
          reflectedLight.directSpecular *= lawnSun * ( 1.0 - 0.6 * covered );
          reflectedLight.indirectDiffuse *= lawnSky;
          reflectedLight.indirectSpecular *= lawnSky * ( 1.0 - 0.6 * covered );
          vec3 totalDiffuse =`);
    },
  });
}

/** Alle sprieten van één tegel, van belangrijk naar onbelangrijk: verderop tekenen we alleen de eerste. */
function bladeShape(count: number, rows: readonly number[]): { points: THREE.BufferAttribute; index: THREE.BufferAttribute; perBlade: number } {
  const each = rows.length * 2 + 1;
  const points = new Float32Array(count * each * 3);
  const perBlade = (rows.length * 2 - 1) * 3;
  const index = count * each > 65535 ? new Uint32Array(count * perBlade) : new Uint16Array(count * perBlade);
  for (let i = 0; i < count; i++) {
    const first = i * each;
    rows.forEach((t, row) => points.set([-1, t, i, 1, t, i], (first + row * 2) * 3));
    points.set([0, 1, i], (first + each - 1) * 3);
    let at = i * perBlade;
    for (let row = 0; row < rows.length - 1; row++) {
      const low = first + row * 2;
      index.set([low, low + 1, low + 2, low + 1, low + 3, low + 2], at);
      at += 6;
    }
    index.set([first + each - 3, first + each - 2, first + each - 1], at);
  }
  return { points: new THREE.BufferAttribute(points, 3), index: new THREE.BufferAttribute(index, 1), perBlade };
}

/** Een groep tegels die evenveel sprieten laten zien. */
interface Level { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; tiles: THREE.InstancedBufferAttribute; spots: Float32Array; count: number }

/** Zoveel groepen zijn er naar de verte toe, elke met `THIN` keer zoveel sprieten als de vorige. */
const LEVELS = 14;
const THIN = Math.SQRT1_2;
/** De hoekpunten langs een spriet. Ver weg is een driehoek genoeg. */
const FINE = [0, 0.36, 0.7];
const PLAIN = [0, 0.55];
const TINY = [0];
/** Vanaf deze groep is een spriet één driehoek. */
const simpleFrom = (detail: number) => Math.ceil(2 + 3 * detail);
const rowsAt = (level: number, detail: number) => (level < 1 && detail > 0.5 ? FINE : level < simpleFrom(detail) ? PLAIN : TINY);

/**
 * Een gazon: de grond, en rond de camera losse sprieten. Het aantal hangt af van waar je kijkt en niet van hoe groot de tuin is.
 * Three.js roept `update` van een LOD vanzelf aan, vlak voordat er getekend wordt.
 */
export class Lawn extends THREE.LOD {
  readonly map: LawnMap;
  private readonly reach = reachFor(quality().detail);
  private readonly stages: Level[];
  /** De tegels rondom, van dichtbij naar ver weg: steeds x en z. Zo hoeft wat achter ander gras staat niet getekend te worden. */
  private readonly around: Int16Array;
  /** Tot welke afstand een groep genoeg sprieten heeft, in het kwadraat. */
  private readonly limits: number[];
  private readonly pixel = { value: 0.002 };
  private readonly frustum = new THREE.Frustum();
  private readonly toScreen = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), TILE * 0.71 + 0.05);
  /** Per tegel de hoogte van de grond, of NaN als er niets groeit. */
  private readonly tiles: { x: number; z: number; columns: number; rows: number; floor: Float32Array };

  constructor(plan: LawnPlan & { tint?: THREE.ColorRepresentation; flora?: Flora }) {
    super();
    this.name = 'gazon';
    const { map, reach } = { map: (this.map = new LawnMap(plan)), reach: this.reach };
    this.limits = Array.from({ length: LEVELS }, (_, level) => {
      let away = 0;
      while (away < reach.end && this.shareAt(away) > (level < LEVELS - 1 ? THIN ** (level + 1) : 1e-4)) away += 0.01;
      return away ** 2;
    });
    // Een tegel hoort bij een groep als zijn dichtstbijzijnde punt voorbij de grens van de vorige ligt.
    const simple = Math.sqrt(this.limits[simpleFrom(quality().detail) - 1]!);
    const perTile = Math.round(reach.crowd * TILE * TILE);
    const uniforms: Uniforms = {
      lawnGround: { value: map.ground }, lawnLook: { value: map.look }, lawnPlace: { value: map.toMap },
      lawnReach: { value: new THREE.Vector4(perTile, reach.full, reach.end, reach.wide) },
      lawnSoil: { value: reach.soil },
      lawnTint: { value: new THREE.Color(plan.tint ?? '#ffffff') },
      lawnFeet: WORLD.feet, lawnPixel: this.pixel, lawnSimple: { value: simple },
    };
    this.addGround(plan, groundMaterial(uniforms));
    this.stages = this.addBlades(perTile, bladeMaterial(uniforms));
    const flora = scatterFlora(map, plan.flora ?? {}, plan.seed ?? 1);
    if (flora.length) this.add(...flora);

    const most = Math.ceil(reach.end / TILE) + 1;
    const steps = Array.from({ length: (2 * most + 1) ** 2 }, (_, i) => [(i % (2 * most + 1)) - most, Math.floor(i / (2 * most + 1)) - most] as const);
    this.around = Int16Array.from(steps.filter(([x, z]) => x * x + z * z <= most * most).sort(([ax, az], [bx, bz]) => ax * ax + az * az - bx * bx - bz * bz).flat());
    this.tiles = this.tileFloors(plan);
  }

  private addGround({ bounds: { minX, maxX, minZ, maxZ }, terrain }: LawnPlan, material: THREE.Material): void {
    const [width, depth] = [maxX - minX, maxZ - minZ];
    const shape = new THREE.PlaneGeometry(width, depth, Math.round(width * PER_METER), Math.round(depth * PER_METER)).rotateX(-Math.PI / 2).translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const { position, uv } = shape.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [x, z] = [position!.getX(i), position!.getZ(i)];
      position!.setY(i, terrain(x, z));
      uv!.setXY(i, x, -z);
    }
    shape.computeVertexNormals();
    // Daarbuiten loopt de grond vlak door, met een gat waar de tuin zit.
    const hole = new THREE.Shape([[-OUTSIDE, -OUTSIDE], [OUTSIDE, -OUTSIDE], [OUTSIDE, OUTSIDE], [-OUTSIDE, OUTSIDE]].map(([x, y]) => new THREE.Vector2(x, y)));
    hole.holes.push(new THREE.Path([[minX, -minZ], [maxX, -minZ], [maxX, -maxZ], [minX, -maxZ]].map(([x, y]) => new THREE.Vector2(x, y))));
    const outside = new THREE.ShapeGeometry(hole).rotateX(-Math.PI / 2).translate(0, -OUTSIDE_DROP, 0);
    for (const [name, geometry] of [['gras', shape], ['buiten', outside]] as const) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.receiveShadow = true;
      this.add(mesh);
    }
  }

  private addBlades(perTile: number, material: THREE.MeshStandardMaterial): Level[] {
    material.onBeforeRender = (renderer, _scene, camera) => {
      const height = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
      this.pixel.value = 2 / (camera.projectionMatrix.elements[5]! * Math.max(1, height));
    };
    const shapes = new Map<readonly number[], ReturnType<typeof bladeShape>>();
    return Array.from({ length: LEVELS }, (_, level) => {
      const count = Math.ceil(perTile * THIN ** level);
      const rows = rowsAt(level, quality().detail);
      // De eerste groep van een vorm heeft de meeste sprieten, de rest tekent daar een deel van.
      const shape = shapes.get(rows) ?? bladeShape(count, rows);
      shapes.set(rows, shape);
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setIndex(shape.index);
      geometry.setAttribute('position', shape.points);
      // Zonder normaal denkt Three.js dat elk vlak plat moet zijn. De shader rekent hem zelf uit.
      geometry.setAttribute('normal', shape.points);
      const spots = new Float32Array(2 * 1024);
      const tiles = new THREE.InstancedBufferAttribute(spots, 2).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('tile', tiles);
      geometry.setDrawRange(0, count * shape.perBlade);
      geometry.instanceCount = 0;
      const mesh = markLoose(new THREE.Mesh(geometry, material), 'grass');
      mesh.name = 'sprieten';
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.add(mesh);
      return { mesh, tiles, spots, count: 0 };
    });
  }

  private tileFloors({ bounds: { minX, maxX, minZ, maxZ } }: LawnPlan): Lawn['tiles'] {
    const [x, z] = [Math.floor(minX / TILE), Math.floor(minZ / TILE)];
    const [columns, rows] = [Math.ceil(maxX / TILE) - x, Math.ceil(maxZ / TILE) - z];
    const floor = Float32Array.from({ length: columns * rows }, (_, i) => {
      const [left, back] = [(x + (i % columns)) * TILE, (z + Math.floor(i / columns)) * TILE];
      for (let u = 0; u <= 8; u++) for (let v = 0; v <= 8; v++) if (this.map.densityAt(left + (u * TILE) / 8, back + (v * TILE) / 8) > 0) return this.map.floorAt(left + TILE / 2, back + TILE / 2);
      return NaN;
    });
    return { x, z, columns, rows, floor };
  }

  /** Dezelfde formule als `lawnShare` in de shader. */
  private shareAt(away: number): number {
    const { full, end } = this.reach;
    return away >= end ? 0 : Math.min(1, full / Math.max(away, 0.01)) ** 1.5 * (1 - THREE.MathUtils.smoothstep(away, end * 0.7, end));
  }

  /** Zoekt uit welke tegels in beeld zijn, en hoeveel sprieten elke tegel nodig heeft. Loopt elk beeld, dus zo zuinig mogelijk. */
  override update(camera: THREE.Camera): void {
    const { tiles, around, stages, ball, frustum, limits } = this;
    const { elements } = camera.matrixWorld;
    const [eyeX, eyeZ] = [elements[12]!, elements[14]!];
    frustum.setFromProjectionMatrix(this.toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const stage of stages) stage.count = 0;
    const [middleX, middleZ] = [Math.floor(eyeX / TILE), Math.floor(eyeZ / TILE)];
    for (let i = 0; i < around.length; i += 2) {
      const [x, z] = [middleX + around[i]!, middleZ + around[i + 1]!];
      const [column, row] = [x - tiles.x, z - tiles.z];
      if (column < 0 || row < 0 || column >= tiles.columns || row >= tiles.rows) continue;
      const floor = tiles.floor[row * tiles.columns + column]!;
      if (Number.isNaN(floor)) continue;
      const [left, back] = [x * TILE, z * TILE];
      ball.center.set(left + TILE / 2, floor, back + TILE / 2);
      if (!frustum.intersectsSphere(ball)) continue;
      const nearX = Math.max(left - eyeX, 0, eyeX - left - TILE);
      const nearZ = Math.max(back - eyeZ, 0, eyeZ - back - TILE);
      const away = nearX * nearX + nearZ * nearZ;
      let level = 0;
      while (level < LEVELS && away > limits[level]!) level++;
      const stage = stages[level];
      if (!stage || stage.count * 2 >= stage.spots.length) continue;
      stage.spots[stage.count * 2] = x;
      stage.spots[stage.count++ * 2 + 1] = z;
    }
    for (const { mesh, tiles: spots, count } of stages) {
      mesh.visible = count > 0;
      mesh.geometry.instanceCount = count;
      if (!count) continue;
      spots.clearUpdateRanges();
      spots.addUpdateRange(0, count * 2);
      spots.needsUpdate = true;
    }
  }
}
