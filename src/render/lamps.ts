import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drum, slab } from './metric';
import { canReflect, GARDEN_VIEW, SURROUNDINGS_GLSL, surroundingsDefines, surroundingsUniforms } from './mirror';
import { ownLight } from './ownLight';
import { clearGlass } from './panes';
import { quality } from './quality';
import { finish, plain } from './surface';
import { seededRandom } from './textures';
import { markLoose } from './things';

/**
 * Lampen die overdag aan staan. Ze geven zelf geen licht aan hun omgeving, want een echte lamp per peertje kost te veel.
 * Wat gloeit is veel feller dan wit, en krijgt daardoor vanzelf een gloed eromheen.
 */

/** 1 als lampjes mogen flakkeren en wiegen, 0 als iemand liever heeft dat er weinig beweegt. */
const lively = { value: 1 };
if (typeof matchMedia !== 'undefined') {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const follow = () => (lively.value = calm.matches ? 0 : 1);
  follow();
  calm.addEventListener?.('change', follow);
}

const isSimple = () => quality().tier === 'laag';
/** Zonder nabewerking telt licht pas op na de filmcurve. Dan is fel vuur meteen wit, dus daar moet het zachter. */
const fierce = () => ({ value: canReflect() ? 1 : 0.22 });

const FLICKER_GLSL = /* glsl */`
  uniform float lively;
  /** Rond de 0, tussen ongeveer -1 en 1. Bij rust altijd 0. */
  float flickerAt( float time, float seed ) {
    return lively * ( sin( time * 11.0 + seed ) * 0.3 + sin( time * 17.3 + seed * 2.1 ) * 0.2 + sin( time * 4.7 + seed * 1.3 ) * 0.3 + sin( time * 1.3 + seed ) * 0.2 );
  }`;

/** Zet er een getal per hoekpunt bij. Blijft bewaard als vormen worden samengevoegd. */
function withNumbers(geometry: THREE.BufferGeometry, name: string, size: number, values: (point: THREE.Vector3) => readonly number[]): THREE.BufferGeometry {
  const position = geometry.attributes.position!;
  const point = new THREE.Vector3();
  const numbers = new Float32Array(position.count * size);
  for (let i = 0; i < position.count; i++) numbers.set(values(point.fromBufferAttribute(position, i)), i * size);
  return geometry.setAttribute(name, new THREE.BufferAttribute(numbers, size));
}

/** Een gedraaide vorm. De punten zijn [straal, hoogte]: van onder naar boven kijkt de vorm naar buiten, andersom naar binnen. */
const turned = (points: readonly (readonly [number, number])[], sides: number) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);

/** Licht dat er alleen bij komt, met zo veel als `a` van wat erachter staat weg. */
const ADDS = { transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

const made = new Map<string, THREE.MeshStandardMaterial>();
/** Eén keer maken en dan delen, zodat lampen samen getekend kunnen worden. */
function once(name: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let material = made.get(name);
  if (!material) made.set(name, (material = make()));
  material.name = name;
  return material;
}

// --- Kaars ---

const FLAME = { height: 0.042, radius: 0.0078 };

const flameMaterial = () => once('vlam', () => finish(new THREE.MeshStandardMaterial({ ...ADDS }), {
  patches: 0,
  key: 'vlam',
  extend: (shader) => {
    Object.assign(shader.uniforms, { lively, fierce: fierce() });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float worldTime;\nattribute vec2 flame;\nvarying vec2 vFlame;\n${FLICKER_GLSL}`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        vFlame = flame;
        // De punt beweegt het meest, de onderkant zit vast aan de lont.
        transformed.y += flame.x * ${FLAME.height.toFixed(3)} * 0.22 * flickerAt( worldTime, flame.y );
        transformed.xz += flame.x * flame.x * lively * 0.0035 * vec2( sin( worldTime * 6.1 + flame.y ), cos( worldTime * 4.9 + flame.y * 1.3 ) );`);
    ownLight(shader, `varying vec2 vFlame;\nuniform float fierce;\n${FLICKER_GLSL}`, /* glsl */`
      float straight = abs( dot( look, inverseTransformDirection( normal, viewMatrix ) ) );
      float body = pow( straight, 1.4 );
      vec3 fire = mix( vec3( 0.12, 0.28, 1.0 ) * 0.7, vec3( 1.0, 0.6, 0.2 ) * 9.0, smoothstep( 0.06, 0.34, vFlame.x ) );
      fire = mix( fire, vec3( 1.0, 0.36, 0.07 ) * 6.0, smoothstep( 0.6, 1.0, vFlame.x ) );
      // Vlak boven de lont is een vlam donkerder.
      fire *= 1.0 - 0.6 * smoothstep( 0.75, 1.0, straight ) * smoothstep( 0.34, 0.14, vFlame.x );
      outgoingLight = fire * fierce * body * ( 1.0 + 0.16 * flickerAt( worldTime, vFlame.y ) );
      diffuseColor.a = coverOf( outgoingLight, body * 0.55 );`);
  },
}));

