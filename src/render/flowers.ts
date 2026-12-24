import * as THREE from 'three';
import { Weave } from './foliage';
import { quality } from './quality';
import { seededRandom } from './textures';

/**
 * Losse bloemen, om op een plant of struik te zetten. Ze kijken naar +y en hun hart zit op nul. De meeste zijn bijna
 * wit: ze krijgen hun kleur van de `tint`.
 */
const { lerp } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

/** Een richting vanuit het midden: `heading` rondom, en `lean` radialen vanaf recht omhoog. */
export const toward = (heading: number, lean: number) => new THREE.Vector3(Math.sin(heading) * Math.sin(lean), Math.cos(lean), Math.cos(heading) * Math.sin(lean));
/** Wat bij `toward` de bovenkant van een blad is: naar het hart van de plant toe. */
export const above = (heading: number, lean: number) => new THREE.Vector3(-Math.sin(heading) * Math.cos(lean), Math.sin(lean), -Math.cos(heading) * Math.cos(lean));
/** Punten gelijk verdeeld over een bol, van boven naar beneden. `part` is hoeveel van de bol meedoet. */
export const onBall = (index: number, count: number, part = 1): [heading: number, lean: number] => [index * 2.39996, Math.acos(1 - (2 * part * (index + 0.5)) / count)];

const known = new Map<string, THREE.BufferGeometry>();
/** Bewaart een vorm onder zijn naam, zodat hij maar één keer gemaakt wordt. */
export function once(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geometry = known.get(key);
  if (!geometry) known.set(key, (geometry = make()));
  return geometry;
}

const grey = (light: number) => new THREE.Color(light, light, light);

/** Een bol van een hortensia: tientallen bloempjes van vier blaadjes. */
export const mophead = (seed = 0): THREE.BufferGeometry => once(`hortensia ${seed}`, () => {
  const random = seededRandom(seed * 91 + 17);
  const weave = new Weave();
  const isRich = quality().detail > 0.5;
  for (const [count, far, light, size] of isRich ? [[20, 0.05, 0.55, 0.026], [54, 0.074, 1, 0.021]] as const : [[26, 0.068, 1, 0.03]] as const) {
    for (let i = 0; i < count; i++) {
      const [heading, lean] = onBall(i, count, 0.86);
      const out = toward(heading + (random() - 0.5) * 0.5, lean + (random() - 0.5) * 0.35);
      // Elk bloempje kijkt net een andere kant op.
      const up = out.clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.8));
      const tint = grey(light * (0.82 + random() * 0.2));
      tint.r *= 0.96 + random() * 0.08;
      weave.disc('hortensiabloem', { at: out.clone().multiplyScalar(far * (0.92 + random() * 0.14)).setY(out.y * far * 0.82), up, radius: size * (0.85 + random() * 0.3), cup: 0.05 + random() * 0.2, spin: random() * 6, sides: 6, tint, outward: out.clone().multiplyScalar(0.45), loose: 0.002 });
    }
  }
  return weave.build();
});

/** Een roos met steeds strakkere kransen van blaadjes. Straal ongeveer 4 cm. */
export const rose = (seed = 0): THREE.BufferGeometry => once(`roos ${seed}`, () => {
  const random = seededRandom(seed * 57 + 5);
  const weave = new Weave();
  const isRich = quality().detail > 0.5;
  // Per krans: aantal, hoe ver open, lengte, breedte, kromming en licht.
  const rings = isRich
    ? [[5, 1.3, 0.036, 0.04, 0.9, 1], [5, 0.95, 0.034, 0.038, 0.2, 0.98], [5, 0.62, 0.031, 0.034, -0.5, 0.92], [4, 0.36, 0.028, 0.028, -0.9, 0.84], [3, 0.14, 0.025, 0.022, -1.1, 0.72]] as const
    : [[5, 1.2, 0.036, 0.044, 0.6, 1], [4, 0.5, 0.03, 0.036, -0.7, 0.85]] as const;
  rings.forEach(([count, open, length, width, bend, light], ring) => {
    for (let i = 0; i < count; i++) {
      const heading = ((i + ring * 0.5) / count) * 6.283 + random() * 0.25;
      const lean = open + (random() - 0.5) * 0.18;
      const tint = grey(light * (0.9 + random() * 0.12));
      weave.leaf('rozenblaadje', {
        at: toward(heading, Math.PI / 2).multiplyScalar(0.003), along: toward(heading, lean), up: above(heading, lean), length, width, rows: isRich ? 3 : 1, fold: isRich ? 0.35 : 0, droop: bend,
        tint, foot: tint.clone().multiplyScalar(0.5), outward: toward(heading, 0.5).multiplyScalar(0.3), loose: 0.002,
      });
    }
  });
  for (let i = 0; i < 5; i++) weave.leaf('smal', { at: new THREE.Vector3(0, -0.002, 0), along: toward(i * 1.2566, 1.75), up: above(i * 1.2566, 1.75), length: 0.026, width: 0.009, droop: 0.6 });
  return weave.build();
});

