import * as THREE from 'three';
import { slab } from './metric';
import { PHOTO_SIZE, GARDEN_VIEW, SURROUNDINGS_GLSL, surroundingsDefines, surroundingsUniforms } from './mirror';
import { ownLight } from './ownLight';
import { quality } from './quality';
import { finish, plain, surface } from './surface';

/** Wat er achter het raam is. Een schuur heeft houten wanden en vuile ruiten. */
const STYLES = ['woonkamer', 'slaapkamer', 'keuken', 'schuur'] as const;
export type PaneStyle = (typeof STYLES)[number];

export interface PaneOptions {
  width: number;
  height: number;
  /** Ruiten naast en boven elkaar. Elke ruit zit net iets scheef in zijn sponning en spiegelt dus anders. */
  columns?: number;
  rows?: number;
  style?: PaneStyle;
  /** Een ander getal is een andere kamer: andere muren, gordijnen en spullen in de vensterbank. */
  seed?: number;
  /** Hoe ver de gordijnen dicht zijn: 0 is geen gordijnen, 1 is helemaal dicht. */
  curtains?: number;
  /** Er brandt een lamp in de kamer. */
  lit?: boolean;
}

/** `ray` gaat vanaf het glas de kamer in: x langs het raam, y omhoog, z naar binnen. Alle maten zijn in meters. */
const ROOM_GLSL = /* glsl */`
varying vec4 vGlassAt;
varying vec4 vGlassRoom;
varying vec2 vGlassSplit;
${SURROUNDINGS_GLSL}

float chance( float seed, float n ) { return placeHash( vec3( seed * 1.37 + 0.5, n * 2.11 + 0.5, 4.5 ) ); }
/** 1 binnen een blok met deze halve maten, met een rand van \`soft\`. */
float blockAt( vec2 p, vec2 half_, float soft ) {
  vec2 d = abs( p ) - half_;
  return 1.0 - smoothstep( - soft, soft, max( d.x, d.y ) );
}
vec3 paintOf( float n ) {
  if ( n < 0.3 ) return vec3( 0.66, 0.62, 0.53 );
  if ( n < 0.5 ) return vec3( 0.36, 0.42, 0.33 );
  if ( n < 0.68 ) return vec3( 0.27, 0.36, 0.42 );
  if ( n < 0.84 ) return vec3( 0.55, 0.4, 0.2 );
  return vec3( 0.46, 0.34, 0.28 );
}
vec3 clothOf( float n ) {
  if ( n < 0.4 ) return vec3( 0.72, 0.68, 0.59 );
  if ( n < 0.58 ) return vec3( 0.42, 0.42, 0.4 );
  if ( n < 0.74 ) return vec3( 0.55, 0.3, 0.1 );
  if ( n < 0.88 ) return vec3( 0.15, 0.24, 0.3 );
  return vec3( 0.2, 0.28, 0.16 );
}
/** Donkere omtrek van meubels, halverwege de kamer. */
float furnitureAt( vec2 p, float seed, float style ) {
  float x = p.x - ( chance( seed, 20.0 ) - 0.5 ) * 0.9;
  if ( style > 1.5 ) {
    // Een tafel met een stoel erachter.
    float table = blockAt( vec2( x, p.y - 0.74 ), vec2( 0.75, 0.025 ), 0.006 ) + blockAt( vec2( abs( x ) - 0.66, p.y - 0.36 ), vec2( 0.03, 0.37 ), 0.006 );
    return max( table, blockAt( vec2( x - 0.25, p.y - 0.72 ), vec2( 0.2, 0.26 ), 0.03 ) * 0.9 );
  }
  // Een bank of een bed, met kussens.
  float back = blockAt( vec2( x, p.y - 0.36 ), vec2( 0.9, 0.42 ), 0.03 );
  float cushions = 1.0 - smoothstep( 0.2, 0.23, length( vec2( ( abs( x ) - 0.42 ) * 0.8, p.y - 0.72 ) ) );
  return max( back, cushions );
}
`;