/** Was die bij de vlam licht doorlaat. */
const waxMaterial = () => once('was', () => finish(new THREE.MeshStandardMaterial({ color: '#efe4cc', roughness: 0.42 }), {
  patches: 0.05,
  key: 'was',
  extend: (shader) => {
    shader.uniforms.lively = lively;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 warmth;\nvarying vec2 vWarmth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWarmth = warmth;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec2 vWarmth;\n${FLICKER_GLSL}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vWarmth.x * vec3( 1.0, 0.46, 0.15 ) * 1.1 * ( 1.0 + 0.18 * flickerAt( worldTime, vWarmth.y ) );`);
  },
}));

/** Een brandende kaars, met de onderkant op de oorsprong. */
export function candle({ radius = 0.05, height = 0.165, seed = 1 }: { radius?: number; height?: number; seed?: number } = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = 'kaars';
  const random = seededRandom(seed * 53 + 9);
  const sides = isSimple() ? 12 : 28;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number, x = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  const phase = seed * 2.7;
  /** Bovenaan, dicht bij de vlam, gloeit de was. */
  const warm = (geometry: THREE.BufferGeometry, lift: number) => withNumbers(geometry, 'warmth', 2, ({ x, y, z }) =>
    [Math.exp(-(height - y - lift) / 0.03) * (0.35 + 0.65 * Math.exp(-Math.hypot(x, z) / (radius * 0.6))), phase]);
  const wax = turned([
    [0, 0], [radius, 0], [radius, height - 0.006], [radius - 0.002, height - 0.001], [radius - 0.006, height], [radius - 0.012, height - 0.003], [radius * 0.55, height - 0.007], [0, height - 0.008],
  ], sides);
  // De rand is ongelijk gesmolten.
  const { position } = wax.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    if (y > height - 0.0065 && Math.hypot(x, z) > radius * 0.7) position!.setY(i, y - 0.004 * (1 + Math.sin(Math.atan2(z, x) * 2 + seed)));
  }
  wax.computeVertexNormals();
  const block = add(warm(wax, 0), waxMaterial(), 0);
  block.castShadow = block.receiveShadow = true;
  if (!isSimple()) {
    for (let i = 0; i < 4; i++) {
      const [angle, long] = [random() * Math.PI * 2, 0.02 + random() * 0.05];
      const drip = turned([[0, -long], [0.0035, -long + 0.002], [0.0042, -long + 0.005], [0.0026, -long + 0.014], [0.0022, 0]], 7);
      add(warm(drip, height - 0.006), waxMaterial(), height - 0.006, Math.cos(angle) * (radius - 0.0005), Math.sin(angle) * (radius - 0.0005)).receiveShadow = true;
    }
  }
  add(drum(0.0011, 0.0014, 0.013, 6), plain('#17120e', 0.9), height - 0.002);
  const profile = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return [Math.max(0, FLAME.radius * Math.sin(Math.PI * t ** 0.62) ** 0.9), t * FLAME.height] as const;
  });
  add(withNumbers(turned(profile, 12), 'flame', 2, ({ y }) => [y / FLAME.height, phase]), flameMaterial(), height + 0.001);
  return root;
}

// --- Gloed op iets wat vlak bij een lamp staat ---

const spillMaterial = () => once('gloed', () => finish(new THREE.MeshStandardMaterial({ ...ADDS, side: THREE.DoubleSide, forceSinglePass: true }), {
  patches: 0,
  key: 'gloed',
  extend: (shader) => {
    Object.assign(shader.uniforms, { lively, fierce: fierce() });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 spill;\nvarying vec4 vSpill;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpill = spill;');
    ownLight(shader, `varying vec4 vSpill;\nuniform float fierce;\n${FLICKER_GLSL}`, /* glsl */`
      float from = max( 0.0, 1.0 - dot( vSpill.xy, vSpill.xy ) );
      outgoingLight = vec3( 1.0, 0.52, 0.18 ) * from * from * vSpill.z * fierce * ( 1.0 + 0.16 * flickerAt( worldTime, vSpill.w ) );
      diffuseColor.a = coverOf( outgoingLight, 0.0 );`);
  },
}));

/** Een vlek warm licht op een vlak vlak bij een lamp. Kijkt naar +z; leg hem een millimeter voor het oppervlak. */
export function glowSpill(width: number, height: number, strength = 0.25, seed = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(withNumbers(new THREE.PlaneGeometry(width, height), 'spill', 4, ({ x, y }) => [(x / width) * 2, (y / height) * 2, strength, seed * 2.7]), spillMaterial());
  mesh.name = 'gloed';
  return mesh;
}

/**
 * Maakt van een lantaarn uit de map een echte: ruiten, een kaars met een vlam en een ring om hem aan te dragen. `flame` en
 * `wax` zijn de materialen van de vlam en de kaars in de map; die stukken worden vervangen.
 */
export function lightLantern(lantern: THREE.Group, { flame, wax }: { flame: THREE.Material; wax: THREE.Material }, seed = 1): void {
  for (const part of [...lantern.children]) if (part instanceof THREE.Mesh && (part.material === flame || part.material === wax)) part.removeFromParent();
  const light = candle({ seed });
  light.position.y = 0.039;
  lantern.add(light);
  const spill = glowSpill(0.22, 0.22, 0.35, seed);
  spill.rotation.x = -Math.PI / 2;
  spill.position.y = 0.0415;
  lantern.add(spill);
  const iron = plain('#26282a', 0.45, 0.7);
  for (let i = 0; i < 4; i++) {
    const side = new THREE.Group();
    side.rotation.y = (i * Math.PI) / 2;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.216, 0.318), clearGlass({ dirt: 0.35 }));
    pane.position.set(0, 0.204, 0.119);
    side.add(pane);
    for (const y of [0.047, 0.36]) {
      const rail = new THREE.Mesh(slab(0.216, 0.014, 0.014, 'long', 0.003), iron);
      rail.position.set(0, y, 0.12);
      rail.castShadow = rail.receiveShadow = true;
      side.add(rail);
    }
    lantern.add(side);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0028, 8, 24), iron);
  ring.position.y = 0.516;
  ring.castShadow = true;
  lantern.add(ring);
}

// --- Peertjes ---

const SWING_GLSL = /* glsl */`
  uniform float worldTime;
  uniform vec2 worldWind;
  uniform float lively;
  attribute vec2 swing;`;
/** \`swing\` is hoe ver dit punt mag wiegen, en waar in de slag het begint. */
const SWING = /* glsl */`
  float sway = swing.x * lively * ( sin( worldTime * 1.2 + swing.y ) * 0.65 + sin( worldTime * 2.9 + swing.y * 1.7 ) * 0.2 );
  transformed.xz += normalize( worldWind + 0.001 ) * sway;`;

const swinging = (shader: THREE.WebGLProgramParametersWithUniforms, attributes = '', code = '') => {
  shader.uniforms.lively = lively;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SWING_GLSL}\n${attributes}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWING}\n${code}`);
};

/** Zwart snoer van twee in elkaar gedraaide draden. `twist` telt de slagen; op een fitting staat hij stil. */
const cableMaterial = () => once('snoer', () => finish(new THREE.MeshStandardMaterial({ color: '#1b1917', roughness: 0.6 }), {
  patches: 0,
  key: 'snoer',
  extend: (shader) => {
    swinging(shader, 'attribute float twist;\nvarying float vTwist;', 'vTwist = twist;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vTwist;\nvoid main() {')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.35 + 0.9 * sqrt( abs( sin( vTwist ) ) );');
  },
}));

/** Alles wat zelf gloeit: gloeidraad van binnen, en van dichtbij goed te zien. */
const filamentMaterial = () => once('gloeidraad', () => finish(new THREE.MeshStandardMaterial({ color: '#000000', roughness: 1 }), {
  patches: 0,
  key: 'gloeidraad',
  extend: (shader) => {
    swinging(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vec3( 1.0, 0.47, 0.13 ) * 14.0;');
  },
}));

const bulbMaterial = () => once('peertje', () => {
  const material = new THREE.MeshStandardMaterial({ ...ADDS, roughness: 0.1 });
  material.defines = { ...material.defines, ...surroundingsDefines() };
  return finish(material, {
    patches: 0,
    key: 'peertje',
    extend: (shader) => {
      Object.assign(shader.uniforms, surroundingsUniforms(GARDEN_VIEW));
      swinging(shader);
      ownLight(shader, SURROUNDINGS_GLSL, /* glsl */`
        vec3 outward = inverseTransformDirection( normal, viewMatrix );
        float straight = clamp( - dot( look, outward ), 0.0, 1.0 );
        float gloss_ = 0.05 + 0.95 * pow( 1.0 - straight, 5.0 );
        vec3 bounce = reflect( look, outward );
        // Van ver zie je de draad niet meer, maar wel dat het peertje licht geeft.
        float away = distance( vPlace, cameraPosition );
        vec3 warm = vec3( 1.0, 0.5, 0.16 ) * ( 0.1 + pow( straight, 3.0 ) * mix( 0.35, 2.6, smoothstep( 0.5, 4.0, away ) ) );
        outgoingLight = warm + aroundFrom( vPlace, bounce, 2.0 ) * gloss_ + sun * 0.5 * pow( max( 0.0, dot( bounce, worldSun ) ), 260.0 );
        diffuseColor.a = coverOf( outgoingLight, 0.0 );`);
    },
  });
});

type Swing = readonly [amount: number, phase: number];

const SOCKET = [[0, -0.043], [0.0158, -0.043], [0.0158, -0.036], [0.0136, -0.0345], [0.0136, -0.011], [0.011, -0.004], [0.0045, 0.002], [0, 0.002]] as const;
const BULB = [[0, -0.13], [0.006, -0.1294], [0.0165, -0.1245], [0.0258, -0.113], [0.0292, -0.097], [0.0268, -0.082], [0.0195, -0.064], [0.0132, -0.05], [0.0122, -0.041]] as const;

/** Een fitting met een ouderwets peertje eronder, hangend aan `at`. In stukken, om samen te voegen met de rest van het snoer. */
function bulbParts(at: THREE.Vector3, tilt: THREE.Euler, swing: Swing): { socket: THREE.BufferGeometry; glass: THREE.BufferGeometry; wire: THREE.BufferGeometry } {
  const isPlain = isSimple();
  const count = isPlain ? 4 : 9;
  const wires = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const next = angle + (Math.PI / count) * (i % 2 ? 1 : -1);
    const [top, bottom] = [new THREE.Vector3(Math.cos(angle) * 0.005, -0.057, Math.sin(angle) * 0.005), new THREE.Vector3(Math.cos(next) * 0.0095, -0.108, Math.sin(next) * 0.0095)];
    return new THREE.TubeGeometry(new THREE.LineCurve3(top, bottom), 1, 0.0008, 3);
  });
  const place = (geometry: THREE.BufferGeometry) => withNumbers(geometry.rotateX(tilt.x).rotateY(tilt.y).rotateZ(tilt.z).translate(at.x, at.y, at.z), 'swing', 2, () => swing);
  return {
    socket: withNumbers(place(turned(SOCKET, isPlain ? 8 : 14)), 'twist', 1, () => [Math.PI / 2]),
    glass: place(turned(BULB, isPlain ? 10 : 20)),
    wire: place(mergeGeometries(wires)),
  };
}

export interface StringOptions {
  /** Hoe ver het snoer in het midden van elk stuk doorhangt. */
  sag?: number;
  /** Peertjes tussen twee haken. */
  bulbs?: number;
  /** Van een haak naar de muur of paal waar hij in zit. */
  wall?: THREE.Vector3;
  seed?: number;
}

/** Een lichtsnoer met peertjes, langs de haken. Hangt in een boog en wiegt een beetje in de wind. */
export function stringLights(hooks: readonly THREE.Vector3[], { sag = 0.26, bulbs = 4, wall, seed = 1 }: StringOptions = {}): THREE.Group {
  const random = seededRandom(seed * 41 + 13);
  const dark: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const wires: THREE.BufferGeometry[] = [];
  const sides = isSimple() ? 4 : 7;
  const radius = 0.0046;
  for (let i = 0; i + 1 < hooks.length; i++) {
    const [from, to] = [hooks[i]!, hooks[i + 1]!];
    const phase = random() * 6;
    const length = from.distanceTo(to);
    const at = (t: number) => from.clone().lerp(to, t).setY(THREE.MathUtils.lerp(from.y, to.y, t) - 4 * t * (1 - t) * sag);
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, k) => at(k / 16)));
    const steps = Math.ceil(length * (isSimple() ? 7 : 22));
    const cable = new THREE.TubeGeometry(curve, steps, radius, sides);
    const swings = new Float32Array(cable.attributes.position!.count * 2);
    const twists = new Float32Array(cable.attributes.position!.count);
    for (let k = 0; k < twists.length; k++) {
      const [step, side] = [Math.floor(k / (sides + 1)), k % (sides + 1)];
      const t = step / steps;
      swings.set([4 * t * (1 - t) * 0.02, phase], k * 2);
      twists[k] = t * length * 75 + (side / sides) * Math.PI * 2;
    }
    cable.setAttribute('swing', new THREE.BufferAttribute(swings, 2));
    cable.setAttribute('twist', new THREE.BufferAttribute(twists, 1));
    dark.push(cable);
    for (let k = 0; k < bulbs; k++) {
      const t = (k + 0.5) / bulbs;
      const parts = bulbParts(at(t), new THREE.Euler((random() - 0.5) * 0.24, random() * 6, (random() - 0.5) * 0.24), [4 * t * (1 - t) * 0.02, phase]);
      dark.push(parts.socket);
      glass.push(parts.glass);
      wires.push(parts.wire);
    }
  }
  if (wall) {
    for (const hook of hooks) {
      const arm = new THREE.TubeGeometry(new THREE.LineCurve3(hook, hook.clone().add(wall)), 1, 0.0035, 6);
      dark.push(withNumbers(withNumbers(arm, 'swing', 2, () => [0, 0]), 'twist', 1, () => [Math.PI / 2]));
    }
  }
  const root = new THREE.Group();
  root.name = 'lichtsnoer';
  for (const [parts, material] of [[dark, cableMaterial()], [wires, filamentMaterial()], [glass, bulbMaterial()]] as const) {
    const mesh = markLoose(new THREE.Mesh(mergeGeometries([...parts]), material), 'cords');
    mesh.name = 'lichtsnoer';
    mesh.receiveShadow = material !== filamentMaterial();
    root.add(mesh);
  }
  return root;
}