/** Een schermpje bloemen zoals van een geranium, op een steeltje van 2 cm. */
export const umbel = (seed = 0): THREE.BufferGeometry => once(`scherm ${seed}`, () => {
  const random = seededRandom(seed * 31 + 3);
  const weave = new Weave();
  const count = quality().detail > 0.5 ? 16 : 9;
  const green = new THREE.Color(0.9, 1, 0.8);
  for (let i = 0; i < count; i++) {
    const [heading, lean] = onBall(i, count, 0.52);
    const out = toward(heading, lean);
    const at = out.clone().multiplyScalar(0.034).add(new THREE.Vector3(0, -0.012, 0));
    weave.stem([new THREE.Vector3(0, -0.022, 0), at], 0.001, 0.0008, green, 'steel', 3);
    weave.disc('geraniumbloem', { at, up: out.clone().addScaledVector(UP, 0.3), radius: 0.0175 * (0.85 + random() * 0.3), cup: 0.25, spin: random() * 6, sides: 5, tint: grey(0.85 + random() * 0.18), outward: out.multiplyScalar(0.3), loose: 0.003 });
  }
  return weave.build();
});

/** Een zonnebloem van 25 cm breed, met zaadjes in een spiraal en groene blaadjes achter de krans. */
export const sunflowerHead = (seed = 0): THREE.BufferGeometry => once(`zonnebloem ${seed}`, () => {
  const random = seededRandom(seed * 77 + 1);
  const weave = new Weave();
  const petals = quality().detail > 0.5 ? 44 : 22;
  for (let i = 0; i < petals; i++) {
    const heading = (i / petals) * 6.283 * 2 + random() * 0.12;
    const isBack = i >= petals / 2;
    const lean = (isBack ? 1.62 : 1.38) + (random() - 0.5) * 0.3;
    const tint = grey(0.82 + random() * 0.24);
    weave.leaf('zonneblaadje', {
      at: toward(heading, Math.PI / 2).multiplyScalar(0.055), along: toward(heading, lean), up: above(heading, lean), length: 0.078 * (0.85 + random() * 0.3), width: 0.028, rows: 2, fold: 0.25,
      droop: (random() - 0.35) * 1.1, tint, foot: tint.clone().multiplyScalar(0.7), loose: 0.006,
    });
  }
  for (let i = 0; i < 16; i++) {
    const heading = i * 0.3927;
    weave.leaf('beuk', { at: toward(heading, Math.PI / 2).multiplyScalar(0.04).setY(-0.012), along: toward(heading, 1.75), up: above(heading, 1.75), length: 0.06, width: 0.03, droop: -0.4 });
  }
  weave.disc('zonnehart', { at: new THREE.Vector3(0, 0.014, 0), up: UP, radius: 0.066, cup: -0.18, sides: 18 });
  // De achterkant is een dikke groene bodem.
  weave.disc('steel', { at: new THREE.Vector3(0, -0.032, 0), up: UP.clone().negate(), radius: 0.066, cup: -0.4, sides: 12 });
  return weave.build();
});

/** Een waterlelie die open op het water ligt. */
export const lily = (seed = 0): THREE.BufferGeometry => once(`waterlelie ${seed}`, () => {
  const random = seededRandom(seed * 19 + 9);
  const weave = new Weave();
  for (const [count, lean, length, light] of [[9, 1.32, 0.075, 0.95], [9, 0.98, 0.07, 1], [7, 0.62, 0.058, 1.02], [5, 0.3, 0.042, 1]] as const) {
    for (let i = 0; i < count; i++) {
      const heading = ((i + lean) / count) * 6.283 + random() * 0.15;
      weave.leaf('leliebloem', { at: toward(heading, Math.PI / 2).multiplyScalar(0.006), along: toward(heading, lean), up: above(heading, lean), length: length * (0.92 + random() * 0.14), width: length * 0.4, rows: 3, fold: 0.5, droop: -0.5, tint: grey(light), outward: toward(heading, 0.4).multiplyScalar(0.3) });
    }
  }
  const yellow = new THREE.Color(1.5, 1.05, 0.3);
  for (let i = 0; i < 18; i++) {
    const [heading, lean] = onBall(i, 18, 0.4);
    weave.leaf('smal', { at: new THREE.Vector3(0, 0.004, 0), along: toward(heading, lean), up: above(heading, lean), length: 0.024, width: 0.005, tint: yellow });
  }
  return weave.build();
});

/** Zet een hangend klokje op een weefsel: een buis die wijder wordt, met een omgekrulde mond. */
export function bell(weave: Weave, at: THREE.Vector3, way: THREE.Vector3, length: number, tint: THREE.Color, wide = 0.28): void {
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, way.clone().normalize());
  const sides = quality().detail > 0.5 ? 7 : 5;
  weave.tube('klokje', at, turn, [[0, 0.1], [0.12, 0.62], [0.55, 0.8], [0.88, 1], [1, 1.35]].map(([y, r]) => [y! * length, r! * length * wide]), sides, tint, length * 0.05);
}

/** Bij een bloem van zo groot hoort zo'n vorm: gebruikt voor losse bloemetjes in een struik. */
export type BloomKind = 'hortensia' | 'roos' | 'geranium' | 'wilderoos';
export const BLOOMS: Record<BloomKind, { shape: (seed: number) => THREE.BufferGeometry; radius: number }> = {
  hortensia: { shape: mophead, radius: 0.085 },
  roos: { shape: rose, radius: 0.04 },
  geranium: { shape: umbel, radius: 0.045 },
  wilderoos: { shape: () => once('wilderoos', () => new Weave().disc('wilderoos', { at: new THREE.Vector3(), up: UP, radius: 0.026, cup: 0.35, loose: 0.003 }).build()), radius: 0.026 },
};
/** Donkerder en lichter rond een kleur, voor bloemen naast elkaar. */
export const vary = (color: THREE.ColorRepresentation, amount: number, random: () => number) => new THREE.Color(color).multiplyScalar(lerp(1 - amount, 1 + amount * 0.6, random()));
