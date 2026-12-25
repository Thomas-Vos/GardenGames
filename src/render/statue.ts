import * as THREE from 'three';
import { BUMP_GLSL } from './moss';
import { quality } from './quality';
import { blend, cone, ellipsoid, profile, skinOf } from './sculpt';
import { finish } from './surface';

export interface FalconPose {
  /** Hoe ver de kop opzij staat, in radialen. */
  head: number;
  /** Hoe ver hij voorover zit, in radialen. */
  lean: number;
}

const { smoothstep, clamp } = THREE.MathUtils;

// Halve breedte, halve diepte en hoe ver het midden naar voren ligt, op elke hoogte.
const BODY = profile([
  [0.09, 0.03, 0.03, -0.03], [0.14, 0.09, 0.082, -0.025], [0.22, 0.126, 0.12, -0.012], [0.33, 0.148, 0.146, 0.006], [0.47, 0.162, 0.166, 0.026],
  [0.58, 0.158, 0.156, 0.028], [0.67, 0.134, 0.13, 0.018], [0.74, 0.11, 0.11, 0.011], [0.8, 0.1, 0.1, 0.008], [0.86, 0.085, 0.09, 0.004],
]);
/** De dichte vleugel: hoe ver opzij, hoe ver naar voren, halve dikte en halve breedte. Hij loopt van de schouder schuin naar achteren. */
const WING = profile([
  [-0.03, 0.028, -0.232, 0.006, 0.01], [0.03, 0.05, -0.206, 0.014, 0.03], [0.13, 0.088, -0.158, 0.026, 0.064], [0.25, 0.128, -0.112, 0.036, 0.095],
  [0.4, 0.152, -0.056, 0.05, 0.13], [0.53, 0.158, -0.016, 0.054, 0.134], [0.62, 0.147, 0.008, 0.05, 0.112], [0.68, 0.122, 0.012, 0.036, 0.074], [0.715, 0.09, 0.008, 0.008, 0.018],
]);
const TAIL = profile([[-0.045, 0.066, 0.012, -0.268], [0.06, 0.074, 0.017, -0.222], [0.16, 0.078, 0.026, -0.172], [0.27, 0.07, 0.036, -0.116], [0.34, 0.03, 0.02, -0.08]]);

/** De neus van de vleugel ligt op `WING`; dit is de plek op de vleugel: van voor (-1) naar achter (1), en meters omlaag vanaf de schouder. */
const onWing = (y: number, z: number): [number, number] => [(z - WING(y, 1)) / Math.max(0.012, WING(y, 3)), 0.71 - y];

const oval = (x: number, z: number, a: number, b: number) => (Math.hypot(x / a, z / b) - 1) * Math.min(a, b);
/** Boven en onder de lijn van een profiel houdt de vorm op. */
const within = (d: number, y: number, low: number, high: number) => Math.max(d, low - y, y - high);

const wing = (x: number, y: number, z: number) => {
  // De voorrand is dik en rond, de achterrand dun.
  const [across] = onWing(y, z);
  return within(oval(x - WING(y, 0), z - WING(y, 1), WING(y, 2) * (1 - 0.3 * clamp(across, -1, 1)), WING(y, 3)), y, -0.03, 0.715);
};
const tail = (x: number, y: number, z: number) => within(oval(x, z - TAIL(y, 2), TAIL(y, 0), TAIL(y, 1)), y, -0.045, 0.34);

const EYE = [0.083, 0.892, 0.075] as const;
const LEG = 0.083;

/** De snavel: een kegel die in een haak naar beneden buigt. */
function beak(x: number, y: number, z: number): number {
  const upper = [[0, 0.874, 0.095, 0.05], [0, 0.879, 0.137, 0.041], [0, 0.868, 0.172, 0.031], [0, 0.846, 0.196, 0.0205], [0, 0.818, 0.203, 0.0105], [0, 0.797, 0.197, 0.0025]] as const;
  let d = 9;
  for (let i = 0; i < upper.length - 1; i++) d = blend(d, cone(x * 1.12, y, z, upper[i]!, upper[i + 1]!, upper[i]![3], upper[i + 1]![3]), 0.006);
  return blend(d, cone(x, y, z, [0, 0.845, 0.095], [0, 0.836, 0.158], 0.036, 0.014), 0.005);
}