const ROOM_LIGHT = /* glsl */`
  float seed = floor( vGlassRoom.x + 0.5 );
  float curtains = vGlassRoom.y;
  float isLit = step( 0.5, vGlassRoom.z );
  float style = floor( vGlassRoom.w + 0.5 );
  float isShed = step( 2.5, style );
  vec3 outward = inverseTransformDirection( normal, viewMatrix );
  vec3 along = normalize( cross( vec3( 0.0, 1.0, 0.0 ), outward ) );
  vec3 upward = cross( outward, along );
  vec2 at = vGlassAt.xy;
  vec2 most = vGlassAt.zw * 0.5;
  vec3 ray = vec3( dot( look, along ), dot( look, upward ), max( 0.04, - dot( look, outward ) ) );
  // Naar de zon toe, gezien vanuit het raam. z is naar buiten.
  vec3 sunward = vec3( dot( worldSun, along ), dot( worldSun, upward ), dot( worldSun, outward ) );
  vec3 sunHere = sun * RECIPROCAL_PI;
  float open = 4.0 * most.x * most.y * ( 1.0 - 0.75 * curtains );
  float brightness = 1.0 - 0.45 * isShed;

  // --- De kamer: een doos achter het raam ---
  vec3 low = vec3( - most.x - 0.35 - 1.3 * chance( seed, 1.0 ), - most.y - mix( 0.85, 0.95, chance( seed, 2.0 ) ), 0.0 );
  vec3 high = vec3( most.x + 0.35 + 1.3 * chance( seed, 3.0 ), most.y + 0.32, mix( 2.6 + 1.8 * chance( seed, 4.0 ), 1.7, isShed ) );
  vec3 safe = vec3( abs( ray.x ) < 0.0001 ? 0.0001 : ray.x, abs( ray.y ) < 0.0001 ? 0.0001 : ray.y, ray.z );
  vec3 far = ( mix( low, high, step( 0.0, safe ) ) - vec3( at, 0.0 ) ) / safe;
  float t = min( min( far.x, far.y ), far.z );
  vec3 hit = vec3( at, 0.0 ) + ray * t;
  vec3 lampAt = vec3( ( chance( seed, 5.0 ) - 0.5 ) * most.x, high.y - 0.62, high.z * 0.5 );
  const vec3 glow = vec3( 0.92, 0.7, 0.46 );
  vec3 color;
  vec3 facing;
  if ( t == far.z ) {
    facing = vec3( 0.0, 0.0, - 1.0 );
    color = paintOf( chance( seed, 6.0 ) );
    // Een deur, en een schilderij of een kast.
    float doorAt = mix( low.x + 0.55, high.x - 0.55, step( 0.5, chance( seed, 7.0 ) ) );
    float height = hit.y - low.y;
    color = mix( color, vec3( 0.62, 0.6, 0.55 ), blockAt( vec2( hit.x - doorAt, height - 1.02 ), vec2( 0.47, 1.05 ), 0.004 ) );
    color *= 1.0 - 0.45 * ( blockAt( vec2( hit.x - doorAt, height - 1.02 ), vec2( 0.4, 1.0 ), 0.01 ) - blockAt( vec2( hit.x - doorAt, height - 1.02 ), vec2( 0.385, 0.985 ), 0.01 ) );
    vec2 picture = vec2( hit.x - ( low.x + high.x ) * 0.5 - ( chance( seed, 8.0 ) - 0.5 ), height - 1.55 );
    vec2 frame = vec2( 0.2 + 0.2 * chance( seed, 9.0 ), 0.18 + 0.14 * chance( seed, 10.0 ) );
    vec3 art = mix( vec3( 0.55, 0.52, 0.45 ), paintOf( chance( seed, 11.0 ) ) * 0.5, smoothstep( 0.35, 0.6, placeNoise( vec3( picture * 7.0, seed ) ) ) );
    color = mix( color, mix( vec3( 0.06, 0.04, 0.025 ), art, blockAt( picture, frame - 0.025, 0.003 ) ), blockAt( picture, frame, 0.003 ) );
  } else if ( t == far.x ) {
    facing = vec3( - sign( safe.x ), 0.0, 0.0 );
    color = paintOf( chance( seed, 6.0 ) );
  } else if ( ray.y < 0.0 ) {
    facing = vec3( 0.0, 1.0, 0.0 );
    float board = floor( hit.x / 0.14 );
    color = vec3( 0.28, 0.16, 0.08 ) * ( 0.88 + 0.22 * chance( board, seed ) ) * ( 1.0 - 0.6 * smoothstep( 0.47, 0.5, abs( fract( hit.x / 0.14 ) - 0.5 ) ) );
  } else {
    facing = vec3( 0.0, - 1.0, 0.0 );
    color = vec3( 0.7, 0.68, 0.63 );
  }
  #ifdef RICH_ROOM
    // De wanden van een schuur zijn van planken, met gereedschap aan de muur.
    if ( isShed > 0.5 ) {
      float across = t == far.z ? hit.x : hit.z;
      float plank = across / 0.13;
      color = vec3( 0.2, 0.12, 0.065 ) * ( 0.6 + 0.6 * chance( floor( plank ), seed ) ) * ( 1.0 - 0.8 * smoothstep( 0.46, 0.48, abs( fract( plank ) - 0.5 ) ) );
      if ( t == far.z ) {
        vec2 tool = vec2( fract( hit.x / 0.31 ) - 0.5, hit.y - 0.05 ) * vec2( 0.31, 1.0 );
        float size = 0.25 + 0.2 * chance( floor( hit.x / 0.31 ), seed + 1.0 );
        color = mix( color, vec3( 0.1, 0.1, 0.11 ), max( blockAt( tool, vec2( 0.012, size ), 0.004 ), blockAt( tool + vec2( 0.0, size ), vec2( 0.07, 0.05 ), 0.01 ) ) * step( 0.35, chance( floor( hit.x / 0.31 ), seed ) ) );
      }
    }
  #endif
  // Licht dat door het raam naar binnen valt en verderop in de kamer minder wordt.
  vec3 daylight = ( sky * 0.5 + sun * max( 0.0, sunward.z ) * 0.07 ) * brightness * ( open / ( open + 0.8 + 1.6 * hit.z * hit.z ) * ( 0.55 + 0.45 * max( 0.0, - facing.z ) ) + 0.035 );
  vec3 toLamp = lampAt - hit;
  vec3 lamplight = isLit * glow * 1.5 * ( 0.35 + 0.65 * max( 0.0, dot( facing, normalize( toLamp ) ) ) ) / ( 0.5 + dot( toLamp, toLamp ) );
  vec3 inside = color * ( daylight + lamplight );
  // Een vlek zon op de vloer of de muur, in de vorm van het raam.
  if ( sunward.z > 0.02 ) {
    vec2 through = hit.xy + sunward.xy * hit.z / sunward.z;
    float patch_ = blockAt( through, most, 0.02 ) * blockAt( fract( ( through / vGlassAt.zw + 0.5 ) * vGlassSplit ) - 0.5, vec2( 0.47 ), 0.02 );
    inside += color * sunHere * brightness * patch_ * max( 0.0, dot( facing, vec3( sunward.xy, - sunward.z ) ) ) * ( 1.0 - curtains );
  }
  #ifdef RICH_ROOM
    vec2 middle = at + ray.xy * high.z * 0.55 / ray.z;
    if ( isShed < 0.5 && t * ray.z > high.z * 0.55 ) {
      vec3 toMiddle = lampAt - vec3( middle, high.z * 0.55 );
      vec3 cloth = clothOf( chance( seed, 21.0 ) ) * 0.45 * ( sky * 0.4 * open / ( open + 0.8 + 0.5 * high.z * high.z ) + 0.03 + isLit * glow / ( 0.6 + dot( toMiddle, toMiddle ) ) );
      inside = mix( inside, cloth * ( 0.75 + 0.5 * placeNoise( vec3( middle * 9.0, seed ) ) ), furnitureAt( middle - vec2( 0.0, low.y ), seed, style ) );
    }
  #endif
  // De lamp zelf: een kap aan een snoer.
  vec2 lampSeen = at + ray.xy * lampAt.z / ray.z - lampAt.xy;
  float shade = blockAt( lampSeen, vec2( 0.15 - lampSeen.y * 0.45, 0.09 ), 0.006 );
  inside = mix( inside, vec3( 0.04 ), blockAt( lampSeen - vec2( 0.0, 0.35 ), vec2( 0.004, 0.28 ), 0.002 ) );
  inside = mix( inside, mix( vec3( 0.3, 0.27, 0.22 ) * daylight * 2.0, glow * vec3( 1.0, 0.95, 0.85 ) * ( 2.6 - lampSeen.y * 9.0 ), isLit ), shade );

  // --- Gordijnen, met plooien ---
  float front = max( 0.0, sunward.z );
  vec2 hung = at + ray.xy * 0.2 / ray.z;
  // Van ver weg of schuin gezien is een plooi smaller dan een beeldpunt. Zonder dit gaat hij dan stippelen.
  float wideOne = min( 0.5, length( vec2( dFdx( hung.x ), dFdy( hung.x ) ) ) );
  if ( curtains > 0.0 ) {
    float pleats = 1.0 - smoothstep( 0.012, 0.04, wideOne );
    float wavy = placeNoise( vec3( hung.x * 7.0, seed, 1.0 ) );
    float fold = hung.x * 88.0 + wavy * 5.0 + sin( hung.y * 2.3 + seed ) * 0.5;
    float crest = 0.5 + 0.5 * sin( fold ) * pleats;
    float edge = most.x * 1.04 * ( 1.0 - curtains * 1.05 ) - 0.03 * smoothstep( 0.0, - most.y * 2.0, hung.y - most.y ) + 0.012 * crest;
    float soft = max( 0.004, wideOne );
    float hides = smoothstep( - soft, soft, abs( hung.x ) - edge );
    vec3 way = normalize( vec3( - cos( fold ) * 0.75 * pleats, 0.0, 1.0 ) );
    // De bovenrand van het raam houdt de zon tegen.
    vec2 lit = hung + sunward.xy * 0.2 / max( 0.05, sunward.z );
    float reached = blockAt( lit, most, 0.02 ) * step( 0.0, sunward.z );
    vec3 weave = clothOf( chance( seed, 12.0 ) ) * ( 0.93 + 0.14 * placeNoise( vec3( hung * vec2( 420.0, 300.0 ), 1.0 ) ) );
    vec3 cloth = weave * ( sunHere * reached * max( 0.0, dot( way, sunward ) ) + sky * 0.5 * mix( 0.3, 1.0, crest ) );
    // Aan de rand is de stof dubbel en dus donkerder.
    inside = mix( inside, cloth * mix( 0.72, 1.0, smoothstep( 0.0, 0.05 + wideOne, abs( hung.x ) - edge ) ), hides );
  }

  #ifdef RICH_ROOM
    // --- Vensterbank en dagkant ---
    vec2 side = ( sign( safe.xy ) * most - at ) / safe.xy;
    float niche = min( side.x, side.y );
    if ( niche * ray.z < 0.19 ) {
      vec3 rim = vec3( at, 0.0 ) + ray * niche;
      vec3 way = side.y < side.x ? vec3( 0.0, - sign( safe.y ), 0.0 ) : vec3( - sign( safe.x ), 0.0, 0.0 );
      vec2 lit = rim.xy + sunward.xy * rim.z / max( 0.05, sunward.z );
      float reached = blockAt( lit, most, 0.01 ) * step( 0.0, sunward.z );
      inside = mix( vec3( 0.72, 0.7, 0.65 ), vec3( 0.22, 0.14, 0.08 ), isShed ) * ( sunHere * reached * max( 0.0, dot( way, sunward ) ) + sky * ( 0.42 - 0.9 * rim.z ) );
    }
    // --- Spullen in de vensterbank ---
    vec2 row = at + ray.xy * 0.1 / ray.z;
    if ( abs( row.x ) < most.x && abs( row.y ) < most.y && style != 1.0 ) {
      float slot = floor( row.x / 0.3 + 0.5 );
      float kind = chance( seed + slot * 7.0, 13.0 );
      vec2 p = vec2( row.x - slot * 0.3 - ( chance( seed + slot, 14.0 ) - 0.5 ) * 0.1, row.y + most.y );
      float cover = 0.0;
      vec3 thing = vec3( 0.0 );
      float round_ = 0.0;
      if ( kind < 0.3 ) {
        // Een plant in een pot.
        for ( float leaf = 0.0; leaf < 11.0; leaf ++ ) {
          float turn = ( leaf - 5.0 ) * 0.24 + ( chance( seed + slot, leaf + 30.0 ) - 0.5 ) * 0.3;
          float long_ = 0.13 + 0.09 * chance( seed + slot, leaf + 50.0 );
          vec2 from = p - vec2( 0.0, 0.095 );
          // Een blad buigt door naar de punt toe.
          from.y += turn * turn * dot( from, from ) * 3.0;
          vec2 blade = vec2( dot( from, vec2( sin( turn ), cos( turn ) ) ) / long_, dot( from, vec2( cos( turn ), - sin( turn ) ) ) );
          float wide = 0.026 * sqrt( max( 0.0, blade.x ) ) * smoothstep( 1.0, 0.45, blade.x );
          if ( blade.x > 0.0 && abs( blade.y ) < wide ) {
            cover = 1.0;
            float vein = smoothstep( 0.0015, 0.0, abs( blade.y ) );
            thing = mix( vec3( 0.025, 0.06, 0.014 ), vec3( 0.07, 0.13, 0.03 ), chance( seed + slot, leaf + 70.0 ) ) * ( 0.8 + 0.5 * vein ) * ( 0.55 + 0.45 * blade.x );
            round_ = blade.y / wide * 0.7 + sin( turn ) * 0.4;
          }
        }
        float pot = blockAt( p - vec2( 0.0, 0.05 ), vec2( 0.045 + p.y * 0.16, 0.05 ), 0.002 );
        thing = mix( thing, mix( vec3( 0.42, 0.17, 0.08 ), vec3( 0.68 ), step( 0.5, chance( seed + slot, 15.0 ) ) ), pot );
        cover = max( cover, pot );
      } else if ( kind < 0.45 ) {
        // Een vaas of een fles.
        float belly = 0.018 + 0.034 * smoothstep( 0.17, 0.05, p.y ) * smoothstep( - 0.03, 0.05, p.y );
        cover = ( 1.0 - smoothstep( belly - 0.001, belly + 0.001, abs( p.x ) ) ) * step( p.y, 0.22 );
        thing = mix( vec3( 0.1, 0.2, 0.26 ), vec3( 0.13, 0.22, 0.08 ), step( 0.5, chance( seed + slot, 16.0 ) ) );
        round_ = p.x / belly;
      }
      vec3 way = normalize( vec3( round_, 0.25, sqrt( max( 0.02, 1.0 - round_ * round_ ) ) ) );
      vec2 lit = row + sunward.xy * 0.1 / max( 0.05, sunward.z );
      vec3 shown = thing * ( sunHere * max( 0.0, dot( way, sunward ) ) * blockAt( lit, most, 0.01 ) * step( 0.0, sunward.z ) + sky * ( 0.3 + 0.25 * way.z ) );
      inside = mix( inside, shown, cover );
    }
  #endif

  // --- Het glas ---
  vec2 split = ( at / vGlassAt.zw + 0.5 ) * vGlassSplit;
  float which = floor( split.x ) + floor( split.y ) * 5.0 + seed * 3.0;
  vec2 lean = ( vec2( chance( which, 17.0 ), chance( which, 18.0 ) ) - 0.5 ) * 0.022;
  // Glas is nooit helemaal vlak: het spiegelbeeld golft een beetje.
  float wave = placeNoise( vec3( at * 4.3, which ) );
  lean += vec2( placeNoise( vec3( at * 4.3 + vec2( 0.09, 0.0 ), which ) ) - wave, placeNoise( vec3( at * 4.3 + vec2( 0.0, 0.09 ), which ) ) - wave ) * 0.022;
  vec3 pane = normalize( outward + along * lean.x + upward * lean.y );
  float straight = clamp( - dot( look, pane ), 0.0, 1.0 );
  float once = 0.045 + 0.955 * pow( 1.0 - straight, 5.0 );
  // Dubbel glas spiegelt op allebei de ruiten.
  float gloss_ = 2.0 * once / ( 1.0 + once );
  vec3 bounce = reflect( look, pane );
  // Schuin of van ver weg past er veel spiegelbeeld in één beeldpunt. Zonder dit gaan smalle lijnen erin stippelen.
  vec3 seen = aroundFrom( vPlace, bounce, clamp( log2( length( fwidth( bounce ) ) * ${(PHOTO_SIZE / 2).toFixed(1)} ), 0.0, 5.0 ) );
  // Stof en regenvlekken, het meest langs de randen en onderaan.
  vec2 corner = abs( fract( split ) - 0.5 ) * 2.0;
  float dirt = ( 0.01 + 0.035 * isShed ) * ( 0.3 + 1.8 * placeNoise( vec3( at * 8.0, 3.0 ) ) * placeNoise( vec3( at * vec2( 90.0, 26.0 ), 3.0 ) ) ) + 0.05 * smoothstep( 0.82, 1.0, max( corner.x, corner.y ) ) * placeNoise( vec3( at * 40.0, 9.0 ) );
  outgoingLight = inside * vec3( 0.84, 0.88, 0.85 ) * ( 1.0 - gloss_ ) * ( 1.0 - dirt ) + seen * gloss_ + vec3( 0.6, 0.57, 0.5 ) * dirt * ( sunHere * front + sky );
  // De zon in de ruit.
  float peak = max( 0.0, dot( reflect( look, pane ), worldSun ) );
  outgoingLight += sun * min( 5.0, gloss_ * 60.0 * smoothstep( 0.9994, 0.9999, peak ) + gloss_ * 0.35 * pow( peak, 900.0 ) );
`;

