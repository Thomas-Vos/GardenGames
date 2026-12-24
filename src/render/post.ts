import * as THREE from 'three';
import { EXPOSURE, FILM_GLSL } from './film';

const VERTEX = /* glsl */`
varying vec2 at;
void main() { at = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

const BLOOM_LEVELS = 5;

/** Nabewerking: het beeld wordt eerst met echte lichtsterktes getekend, en daarna ontwikkeld zoals een foto. */
export class Post {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  private readonly glow = Array.from({ length: BLOOM_LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();

  /** Verkleint, en houdt bij de eerste stap alleen over wat echt fel is. */
  private readonly down = pass(/* glsl */`
    varying vec2 at;
    uniform sampler2D source;
    uniform vec2 texel;
    uniform float first;
    vec3 take( vec2 o ) {
      vec3 c = min( texture2D( source, at + o * texel ).rgb, vec3( 40.0 ) );
      if ( first < 0.5 ) return c;
      float l = max( c.r, max( c.g, c.b ) );
      return c * smoothstep( 0.9, 2.2, l ) / ( 1.0 + l * 0.08 );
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
    uniform sampler2D source;
    uniform sampler2D glow;
    uniform float exposure;
    uniform float seed;
    ${FILM_GLSL}
    float grain( vec2 p ) { return fract( 52.9829189 * fract( dot( p + seed, vec2( 0.06711056, 0.00583715 ) ) ) ); }
    void main() {
      vec3 color = texture2D( source, at ).rgb + texture2D( glow, at ).rgb * 0.12;
      vec2 off = at - 0.5;
      color *= 1.0 - dot( off, off ) * 0.45;
      color = filmCurve( color * exposure );
      gl_FragColor = linearToOutputTexel( vec4( color, 1.0 ) );
      gl_FragColor.rgb += ( grain( gl_FragCoord.xy ) - 0.5 ) / 160.0;
    }`, { source: { value: this.target.texture }, glow: { value: this.glow[0]!.texture }, exposure: { value: EXPOSURE }, seed: { value: 0 } });

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.quad.frustumCulled = false;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { renderer, size, target, glow, down, up, develop } = this;
    renderer.getDrawingBufferSize(size);
    if (size.x !== target.width || size.y !== target.height) {
      target.setSize(size.x, size.y);
      glow.forEach((level, i) => level.setSize(Math.max(1, size.x >> (i + 1)), Math.max(1, size.y >> (i + 1))));
    }
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);

    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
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
    develop.uniforms.seed!.value = (develop.uniforms.seed!.value + 5.588238) % 64;
    this.draw(develop, null);
    renderer.autoClear = autoClear;
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.flat);
  }
}