function head(x: number, y: number, z: number): number {
  let d = ellipsoid(x, y, z, [0, 0.872, 0.002], [0.115, 0.102, 0.126]);
  // Een platte kruin en volle wangen.
  d = blend(d, ellipsoid(x, y, z, [0, 0.932, -0.006], [0.09, 0.054, 0.104]), 0.03);
  d = blend(d, ellipsoid(x, y, z, [0.062, 0.844, 0.045], [0.055, 0.052, 0.06]), 0.03);
  // De oogkas, met het oog erin en een zware wenkbrauw eroverheen: dat geeft een roofvogel zijn strenge blik.
  const socket = ellipsoid(x, y, z, [0.106, 0.892, 0.086], [0.032, 0.028, 0.037]);
  d = -blend(-d, socket, 0.012);
  d = blend(d, Math.hypot(x - EYE[0], y - EYE[1], z - EYE[2]) - 0.026, 0.002);
  d = blend(d, cone(x, y, z, [0.046, 0.92, 0.12], [0.099, 0.927, 0.066], 0.012, 0.017), 0.011);
  d = blend(d, cone(x, y, z, [0.099, 0.927, 0.066], [0.1, 0.908, 0.0], 0.017, 0.008), 0.014);
  return blend(d, beak(x, y, z), 0.012);
}

function legs(x: number, y: number, z: number): number {
  let d = cone(x, y, z, [LEG, 0.25, 0.012], [LEG, 0.108, 0.036], 0.074, 0.041);
  d = blend(d, cone(x, y, z, [LEG, 0.1, 0.036], [LEG, 0.034, 0.04], 0.027, 0.025), 0.012);
  for (const [heading, long] of [[-0.44, 0.092], [0, 0.108], [0.44, 0.092], [Math.PI, 0.05]] as const) {
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const at = (far: number, high: number) => [LEG + sin * far, high, 0.044 + cos * far];
    // Twee kootjes met een knokkel ertussen, en een klauw die in de ondergrond grijpt.
    d = blend(d, cone(x, y, z, at(0.004, 0.032), at(long * 0.55, 0.027), 0.021, 0.0165), 0.009);
    d = blend(d, cone(x, y, z, at(long * 0.55, 0.026), at(long, 0.017), 0.0175, 0.0135), 0.005);
    d = blend(d, cone(x, y, z, at(long, 0.022), at(long + 0.026, 0.02), 0.0105, 0.0075), 0.003);
    d = blend(d, cone(x, y, z, at(long + 0.026, 0.02), at(long + 0.043, 0.002), 0.0075, 0.002), 0.003);
  }
  return d;
}

/** Een zittende valk in rust: een meter van klauw tot kruin, met zijn borst naar +z en zijn klauwen op nul. */
function falcon(side: number, y: number, z: number): number {
  const x = Math.abs(side);
  let d = 9;
  if (y > 0.05) d = within(oval(x, z - BODY(y, 2), BODY(y, 0), BODY(y, 1)), y, 0.09, 0.86);
  if (y > 0.68) d = blend(d, head(x, y, z), 0.05);
  if (y < 0.36) d = blend(d, legs(x, y, z), 0.03);
  if (y < 0.4) d = blend(d, tail(x, y, z), 0.022);
  return y < 0.76 ? blend(d, wing(x, y, z), 0.009) : d;
}

/**
 * De huid, met bij elk punt waar het in rust zat (`rest`), waar het op de vleugel ligt (`plume`) en wat het is (`zone`:
 * vleugel, staart, kop, kaal). Daarmee snijdt de shader de veren, die zo met de vorm meedraaien.
 */