/** Eén peertje aan een fitting, hangend aan de oorsprong. Voor in een lamp. */
export function bulb(): THREE.Group {
  const { socket, glass, wire } = bulbParts(new THREE.Vector3(), new THREE.Euler(), [0, 0]);
  const root = new THREE.Group();
  root.name = 'peertje';
  root.add(new THREE.Mesh(socket, cableMaterial()), new THREE.Mesh(wire, filamentMaterial()), new THREE.Mesh(glass, bulbMaterial()));
  return root;
}

// --- Lampen in en aan het huis ---

/**
 * Stof van een lampenkap met een brandende lamp erachter, of met `weave` 0 melkglas. Kan ook op een vorm uit de map, want de
 * gloed hangt alleen af van hoe je ertegenaan kijkt.
 */
export function lampshade({ color = '#e9c48c', strength = 0.95, weave = 1 }: { color?: THREE.ColorRepresentation; strength?: number; weave?: number } = {}): THREE.MeshStandardMaterial {
  const tone = new THREE.Color(color);
  return once(`lampenkap ${tone.getHexString()} ${strength} ${weave}`, () => finish(new THREE.MeshStandardMaterial({ color, roughness: weave ? 0.95 : 0.25, side: THREE.DoubleSide }), {
    patches: 0,
    key: 'lampenkap',
    extend: (shader) => {
      Object.assign(shader.uniforms, { shadeGlow: { value: tone.clone().multiplyScalar(strength) }, shadeWeave: { value: weave } });
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 shadeGlow;\nuniform float shadeWeave;\nvoid main() {')
        .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
          float facingShade = abs( dot( normalize( vViewPosition ), normal ) );
          float threads = placeNoise( vPlace * vec3( 380.0, 900.0, 380.0 ) ) * 0.6 + placeNoise( vPlace * vec3( 70.0, 700.0, 70.0 ) ) * 0.4;
          totalEmissiveRadiance += shadeGlow * vec3( 1.0, 0.82, 0.62 ) * ( 0.3 + 0.85 * facingShade * facingShade ) * mix( 1.0, 0.45 + 1.0 * threads, shadeWeave );`);
    },
  }));
}

const lampParts = (name: string) => {
  const root = new THREE.Group();
  root.name = name;
  const add = (part: THREE.BufferGeometry | THREE.Object3D, material?: THREE.Material, x = 0, y = 0, z = 0) => {
    const object = part instanceof THREE.BufferGeometry ? new THREE.Mesh(part, material) : part;
    object.position.set(x, y, z);
    if (part instanceof THREE.BufferGeometry) object.castShadow = object.receiveShadow = true;
    root.add(object);
    return object;
  };
  return { root, add };
};

/** Een buitenlamp aan de muur: 0,24 m hoog, 0,1 m breed en 0,23 m diep. De muur is z = 0, de onderkant y = 0. */
export function wallLamp({ color = '#22302a' }: { color?: THREE.ColorRepresentation } = {}): THREE.Group {
  const { root, add } = lampParts('muurlamp');
  const paint = plain(color, 0.38, 0.35);
  const out = 0.13;
  add(slab(0.075, 0.17, 0.016, 'flat', 0.005), paint, 0, 0.1, 0.008);
  add(drum(0.0075, 0.0075, out, 12).rotateX(Math.PI / 2), paint, 0, 0.19, out / 2);
  add(drum(0.013, 0.013, 0.012, 14).rotateX(Math.PI / 2), paint, 0, 0.19, 0.021);
  // Een emaille kap, van binnen wit.
  add(turned([[0.098, 0.146], [0.1, 0.15], [0.092, 0.158], [0.05, 0.178], [0.022, 0.196], [0.018, 0.215], [0.01, 0.226], [0, 0.228]], 32), paint, 0, 0, out);
  add(turned([[0.02, 0.19], [0.048, 0.174], [0.09, 0.155], [0.098, 0.146]], 32), plain('#efe9da', 0.35), 0, 0, out);
  add(drum(0.055, 0.048, 0.135, 28, true), clearGlass({ dirt: 0.3 }), 0, 0.083, out).castShadow = false;
  add(new THREE.TorusGeometry(0.0495, 0.0035, 8, 32).rotateX(Math.PI / 2), paint, 0, 0.0155, out);
  for (let i = 0; i < 3; i++) add(drum(0.0018, 0.0018, 0.135, 6), paint, Math.cos(i * 2.094 + 0.5) * 0.054, 0.083, out + Math.sin(i * 2.094 + 0.5) * 0.054);
  add(bulb(), undefined, 0, 0.19, out);
  const spill = glowSpill(0.4, 0.46, 0.14);
  add(spill, undefined, 0, 0.06, 0.0175);
  return root;
}

/** Een hanglamp met een kap van emaille. De oorsprong is het plafond; `drop` is de afstand tot de onderkant van de kap. */
export function pendantLamp({ drop = 0.9, radius = 0.24, height = 0.2, color = '#a63b2c' }: { drop?: number; radius?: number; height?: number; color?: THREE.ColorRepresentation } = {}): THREE.Group {
  const { root, add } = lampParts('hanglamp');
  const neck = -drop + height;
  const metal = plain('#2a2826', 0.4, 0.6);
  add(turned([[0.042, -0.022], [0.045, -0.018], [0.045, -0.004], [0.042, 0], [0, 0]], 28), metal);
  markLoose(add(drum(0.0035, 0.0035, -neck, 8), metal, 0, neck / 2, 0), 'cords');
  const at = (r: number, y: number) => [r * radius, neck - (1 - y) * height] as const;
  add(turned([at(0.985, 0), at(1, 0.015), at(0.99, 0.04), at(0.93, 0.22), at(0.78, 0.46), at(0.52, 0.68), at(0.3, 0.82), at(0.2, 0.9), at(0.17, 1), at(0, 1)], 48), plain(color, 0.24));
  // De binnenkant vangt het licht van de lamp.
  add(turned([at(0.16, 0.92), at(0.29, 0.8), at(0.5, 0.665), at(0.76, 0.45), at(0.915, 0.21), at(0.985, 0)], 48), lampshade({ color: '#fff0d2', strength: 1.25, weave: 0 })).castShadow = false;
  add(new THREE.SphereGeometry(0.055, 28, 20), lampshade({ color: '#fff0d2', strength: 5, weave: 0 }), 0, -drop + 0.055, 0).castShadow = false;
  return root;
}

export interface StandingLampOptions {
  /** Hoogte van de vloer of tafel tot de bovenkant van de kap. */
  height?: number;
  shade?: { top: number; bottom: number; height: number };
  /** Straal van de voet. */
  foot?: number;
  color?: THREE.ColorRepresentation;
}

/** Een lamp op een voet met een stoffen kap: een schemerlampje op tafel, of met andere maten een staande lamp. */
export function standingLamp({ height = 0.36, shade = { top: 0.06, bottom: 0.11, height: 0.13 }, foot = 0.06, color = '#6d7f78' }: StandingLampOptions = {}): THREE.Group {
  const { root, add } = lampParts('lamp');
  const under = height - shade.height;
  const isTall = height > 0.8;
  const brass = plain('#a8853f', 0.32, 0.9);
  if (isTall) {
    add(turned([[0, 0], [foot, 0], [foot, 0.012], [foot * 0.9, 0.02], [foot * 0.25, 0.028], [0.014, 0.05], [0, 0.05]], 40), brass);
    add(drum(0.0095, 0.0095, under + shade.height * 0.4, 16), brass, 0, (under + shade.height * 0.4) / 2, 0);
  } else {
    // Een buikige voet van aardewerk.
    const belly = (share: number) => under * 0.78 * share;
    add(turned([[0, 0], [foot * 0.62, 0], [foot * 0.7, 0.006], [foot * 0.92, belly(0.22)], [foot, belly(0.42)], [foot * 0.84, belly(0.66)], [foot * 0.4, belly(0.88)], [foot * 0.26, belly(1)], [0, belly(1)]], 40), plain(color, 0.2));
    add(drum(0.006, 0.006, under - belly(1) + shade.height * 0.4, 12), brass, 0, belly(1) + (under - belly(1) + shade.height * 0.4) / 2, 0);
  }
  add(drum(shade.top, shade.bottom, shade.height, 48, true), lampshade(), 0, under + shade.height / 2, 0).castShadow = false;
  for (const [r, y] of [[shade.bottom, under], [shade.top, height]] as const) add(new THREE.TorusGeometry(r, 0.0022, 6, 48).rotateX(Math.PI / 2), plain('#d9c49a', 0.8), 0, y, 0);
  add(new THREE.SphereGeometry(Math.min(0.03, shade.top * 0.6), 20, 14), lampshade({ color: '#fff0d2', strength: 6, weave: 0 }), 0, under + shade.height * 0.45, 0).castShadow = false;
  return root;
}
