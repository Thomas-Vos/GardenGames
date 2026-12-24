import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drum, inMetres, slab } from './metric';
import { quality } from './quality';
import { plain, surface } from './surface';
import type { SurfaceName } from './surfaces';
import { seededRandom } from './textures';

export interface FenceOptions {
  length: number;
  height: number;
  /** Het hout van de planken, en van de palen en de regel als `frame` niets anders zegt. */
  look?: Extract<SurfaceName, 'hout' | 'houtOud' | 'houtDonker' | 'houtLicht' | 'geverfdHout'>;
  frame?: Extract<SurfaceName, 'hout' | 'houtOud' | 'houtDonker' | 'houtLicht' | 'geverfdHout'>;
  tint?: THREE.ColorRepresentation;
  seed?: number;
  /** Ongeveer zoveel meter tussen de palen. `false` als de palen al in de map staan. */
  posts?: number | false;
  /** De liggende regel bovenop. */
  cap?: boolean;
  /** Een betonnen plaat onderaan, zoals bij veel schuttingen. Zo hoog is hij, in meters. */
  base?: number;
  /** Breedte van een plank. */
  board?: number;
}

/** De planken liggen iets terug, zodat de palen ervoor uitsteken. */
const FACE = -0.02;
const THICK = 0.02;

/** Een kleur per plank, onderaan donkerder en groener dan bovenaan: daar spat de regen op. */
function shade(geometry: THREE.BufferGeometry, tone: THREE.Color, damp: number): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const position = geometry.attributes.position!;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const low = damp * (1 - (position.getY(i) - min.y) / Math.max(0.001, max.y - min.y));
    colors.set([tone.r * (1 - 0.36 * low), tone.g * (1 - 0.28 * low), tone.b * (1 - 0.38 * low)], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Een schutting van losse, verweerde planken. Hij begint op x = 0 en loopt naar +x; de voorkant kijkt naar +z en ligt op
 * z = 0. Alleen de voorkant is afgewerkt. Voeg hem met `bakeGarden` samen met de rest van de tuin.
 */
export function fence({ length, height, look = 'houtOud', frame = look, tint = '#ffffff', seed = 1, posts = 1.9, cap = true, base = 0, board = 0.142 }: FenceOptions): THREE.Group {
  const random = seededRandom(seed * 101 + Math.round(length * 10));
  const spread = (size: number) => (random() - 0.5) * 2 * size;
  const root = new THREE.Group();
  root.name = 'schutting';
  const fine = quality().tier !== 'laag';
  const block = (w: number, h: number, d: number, grain: 'long' | 'up' | 'flat', bevel?: number) =>
    (fine ? slab(w, h, d, grain, bevel) : inMetres(new THREE.BoxGeometry(w, h, d), grain));
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, castShadow: boolean) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // Erachter een donkere wand: door de kieren zie je niets, en de schaduw is één rustig vlak zonder flikkerende streepjes.
  add(new THREE.BoxGeometry(length, height, 0.02).translate(length / 2, height / 2, -0.09), plain('#1d1814', 1), true);

  const count = Math.max(1, Math.round(length / board));
  const each = length / count;
  const planks: THREE.BufferGeometry[] = [];
  const heads: THREE.BufferGeometry[] = [];
  const rails = [base + 0.16, base + (height - base) * 0.52, height - 0.17];
  const tone = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // Zonder regel erop zie je dat ze niet even lang zijn.
    const tall = height - base - (cap ? 0.01 : 0.012 + random() * 0.02) - 0.008;
    const x = (i + 0.5) * each;
    // Om en om iets naar voren, en elke plank is een beetje krom getrokken.
    const depth = FACE - THICK / 2 - (i % 2) * 0.007 - random() * 0.006;
    const lean = spread(0.0022);
    const plank = block(each - 0.004 - random() * 0.007, tall, THICK, 'up', 0.004)
      .rotateY(spread(0.02)).rotateZ(lean).translate(x, base + 0.008 + tall / 2, depth);
    const grey = random();
    tone.setRGB(1, 1, 1).multiplyScalar(0.76 + 0.3 * random());
    tone.r *= 1.03 - 0.07 * grey;
    tone.b *= 0.94 + 0.12 * grey;
    planks.push(shade(plank, tone, 0.6 + 0.5 * random()));
    if (!fine) continue;
    for (const y of rails) for (const side of [-1, 1]) {
      heads.push(new THREE.CircleGeometry(0.0042, 6).translate(x + side * each * 0.27 + spread(0.006), y + spread(0.012), depth + THICK / 2 + 0.0016));
    }
  }
  add(mergeGeometries(planks), surface(look, { tint, vertexColors: true, grime: 0.35 }), false);
  if (heads.length) add(mergeGeometries(heads), plain('#4a403a', 0.55, 0.6), false);

  const timber = surface(frame, { tint, grime: 0.3 });
  if (base) {
    const plates = Math.max(1, Math.round(length / 1.9));
    for (let i = 0; i < plates; i++) {
      add(block(length / plates - 0.006, base, 0.036, 'flat').translate((i + 0.5) * (length / plates), base / 2, FACE - 0.02), surface('beton', { grime: 0.5 }), false);
    }
  }
  const bays = Math.max(1, Math.round(length / (posts || 1.9)));
  if (posts !== false) {
    for (let i = 0; i <= bays; i++) {
      const x = (i * length) / bays;
      const tall = height + 0.09 + random() * 0.015;
      const post = block(0.09, tall, 0.09, 'up', 0.007).rotateY(spread(0.03)).rotateZ(spread(0.004)).translate(x, tall / 2, -0.024);
      add(post, timber, true);
      // Een zinken dopje houdt de regen uit het kopse hout.
      if (fine) add(drum(0.012, 0.07, 0.03, 4).rotateY(Math.PI / 4).translate(x, tall + 0.014, -0.024), surface('zink'), true);
    }
  }
  if (cap) {
    for (let i = 0; i < bays; i++) {
      const span = length / bays;
      const inset = posts === false ? 0.002 : 0.047;
      add(block(span - inset * 2, 0.036, 0.13, 'long', 0.006).rotateX(0.05).rotateZ(spread(0.0025)).translate((i + 0.5) * span, height + 0.012, -0.045), timber, true);
    }
  }
  return root;
}
