import * as THREE from 'three';
import { quality } from './quality';

/**
 * Oppervlakken worden niet gedownload maar uitgerekend: een klein recept in GLSL beschrijft kleur, hoogte en ruwheid,
 * en de videokaart maakt daar één keer plaatjes van. Dat gebeurt in een eigen, onzichtbaar beeld, zodat elke
 * tekenaar (de tuin en de portretten in het menu) dezelfde plaatjes kan gebruiken.
 */
export interface Recipe {
  /** Zoveel meter van de echte wereld past er in één plaatje, in de breedte en in de hoogte. */
  metres: readonly [number, number];
  /** Zoveel meter zit er tussen het laagste punt (hoogte 0) en het hoogste (hoogte 1). */
  relief: number;
  /** Deel van de gewone grootte, voor iets kleins of juist iets groots. Standaard 1. */
  scale?: number;
  /** Loopt de nerf langs de u-as, zoals bij hout? Dan leggen vormen hun langste kant daarlangs. */
  grain?: 'long' | 'up';
  /** Ook te zien in het menu, dat een eigen tekenaar heeft. Dan blijft het plaatje in het gewone geheugen staan. */
  shared?: true;
  /** Hoe donker kieren en gaten zijn, van 0 tot 1. Standaard 0.8. */
  cavity?: number;
  /** Hoe metaal het is, van 0 tot 1. Standaard 0. */
  metal?: number;
  /** Pluis: de rand van een ding vangt extra licht, zoals bij wol en mos. 0 is niets, 1 is veel. */
  fuzz?: number;
  /** Alfa is hier geen dekking maar verf: `tint` kleurt alleen waar alfa 1 is, dus niet de roest, de voeg of het kale hout. */
  painted?: boolean;
  /**
   * `void paint(vec2 uv, inout Paint p)`. `uv` loopt van 0 tot 1 en het plaatje moet aan de randen op zichzelf
   * aansluiten. `METRES` is de maat hierboven, en met functies als `cloud` reken je in cellen per meter.
   */
  glsl: string;
}

export interface Baked {
  /** Kleur (sRGB), met de dekking in alfa. */
  color: THREE.DataTexture;
  /** Rood en groen: de normaal. Blauw: ruwheid. Alfa: hoeveel licht er in de kieren komt. */
  detail: THREE.DataTexture;
}

/** Altijd met een punt erin, want GLSL maakt verschil tussen 1 en 1.0. */
export const glsl = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

