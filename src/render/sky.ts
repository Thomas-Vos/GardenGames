import * as THREE from 'three';
import { WORLD } from './surface';

/** Warm licht in de late middag, van rechtsvoor. Zo hangt het bord aan de schutting in de zon. */
export const SUN = new THREE.Vector3(3.6, 8.2, 7).normalize();
WORLD.sunDirection.value.copy(SUN);

/**
 * Kleur van heldere lucht. Hoe lager je kijkt, hoe meer lucht ertussen zit: eerst wordt het blauw lichter en aan
 * de horizon bijna wit. Dezelfde functie kleurt de nevel over verre huizen, zodat die in de lucht overgaan.
 */
export const AIR_GLSL = /* glsl */`
vec3 clearAir( vec3 dir, vec3 sun ) {
  float mass = 1.0 / ( max( dir.y, 0.0 ) + 0.075 );
  float toSun = dot( dir, sun );
  vec3 blue = 1.0 - exp( - vec3( 0.062, 0.146, 0.33 ) * mass );
  vec3 color = blue * vec3( 1.06, 0.95, 0.96 ) * ( 0.82 + 0.18 * toSun * toSun );
  // Stof en vocht vangen het warme licht rond de zon, laag boven de grond het meest.
  float glow = 1.72 - 1.7 * toSun;
  float around = 0.0046 / ( glow * sqrt( glow ) );
  return color + vec3( 1.0, 0.92, 0.8 ) * around * ( 0.5 + 0.5 * min( 1.0, mass * 0.12 ) );
}`;

/** De wolkenkaart is een schijf: in het midden recht omhoog, aan de rand de horizon. Zo is elk stuk lucht even scherp. */
const EDGE = 0.97;

