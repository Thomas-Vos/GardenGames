import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { garden, layout } from '../maps/garden';
import { bowlBoard, signBoard } from '../maps/gardenThings';
import type { BowlGlow } from './bowlGlow';
import { craft, lathe, screwHead, shaded, stand } from './joinery';
import { standing } from './foliage';
import { slab } from './metric';
import { PALETTE } from './palette';
import { quality } from './quality';
import { finish, plain, surface } from './surface';
import { TextBoard, seededRandom } from './textures';

/** De voerbakken met hun bordjes, en het bord met de kamercode. */

const { lerp } = THREE.MathUtils;
const isRich = () => quality().detail > 0.5;

/** De felle zon maakt kleuren voller. Iets matter geverfd komt een kleur in beeld uit zoals hij bedoeld is. */
function toned(color: string): THREE.Color {
  const { h, s, l } = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return new THREE.Color().setHSL(h, s * 0.8, l * 0.92, THREE.SRGBColorSpace);
}

// --- Borden ---

/** Verf op hout met tekst erop. De plaat krijgt vuile hoeken, streken van de kwast en een roestspoor onder elke schroef. */
function boardFace(text: TextBoard, width: number, height: number, screws: readonly (readonly [number, number])[], seed: number): THREE.MeshStandardMaterial {
  const { normalMap, roughness } = surface('perkament');
  // De uv is in meters, want zo wil het reliëf van de verf het. De tekst vult precies het bord.
  text.texture.repeat.set(1 / width, 1 / height);
  const material = new THREE.MeshStandardMaterial({ map: text.texture, normalMap, normalScale: new THREE.Vector2(1.4, 1.4), roughness });
  material.name = 'bordplaat';
  material.userData.isPacked = true;
  return finish(material, {
    patches: 0.04,
    key: 'bordplaat',
    extend: (shader) => {
      const spots = screws.map(([x, y]) => new THREE.Vector2(x, y));
      Object.assign(shader.uniforms, { boardSize: { value: new THREE.Vector2(width, height) }, boardSeed: { value: seed * 3.7 }, boardScrews: { value: spots } });
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec2 boardSize;\nuniform float boardSeed;\nuniform vec2 boardScrews[4];\nvoid main() {')
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          vec2 onBoard = vMapUv * boardSize;
          float strokes = placeNoise( vec3( onBoard * vec2( 9.0, 520.0 ), boardSeed ) ) * 0.6 + placeNoise( vec3( onBoard * vec2( 26.0, 1100.0 ), boardSeed + 5.0 ) ) * 0.4;
          float stain = placeNoise( vec3( onBoard * vec2( 9.0, 7.0 ), boardSeed + 11.0 ) ) * 0.6 + placeNoise( vec3( onBoard * 31.0, boardSeed + 13.0 ) ) * 0.4;
          diffuseColor.rgb *= 0.95 + 0.07 * strokes;
          // Vuil blijft in de hoek tussen de plaat en de lijst zitten, onderaan het meest.
          vec2 toRim = min( onBoard, boardSize - onBoard );
          float grimy = ( 1.0 - smoothstep( 0.004, 0.03 + 0.05 * stain, min( toRim.x, onBoard.y ) ) ) * 0.6 + ( 1.0 - smoothstep( 0.004, 0.02 + 0.03 * stain, toRim.y ) ) * 0.35;
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.66, 0.6, 0.48 ), min( 1.0, grimy ) * ( 0.3 + 0.7 * stain ) );
          for ( int i = 0; i < 4; i ++ ) {
            vec2 below = onBoard - boardScrews[ i ];
            float wide = 0.0035 + 0.004 * placeNoise( vec3( below.y * 90.0, float( i ), boardSeed ) );
            float run = step( below.y, 0.0 ) * exp( below.y * ( 22.0 + 30.0 * placeNoise( vec3( float( i ) * 7.0, boardSeed, 1.0 ) ) ) );
            float rust = ( 1.0 - smoothstep( wide * 0.4, wide, abs( below.x + 0.002 * sin( below.y * 60.0 ) ) ) ) * run + 0.8 * ( 1.0 - smoothstep( 0.009, 0.014, length( below ) ) );
            diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.72, 0.5, 0.32 ), 0.55 * min( 1.0, rust ) );
          }`);
    },
  });
}

const [STEEL, WHITE] = [new THREE.Color('#8d8378'), new THREE.Color('#ffffff')];

interface SignOptions {
  /** Buitenmaat, met de lijst erbij. */
  width: number;
  height: number;
  /** Hoe breed de lijst is, en hoe ver hij voor en achter de plaat uitsteekt. */
  rail: number;
  proud: number;
  back: number;
  screws: readonly (readonly [number, number])[];
  text: TextBoard;
  frame: THREE.Material;
  /** Kleur van een lijst die met zijn schroeven in één keer getekend wordt. */
  glaze?: THREE.Color;
  seed: number;
}

/** Een geschilderde plaat in een houten lijst. Het midden ligt op de oorsprong, de voorkant van de plaat op z = 0. */
function signOf(name: string, { width, height, rail, proud, back, screws, text, frame, glaze, seed }: SignOptions): THREE.Group {
  const { root, add } = craft(name);
  const random = seededRandom(seed * 71 + 5);
  const thick = proud + back;
  // Geen lat is precies even breed, en ze liggen nooit helemaal gelijk.
  const uneven = () => (random() - 0.5) * 0.0016;
  const rails = [-1, 1].flatMap((side) => [
    slab(width, rail, thick, 'long', 0.0045).rotateZ(uneven()).translate(0, (side * (height - rail)) / 2, (proud - back) / 2 + uneven() * 0.6),
    slab(rail, height - 2 * rail + 0.001, thick - 0.0015, 'long', 0.0045).rotateZ(uneven()).translate((side * (width - rail)) / 2, 0, (proud - back) / 2 - 0.0008),
  ]);
  // De achterkant is een dichte plaat in dezelfde verf.
  rails.push(slab(width - rail, height - rail, back * 0.7, 'long', 0.002).translate(0, 0, -back * 0.45));
  const heads = mergeGeometries(screws.map(([x, y]) => screwHead(0.0075, random() * 3).translate(x, y, 0.001)));
  if (glaze) {
    // De kleur van de verf gaat er straks nog overheen, dus die halen we er bij het metaal vast uit.
    const [{ color }, { r, g, b }] = [heads.attributes, STEEL];
    for (let i = 0; i < color!.count; i++) color!.setXYZ(i, (color!.getX(i) * r) / glaze.r, (color!.getY(i) * g) / glaze.g, (color!.getZ(i) * b) / glaze.b);
    add(mergeGeometries([...rails.map((shape) => shaded(shape, () => WHITE)), heads].map((shape) => (shape.index ? shape.toNonIndexed() : shape))), frame);
  } else {
    add(mergeGeometries(rails), frame);
    add(heads, plain(STEEL, 0.42, 0.75, { vertexColors: true })).castShadow = false;
  }

  const ratio = 384 / 224;
  const wide = width - 2 * rail + 0.006;
  const [w, h] = name === CODE ? [wide, height - 2 * rail + 0.006] : [wide, wide / ratio];
  const plate = new THREE.PlaneGeometry(w, h);
  const { uv } = plate.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, uv!.getX(i) * w, uv!.getY(i) * h);
  add(plate, boardFace(text, w, h, screws.map(([x, y]) => [x + w / 2, y + h / 2]), seed)).castShadow = false;
  return root;
}

const CODE = 'bord met de kamercode';
const SIGN = 'bordje achter een voerbak';

/** Scherp genoeg om er met je neus voor te staan. */
const sharp = () => (isRich() ? 2 : 1);

/** Het bord met de kamercode, vastgeschroefd op een paal van de schutting. Het staat al op zijn plek. */
export function codeBoard(): { root: THREE.Group; text: TextBoard } {
  const text = new TextBoard(512 * sharp(), 310 * sharp(), PALETTE.parchment, PALETTE.espresso);
  const screws = [-1, 1].flatMap((side) => [[0.035 * side, 0.315], [0.035 * side, -0.315]] as const);
  const root = signOf(CODE, {
    width: 1.26, height: 0.8, rail: 0.046, proud: 0.012, back: signBoard.thickness - 0.004, screws, text, seed: 3,
    frame: surface('houtOud', { tint: '#c9b79c' }),
  });
  root.position.set(layout.sign.x + signBoard.thickness, signBoard.middle, layout.sign.z);
  root.rotation.set(0, Math.PI / 2, 0.004);
  return { root, text };
}

type BowlId = keyof typeof layout.bowls;

const COLORS: Record<BowlId, string> = {
  petryk: PALETTE.purple, impostor: PALETTE.steel, animal: PALETTE.sage, settings: PALETTE.mustard, start: PALETTE.terracotta, hide: PALETTE.sage, ffa: PALETTE.pink, tag: PALETTE.orange,
};

// --- Bakken ---

/** Doorsnede van een bak, van de voet over de rand heen naar de bodem. Past in de kegel uit de map. */
const OUTSIDE = [
  [0, 0.004], [0.2, 0.004], [0.206, 0], [0.219, 0], [0.2235, 0.004], [0.224, 0.0115], [0.2245, 0.0125], [0.227, 0.018], [0.236, 0.026], [0.252, 0.044], [0.267, 0.066], [0.279, 0.087], [0.285, 0.0955],
  [0.292, 0.1], [0.2985, 0.1045], [0.3, 0.1085], [0.2975, 0.1125], [0.291, 0.1142], [0.284, 0.1125], [0.279, 0.107], [0.2765, 0.1015],
] as const;
const INSIDE = [[0.276, 0.1005], [0.273, 0.094], [0.262, 0.076], [0.245, 0.058], [0.2, 0.046], [0, 0.044]] as const;
const PROFILE = [...OUTSIDE, ...INSIDE];
/** Hoe hoog het voer ligt en hoe breed. */
const FEED = { level: 0.079, radius: 0.2655 };

const [CLAY, CREAM] = [new THREE.Color('#8f7257'), new THREE.Color('#ded3bd')];

/** Een bak van geglazuurd aardewerk. Het glazuur loopt op de rand dun uit en de voet is kale klei. */
function ceramic(glaze: THREE.Color, seed: number): THREE.BufferGeometry {
  const shape = lathe(PROFILE, isRich() ? 72 : 28);
  // Met de hand gedraaid, dus nooit helemaal rond.
  const { position } = shape.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, z] = [position!.getX(i), position!.getZ(i)];
    const angle = Math.atan2(z, x);
    const round = 1 - 0.006 * (0.5 + 0.5 * Math.sin(angle * 2 + seed)) - 0.002 * Math.sin(angle * 5 + seed * 2);
    position!.setXYZ(i, x * round, position!.getY(i) + 0.0011 * Math.sin(angle * 2 + seed * 3) * (position!.getY(i) / 0.11), z * round);
  }
  // De kleuren hier gaan nog keer de kleur van het glazuur.
  const over = (color: THREE.Color) => new THREE.Color(color.r / glaze.r, color.g / glaze.g, color.b / glaze.b);
  const [foot, inner] = [over(CLAY), over(CREAM)];
  // Een kleur per punt van de doorsnede. Op de rand loopt het glazuur dun uit, dus daar is het iets lichter.
  const tones = PROFILE.map(([, y], i) => (y < 0.012 && i < 6 ? foot : i >= OUTSIDE.length ? inner : new THREE.Color().setScalar(i > 13 ? 1.12 : 0.84 + 1.6 * y)));
  const colors = new Float32Array(position!.count * 3);
  for (let i = 0; i < position!.count; i++) tones[i % PROFILE.length]!.toArray(colors, i * 3);
  return shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Hoe hoog het voer op elke plek in een bak ligt: een ongelijke hoop, met kuiltjes waar net gepikt is. */
function heapOf(random: () => number): (x: number, z: number) => number {
  const { level, radius } = FEED;
  const dents = Array.from({ length: 3 }, () => {
    const [angle, r] = [random() * Math.PI * 2, radius * (0.25 + random() * 0.45)];
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r, size: 0.035 + random() * 0.035, deep: 0.006 + random() * 0.007 };
  });
  const phase = random() * 6;
  return (x, z) => {
    const out = Math.hypot(x, z) / radius;
    let y = level + 0.007 * (1 - out ** 2) - 0.004 * out ** 8 + 0.0028 * Math.sin(x * 34 + phase) * Math.cos(z * 29 + phase) + 0.0014 * Math.sin(x * 90 + z * 60);
    for (const dent of dents) {
      const away = Math.hypot(x - dent.x, z - dent.z) / dent.size;
      y += dent.deep * (0.45 * Math.exp(-((away - 1.25) ** 2) * 6) - Math.exp(-away * away * 1.6));
    }
    return y;
  };
}

function feed(heightAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const [rings, sides] = isRich() ? [14, 44] : [6, 20];
  const [points, uv, index]: [number[], number[], number[]] = [[], [], []];
  for (let ring = 0; ring <= rings; ring++) {
    for (let side = 0; side <= sides; side++) {
      const [r, angle] = [(ring / rings) ** 0.85 * FEED.radius, (side / sides) * Math.PI * 2];
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      points.push(x, heightAt(x, z), z);
      uv.push(x, z);
      if (ring === rings || side === sides) continue;
      const a = ring * (sides + 1) + side;
      index.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const GRAINS = ['#c49a56', '#b98a48', '#d6b878', '#8a5a34', '#2f2a26', '#4a4037', '#c9b48a', '#d8a63e'] as const;

interface Dish { bowl: THREE.Object3D; heightAt: (x: number, z: number) => number }

/** Losse zaadjes boven op het voer, van alle bakken samen. Zo zie je van dichtbij dat het echt los spul is. */
function looseSeeds(dishes: readonly Dish[], random: () => number): THREE.InstancedMesh {
  const each = isRich() ? Math.round(270 * quality().detail) : 45;
  const seeds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 3).scale(0.0026, 0.0019, 0.0044), plain('#ffffff', 0.5), dishes.length * each);
  seeds.name = 'voerbak';
  seeds.receiveShadow = true;
  const [turn, size, place, tone] = [new THREE.Quaternion(), new THREE.Vector3(), new THREE.Matrix4(), new THREE.Color()];
  dishes.forEach(({ bowl, heightAt }, b) => {
    bowl.updateMatrixWorld(true);
    for (let i = 0; i < each; i++) {
      // Een deel ligt gemorst naast de bak, waar geen gras groeit.
      const spilt = i % 7 === 0;
      const [r, angle] = [spilt ? 0.245 + random() ** 2 * 0.13 : Math.sqrt(random()) * FEED.radius * 0.96, random() * Math.PI * 2];
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      const at = new THREE.Vector3(x, spilt ? 0.004 : heightAt(x, z) + 0.001, z);
      const grow = new THREE.Vector3((random() - 0.5) * 0.9, 1, (random() - 0.5) * 0.9).normalize();
      // Van tarwekorrel tot zonnebloempit.
      size.set(1, 1, 1).lerp(new THREE.Vector3(1.6, 1.4, 1.35), random()).multiplyScalar(lerp(0.8, 1.15, random()));
      place.compose(at, standing({ at, grow, spin: random() * 6.28 }, turn), size).premultiply(bowl.matrixWorld);
      seeds.setMatrixAt(b * each + i, place);
      seeds.setColorAt(b * each + i, tone.set(GRAINS[Math.floor(random() * GRAINS.length)]!).multiplyScalar(lerp(0.7, 1.1, random())));
    }
  });
  return seeds;
}

/** Alle voerbakken met hun bordjes, op hun plek. Wat oplicht en opveert, weet `glow`. */
export function feedingBowls(glow: BowlGlow): { root: THREE.Group; texts: Record<BowlId, TextBoard> } {
  const root = new THREE.Group();
  const random = seededRandom(311);
  const timber = surface('houtOud', { tint: '#a08c74', grime: 0.6 });
  const texts: Partial<Record<BowlId, TextBoard>> = {};
  const dishes = (Object.keys(layout.bowls) as BowlId[]).map((id, i): Dish => {
    const at: { x: number; z: number; turn: number; size?: number } = layout.bowls[id];
    const glaze = toned(COLORS[id]);
    const place = (object: THREE.Object3D) => root.add(stand(object, at, garden.terrain(at.x, at.z)));

    const bowl = craft('voerbak');
    const heightAt = heapOf(random);
    bowl.add(ceramic(glaze, i + 1), glow.paint(id, 'keramiek', { tint: glaze, vertexColors: true })).rotation.y = i * 1.3;
    bowl.add(feed(heightAt), surface('zaad')).castShadow = false;
    place(bowl.root);

    const { front, depth } = bowlBoard;
    const posts = craft(SIGN);
    for (const side of [-1, 1]) {
      posts.add(slab(0.04, 0.79, 0.04, 'long', 0.007), timber, side * 0.24, 0.345, front - depth - 0.02).rotation.set((random() - 0.5) * 0.012, (random() - 0.5) * 0.12, 0);
    }
    place(posts.root);

    const text = (texts[id] = new TextBoard(384 * sharp(), 224 * sharp(), PALETTE.parchment, PALETTE.espresso));
    // Start heeft een dikkere rand dan de rest.
    const sign = signOf(SIGN, {
      width: 0.68, height: 0.4, rail: id === 'start' ? 0.043 : 0.028, proud: 0.011, back: depth, text, seed: i + 10,
      screws: [-0.24, 0.24].flatMap((x) => [[x, -0.145], [x, 0.145]] as const),
      frame: glow.paint(id, 'geverfdHout', { tint: glaze, vertexColors: true }), glaze,
    });
    sign.position.set(0, 0.5, front);
    sign.rotation.z = (random() - 0.5) * 0.016;
    const lifted = new THREE.Group().add(sign);
    place(lifted);
    glow.lifts(id, lifted);
    return { bowl: bowl.root, heightAt };
  });
  root.add(looseSeeds(dishes, random));
  return { root, texts: texts as Record<BowlId, TextBoard> };
}