const library = ({ metres }: Recipe) => /* glsl */`#version 300 es
precision highp float;
precision highp int;
const vec2 METRES = vec2(${glsl(metres[0])}, ${glsl(metres[1])});
// Altijd 0. De videokaart weet dat vooraf niet en rolt de lussen dus niet uit: dat scheelt ongeveer 15% bij het eerste laden.
uniform int nothing;

struct Paint {
  vec3 color;    // zoals je hem in een kleurkiezer ziet (sRGB)
  float height;  // 0 is diep, 1 is hoog
  float rough;   // 0 is een spiegel, 1 is dof
  float ao;      // 1 is open, 0 is helemaal in het donker
  float alpha;   // dekking, of waar de verf zit als het recept \`painted\` is
};

uint mixBits(uvec2 q) {
  q = 1103515245U * ((q >> 1U) ^ q.yx);
  return 1103515245U * (q.x ^ (q.y >> 3U));
}
/** Willekeurig getal van 0 tot 1 bij een heel punt. */
float hash(vec2 p) { ivec2 i = ivec2(floor(p)); return float(mixBits(uvec2(i + 32768)) >> 8U) / 16777216.0; }
vec2 hash2(vec2 p) { uint h = mixBits(uvec2(ivec2(floor(p)) + 32768)); return vec2(float(h >> 20U), float((h >> 8U) & 4095U)) / 4095.0; }
vec3 hash3(vec2 p) { return vec3(hash(p), hash2(p + 71.0)); }
vec4 hash4(vec2 p) { return vec4(hash2(p), hash2(p + 71.0)); }
vec2 wrap(vec2 p, vec2 period) { return mod(p, period); }

/** Vloeiende ruis van 0 tot 1. Er passen \`period\` cellen in het plaatje: geef uv * period als p. */
float noise(vec2 p, vec2 period) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  // Elk hoekpunt heeft een helling in plaats van een hoogte, dan zie je de vakjes niet.
  float a = dot(hash2(wrap(i, period)) - 0.5, f), b = dot(hash2(wrap(i + vec2(1, 0), period)) - 0.5, f - vec2(1, 0));
  float c = dot(hash2(wrap(i + vec2(0, 1), period)) - 0.5, f - vec2(0, 1)), d = dot(hash2(wrap(i + vec2(1, 1), period)) - 0.5, f - 1.0);
  return clamp(0.5 + 2.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y), 0.0, 1.0);
}
float noise(vec2 p, float period) { return noise(p, vec2(period)); }

/** Ruis in lagen, steeds twee keer zo fijn. */
float fbm(vec2 p, vec2 period, int octaves) {
  float sum = 0.0, weight = 0.5, total = 0.0;
  for (int i = nothing; i < octaves; i++) {
    sum += weight * noise(p + float(i) * 17.0, period);
    total += weight;
    p *= 2.0; period *= 2.0; weight *= 0.5;
  }
  return sum / total;
}
float fbm(vec2 p, float period, int octaves) { return fbm(p, vec2(period), octaves); }

/** Scherpe kammen, voor barsten, aderen en bast. */
float ridged(vec2 p, vec2 period, int octaves) {
  float sum = 0.0, weight = 0.5, total = 0.0;
  for (int i = nothing; i < octaves; i++) {
    float n = 1.0 - abs(noise(p + float(i) * 31.0, period) * 2.0 - 1.0);
    sum += weight * n * n;
    total += weight;
    p *= 2.0; period *= 2.0; weight *= 0.5;
  }
  return sum / total;
}

/** Cellen, zoals kiezels: x is de afstand tot het middelpunt, y tot de grens met de buur, z een willekeurig getal per cel. */
vec3 cells(vec2 p, vec2 period, float jitter) {
  vec2 i = floor(p), f = fract(p);
  float first = 8.0, second = 8.0, id = 0.0;
  for (int y = nothing - 1; y <= 1; y++) for (int x = nothing - 1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 cell = wrap(i + g, period);
    vec2 r = g + 0.5 + (hash2(cell) - 0.5) * jitter - f;
    float d = dot(r, r);
    if (d < first) { second = first; first = d; id = hash(cell + 211.0); }
    else if (d < second) second = d;
  }
  first = sqrt(first); second = sqrt(second);
  return vec3(first, second - first, id);
}

/** Zoveel cellen passen er in het plaatje bij \`perMetre\` cellen per meter. Altijd een heel aantal, dus het sluit aan. */
vec2 fit(vec2 perMetre) { return max(vec2(1.0), round(METRES * perMetre)); }
/** Wolkige ruis met cellen op ware grootte. Een ander \`seed\` geeft een ander patroon. */
float cloud(vec2 uv, vec2 perMetre, int octaves, float seed) { vec2 n = fit(perMetre); return fbm(uv * n + seed, n, octaves); }
float cloud(vec2 uv, float perMetre, int octaves, float seed) { return cloud(uv, vec2(perMetre), octaves, seed); }
/** Haarscheuren met knikken erin, hier en daar: 1 in de scheur. \`thin\` is de dikte in cellen. */
float cracks(vec2 uv, vec2 perMetre, float thin, float seed) {
  vec2 n = fit(perMetre);
  vec2 jag = vec2(fbm(uv * n * 5.0 + seed, n * 5.0, 3), fbm(uv * n * 5.0 + seed + 50.0, n * 5.0, 3)) - 0.5;
  float line = 1.0 - smoothstep(thin * 0.3, thin, cells(uv * n + seed + jag * 0.3, n, 1.0).y);
  return line * smoothstep(0.56, 0.72, noise(uv * n + seed + 9.0, n));
}
/** Losse stipjes: korrels, gaatjes, spatten. \`share\` is het deel van de cellen waar er een in zit. */
float dots(vec2 uv, float perMetre, float share, float seed) {
  vec2 n = fit(vec2(perMetre));
  vec2 q = uv * n + seed;
  vec4 r = hash4(wrap(floor(q), n) + seed);
  float size = 0.14 + 0.32 * r.z * r.z;
  return step(r.w, share) * (1.0 - smoothstep(size * 0.5, size, length(fract(q) - size - (1.0 - 2.0 * size) * r.xy)));
}

/** Afstand tot de rand van een rechthoek met ronde hoeken, negatief is binnen. */
float roundRect(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 hex(int c) { return vec3(float((c >> 16) & 255), float((c >> 8) & 255), float(c & 255)) / 255.0; }
/** Verzadiging en lichtheid bijstellen. */
vec3 grade(vec3 c, float saturation, float light) { float g = dot(c, vec3(0.299, 0.587, 0.114)); return clamp(mix(vec3(g), c, saturation) * light, 0.0, 1.0); }

/** Eén los ding uit \`scatter\`. */
struct Bit {
  float height; // 0 is niets
  vec2 at;      // plek in het ding zelf, in cellen vanaf het midden
  vec4 random;
};
`;