let shared: THREE.MeshStandardMaterial | null = null;

/** Eén materiaal voor alle ramen. Wat per raam verschilt zit in de vorm, dus ramen kunnen samen in één keer getekend worden. */
function roomGlass(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  shared = new THREE.MeshStandardMaterial({ roughness: 0.1 });
  shared.name = 'raam';
  shared.defines = { ...shared.defines, ...surroundingsDefines(), ...(quality().tier !== 'laag' && { RICH_ROOM: '' }) };
  return finish(shared, {
    patches: 0,
    key: 'raam',
    extend: (shader) => {
      Object.assign(shader.uniforms, surroundingsUniforms(GARDEN_VIEW));
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 glassAt;\nattribute vec4 glassRoom;\nattribute vec2 glassSplit;\nvarying vec4 vGlassAt;\nvarying vec4 vGlassRoom;\nvarying vec2 vGlassSplit;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlassAt = glassAt;\nvGlassRoom = glassRoom;\nvGlassSplit = glassSplit;');
      ownLight(shader, ROOM_GLSL, ROOM_LIGHT);
    },
  });
}

/**
 * Het glas van een raam met een kamer erachter. Het vlak kijkt naar +z en het midden ligt op de oorsprong. Achter het glas
 * hoeft niets te staan: de kamer zit in de shader. Zet er één achter alle roeden, dan loopt de kamer door.
 */