const atRest = new Map<boolean, THREE.BufferGeometry>();
function restingFalcon(rough: boolean): THREE.BufferGeometry {
  const known = atRest.get(rough);
  if (known) return known;
  const [coarse, fine, feet] = rough ? [0.03, 0.018, 0.014] : [0.018, 0.0106, 0.008];
  const wide = (cell: number) => cell / 2 - Math.ceil(0.23 / cell) * cell;
  const geometry = skinOf(falcon, [
    { min: [wide(feet), -0.012, -0.05], max: [0.2, 0.115, 0.24], cell: feet },
    { min: [wide(coarse), -0.045, -0.3], max: [0.24, 0.115 + coarse, -0.05 + coarse], cell: coarse },
    { min: [wide(coarse), 0.115 - coarse, -0.27], max: [0.24, 0.76 + coarse, 0.22], cell: coarse },
    { min: [wide(fine), 0.76 - fine, -0.15], max: [0.16, 1.02, 0.24], cell: fine },
  ]);
  const { position } = geometry.attributes;
  const [plume, zone]: [number[], number[]] = [[], []];
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [Math.abs(position!.getX(i)), position!.getY(i), position!.getZ(i)];
    plume.push(...onWing(y, z));
    const near = (d: number, width = 0.005) => 1 - smoothstep(d, 0, width);
    const isWing = y < 0.76 ? near(wing(x, y, z)) : 0;
    const isLeg = y < 0.12 && z > -0.03 ? near(legs(x, y, z)) * (1 - smoothstep(y, 0.09, 0.115)) : 0;
    const isBeak = y > 0.76 ? near(beak(x, y, z), 0.004) * smoothstep(z, 0.11, 0.126) : 0;
    zone.push(isWing, y < 0.4 ? near(tail(x, y, z)) * (1 - isWing) : 0, smoothstep(y, 0.72, 0.8), Math.max(isLeg, isBeak));
  }
  geometry.setAttribute('rest', position!.clone());
  geometry.setAttribute('plume', new THREE.Float32BufferAttribute(plume, 2));
  geometry.setAttribute('zone', new THREE.Float32BufferAttribute(zone, 4));
  atRest.set(rough, geometry);
  return geometry;
}