/**
 * Strooit losse dingen over elkaar, zoals kiezels, blaadjes en strootjes. Maakt `Bit name(vec2 uv, float perMetre, float seed)`.
 * `shape` is GLSL dat voor één ding de hoogte `h` uitrekent uit `q` (de plek in het ding, in cellen vanaf het midden en al
 * gedraaid) en `r` (vier willekeurige getallen, waarvan `r.z` ook de draaiing is). Het hoogste ding ligt bovenop.
 * Een ding mag niet verder dan één cel van zijn midden komen.
 */
export const scatter = (name: string, shape: string) => /* glsl */`
Bit ${name}(vec2 uv, float perMetre, float seed) {
  Bit top = Bit(0.0, vec2(0.0), vec4(0.0));
  vec2 n = fit(vec2(perMetre));
  vec2 p = uv * n + seed, i = floor(p);
  for (int y = nothing - 1; y <= 1; y++) for (int x = nothing - 1; x <= 1; x++) {
    vec2 c = i + vec2(x, y);
    vec4 r = hash4(wrap(c, n) + seed * 7.0);
    vec2 q = turn(r.z * 6.2831853) * (p - c - r.xy);
    float h = 0.0;
    ${shape}
    if (h > top.height) top = Bit(h, q, r);
  }
  return top;
}
`;

const PAINT_MAIN = /* glsl */`
in vec2 at;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outShape;
void main() {
  Paint p = Paint(vec3(0.5), 0.5, 0.8, 1.0, 1.0);
  paint(at, p);
  outColor = vec4(clamp(p.color, 0.0, 1.0), clamp(p.alpha, 0.0, 1.0));
  outShape = vec4(p.height, clamp(p.rough, 0.03, 1.0), clamp(p.ao, 0.0, 1.0), 1.0);
}`;

/** Rekent uit de hoogte de normaal en de donkere kieren uit, en verkleint alles naar de eindmaat. */
const FINISH = /* glsl */`#version 300 es
precision highp float;
uniform sampler2D colorMap;
uniform sampler2D shapeMap;
uniform vec2 perTexel; // hoogteverschil van 1, gedeeld door de breedte van een beeldpunt
uniform float cavity;
uniform float texel; // breedte van een eindpunt, in uv
in vec2 at;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDetail;
float heightAt(vec2 away) { return texture(shapeMap, at + away * texel).x; }
void main() {
  outColor = texture(colorMap, at);
  vec4 shape = texture(shapeMap, at);
  // Sobel over drie bij drie eindpunten.
  float l = heightAt(vec2(-1, -1)) + 2.0 * heightAt(vec2(-1, 0)) + heightAt(vec2(-1, 1));
  float r = heightAt(vec2(1, -1)) + 2.0 * heightAt(vec2(1, 0)) + heightAt(vec2(1, 1));
  float b = heightAt(vec2(-1, -1)) + 2.0 * heightAt(vec2(0, -1)) + heightAt(vec2(1, -1));
  float t = heightAt(vec2(-1, 1)) + 2.0 * heightAt(vec2(0, 1)) + heightAt(vec2(1, 1));
  vec3 n = normalize(vec3((l - r) * perTexel.x, (b - t) * perTexel.y, 8.0));
  // Wat lager ligt dan zijn omgeving, krijgt minder licht.
  float around = 0.0, weight = 0.0;
  for (int ring = 1; ring <= 4; ring++) for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982 + float(ring) * 0.39;
    float reach = float(ring * ring);
    around += (heightAt(vec2(cos(a), sin(a)) * reach) - shape.x) / float(ring);
    weight += 1.0 / float(ring);
  }
  float open = clamp(1.0 - max(0.0, around / weight) * 2.6 * cavity, 0.0, 1.0);
  outDetail = vec4(n.xy * 0.5 + 0.5, shape.y, open * shape.z);
}`;