export function windowPane({ width, height, columns = 1, rows = 1, style = 'woonkamer', seed = 1, curtains = 0.3, lit = false }: PaneOptions): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, height);
  const { position } = geometry.attributes;
  const each = (size: number, values: (i: number) => readonly number[]) =>
    new THREE.BufferAttribute(Float32Array.from({ length: position!.count * size }, (_, i) => values(Math.floor(i / size))[i % size]!), size);
  geometry.setAttribute('glassAt', each(4, (i) => [position!.getX(i), position!.getY(i), width, height]));
  geometry.setAttribute('glassRoom', each(4, () => [seed, curtains, lit ? 1 : 0, STYLES.indexOf(style)]));
  geometry.setAttribute('glassSplit', each(2, () => [columns, rows]));
  const pane = new THREE.Mesh(geometry, roomGlass());
  pane.name = 'ruit';
  pane.receiveShadow = true;
  return pane;
}

export interface FrameOptions {
  /** Buitenmaat van het kozijn. */
  width: number;
  height: number;
  /** Ramen naast elkaar, elk met een eigen lijst. */
  columns?: number;
  /** 2 geeft een bovenlicht. */
  rows?: 1 | 2;
  /** Dunne roeden binnen elk raam: zoveel ruiten naast en boven elkaar. */
  bars?: readonly [across: number, up: number];
  /** Kleur van het kozijn, en van de lijsten die daarin zitten. */
  color?: THREE.ColorRepresentation;
  sash?: THREE.ColorRepresentation;
  sill?: 'hardsteen' | 'tegel' | false;
  /** Zo ver steekt het kozijn voor de muur uit. */
  proud?: number;
}