/** Draait de kop opzij en laat het lijf voorover hellen. De klauwen blijven staan. `rough` is een grove versie, voor de schaduw. */
export function falconStatue({ head: turn, lean }: FalconPose, rough = quality().tier === 'laag'): THREE.BufferGeometry {
  const statue = restingFalcon(rough).clone();
  const { position, normal } = statue.attributes;
  const [p, n, t, b, here, right, up] = Array.from({ length: 7 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const pose = (from: THREE.Vector3, to: THREE.Vector3) => {
    // De snavel hoort bij de kop, ook al hangt de punt lager dan de nek.
    const share = smoothstep(from.y + Math.max(0, from.z - 0.13), 0.69, 0.815);
    to.copy(from).setZ(from.z - 0.008).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn * share);
    to.z += 0.008;
    const tilt = lean * smoothstep(from.y, 0.06, 0.24);
    return to.set(to.x, 0.12 + (to.y - 0.12) * Math.cos(tilt) - to.z * Math.sin(tilt), (to.y - 0.12) * Math.sin(tilt) + to.z * Math.cos(tilt));
  };
  for (let i = 0; i < position!.count; i++) {
    p.fromBufferAttribute(position!, i);
    n.fromBufferAttribute(normal!, i);
    t.set(n.y, -n.x, 0.3).cross(n).normalize();
    b.crossVectors(n, t);
    pose(p, here);
    pose(t.multiplyScalar(0.002).add(p), right).sub(here);
    pose(b.multiplyScalar(0.002).add(p), up).sub(here);
    n.crossVectors(right, up).normalize();
    position!.setXYZ(i, here.x, here.y, here.z);
    normal!.setXYZ(i, n.x, n.y, n.z);
  }
  return statue;
}

/** Het snijwerk: hoogte in meters, donker in de groeven, en de donkere tekening van een valk. */
const CARVING_GLSL = /* glsl */`
struct Cut { float height; float deep; float mark; };
float fine( vec3 p ) { return placeNoise( p ) * 0.55 + placeNoise( p * 2.3 + 4.0 ) * 0.3 + placeNoise( p * 5.1 + 9.0 ) * 0.15; }
float chanceAt( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
/** Veren als dakpannen: x telt de veren naast elkaar, y de rijen omlaag. Geeft de hoogte van 0 tot 1 en de schaduw onder een rand. */
vec2 feathers( vec2 p, float pointed ) {
  // Met de hand gesneden, dus geen veer is even breed of lang.
  p += 0.17 * vec2( sin( p.y * 2.7 + 1.3 * sin( p.x * 1.1 ) ), sin( p.x * 1.9 + 1.7 * sin( p.y * 0.9 ) ) );
  float row = floor( p.y ) - 1.0, under = 0.0;
  vec2 q; float end;
  for ( int i = 0; i < 2; i ++ ) {
    float x = p.x + 0.5 * mod( row, 2.0 );
    float own = chanceAt( vec2( floor( x ), row ) );
    q = vec2( fract( x ) - 0.5, p.y - row );
    end = 1.22 + ( own - 0.5 ) * 0.3 - pointed * pow( abs( q.x ) * 2.0, 2.2 );
    if ( q.y < end ) break;
    under = 1.0 - smoothstep( 0.0, 0.34, q.y - end );
    under *= under;
    row += 1.0;
  }
  float along = clamp( q.y / end, 0.0, 1.0 );
  float h = 0.2 + 0.8 * along * along;
  h -= 0.42 * pow( abs( q.x ) * 2.0, 3.0 ) * ( 0.4 + 0.6 * along );
  h -= 0.2 * exp( - q.x * q.x * 900.0 ) * smoothstep( 0.15, 0.4, along ) * ( 1.0 - smoothstep( 0.8, 0.95, along ) );
  h += 0.045 * sin( ( q.y * 3.0 - abs( q.x ) * 3.4 ) * 13.0 ) * smoothstep( 0.03, 0.09, abs( q.x ) );
  // De punt is rond afgesneden en valt terug op de veer eronder.
  h = mix( h, 0.24, smoothstep( end - 0.13, end, q.y ) );
  return vec2( h, under );
}
/** Lange slagpennen naast elkaar: de ene ligt over de rand van de volgende. */
vec2 quills( float x, float along ) {
  float f = fract( x );
  float h = 0.25 + 0.75 * smoothstep( 0.0, 0.1, f ) * ( 1.0 - 0.75 * f );
  h -= 0.14 * exp( - pow( ( f - 0.38 ) * 22.0, 2.0 ) );
  h += 0.05 * sin( ( along * 95.0 + abs( f - 0.38 ) * 4.6 ) * 6.0 );
  return vec2( h, 1.0 - smoothstep( 0.0, 0.13, min( f, ( 1.0 - f ) * 2.4 ) ) );
}
Cut carve( vec3 r, vec2 plume, vec4 zone ) {
  float side = abs( r.x );
  float bare = zone.w;
  // Borst en rug: rijen schubben, naar boven toe kleiner.
  float around = atan( side, r.z - 0.01 );
  // Elke veer kost de videokaart rekenwerk, dus alleen wat hier echt zit rekenen we uit.
  vec2 body = zone.z < 0.7 && zone.x < 1.0 && zone.y < 1.0 ? feathers( vec2( around * 5.4, ( 1.0 - r.y ) * mix( 21.0, 27.0, r.y ) ), 0.62 ) : vec2( 0.0 );
  float bodyHigh = 0.0095;
  // De kop: fijne veertjes die vanaf de snavel naar achteren lopen.
  vec3 fromBeak = r - vec3( 0.0, 0.872, 0.105 );
  vec2 face = zone.z > 0.3 ? feathers( vec2( atan( side, fromBeak.y ) * 8.5, length( fromBeak ) * 62.0 ), 0.7 ) : vec2( 0.0 );
  vec2 cut = mix( body * vec2( bodyHigh, 1.0 ), face * vec2( 0.0026, 0.7 ), smoothstep( 0.3, 0.7, zone.z ) );
  // De vleugel: dekveren die steeds langer worden, en daaronder de slagpennen.
  if ( zone.x > 0.0 ) {
    float line = 0.3 - 0.06 * plume.x + 0.02 * cos( plume.x * 9.0 );
    vec2 cover = feathers( vec2( plume.x * 2.7 + 9.0, 7.2 * ( 1.0 - exp( - plume.y * 4.4 ) ) ), 0.55 ) * vec2( 0.0095, 1.0 );
    vec2 long_ = quills( plume.x * 3.1 + 0.4 * plume.y, plume.y ) * vec2( 0.0085, 1.0 );
    float over = smoothstep( line, line - 0.002, plume.y );
    long_.y = max( long_.y, ( 1.0 - smoothstep( 0.0, 0.016, plume.y - line ) ) );
    cut = mix( cut, mix( long_, cover + vec2( 0.006, 0.0 ), over ), zone.x );
    // Een richel langs de voorrand van de vleugel.
    cut.x += zone.x * 0.004 * smoothstep( -0.72, -0.86, plume.x );
  }
  // De staart.
  if ( zone.y > 0.0 ) cut = mix( cut, quills( r.x * 34.0 + 0.5, r.y ) * vec2( 0.007, 1.0 ), zone.y );
  float mark = 0.0;
  // Snavel, washuid, neusgat en de lijn van de bek.
  if ( r.y > 0.7 ) {
    float mouth = r.y - ( 0.852 - 0.5 * max( 0.0, 0.11 - r.z ) + 0.007 * sin( ( r.z - 0.1 ) * 44.0 ) );
    float isMouth = ( 1.0 - smoothstep( 0.0015, 0.005, abs( mouth ) ) ) * smoothstep( 0.07, 0.09, r.z ) * ( 1.0 - smoothstep( 0.176, 0.186, r.z ) ) * smoothstep( 0.004, 0.012, side );
    float cere = smoothstep( 0.144, 0.139, r.z - ( r.y - 0.88 ) * 0.25 ) * bare;
    float nostril = 1.0 - smoothstep( 0.004, 0.0075, length( ( vec3( side, r.yz ) - vec3( 0.036, 0.887, 0.13 ) ) * vec3( 0.4, 1.0, 0.8 ) ) );
    cut = mix( cut, vec2( 0.0025 * cere + 0.0006 * sin( length( fromBeak ) * 500.0 ), 0.0 ), bare );
    cut.x -= 0.005 * isMouth + 0.005 * nostril;
    cut.y = max( cut.y, max( isMouth, nostril ) );
    // Het oog: een gladde bol met een rand eromheen.
    float eye = length( vec3( side, r.yz ) - vec3( ${EYE.join(', ')} ) );
    float ball = 1.0 - smoothstep( 0.026, 0.028, eye );
    cut = mix( cut, vec2( 0.0, 0.0 ), ball );
    cut.y = max( cut.y, smoothstep( 0.026, 0.0278, eye ) * ( 1.0 - smoothstep( 0.0285, 0.036, eye ) ) );
    float pupil = length( vec3( side, r.yz ) - vec3( ${EYE[0] + 0.021}, ${EYE[1] - 0.001}, ${EYE[2] + 0.0152} ) );
    mark = ball * ( 1.0 - smoothstep( 0.0135, 0.015, pupil ) );
    // De baardstreep onder het oog en de donkere pet.
    vec2 beard = vec2( r.z - 0.082 - ( 0.87 - r.y ) * 0.16, r.y - 0.835 );
    float stripe = 1.0 - smoothstep( 0.72, 1.0, length( beard / vec2( 0.017, 0.056 ) ) );
    float cap = smoothstep( 0.918, 0.93, r.y + 0.018 * sin( r.z * 60.0 ) + 0.05 * smoothstep( 0.02, -0.08, r.z ) );
    mark = max( mark, max( stripe * smoothstep( 0.05, 0.07, side ), cap * 0.75 ) * ( 1.0 - ball ) * ( 1.0 - bare ) );
    // De punt van de snavel is donker hoorn.
    mark = max( mark, bare * smoothstep( 0.165, 0.2, r.z + ( 0.87 - r.y ) * 0.35 ) * 0.8 );
  } else {
    // Poten met schildjes, en gladde klauwen.
    float toe = length( vec2( side - ${LEG}, r.z - 0.044 ) );
    float claw = smoothstep( 0.112, 0.122, toe + 0.012 * step( r.z, 0.09 ) );
    float plates = 0.5 + 0.5 * sin( ( r.y > 0.05 ? r.y : toe ) * 520.0 );
    cut = mix( cut, vec2( 0.0022 * pow( plates, 0.5 ) * ( 1.0 - claw ), ( 1.0 - smoothstep( 0.0, 0.3, plates ) ) * ( 1.0 - claw ) ), bare );
    mark = max( mark, bare * claw * 0.8 );
  }
  mark = max( mark, max( zone.x * 0.35, zone.y * ( 0.25 + 0.35 * step( 0.55, fract( r.y * 17.0 ) ) ) ) * ( 1.0 - bare ) );
  return Cut( cut.x, cut.y, mark );
}`;

/** Een materiaal dat het snijwerk uitvoert. `paint` zet `h` (hoogte in meters), `diffuseColor` en `rough`. */
function carved(key: string, helpers: string, height: string, paint: string): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), {
    patches: 0.06, key,
    extend: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 rest;\nattribute vec2 plume;\nattribute vec4 zone;\nvarying vec3 vRest;\nvarying vec2 vPlume;\nvarying vec4 vZone;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;\nvPlume = plume;\nvZone = zone;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>
          varying vec3 vRest;
          varying vec2 vPlume;
          varying vec4 vZone;
          float bend0, bendX, bendY;
          ${BUMP_GLSL}
          ${CARVING_GLSL}
          ${helpers}
          float heightAt( vec3 r, vec2 plume, vec4 zone, Cut cut ) { ${height} }
          float heightHere( vec3 r, vec2 plume, vec4 zone ) { return heightAt( r, plume, zone, carve( r, plume, zone ) ); }`)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          Cut cut = carve( vRest, vPlume, vZone );
          vec3 facing = inverseTransformDirection( normalize( vNormal ), viewMatrix );
          float roughHere = 0.9;
          bend0 = heightAt( vRest, vPlume, vZone, cut );
          vec3 restX = dFdx( vRest ), restY = dFdy( vRest );
          float pixel = sqrt( dot( restX, restX ) + dot( restY, restY ) );
          // Van ver zijn de veren smaller dan een beeldpunt. Dan vervagen ze, anders wordt de valk gespikkeld.
          float clear = 1.0 - 0.85 * smoothstep( 0.0035, 0.012, pixel );
          cut.deep = mix( 0.3, cut.deep, clear );
          bendX = dFdx( bend0 ) * clear;
          bendY = dFdy( bend0 ) * clear;
          vec2 plumeX = dFdx( vPlume ), plumeY = dFdy( vPlume );
          vec4 zoneX = dFdx( vZone ), zoneY = dFdy( vZone );
          // Van dichtbij rekenen we de helling precies uit. Van ver is het verschil tussen buurpunten goed genoeg, en drie keer zo snel.
          if ( pixel < 0.0035 ) {
            bendX = heightHere( vRest + restX, vPlume + plumeX, vZone + zoneX ) - bend0;
            bendY = heightHere( vRest + restY, vPlume + plumeY, vZone + zoneY ) - bend0;
          }
          ${paint}`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = roughHere;')
        .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nnormal = carvedNormal( normal, bendX, bendY );');
    },
  });
}

