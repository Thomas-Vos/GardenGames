import * as THREE from 'three';
import { AIR_FRAGMENT, CALM_FRAGMENT, DEPTH_GLSL } from './air';
import { EXPOSURE, FILM_GLSL } from './film';
import { SPREAD_GLSL, squeezedTarget, useSqueezedLight } from './haze';
import type { Step } from './sharpness';
import { WORLD } from './surface';

const VERTEX = /* glsl */`
varying vec2 at;
void main() { at = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string | number> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

const buffer = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

const BLOOM_LEVELS = 5;
/** Zoveel richtingen en stappen zoekt de omgevingsschaduw af, en zoveel metingen nemen de zonnestralen. De korrel die dat geeft, wordt daarna weggeveegd. */
const [SLICES, STEPS, SHAFTS] = [2, 3, 8];

/** Nabewerking: het beeld wordt eerst met echte lichtsterktes getekend, en daarna ontwikkeld zoals een foto. */
export class Post {
  private readonly target = squeezedTarget();
  private readonly glow = Array.from({ length: BLOOM_LEVELS }, buffer);
  private readonly air = [buffer(), buffer()] as const;
  private readonly soft = buffer();
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();
  /**
   * Zo groot is het getekende beeld, als deel van het beeld op de pagina. Het ontwikkelen rekt het op. Het beeld op de
   * pagina zelf kleiner maken kan ook, maar dan staat alles een vijfde seconde stil.
   */
  share = 1;
  private hasAir = true;
  private hasLens = true;

  /** Wat de stappen over de camera moeten weten. */
  private readonly view = {
    depthMap: { value: this.target.depthTexture },
    lens: { value: new THREE.Vector2() },
    range: { value: new THREE.Vector2() },
  };

  private readonly look = pass(AIR_FRAGMENT, {
    ...this.view, sunMap: { value: null }, toSunMap: { value: new THREE.Matrix4() }, sunInView: { value: new THREE.Vector3() }, pixels: { value: 1 },
  }, { SLICES, STEPS, OCCLUSION: '', SHAFTS });

  private readonly calm = pass(CALM_FRAGMENT, { source: { value: null }, way: { value: new THREE.Vector2() } });

  /** Net als een echte lens: wat tegen de camera aan hangt en wat heel ver weg staat, is een tikje onscherp. Een muur waar je langs loopt niet. */
  private readonly blur = pass(/* glsl */`
    varying vec2 at;
    ${DEPTH_GLSL}
    uniform sampler2D source;
    uniform vec2 texel;
    float unsharp( float z ) { return max( smoothstep( 0.24, 0.1, z ), smoothstep( 15.0, 45.0, z ) * 0.3 ); }
    void main() {
      vec4 sum = vec4( 0.0 );
      float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
      for ( int i = 0; i < 12; i ++ ) {
        float r = sqrt( ( float( i ) + 0.5 ) / 12.0 ), a = float( i ) * 2.3999632 + turn;
        vec2 uv = at + vec2( cos( a ), sin( a ) ) * r * texel * 7.0;
        // Een scherp ding vloeit nooit uit over zijn omgeving.
        float w = clamp( ( unsharp( metresAt( texture2D( depthMap, uv ).r ) ) - r ) * 6.0 + 1.0, 0.0, 1.0 );
        sum += vec4( texture2D( source, uv ).rgb, 1.0 ) * w;
      }
      gl_FragColor = vec4( sum.rgb / max( sum.a, 0.001 ), sum.a / 12.0 );
    }`, { ...this.view, source: { value: this.target.texture }, texel: { value: new THREE.Vector2() } });

  /** Verkleint, en houdt bij de eerste stap alleen over wat echt fel is: de zon, glinsteringen en lampen. */
  private readonly down = pass(/* glsl */`
    varying vec2 at;
    uniform sampler2D source;
    uniform vec2 texel;
    uniform float first;
    ${SPREAD_GLSL}
    vec3 take( vec2 o ) {
      vec3 c = texture2D( source, at + o * texel ).rgb;
      if ( first < 0.5 ) return c;
      c = min( spreadLight( c ), vec3( 30.0 ) );
      float l = max( c.r, max( c.g, c.b ) );
      return c * smoothstep( 1.6, 4.0, l ) / ( 1.0 + l * 0.08 );
    }
    void main() {
      vec3 c = take( vec2( 0.0 ) ) * 0.25;
      for ( int i = 0; i < 4; i ++ ) {
        vec2 s = vec2( i % 2 == 0 ? - 1.0 : 1.0, i < 2 ? - 1.0 : 1.0 );
        c += take( s ) * 0.125 + take( s.x > 0.0 ? vec2( 2.0 * s.y, 0.0 ) : vec2( 0.0, 2.0 * s.y ) ) * 0.0625;
      }
      gl_FragColor = vec4( c, 1.0 );
    }`, { source: { value: null }, texel: { value: new THREE.Vector2() }, first: { value: 0 } });

  private readonly up = pass(/* glsl */`
    varying vec2 at;
    uniform sampler2D source;
    uniform vec2 texel;
    void main() {
      vec3 c = vec3( 0.0 );
      for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ )
        c += texture2D( source, at + vec2( x, y ) * texel ).rgb * float( ( 2 - abs( x ) ) * ( 2 - abs( y ) ) ) / 16.0;
      gl_FragColor = vec4( c, 1.0 );
    }`, { source: { value: null }, texel: { value: new THREE.Vector2() } });

  private readonly develop = pass(/* glsl */`
    varying vec2 at;
    ${DEPTH_GLSL}
    uniform sampler2D source;
    uniform sampler2D glow;
    uniform sampler2D air;
    uniform sampler2D soft;
    uniform vec2 texel;
    uniform vec3 sunInView;
    uniform vec3 sunColor;
    uniform float exposure;
    uniform float seed;
    ${FILM_GLSL}
    ${SPREAD_GLSL}
    float random( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
    /** Van half naar heel: van de vier dichtstbijzijnde metingen tellen die op dezelfde afstand het meest. */
    vec4 airAt( float z ) {
      vec2 p = at * vec2( textureSize( source, 0 ) ) * 0.5 - 0.25;
      vec2 f = fract( p );
      ivec2 i = ivec2( floor( p ) ), last = textureSize( air, 0 ) - 1;
      vec4 sum = vec4( 0.0 );
      float total = 0.0;
      for ( int k = 0; k < 4; k ++ ) {
        ivec2 o = ivec2( k & 1, k >> 1 );
        vec4 there = texelFetch( air, clamp( i + o, ivec2( 0 ), last ), 0 );
        vec2 w = mix( 1.0 - f, f, vec2( o ) ) + 0.02;
        float weight = w.x * w.y / ( 0.004 + abs( there.g - z ) / z );
        sum += there * weight;
        total += weight;
      }
      return sum / total;
    }
    void main() {
      // Verscherpen, maar niet waar het contrast al hoog is: daar zou een lichte rand ontstaan.
      vec4 drawn = texture2D( source, at );
      vec3 here = drawn.rgb;
      vec3 a = texture2D( source, at + vec2( texel.x, 0.0 ) ).rgb, b = texture2D( source, at - vec2( texel.x, 0.0 ) ).rgb;
      vec3 c = texture2D( source, at + vec2( 0.0, texel.y ) ).rgb, d = texture2D( source, at - vec2( 0.0, texel.y ) ).rgb;
      vec3 low = min( here, min( min( a, b ), min( c, d ) ) ), high = max( here, max( max( a, b ), max( c, d ) ) );
      vec3 room = sqrt( clamp( min( low, 1.0 - high ) / max( high, vec3( 0.001 ) ), 0.0, 1.0 ) );
      float w = - 0.13 * min( room.r, min( room.g, room.b ) );
      vec3 color = max( ( here + ( a + b + c + d ) * w ) / ( 1.0 + 4.0 * w ), vec3( 0.0 ) );
      #ifdef LENS
        vec4 blurred = texture2D( soft, at );
        color = mix( color, blurred.rgb, smoothstep( 0.0, 0.6, blurred.a ) );
      #endif
      color = spreadLight( color );

      #ifdef AIR
        vec4 around = airAt( metresAt( texture2D( depthMap, at ).r ) );
        // Lichte dingen kaatsen licht de hoeken in, dus daar wordt het minder donker.
        vec3 pale = clamp( color * 0.8, 0.0, 0.85 );
        vec3 open = max( vec3( around.r ), ( ( around.r * ( 2.0404 * pale - 0.3324 ) - 4.7951 * pale + 0.6417 ) * around.r + 2.7552 * pale + 0.6903 ) * around.r );
        // Alfa komt uit shadeShare.
        color *= mix( vec3( 1.0 ), open, ( 1.0 - around.a ) * clamp( drawn.a, 0.0, 1.0 ) );
        // Stofjes in de lucht kaatsen vooral vooruit: je ziet de stralen als je naar de zon toe kijkt.
        vec3 ray = normalize( vec3( ( at * 2.0 - 1.0 ) * lens, - 1.0 ) );
        float toSun = 1.0 + 0.49 - 1.4 * dot( ray, sunInView );
        color += sunColor * around.b * 0.00036 / ( toSun * sqrt( toSun ) );
      #endif
      #ifdef LENS
        color += texture2D( glow, at ).rgb * 0.1;
      #endif
      vec2 off = at - 0.5;
      color *= 1.0 - dot( off, off ) * 0.3;
      color = filmCurve( color * exposure );
      gl_FragColor = linearToOutputTexel( vec4( color, 1.0 ) );
      gl_FragColor.rgb += ( random( gl_FragCoord.xy + seed ) + random( gl_FragCoord.xy + seed + 17.0 ) - 1.0 ) / 170.0;
    }`, {
    ...this.view, source: { value: this.target.texture }, glow: { value: this.glow[0]!.texture }, air: { value: this.air[0].texture }, soft: { value: this.soft.texture },
    texel: { value: new THREE.Vector2() }, sunInView: this.look.uniforms.sunInView!, sunColor: WORLD.sunColor, exposure: { value: EXPOSURE }, seed: { value: 0 },
  }, { AIR: '', LENS: '' });

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly sun: THREE.DirectionalLight) {
    this.quad.frustumCulled = false;
    useSqueezedLight();
  }

  /** Zet dure onderdelen aan of uit. */
  use({ shafts = true, occlusion = true, samples = 4, lens = true }: Step): void {
    const { look, develop, target } = this;
    if (this.hasAir === (shafts || occlusion) && this.hasLens === lens && 'SHAFTS' in look.defines === shafts && 'OCCLUSION' in look.defines === occlusion && samples === target.samples) return;
    this.hasAir = shafts || occlusion;
    this.hasLens = lens;
    target.resolveDepthBuffer = this.hasAir || lens;
    look.defines = { SLICES, STEPS, ...(occlusion && { OCCLUSION: '' }), ...(shafts && { SHAFTS }) };
    develop.defines = { ...(this.hasAir && { AIR: '' }), ...(lens && { LENS: '' }) };
    look.needsUpdate = develop.needsUpdate = true;
    if (samples === target.samples) return;
    target.samples = samples;
    target.dispose();
  }

  /** Doe `job` alsof er in het beeld van deze nabewerking getekend wordt. Waar je op tekent, telt mee in de shader. */
  within<T>(job: () => T): T {
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    const result = job();
    this.renderer.setRenderTarget(before);
    return result;
  }

  /** Laat de browser alvast de shaders van de nabewerking zelf vertalen. */
  async prepare(): Promise<void> {
    const { renderer, quad, flat, look, calm, blur, down, up, develop } = this;
    const jobs = this.within(() => [look, calm, blur, down, up, develop].map((material) => {
      if (material === develop) renderer.setRenderTarget(null);
      quad.material = material;
      return renderer.compileAsync(quad, flat);
    }));
    await Promise.all(jobs);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { renderer, size, target, glow, air, soft, view, develop } = this;
    renderer.getDrawingBufferSize(size).multiplyScalar(this.share).round();
    if (size.x !== target.width || size.y !== target.height) {
      target.setSize(size.x, size.y);
      glow.forEach((level, i) => level.setSize(Math.max(1, size.x >> (i + 1)), Math.max(1, size.y >> (i + 1))));
      for (const half of [...air, soft]) half.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    }
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);

    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    view.lens.value.set(tall * camera.aspect, tall);
    view.range.value.set(camera.near, camera.far);
    if (this.hasAir) this.fillAir(camera);
    if (this.hasLens) this.throughLens();
    develop.uniforms.texel!.value.set(1 / size.x, 1 / size.y);
    develop.uniforms.seed!.value = (develop.uniforms.seed!.value + 5.588238) % 64;
    this.draw(develop, null);
    renderer.autoClear = autoClear;
  }

  /** Omgevingsschaduw en zonnestralen, op halve grootte. */
  private fillAir(camera: THREE.PerspectiveCamera): void {
    const { look, calm, air, size, sun: { shadow } } = this;
    look.uniforms.sunMap!.value = shadow.map?.depthTexture ?? null;
    look.uniforms.toSunMap!.value.multiplyMatrices(shadow.matrix, camera.matrixWorld);
    look.uniforms.sunInView!.value.copy(WORLD.sunDirection.value).transformDirection(camera.matrixWorldInverse);
    look.uniforms.pixels!.value = size.y;
    this.draw(look, air[0]);
    air.forEach((from, i) => {
      calm.uniforms.source!.value = from.texture;
      calm.uniforms.way!.value.set(i === 0 ? 1 / from.width : 0, i === 0 ? 0 : 1 / from.height);
      this.draw(calm, air[1 - i]!);
    });
  }

  /** Onscherpte van dichtbij en ver weg, en de gloed om felle dingen. */
  private throughLens(): void {
    const { blur, soft, down, up, glow, target, size } = this;
    blur.uniforms.texel!.value.set(1 / size.x, 1 / size.y);
    this.draw(blur, soft);

    let source: THREE.WebGLRenderTarget = target;
    glow.forEach((level, i) => {
      down.uniforms.source!.value = source.texture;
      down.uniforms.first!.value = i === 0 ? 1 : 0;
      down.uniforms.texel!.value.set(1 / source.width, 1 / source.height);
      this.draw(down, level);
      source = level;
    });
    up.blending = THREE.AdditiveBlending;
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      up.uniforms.source!.value = glow[i]!.texture;
      up.uniforms.texel!.value.set(1 / glow[i]!.width, 1 / glow[i]!.height);
      this.draw(up, glow[i - 1]!);
    }
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.flat);
  }
}