/** Breedte van het kozijn, de stijl ertussen, de lijst van een raam en een roede. */
const WOOD = { frame: 0.062, mullion: 0.07, sash: 0.046, bar: 0.022 };
/** Zo ver ligt het glas voor de muur. Een kozijn op een dichte muur blijft zo netjes ervoor. */
const GLASS_AT = 0.014;

interface Light { x: number; y: number; width: number; height: number }

/** Waar in het kozijn de ramen komen. */
function lightsOf({ width, height, columns = 1, rows = 1 }: FrameOptions): Light[] {
  const { frame, mullion } = WOOD;
  const across = (width - 2 * frame - (columns - 1) * mullion) / columns;
  const inner = height - 2 * frame;
  const upper = rows === 2 ? (inner - mullion) * 0.27 : 0;
  const lower = rows === 2 ? inner - mullion - upper : inner;
  return Array.from({ length: columns }, (_, i) => {
    const x = -width / 2 + frame + across / 2 + i * (across + mullion);
    const bottom = { x, y: -height / 2 + frame + lower / 2, width: across, height: lower };
    return rows === 2 ? [bottom, { x, y: height / 2 - frame - upper / 2, width: across, height: upper }] : [bottom];
  }).flat();
}

/**
 * Een geschilderd houten kozijn met ramen, roeden, stopverf en een dorpel. Kijkt naar +z, met het midden van het kozijn op
 * de oorsprong en de muur op z = 0. Zit er een gat in de muur, zet het kozijn dan een stukje naar binnen.
 */