let stone: THREE.MeshStandardMaterial | null = null;
let oak: THREE.MeshStandardMaterial | null = null;

/** Kalksteen die al jaren buiten staat: afgesleten randen, zwarte strepen van het regenwater, en korstmos. */
export const falconStone = () => (stone ??= carved('stenen valk', '', /* glsl */`
    // Regen heeft de ene plek veel verder afgesleten dan de andere.
    float worn = clamp( 1.5 * fine( r * 7.0 + 3.0 ) + 0.12, 0.25, 1.0 );
    float pits = smoothstep( 0.6, 0.8, placeNoise( r * 88.0 ) ) * smoothstep( 0.35, 0.6, placeNoise( r * 11.0 + 5.0 ) );
    float pupil = cut.mark * ( 1.0 - smoothstep( 0.026, 0.028, length( vec3( abs( r.x ), r.yz ) - vec3( ${EYE.join(', ')} ) ) ) );
    return cut.height * worn + 0.003 * fine( r * 30.0 ) + 0.0014 * placeNoise( r * 190.0 ) + 0.0007 * placeNoise( r * 480.0 ) - 0.0032 * pits - 0.004 * pupil;`, /* glsl */`
    float cloudy = fine( vRest * 5.0 ), rough_ = fine( vRest * 26.0 + 5.0 );
    float grit = smoothstep( 0.2, 0.8, placeNoise( vRest * 330.0 ) * 0.5 + placeNoise( vRest * 790.0 + 3.0 ) * 0.5 );
    vec3 c = mix( vec3( 0.2, 0.185, 0.155 ), vec3( 0.36, 0.335, 0.28 ), cloudy * 0.6 + rough_ * 0.5 ) * ( 0.7 + 0.5 * grit );
    c = mix( c, vec3( 0.24, 0.18, 0.115 ), 0.5 * smoothstep( 0.52, 0.75, fine( vRest * 3.1 + 8.0 ) ) );
    // De hoogste randen zijn schoon gewaaid.
    c *= 1.0 + 0.35 * smoothstep( 0.6, 1.0, cut.height * 110.0 ) * ( 1.0 - vZone.w );
    // Water loopt van de kruin en de schouders naar beneden en laat zwarte aanslag achter.
    float run = placeNoise( vec3( vPlace.x * 26.0, vPlace.y * 1.6, vPlace.z * 26.0 ) ) * 0.6 + placeNoise( vec3( vPlace.x * 71.0, vPlace.y * 3.4, vPlace.z * 71.0 ) ) * 0.4;
    float wet = smoothstep( 0.44, 0.66, run + 0.1 * facing.y ) * smoothstep( -0.8, -0.1, facing.y ) * smoothstep( 0.3, 0.6, fine( vRest * 3.4 + 20.0 ) );
    float crown = smoothstep( 0.3, 0.85, facing.y + 0.35 * ( rough_ - 0.5 ) );
    c = mix( c, c * vec3( 0.24, 0.25, 0.23 ), clamp( max( wet * 0.85, crown * 0.8 ), 0.0, 1.0 ) );
    c *= 1.0 - 0.72 * cut.deep;
    c *= 1.0 - 0.45 * cut.mark * step( 0.7, vRest.y );
    // Korstmos: grijsgroene en oranjegele plakkaten met een lichte rand.
    float pale = placeNoise( vRest * 19.0 + 31.0 ) * 0.45 + placeNoise( vRest * 58.0 ) * 0.27 + placeNoise( vRest * 210.0 ) * 0.28;
    float crust = smoothstep( 0.55, 0.6, pale ) * smoothstep( 0.42, 0.6, fine( vRest * 3.7 + 14.0 ) );
    c = mix( c, mix( vec3( 0.3, 0.32, 0.24 ), vec3( 0.13, 0.155, 0.1 ), grit ), crust * 0.75 );
    float gold = placeNoise( vRest * 27.0 + 71.0 ) * 0.5 + placeNoise( vRest * 83.0 ) * 0.27 + placeNoise( vRest * 260.0 ) * 0.23;
    float spot = smoothstep( 0.62, 0.67, gold + 0.04 * facing.y ) * smoothstep( 0.48, 0.62, fine( vRest * 3.0 + 40.0 ) );
    c = mix( c, mix( vec3( 0.36, 0.2, 0.035 ), vec3( 0.22, 0.115, 0.018 ), grit ), spot * 0.85 );
    // Mos in de hoekjes onderaan.
    float low = 1.0 - smoothstep( 0.04, 0.3, vRest.y + 0.16 * cloudy );
    c = mix( c, vec3( 0.045, 0.066, 0.014 ), low * smoothstep( 0.3, 0.65, cut.deep * 0.7 + 0.6 * placeNoise( vRest * 60.0 ) ) * 0.85 );
    diffuseColor.rgb = c;
    roughHere = 0.86 + 0.1 * grit;`));