const VERTEX = `#version 300 es
out vec2 at;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); at = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

interface Order { name: string; recipe: Recipe; size: number; baked: Baked }

const orders: Order[] = [];
const made = new Map<string, Order>();

function blank(size: number, metres: readonly [number, number], pixel: readonly [number, number, number, number], colorSpace: THREE.ColorSpace): THREE.DataTexture {
  // Tot het plaatje gebakken is: één effen punt.
  const texture = new THREE.DataTexture(new Uint8Array(pixel), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = size > 512 ? 12 : 4;
  texture.colorSpace = colorSpace;
  // De uv van een vorm staat in meters, zie src/render/metric.ts.
  texture.repeat.set(1 / metres[0], 1 / metres[1]);
  // Zonder dit komt ook dat ene punt nooit op de videokaart, en dan is het vlak zwart.
  texture.needsUpdate = true;
  return texture;
}

/** De plaatjes van een recept. Ze worden gemaakt zodra iemand `bakeSome` of `bakeAll` aanroept. */
export function order(name: string, recipe: Recipe): Baked {
  let item = made.get(name);
  if (!item) {
    const size = Math.max(64, Math.round(quality().texture * (recipe.scale ?? 1)));
    item = {
      name, recipe, size,
      baked: {
        color: blank(size, recipe.metres, [128, 128, 128, 255], THREE.SRGBColorSpace),
        detail: blank(size, recipe.metres, [128, 128, 210, 255], THREE.NoColorSpace),
      },
    };
    made.set(name, item);
    orders.push(item);
    // Vertalen kan al terwijl het spel de tuin nog bouwt.
    if (canBake()) attempt(() => takeOrders());
  }
  return item.baked;
}

/** Vraagt of de browser klaar is met vertalen, zonder erop te wachten (KHR_parallel_shader_compile). */
const COMPLETION_STATUS = 0x91b1;

/** Zoveel plaatjes mogen er tegelijk onderweg zijn. Met meer staat de videokaart vol en wacht het spel op elk volgend beeld. */
const MOST_UNDERWAY = 2;

/** Zie je de tuin al, dan tekenen we zoveel beeldpunten per beeld. Een groot plaatje in één keer houdt de videokaart een tiende seconde bezet. */
const STRIP = 2 ** 16;
/** En dan halen we zoveel bytes per keer op. */
const CHUNK = 2 ** 21;

interface Target { frame: WebGLFramebuffer; textures: WebGLTexture[] }
/** Een plaatje waar een deel van getekend is: alles onder rij `row`. */
interface Work { item: Order; program: WebGLProgram; fine: Target; size: number; row: number }
/** Een plaatje dat getekend is en onderweg is van de videokaart naar het geheugen. Tot en met byte `at` is het binnen. */
interface Parcel { item: Order; buffer: WebGLBuffer; arrived: WebGLSync; data: Uint8Array<ArrayBuffer> | null; at: number }

class Oven {
  private readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly finish: WebGLProgram;
  /** Kan de browser vertalen terwijl het spel doorloopt? */
  private readonly translatesAside: boolean;
  private waiting: { item: Order; program: WebGLProgram }[] = [];
  private parcels: Parcel[] = [];
  private work: Work | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2 ontbreekt');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Kan niet naar kommagetallen tekenen');
    this.translatesAside = gl.getExtension('KHR_parallel_shader_compile') !== null;
    this.finish = this.link(this.start(FINISH), 'afwerking');
  }

  get isEmpty(): boolean {
    return !this.work && this.waiting.length + this.parcels.length === 0;
  }

  /** Is er nog werk aan iets dat voorgaat? */
  get isUrgent(): boolean {
    return [...this.waiting, ...this.parcels, ...(this.work ? [this.work] : [])].some(({ item }) => goesFirst(item));
  }

  /** Zet alle recepten tegelijk aan de gang: de browser vertaalt ze naast elkaar. */
  take(list: readonly Order[]): void {
    for (const item of list) this.waiting.push({ item, program: this.start(`${library(item.recipe)}\n${item.recipe.glsl}\n${PAINT_MAIN}`) });
  }

  /** Doet één stap: een aangekomen plaatje uitpakken, of het volgende tekenen. Met `isHidden` in één keer, anders een stukje. */
  step(mayWait: boolean, isHidden: boolean): 'uitgepakt' | 'getekend' | null {
    const { gl } = this;
    const arrived = this.parcels.findIndex(({ arrived }) => mayWait || gl.getSyncParameter(arrived, gl.SYNC_STATUS) === gl.SIGNALED);
    // Bij wachten eerst alles tekenen en dan pas uitpakken, dan werken de browser en de videokaart door elkaar heen.
    if (arrived >= 0 && !(mayWait && this.waiting.length > 0)) {
      const parcel = this.parcels[arrived]!;
      while (!this.unpack(parcel)) if (!isHidden) return 'getekend';
      this.parcels.splice(arrived, 1);
      return isHidden ? 'uitgepakt' : 'getekend';
    }
    if (this.work) {
      this.paint(isHidden);
      return 'getekend';
    }
    const isReady = ({ program }: { program: WebGLProgram }) => mayWait || !this.translatesAside || (gl.getProgramParameter(program, COMPLETION_STATUS) as boolean);
    if (!mayWait && this.parcels.length >= MOST_UNDERWAY) return null;
    const first = this.waiting.filter(({ item }) => goesFirst(item));
    const ready = this.waiting.indexOf((first.length > 0 ? first : this.waiting).find(isReady)!);
    const next = ready < 0 ? undefined : this.waiting.splice(ready, 1)[0];
    if (!next) return null;
    try {
      const { item } = next;
      // Eerst twee keer zo fijn, dat geeft gladde randen. Een groot plaatje is al fijn genoeg, en zou anders honderden megabytes kosten.
      const size = item.size > 1024 ? item.size : item.size * 2;
      this.work = { item, program: this.link(next.program, item.name), fine: this.target(size, true), size, row: 0 };
      this.paint(isHidden);
    } catch (error) {
      // Eén kapot recept mag de rest niet tegenhouden: dit oppervlak blijft effen.
      console.error(error);
      gl.deleteProgram(next.program);
    }
    return 'getekend';
  }

  close(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private start(fragment: string): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
  }

  private link(program: WebGLProgram, name: string): WebGLProgram {
    const { gl } = this;
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
    const logs = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)).filter(Boolean);
    throw new Error(`Recept "${name}" klopt niet: ${[...logs, gl.getProgramInfoLog(program)].join('\n')}`);
  }

  private target(size: number, float: boolean): Target {
    const { gl } = this;
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    const textures = [0, 1].map((i) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const half = float && i === 1;
      gl.texStorage2D(gl.TEXTURE_2D, 1, half ? gl.RGBA16F : gl.RGBA8, size, size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
      return texture;
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, size, size);
    return { frame, textures };
  }

  /** Tekent een strook van het plaatje waar we mee bezig zijn, of alles wat er nog moet. */
  private paint(isWhole: boolean): void {
    const { gl, work } = this;
    if (!work) return;
    const { item, program, fine, size, row } = work;
    if (row < size) {
      const rows = isWhole ? size - row : Math.min(size - row, Math.max(1, Math.round(STRIP / size)));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fine.frame);
      gl.viewport(0, 0, size, size);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, row, size, rows);
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      gl.flush();
      work.row += rows;
      if (!isWhole) return;
    }
    this.work = null;
    this.send(item, fine);
    gl.deleteProgram(program);
  }

  /** Werkt een getekend plaatje af en stuurt het naar het gewone geheugen. */
  private send(item: Order, fine: Target): void {
    const { gl, finish } = this;
    const { recipe, size } = item;
    const small = this.target(size, false);
    gl.useProgram(finish);
    fine.textures.forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.uniform1i(gl.getUniformLocation(finish, 'colorMap'), 0);
    gl.uniform1i(gl.getUniformLocation(finish, 'shapeMap'), 1);
    gl.uniform2f(gl.getUniformLocation(finish, 'perTexel'), (recipe.relief * size) / recipe.metres[0], (recipe.relief * size) / recipe.metres[1]);
    gl.uniform1f(gl.getUniformLocation(finish, 'cavity'), recipe.cavity ?? 0.8);
    gl.uniform1f(gl.getUniformLocation(finish, 'texel'), 1 / size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Beide plaatjes achter elkaar in één pakje. Zo hoeft het spel niet te wachten tot de videokaart klaar is.
    const bytes = size * size * 4;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes * 2, gl.STREAM_READ);
    for (const i of [0, 1]) {
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, i * bytes);
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.parcels.push({ item, buffer, arrived: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!, data: null, at: 0 });
    gl.flush();
    for (const { frame, textures } of [fine, small]) {
      gl.deleteFramebuffer(frame);
      for (const texture of textures) gl.deleteTexture(texture);
    }
  }

  /** Haalt een stuk op. Geeft true terug als het laatste stuk binnen is. */
  private unpack(parcel: Parcel): boolean {
    const { gl } = this;
    const { item: { recipe, size, baked }, buffer, arrived, at } = parcel;
    const bytes = size * size * 4;
    const data = (parcel.data ??= new Uint8Array(bytes));
    const from = at % bytes;
    const count = Math.min(CHUNK, bytes - from);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, at, data, from, count);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    parcel.at += count;
    if (from + count < bytes) return false;
    const texture = at < bytes ? baked.color : baked.detail;
    parcel.data = null;
    // Three.js houdt de oude maat vast tot je een plaatje weggooit.
    texture.dispose();
    texture.image = { data, width: size, height: size };
    // Staat het op de videokaart, dan kan het uit het gewone geheugen. Dat scheelt honderden megabytes.
    texture.onUpdate = recipe.shared ? null : () => (texture.image.data = null);
    texture.needsUpdate = true;
    if (parcel.at < bytes * 2) return false;
    gl.deleteBuffer(buffer);
    gl.deleteSync(arrived);
    return true;
  }
}

let oven: Oven | null = null;
let isBroken = false;
/** De plaatjes die voorgaan, omdat ze nu in beeld zijn. Een bordje leent alleen het reliëf van een oppervlak, dus let op allebei. */
let urgent: ReadonlySet<THREE.Texture> = new Set();
const goesFirst = ({ baked: { color, detail } }: Order): boolean => urgent.has(color) || urgent.has(detail);
/** Wie er wacht tot alles klaar is. */
const waiters: (() => void)[] = [];

/** Er zijn nog plaatjes onderweg. */
export const isBaking = (): boolean => !isBroken && (orders.length > 0 || oven !== null);

/** Laat deze plaatjes voorgaan. */
export const bakeFirst = (textures: ReadonlySet<THREE.Texture>): void => void (urgent = textures);
/** Zijn er nog plaatjes onderweg die voorgaan? */
export const isBakingFirst = (): boolean => !isBroken && (orders.some(goesFirst) || (oven?.isUrgent ?? false));

/** Klaar zodra alles wat nu besteld is op zijn plek zit. */
export const whenBaked = (): Promise<void> => new Promise((done) => (isBaking() ? waiters.push(done) : done()));

/** In de tests is geen videokaart. */
const canBake = (): boolean => !isBroken && typeof WebGL2RenderingContext !== 'undefined';

function takeOrders(): Oven {
  oven ??= new Oven();
  if (orders.length > 0) oven.take(orders.splice(0));
  return oven;
}

/** Liever effen vlakken dan geen spel. */
function attempt(job: () => void): void {
  try {
    job();
  } catch (error) {
    console.error(error);
    isBroken = true;
  }
}

function bake(end: number, mayWait: boolean, isHidden: boolean): void {
  if (!isBaking() || !canBake()) return;
  attempt(() => {
    const oven = takeOrders();
    // Tekenen lijkt niets te kosten, maar de videokaart is er daarna wel even mee bezig. Daarom hooguit één per beeld.
    for (let done = oven.step(mayWait, isHidden); done && (mayWait || (done === 'uitgepakt' && performance.now() < end)); done = oven.step(mayWait, isHidden));
  });
  if (oven && !oven.isEmpty && !isBroken) return;
  oven?.close();
  oven = null;
  for (const done of waiters.splice(0)) done();
}

/** Werkt een paar milliseconden aan wat besteld is. Roep dit bij elk beeld aan. Is de tuin nog niet te zien, dan mogen het grote stappen zijn. */
export const bakeSome = (milliseconds: number, isHidden: boolean): void => bake(performance.now() + milliseconds, false, isHidden);

/** Maakt alles wat besteld is meteen af. Het spel staat zolang stil. */
export const bakeAll = (): void => bake(Infinity, true, true);

/** De videokaart is alles kwijt, bijvoorbeeld omdat een telefoon even iets anders deed. */
export function bakeAgain(): void {
  for (const item of made.values()) if (!orders.includes(item)) orders.push(item);
}