export function windowFrame(options: FrameOptions): THREE.Group {
  const { width, height, columns = 1, rows = 1, bars = [1, 1], color = '#e8e4d8', sash = color, sill = 'hardsteen', proud = 0.055 } = options;
  const { frame, mullion, sash: rail, bar } = WOOD;
  const root = new THREE.Group();
  root.name = 'kozijn';
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const paint = surface('geverfdHout', { tint: color });
  const inner = surface('geverfdHout', { tint: sash });
  /** Een balk van de muur tot `front`. */
  const beam = (material: THREE.Material, w: number, h: number, x: number, y: number, front: number, bevel = 0.005) => add(slab(w, h, front + 0.01, 'long', bevel), material, x, y, (front - 0.01) / 2);

  for (const side of [-1, 1]) {
    beam(paint, frame, height, side * (width - frame) / 2, 0, proud);
    beam(paint, width - 2 * frame, frame, 0, side * (height - frame) / 2, proud);
  }
  const lights = lightsOf(options);
  for (let i = 1; i < columns; i++) beam(paint, mullion, height - 2 * frame, (lights[(i - 1) * rows]!.x + lights[i * rows]!.x) / 2, 0, proud);
  if (rows === 2) for (const { x, y, width: w, height: h } of lights.filter((_, i) => i % 2 === 0)) beam(paint, w, mullion, x, y + h / 2 + mullion / 2, proud);

  const putty = plain('#cfc9ba', 0.75);
  for (const { x, y, width: w, height: h } of lights) {
    const front = proud - 0.016;
    for (const side of [-1, 1]) {
      beam(inner, rail, h - 0.006, x + side * (w - rail - 0.006) / 2, y, front);
      beam(inner, w - 2 * rail, rail, x, y + side * (h - rail - 0.006) / 2, front);
    }
    const [wide, tall] = [w - 2 * rail - 0.006, h - 2 * rail - 0.006];
    const [across, up] = [bars[0], h < 0.5 ? 1 : bars[1]];
    for (let i = 1; i < across; i++) beam(inner, bar, tall, x + (i / across - 0.5) * wide, y, front - 0.008, 0.004);
    for (let i = 1; i < up; i++) beam(inner, wide, bar, x, y + (i / up - 0.5) * tall, front - 0.009, 0.004);
    if (quality().tier === 'laag') continue;
    // Stopverf: een schuin randje tussen het glas en de lijst.
    const strip = 0.011;
    for (const side of [-1, 1]) {
      add(slab(strip, tall, strip, 'long', 0.003), putty, x + side * (wide - strip * 0.6) / 2, y, GLASS_AT + 0.004).rotation.y = -side * 0.7;
      add(slab(wide, strip, strip, 'long', 0.003), putty, x, y + side * (tall - strip * 0.6) / 2, GLASS_AT + 0.004).rotation.x = side * 0.7;
    }
  }

  const under = -height / 2;
  if (sill === 'hardsteen') {
    // Iets schuin, dan loopt de regen eraf. De voorkant steekt over en laat het water los van de muur vallen.
    add(slab(width + 0.1, 0.045, proud + 0.055, 'flat', 0.006), surface('hardsteen'), 0, under - 0.024, (proud + 0.035) / 2).rotation.x = 0.07;
  } else if (sill === 'tegel') {
    const count = Math.round((width + 0.06) / 0.105);
    const each = (width + 0.06) / count;
    const glazed = plain('#3b1f17', 0.16, 0, { patches: 0.25 });
    for (let i = 0; i < count; i++) add(slab(each - 0.006, 0.022, proud + 0.055, 'flat', 0.007), glazed, (i + 0.5) * each - (width + 0.06) / 2, under - 0.016, (proud + 0.035) / 2).rotation.x = 0.2;
    add(slab(width + 0.06, 0.03, proud, 'flat', 0.002), plain('#9b9588', 0.95), 0, under - 0.034, proud / 2 - 0.012);
  }
  return root;
}