/** Eikenhout, met zaag en guts gehakt. De ringen van de stam snijden door de vorm heen, en de tekening is er met een brander op gezet. */
export const falconOak = () => (oak ??= carved('houten valk', /* glsl */`
  /** De ringen: afstand tot het hart van de stam, dat een beetje scheef door de vogel loopt. */
  float ringAt( vec3 r ) {
    vec2 heart = vec2( 0.05 + 0.03 * sin( r.y * 4.0 ), -0.07 + 0.05 * r.y );
    return length( r.xz - heart ) * ( 1.0 + 0.12 * placeNoise( vec3( r.xz * 5.0, r.y * 1.4 ) ) ) + 0.012 * placeNoise( vec3( r.xz * 16.0, r.y * 2.6 ) );
  }
  /** Droogscheuren lopen van boven naar beneden, dwars op de ringen. */
  float cracks( vec3 r ) {
    float turn = atan( r.x - 0.05, r.z + 0.05 ) + 0.09 * placeNoise( vec3( 3.0, r.y * 9.0, 1.0 ) ) + 0.03 * placeNoise( vec3( 9.0, r.y * 40.0, 1.0 ) );
    float split = 0.0;
    split = max( split, ( 1.0 - smoothstep( 0.006, 0.03, abs( turn - 0.62 ) ) ) * smoothstep( 0.2, 0.32, r.y ) * ( 1.0 - smoothstep( 0.5, 0.66, r.y ) ) );
    split = max( split, ( 1.0 - smoothstep( 0.004, 0.02, abs( turn + 1.05 ) ) ) * smoothstep( 0.36, 0.44, r.y ) * ( 1.0 - smoothstep( 0.62, 0.78, r.y ) ) );
    split = max( split, ( 1.0 - smoothstep( 0.005, 0.026, abs( turn - 2.5 ) ) ) * smoothstep( 0.1, 0.24, r.y ) * ( 1.0 - smoothstep( 0.42, 0.7, r.y ) ) );
    split = max( split, ( 1.0 - smoothstep( 0.008, 0.032, abs( turn + 0.1 ) ) ) * smoothstep( 0.83, 0.88, r.y ) * step( r.z, 0.08 ) * ( 1.0 - smoothstep( 0.96, 0.99, r.y ) ) );
    return split;
  }
  /** Happen van een holle beitel, in de lengte van het hout. */
  float gouge( vec3 r ) {
    vec3 cell = vec3( r.x * 34.0, r.y * 13.0, r.z * 34.0 );
    cell.y += 1.7 * placeNoise( vec3( floor( cell.xz ), 2.0 ) * 3.7 );
    vec2 f = fract( cell.xz + 0.3 * placeNoise( r * 20.0 ) ) - 0.5;
    return dot( f, f ) + 0.5 * pow( abs( fract( cell.y ) - 0.5 ), 2.0 );
  }`, /* glsl */`
    float fibre = placeNoise( vec3( r.x * 420.0, r.y * 12.0, r.z * 420.0 ) );
    float ring = ringAt( r ) * 120.0;
    float smooth_ = 1.0 - 0.75 * smoothstep( 0.3, 0.7, zone.z );
    return cut.height * 1.12 + 0.0034 * gouge( r ) * smooth_ + 0.0007 * fibre + 0.0003 * sin( ring * 6.2831853 ) - 0.007 * cracks( r );`, /* glsl */`
    float ring = ringAt( vRest ) * 120.0;
    float wide = fwidth( ring );
    float late = mix( smoothstep( 0.25, 0.85, fract( ring ) ) * ( 1.0 - smoothstep( 0.9, 1.0, fract( ring ) ) ), 0.35, smoothstep( 0.35, 0.8, wide ) );
    float fibre = placeNoise( vec3( vRest.x * 420.0, vRest.y * 12.0, vRest.z * 420.0 ) );
    float cloudy = fine( vRest * 6.0 );
    vec3 c = mix( vec3( 0.46, 0.27, 0.115 ), vec3( 0.25, 0.125, 0.045 ), late * 0.8 );
    c = mix( c, vec3( 0.5, 0.34, 0.18 ), 0.4 * cloudy ) * ( 0.62 + 0.7 * fibre );
    // Regen en zon maken het hout van boven grijs.
    float bleached = smoothstep( -0.2, 1.1, facing.y + 0.9 * cloudy - 0.3 ) * 0.6;
    c = mix( c, vec3( dot( c, vec3( 0.4 ) ) ) * vec3( 1.08, 1.02, 0.94 ), bleached );
    // De brander: donker in de groeven en op de tekening.
    float burnt = clamp( cut.mark * ( 0.75 + 0.4 * cloudy ), 0.0, 1.0 );
    c = mix( c, vec3( 0.05, 0.027, 0.014 ) * ( 0.7 + 0.8 * fibre ), burnt * 0.88 );
    c *= 1.0 - 0.72 * cut.deep;
    c = mix( c, vec3( 0.018, 0.012, 0.008 ), cracks( vRest ) * 0.9 );
    float low = 1.0 - smoothstep( 0.0, 0.14, vRest.y + 0.1 * cloudy );
    c = mix( c, c * vec3( 0.5, 0.52, 0.42 ), low * 0.6 );
    diffuseColor.rgb = c;
    roughHere = mix( 0.72, 0.9, fibre ) - 0.2 * vZone.w * cut.mark;`));