const VERTEX = /* glsl */`
varying vec2 at;
void main() { at = position.xy; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** Ruis in de ruimte die op zichzelf aansluit. Rood: bolle klodders. Groen: fijnere. Blauw: nog fijner. Alfa: vloeiend. */
const NOISE = /* glsl */`
varying vec2 at;
uniform float layer;
uvec3 mixBits( uvec3 v ) {
  v = v * 1664525U + 1013904223U;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16U;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 random( vec3 cell, float period ) { return vec3( mixBits( uvec3( mod( cell, period ) ) + 7U ) >> 8U ) / 16777216.0; }
float blobs( vec3 p, float period ) {
  p *= period;
  vec3 i = floor( p ), f = fract( p );
  float nearest = 1.0;
  for ( int z = - 1; z <= 1; z ++ ) for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
    vec3 g = vec3( x, y, z );
    vec3 r = g + random( i + g, period ) - f;
    nearest = min( nearest, dot( r, r ) );
  }
  return 1.0 - sqrt( nearest );
}
float smoothNoise( vec3 p, float period ) {
  p *= period;
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float s = 0.0;
  for ( int k = 0; k < 8; k ++ ) {
    vec3 c = vec3( k & 1, ( k >> 1 ) & 1, k >> 2 );
    vec3 w = mix( 1.0 - f, f, c );
    s += w.x * w.y * w.z * random( i + c, period ).x;
  }
  return s;
}
void main() {
  vec3 p = vec3( at * 0.5 + 0.5, layer );
  float soft = smoothNoise( p, 4.0 ) * 0.5 + smoothNoise( p, 8.0 ) * 0.25 + smoothNoise( p + 0.37, 16.0 ) * 0.15 + smoothNoise( p + 0.71, 32.0 ) * 0.1;
  gl_FragColor = vec4( blobs( p, 4.0 ) * 0.65 + blobs( p, 9.0 ) * 0.35, blobs( p, 10.0 ) * 0.65 + blobs( p, 20.0 ) * 0.35, blobs( p, 24.0 ), soft );
}`;
const NOISE_SIZE = 48;

/**
 * Rekent één keer uit hoe de wolken eruitzien: per richting lopen we door de laag met stapelwolken en meten we
 * hoeveel zon elk stukje haalt. Rood: zonlicht. Groen: licht van de hemel. Blauw: sluierwolken. Alfa: dekking.
 */
const CLOUDS = /* glsl */`
varying vec2 at;
uniform mediump sampler3D noiseMap;
uniform vec3 worldSun;
const float BASE = 1.0;
const float TOP = 1.85;
float remap( float v, float low, float high ) { return clamp( ( v - low ) / ( high - low ), 0.0, 1.0 ); }
float cover( vec2 p ) {
  float big = texture( noiseMap, vec3( p * 0.075, 0.31 ) ).a;
  float small = texture( noiseMap, vec3( p * 0.24 + 0.4, 0.77 ) ).a;
  return smoothstep( 0.5, 0.68, big * 0.5 + small * 0.55 );
}
float density( vec3 p, bool fine ) {
  float up = ( p.y - BASE ) / ( TOP - BASE );
  if ( up < 0.0 || up > 1.0 ) return 0.0;
  float c = cover( p.xz );
  if ( c <= 0.0 ) return 0.0;
  // Vlak van onderen, bol van boven. In het midden van een wolk komt hij hoger dan aan de rand.
  float shape = smoothstep( 0.0, 0.07, up ) * smoothstep( 1.0, 0.25, up / max( 0.05, c ) );
  float d = shape * c;
  float lumps = texture( noiseMap, p * vec3( 0.42, 0.55, 0.42 ) ).r;
  d = remap( d, ( 1.0 - lumps ) * 0.85, 1.0 );
  if ( d <= 0.0 || ! fine ) return d;
  float puffs = texture( noiseMap, p * vec3( 0.9, 1.0, 0.9 ) + 0.17 ).g;
  float wisps = texture( noiseMap, p * vec3( 1.7, 1.9, 1.7 ) + 0.53 ).b;
  return remap( d, ( 1.0 - puffs * 0.62 - wisps * 0.38 ) * 0.6 * ( 1.0 - d * 0.5 ), 0.8 );
}
void main() {
  vec2 s = at / ${EDGE};
  float r2 = dot( s, s );
  vec3 dir = vec3( 2.0 * s.x, 1.0 - r2, 2.0 * s.y ) / ( 1.0 + r2 );
  gl_FragColor = vec4( 0.0 );
  if ( dir.y < 0.012 ) return;

  // Sluierwolken: langgerekte vegen op grote hoogte.
  vec2 high = dir.xz / ( dir.y + 0.05 ) * 0.34;
  // Golvende winden trekken er krullen in.
  vec2 bend = sin( high.yx * 4.1 + vec2( 0.4, 2.1 ) ) * 0.09 + sin( high.yx * 9.7 + sin( high * 5.3 ) * 1.4 ) * 0.035;
  vec2 q = mat2( 0.82, 0.57, - 0.57, 0.82 ) * ( high + bend );
  float strands = texture( noiseMap, vec3( q * vec2( 0.28, 2.1 ), 0.2 ) ).a * 0.6 + texture( noiseMap, vec3( q * vec2( 0.7, 5.3 ), 0.5 ) ).a * 0.4;
  float veil = smoothstep( 0.44, 0.78, strands ) * smoothstep( 0.4, 0.62, texture( noiseMap, vec3( high * 0.17 + 0.2, 0.9 ) ).a );
  float wisps = veil * 0.55 * smoothstep( 0.03, 0.3, dir.y );

  float t = BASE / dir.y, end = min( TOP / dir.y, t + 12.0 );
  // Grote stappen door de lege lucht, kleine zodra er een wolk begint.
  float small = STEP * ( 1.0 + t * 0.1 );
  int close = 0;
  t += small * 4.0 * fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  float through = 1.0, sunny = 0.0, hazy = 0.0;
  for ( int i = 0; i < 200 && t < end; i ++ ) {
    vec3 p = dir * t;
    if ( close == 0 ) {
      if ( density( p, false ) <= 0.0 ) { t += small * 4.0; continue; }
      close = 8;
      t -= small * 3.0;
      continue;
    }
    t += small;
    float d = density( p, true );
    if ( d <= 0.0 ) { close --; continue; }
    close = 8;
    float shade = 0.0, reach = 0.04;
    for ( int k = 0; k < 5; k ++ ) {
      shade += density( p + worldSun * reach, k < 2 ) * reach;
      reach *= 1.8;
    }
    // Licht kaatst binnen in een wolk rond, dus ook dikke stukken worden nooit zwart.
    float sun = exp( - shade * 10.0 ) * 0.62 + exp( - shade * 2.8 ) * 0.28 + exp( - shade * 0.7 ) * 0.1;
    // Dunne randen kaatsen minder terug dan de volle wolk erachter.
    sun *= 0.6 + 0.4 * ( 1.0 - exp( - d * 8.0 ) );
    float height = ( p.y - BASE ) / ( TOP - BASE );
    float part = 1.0 - exp( - d * small * 22.0 );
    sunny += through * part * sun;
    hazy += through * part * ( 0.4 + 0.6 * height );
    through *= 1.0 - part;
    if ( through < 0.01 ) break;
  }
  gl_FragColor = vec4( sunny, hazy, wisps, 1.0 - through );
}`;

/** Wolken schuiven traag heen en weer. Zo langzaam dat je het omkeren nooit ziet, en de kaart raakt nooit op. */
const SKY = /* glsl */`
uniform sampler2D cloudMap;
uniform vec3 worldSun;
uniform float worldTime;
${AIR_GLSL}
vec3 skyLight( vec3 dir ) {
  vec3 color = clearAir( dir, worldSun );
  float up = max( dir.y, 0.0 );
  if ( dir.y > 0.0 ) {
    vec3 moved = normalize( vec3( dir.xz + sin( worldTime * 0.004 ) * vec2( 0.7, 0.3 ) * up, up ) );
    vec4 cloud = texture2D( cloudMap, moved.xy / ( 1.0 + moved.z ) * ${(EDGE / 2).toFixed(3)} + 0.5 );
    float toSun = max( dot( dir, worldSun ), 0.0 );
    float forward = 0.86 + 0.5 * pow( toSun, 4.0 ) + 1.6 * pow( toSun, 40.0 );
    // Ver weg liggen de wolken achter de nevel.
    float clear = 1.0 - exp( - up * 9.0 );
    vec3 lit = vec3( 1.5, 1.33, 1.1 ) * cloud.r * forward + vec3( 0.4, 0.5, 0.66 ) * cloud.g;
    color += vec3( 0.75, 0.72, 0.68 ) * cloud.b * ( 0.5 + 0.5 * forward ) * ( 1.0 - cloud.a );
    color = color * ( 1.0 - cloud.a * clear ) + lit * clear;
  }
  // Onder de horizon ligt gras in de zon, dat warm groen licht terugkaatst.
  return mix( color, vec3( 0.2, 0.22, 0.1 ), smoothstep( 0.02, - 0.06, dir.y ) );
}`;

/** Tekent één vlak dat het hele doel vult. */
function fill(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget, layer = 0): void {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target, layer);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(before);
  quad.geometry.dispose();
}

/** De wolken van deze dag. Kost een paar honderdste seconde en hoeft maar één keer per tekenaar. */
export function bakeClouds(renderer: THREE.WebGLRenderer, size: number, step: number): THREE.WebGLRenderTarget {
  const noise = new THREE.WebGL3DRenderTarget(NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, {
    depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  noise.texture.wrapR = THREE.RepeatWrapping;
  const flat = { vertexShader: VERTEX, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending };
  const grain = new THREE.ShaderMaterial({ ...flat, fragmentShader: NOISE, uniforms: { layer: { value: 0 } } });
  for (let layer = 0; layer < NOISE_SIZE; layer++) {
    grain.uniforms.layer!.value = (layer + 0.5) / NOISE_SIZE;
    fill(renderer, grain, noise, layer);
  }
  const clouds = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  const material = new THREE.ShaderMaterial({
    ...flat, fragmentShader: CLOUDS, defines: { STEP: step.toFixed(4) },
    uniforms: { noiseMap: { value: noise.texture }, worldSun: WORLD.sunDirection },
  });
  fill(renderer, material, clouds);
  grain.dispose();
  material.dispose();
  noise.dispose();
  return clouds;
}

/** De hemel op een bol om de camera. `sunDisc` tekent de zon zelf, en die hoort niet in het licht van de omgeving. */
/** Zoveel van de kleur van hemel en grond zit er in het licht dat ze geven. Hun helderheid blijft gelijk. */
const LIGHT_COLOR = 0.6;

export function skyMaterial(clouds: THREE.Texture, sunDisc: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    defines: sunDisc ? { SUN_DISC: '' } : { PLAIN_LIGHT: '' },
    uniforms: { worldSun: WORLD.sunDirection, worldTime: sunDisc ? WORLD.time : { value: 0 }, cloudMap: { value: clouds } },
    vertexShader: /* glsl */`
      varying vec3 direction;
      void main() {
        direction = position;
        // Altijd rond de camera en zo ver weg als kan.
        gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
        gl_Position.z = gl_Position.w * 0.999999;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 direction;
      ${SKY}
      void main() {
        vec3 dir = normalize( direction );
        vec3 color = skyLight( dir );
        #ifdef SUN_DISC
          color += vec3( 60.0, 48.0, 32.0 ) * smoothstep( 0.99985, 0.99996, dot( dir, worldSun ) );
        #else
          // Een oog went aan de kleur van het licht. Zonder dit is steen in de schaduw paarsblauw en krijgt elke voeg een gele rand.
          color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, ${LIGHT_COLOR.toFixed(2)} );
        #endif
        gl_FragColor = vec4( color, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Een verloop zonder strepen: elk punt krijgt een klein beetje eigen afronding.
        gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
      }`,
  });
}

/** Het licht van de hele hemel, als omgeving voor alle materialen. Elke tekenaar heeft zijn eigen kopie nodig. */
function skyEnvironment(renderer: THREE.WebGLRenderer, clouds?: THREE.Texture): THREE.Texture {
  // Een omgeving is wazig, dus zonder kaart is een kleintje genoeg.
  const own = clouds ? null : bakeClouds(renderer, 256, 0.08);
  const generator = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial(clouds ?? own!.texture, false));
  dome.frustumCulled = false;
  scene.add(dome);
  const { texture } = generator.fromScene(scene, 0, 0.1, 100);
  generator.dispose();
  own?.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return texture;
}

/** Kan deze videokaart naar kommagetallen tekenen? Zonder dat is er geen nabewerking en geen licht uit een hemelplaatje. */
export const drawsFloats = (renderer: THREE.WebGLRenderer): boolean =>
  renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');

const SKY_LAMP = 'hemellamp';

/** Zet het licht van de hemel in `scene`. Roep dit opnieuw aan als de videokaart alles kwijt is. */
export function lightFromSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, clouds?: THREE.Texture): void {
  if (drawsFloats(renderer)) {
    scene.environment?.dispose();
    scene.environment = skyEnvironment(renderer, clouds);
  } else if (!scene.getObjectByName(SKY_LAMP)) {
    // Ongeveer even licht als de echte hemel, anders is het in de schaduw pikzwart.
    const lamp = new THREE.HemisphereLight('#a9cbf0', '#8f8f68', 1.85 * scene.environmentIntensity);
    lamp.name = SKY_LAMP;
    scene.add(lamp);
  }
}