export type WindowOptions = FrameOptions & Pick<PaneOptions, 'style' | 'seed' | 'curtains' | 'lit'>;

/** Een heel raam: kozijn met het glas en de kamer erachter. Zelfde plek en richting als `windowFrame`. */
export function buildWindow({ style, seed, curtains, lit, ...frame }: WindowOptions): THREE.Group {
  const { width, height, columns = 1, rows = 1, bars = [1, 1] } = frame;
  const root = windowFrame(frame);
  root.name = 'raam';
  const pane = windowPane({
    width: width - WOOD.frame * 2, height: height - WOOD.frame * 2, columns: columns * bars[0], rows: rows * bars[1],
    ...(style && { style }), ...(seed !== undefined && { seed }), ...(curtains !== undefined && { curtains }), ...(lit !== undefined && { lit }),
  });
  pane.position.z = GLASS_AT;
  root.add(pane);
  return root;
}

export interface GlassOptions {
  tint?: THREE.ColorRepresentation;
  /** Vuil op het glas, van 0 (net gelapt) tot 1 (een oude kas). */
  dirt?: number;
}

const clear = new Map<string, THREE.MeshStandardMaterial>();

/** Doorzichtig glas, voor een lantaarn, een kas of een bak met zaailingen. Je ziet de spiegeling, het vuil en wat erachter staat. */
export function clearGlass({ tint = '#eef5f0', dirt = 0.2 }: GlassOptions = {}): THREE.MeshStandardMaterial {
  const key = `${new THREE.Color(tint).getHexString()} ${dirt}`;
  const known = clear.get(key);
  if (known) return known;
  const material = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.1, side: THREE.DoubleSide, transparent: true, forceSinglePass: true, depthWrite: false, fog: false });
  material.name = 'glas';
  // De spiegeling komt er helemaal bij, en alleen vuil en kleur houden tegen wat erachter staat.
  Object.assign(material, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  material.defines = { ...material.defines, ...surroundingsDefines() };
  finish(material, {
    patches: 0,
    key: 'glas',
    extend: (shader) => {
      Object.assign(shader.uniforms, surroundingsUniforms(GARDEN_VIEW), { glassDirt: { value: dirt } });
      ownLight(shader, `uniform float glassDirt;\n${SURROUNDINGS_GLSL}`, /* glsl */`
        vec3 outward = inverseTransformDirection( normal, viewMatrix );
        float wave = placeNoise( vPlace * 5.0 );
        vec3 pane = normalize( outward + ( vec3( wave, placeNoise( vPlace * 5.0 + 7.0 ), placeNoise( vPlace * 5.0 + 13.0 ) ) - 0.5 ) * 0.03 );
        float straight = clamp( - dot( look, pane ), 0.0, 1.0 );
        float gloss_ = 0.05 + 0.95 * pow( 1.0 - straight, 5.0 );
        vec3 bounce = reflect( look, pane );
        float specks = placeNoise( vPlace * vec3( 60.0, 14.0, 60.0 ) ) * 0.5 + placeNoise( vPlace * 7.0 ) * 0.5;
        float film = glassDirt * ( 0.05 + 0.3 * smoothstep( 0.45, 0.8, specks ) );
        vec3 lightOn = sun * RECIPROCAL_PI * ( 0.35 + 0.65 * max( 0.0, dot( outward, worldSun ) ) ) + sky * 0.8;
        outgoingLight = aroundFrom( vPlace, bounce, 0.5 ) * gloss_ + vec3( 0.5, 0.5, 0.44 ) * film * lightOn + sun * gloss_ * 0.6 * pow( max( 0.0, dot( bounce, worldSun ) ), 700.0 );
        diffuseColor.a = coverOf( outgoingLight, gloss_ + film + ( 1.0 - dot( diffuseColor.rgb, vec3( 0.333 ) ) ) * 0.8 );`);
    },
  });
  clear.set(key, material);
  return material;
}

let outlook: THREE.MeshStandardMaterial | null = null;

/** Een ruit van binnen gezien: daarachter ligt de tuin, licht en onscherp. Voor een rechtop staand vlak op een dichte muur. */
export function gardenGlass(): THREE.MeshStandardMaterial {
  if (outlook) return outlook;
  outlook = new THREE.MeshStandardMaterial({ roughness: 0.1 });
  outlook.name = 'uitzicht';
  outlook.defines = { ...outlook.defines, ...surroundingsDefines() };
  return finish(outlook, {
    patches: 0,
    key: 'uitzicht',
    extend: (shader) => {
      Object.assign(shader.uniforms, surroundingsUniforms(GARDEN_VIEW));
      ownLight(shader, SURROUNDINGS_GLSL, /* glsl */`
        vec3 outward = inverseTransformDirection( normal, viewMatrix );
        float gloss_ = 0.08 + 0.92 * pow( 1.0 - clamp( - dot( look, outward ), 0.0, 1.0 ), 5.0 );
        vec2 wobble = vec2( placeNoise( vPlace * 4.0 ), placeNoise( vPlace * 4.0 + 5.0 ) ) - 0.5;
        // Elk raam kijkt vanaf het huis de tuin in, ook als er aan die kant van het huis geen tuin is.
        vec3 along = normalize( cross( vec3( 0.0, 1.0, 0.0 ), outward ) );
        vec3 way = normalize( vec3( dot( look, outward ), look.y + wobble.y * 0.012, - dot( look, along ) + wobble.x * 0.012 ) );
        #ifdef HAS_SURROUNDINGS
          vec3 garden = aroundFrom( vec3( aroundWalls.z, vPlace.y, ( aroundWalls.y + aroundWalls.w ) * 0.5 ), way, 2.2 );
        #else
          float bushes = placeNoise( vec3( way.z * 7.0, way.y * 9.0, 1.0 ) ) * 0.6 + placeNoise( vec3( way.z * 19.0, way.y * 21.0, 2.0 ) ) * 0.4;
          vec3 garden = mix( vec3( 0.2, 0.26, 0.08 ), vec3( 0.05, 0.09, 0.025 ) + vec3( 0.2, 0.24, 0.07 ) * bushes, smoothstep( - 0.12, 0.0, way.y + bushes * 0.05 ) );
          garden = mix( garden, skyAround( way, 0.1 ), smoothstep( 0.16, 0.3, way.y + ( bushes - 0.5 ) * 0.22 ) );
        #endif
        outgoingLight = garden * 1.7 * ( 1.0 - gloss_ ) + sky * 0.12 * gloss_;`);
    },
  });
}
