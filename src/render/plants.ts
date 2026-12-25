import * as THREE from 'three';
import { tub } from '../maps/gardenThings';
import { Weave, earthMaterial, leafMaterial, scatter, sprayMaterial, withShadow, type LeafName, type LeafShape, type Spot } from './foliage';
import { above, bell, onBall, once, rose, sunflowerHead, toward, umbel, lily } from './flowers';
import { markLoose } from './loose';
import { inMetres } from './metric';
import { quality } from './quality';
import { merge } from './shapes';
import { plain, surface } from './surface';
import { seededRandom } from './textures';

/**
 * Alle planten die geen boom, struik of heg zijn. Ze staan met hun voet op nul en hebben bij `size` 1 hun echte maat.
 * Eén plant vraag je met `plant`, een hele rij of border met `plants`: dat zijn dan maar een paar tekenopdrachten.
 */
export type PlantKind =
  | 'hosta' | 'varen' | 'lavendel' | 'siergras' | 'geranium' | 'rozen' | 'vingerhoedskruid' | 'zonnebloem'
  | 'basilicum' | 'bieslook' | 'tijm' | 'kool' | 'sla' | 'wortel' | 'pompoenblad' | 'riet' | 'lisdodde'
  | 'waterlelie' | 'lelieblad' | 'gatenplant' | 'ondergroei' | 'grasrand';

const { clamp, lerp } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

type Between = (from: number, to: number) => number;
/** Waar een plant van gemaakt wordt: losse blaadjes, en hele takjes in één plaatje. */
interface Beds { leaf: Weave; spray: Weave; between: Between; seed: number }

const tone = (r: number, g: number, b: number, light = 1) => new THREE.Color(r * light, g * light, b * light);
/** Iets andere kleur per blad: geler of blauwer, lichter of donkerder. */
const mixed = (between: Between, light = 1, spread = 0.12) => {
  const warm = between(-spread, spread);
  const bright = light * between(1 - spread, 1 + spread * 0.7);
  return tone(1 + warm, 1, 1 - warm, bright);
};
const isRich = () => quality().detail > 0.5;
/** Minder bladeren op een langzame computer. */
const some = (count: number) => Math.max(3, Math.round(count * lerp(0.45, 1, clamp((quality().detail - 0.35) / 0.65, 0, 1))));
const spanned = (rows: number) => (isRich() ? rows : Math.max(1, Math.round(rows / 2)));

/** Een steel die vanuit `foot` omhoog komt en onder zijn gewicht doorbuigt. Van `start` naar `end` radialen vanaf recht omhoog. */
function arch(foot: THREE.Vector3, heading: number, start: number, end: number, length: number, steps = 5): { path: THREE.Vector3[]; tip: THREE.Vector3; along: THREE.Vector3; up: THREE.Vector3 } {
  const path = [foot.clone()];
  for (let i = 0; i < steps; i++) path.push(path[i]!.clone().addScaledVector(toward(heading, lerp(start, end, (i + 0.5) / steps)), length / steps));
  return { path, tip: path[steps]!, along: toward(heading, end), up: above(heading, end) };
}
const foot = (heading: number, far: number, y = 0) => new THREE.Vector3(Math.sin(heading) * far, y, Math.cos(heading) * far);

/** Een krans van bladeren uit één punt, van buiten (plat en oud) naar binnen (steil en jong). */
function rosette({ leaf, between }: Beds, name: LeafName, count: number, set: (inner: number, heading: number) => { from: THREE.Vector3; start: number; end: number; stalk: number; thick: number; blade: Omit<LeafShape, 'at' | 'along' | 'up'> }): void {
  const total = some(count);
  for (let i = 0; i < total; i++) {
    const heading = i * 2.4 + between(-0.25, 0.25);
    const { from, start, end, stalk, thick, blade } = set(i / (total - 1), heading);
    const { path, tip, along, up } = arch(from, heading, start, end, stalk, 3);
    if (thick > 0) leaf.stem(path, thick, thick * 0.65, blade.tint, 'steel', isRich() ? 5 : 3);
    leaf.leaf(name, { ...blade, at: tip, along, up: up.applyAxisAngle(along, between(-0.25, 0.25)) });
  }
}

const GROW: Record<PlantKind, (beds: Beds) => void> = {
  /** Grote bladeren die naar buiten vallen, jong blad in het midden, en stengels met lila klokjes. */
  hosta(beds) {
    const { leaf, between } = beds;
    rosette(beds, 'hosta', 38, (inner, heading) => ({
      from: foot(heading, lerp(0.09, 0.02, inner)), start: lerp(0.5, 0.05, inner), end: lerp(1.35, 0.3, inner ** 0.8) + between(-0.12, 0.12), stalk: lerp(0.26, 0.2, inner) * between(0.85, 1.15), thick: 0.0055,
      blade: {
        length: lerp(0.27, 0.17, inner) * between(0.85, 1.12), width: lerp(0.19, 0.1, inner) * between(0.9, 1.1), heel: 0.1, rows: spanned(6), fold: lerp(0.24, 0.6, inner), droop: lerp(1.15, 0.7, inner) * between(0.7, 1.3), wave: 0.07,
        tint: mixed(between, lerp(0.88, 1.1, inner)), foot: mixed(between, 0.6), outward: toward(heading, 0.6).multiplyScalar(0.15), loose: 0.008,
      },
    }));
    const lilac = tone(0.7, 0.56, 0.86);
    for (let i = 0; i < 3; i++) {
      const heading = 0.5 + i * 2.2 + between(-0.4, 0.4);
      const { path } = arch(foot(heading, 0.03), heading, 0.06, between(0.35, 0.6), between(0.62, 0.78), 7);
      leaf.stem(path, 0.0045, 0.002, tone(0.95, 1, 0.8), 'steel', 5, 0.01);
      const curve = new THREE.CatmullRomCurve3(path);
      for (let j = 0; j < 13; j++) {
        const t = j / 12;
        const side = heading + j * 2.1;
        bell(leaf, curve.getPoint(lerp(0.62, 1, t)), toward(side, lerp(2.6, 1.1, t)), lerp(0.04, 0.016, t), lilac.clone().multiplyScalar(between(0.85, 1.1)), 0.24);
      }
    }
  },

  /** Overhangende veren, met in het hart nog opgerold jong blad. */
  varen({ leaf, spray, between }) {
    const count = some(26);
    for (let i = 0; i < count; i++) {
      const inner = i / (count - 1);
      const heading = i * 2.4 + between(-0.2, 0.2);
      const lean = lerp(0.75, 0.12, inner) + between(-0.1, 0.1);
      const length = lerp(0.62, 0.5, inner) * between(0.82, 1.1);
      spray.card('varenveer', {
        at: foot(heading, lerp(0.07, 0.01, inner)), along: toward(heading, lean), up: above(heading, lean), length, width: length * between(0.36, 0.44), rows: spanned(9), fold: 0.22,
        droop: lerp(1.25, 0.95, inner) * between(0.8, 1.2), tint: mixed(between, lerp(0.82, 1.15, inner)), foot: mixed(between, 0.45), outward: toward(heading, 0.4).multiplyScalar(0.25), loose: 0.02,
      });
    }
    if (!isRich()) return;
    for (let i = 0; i < 4; i++) {
      const heading = i * 1.6 + between(-0.3, 0.3);
      const { path } = arch(foot(heading, 0.05), heading, 0.15, 0.05, between(0.1, 0.22), 3);
      const top = path.at(-1)!;
      const out = toward(heading, Math.PI / 2);
      for (let s = 1; s <= 14; s++) {
        const [angle, r] = [s * 0.62, 0.022 * (1 - s * 0.055)];
        path.push(top.clone().addScaledVector(out, 0.022 - Math.cos(angle) * r).addScaledVector(UP, Math.sin(angle) * r));
      }
      leaf.stem(path, 0.006, 0.0025, tone(1.15, 1.1, 0.9), 'steel', 5);
    }
  },

  /** Een grijsgroene bol met honderden paarse aren. */
  lavendel({ leaf, spray, between }) {
    const silver = (light: number) => tone(1.0, 1.02, 1.35, light * between(0.85, 1.1));
    for (let i = 0; i < some(150); i++) {
      const [heading, lean] = onBall(i, some(150), 0.46);
      const out = toward(heading, lean + between(-0.1, 0.1));
      leaf.leaf('smal', { at: out.clone().multiplyScalar(between(0.03, 0.11)).setY(Math.max(0.01, out.y * 0.12)), along: out.add(new THREE.Vector3(0, 0.4, 0)), up: above(heading, lean), length: between(0.06, 0.1), width: 0.0065, tint: silver(1), foot: silver(0.55), droop: 0.3, loose: 0.003 });
    }
    const stalks = some(64);
    for (let i = 0; i < stalks; i++) {
      const [heading, lean] = onBall(i, stalks, 0.3);
      const { path, tip, along, up } = arch(foot(heading, lean * 0.09, 0.06), heading, lean * 0.5, lean * 0.85 + between(-0.05, 0.1), between(0.2, 0.32), 3);
      leaf.stem(path, 0.0016, 0.0012, silver(0.95), 'steel', 3, 0.008);
      const tint = mixed(between, between(0.85, 1.15), 0.08);
      for (const turn of [0, Math.PI / 2]) {
        spray.card('lavendelaar', { at: tip.clone().addScaledVector(along, -0.012), along, up: up.clone().applyAxisAngle(along, turn + i), length: between(0.05, 0.075), width: 0.017, tint, loose: 0.01, outward: toward(heading, 0.4).multiplyScalar(0.4) });
      }
    }
  },

  /** Een fontein van smalle sprieten met zachte pluimen. */
  siergras({ leaf, spray, between }) {
    const count = some(170);
    for (let i = 0; i < count; i++) {
      const heading = i * 2.4 + between(-0.3, 0.3);
      const inner = i / count;
      const lean = lerp(0.62, 0.05, inner) + between(-0.1, 0.1);
      const isDry = between(0, 1) > 0.9;
      const tint = isDry ? tone(1.7, 1.15, 0.9) : mixed(between, lerp(0.8, 1.1, inner), 0.14);
      leaf.leaf('spriet', { at: foot(heading, lerp(0.06, 0.005, inner)), along: toward(heading, lean), up: above(heading, lean), length: between(0.36, 0.62), width: between(0.006, 0.01), rows: spanned(5), droop: lerp(1.9, 0.7, inner) * between(0.7, 1.2), tint, foot: tint.clone().multiplyScalar(0.5), outward: toward(heading, 0.3).multiplyScalar(0.3), loose: 0.03 });
    }
    for (let i = 0; i < 12; i++) {
      const heading = i * 2.4;
      const { path, tip, along, up } = arch(foot(heading, 0.02), heading, between(0.03, 0.2), between(0.25, 0.6), between(0.5, 0.68), 4);
      leaf.stem(path, 0.0018, 0.001, tone(1.5, 1.2, 0.9), 'steel', 3, 0.03);
      for (const turn of [0, 1.5]) spray.card('bloemaar', { at: tip, along, up: up.clone().applyAxisAngle(along, turn), length: between(0.12, 0.17), width: 0.032, rows: 2, droop: 0.5, tint: tone(0.62, 0.48, 0.34, between(0.9, 1.15)), loose: 0.03 });
    }
  },

  /** Ronde, geschulpte bladeren met een donkere band, en schermen vol bloemen op lange stelen. */
  geranium(beds) {
    const { leaf, between, seed } = beds;
    const count = some(58);
    for (let i = 0; i < count; i++) {
      const [heading, lean] = onBall(i, count, 0.52);
      const { path, tip } = arch(foot(heading, 0.02 * lean), heading, lean * 0.4, lean * 0.95, between(0.12, 0.17), 3);
      leaf.stem(path, 0.0022, 0.0016, tone(1.05, 0.95, 0.85), 'steel', 3);
      const tilt = lean * 0.75 + between(-0.25, 0.25);
      const size = between(0.055, 0.085);
      const along = toward(heading, tilt + Math.PI / 2 - 0.25);
      leaf.leaf('geranium', { at: tip, along, up: toward(heading, tilt), heel: 0.34, length: size, width: size, rows: 2, fold: 0.14, droop: 0.3, tint: mixed(between, between(0.85, 1.08)), outward: toward(heading, lean * 0.7).multiplyScalar(0.3), loose: 0.004 });
    }
    const color = [tone(0.86, 0.05, 0.07), tone(0.9, 0.3, 0.45), tone(0.95, 0.85, 0.86)][seed % 3]!;
    for (let i = 0; i < 8; i++) {
      const [heading, lean] = onBall(i, 8, 0.34);
      const { path, tip, along } = arch(foot(heading, 0.02), heading, lean * 0.3, lean * 0.7, between(0.2, 0.26), 3);
      leaf.stem(path, 0.0022, 0.0018, tone(1, 1, 0.85), 'steel', 4);
      leaf.add(umbel(i % 2), new THREE.Matrix4().compose(tip.addScaledVector(along, 0.022), new THREE.Quaternion().setFromUnitVectors(UP, along), new THREE.Vector3().setScalar(between(0.85, 1.15))), color);
    }
  },

  /** Een lage rozenstruik met open bloemen, voor in een border. */
  rozen({ leaf, between, seed }) {
    const color = [tone(0.85, 0.32, 0.42), tone(0.95, 0.78, 0.62), tone(0.72, 0.06, 0.1)][seed % 3]!;
    for (let i = 0; i < 11; i++) {
      const [heading, lean] = onBall(i, 11, 0.42);
      const { path, tip, along } = arch(foot(heading, 0.03), heading, lean * 0.6, lean * 0.95, between(0.32, 0.46), 6);
      leaf.stem(path, 0.0045, 0.0025, tone(0.95, 0.9, 0.8), 'steel', 5);
      const curve = new THREE.CatmullRomCurve3(path);
      // Rozenblad: vijf blaadjes aan één steeltje.
      for (let j = 0; j < some(8); j++) {
        const at = curve.getPoint(lerp(0.2, 0.95, j / 7));
        const [side, open] = [j * 2.4 + i, between(0.9, 1.4)];
        const stalk = arch(at, side, open, open + 0.3, 0.07, 2);
        leaf.stem(stalk.path, 0.0012, 0.0009, tone(0.9, 0.95, 0.8), 'steel', 3);
        const tint = mixed(between, lerp(0.75, 1.1, j / 7));
        for (const [t, turn] of [[1, 0], [0.8, 0.95], [0.8, -0.95], [0.4, 1.15], [0.4, -1.15]] as const) {
          const way = stalk.along.clone().applyAxisAngle(stalk.up, turn);
          leaf.leaf('roos', { at: at.clone().lerp(stalk.tip, t), along: way, up: stalk.up, length: 0.043, width: 0.028, fold: 0.25, droop: 0.5, tint, loose: 0.004 });
        }
      }
      leaf.add(rose(i % 2), new THREE.Matrix4().compose(tip, new THREE.Quaternion().setFromUnitVectors(UP, along.add(new THREE.Vector3(0, 0.5, 0)).normalize()), new THREE.Vector3().setScalar(between(0.7, 1.2))), color.clone().multiplyScalar(between(0.85, 1.1)));
    }
  },

  /** Een hoge toorts vol gespikkelde klokken boven een krans van zacht blad. */
  vingerhoedskruid(beds) {
    const { leaf, between, seed } = beds;
    rosette(beds, 'hartblad', 13, (inner, heading) => ({
      from: foot(heading, 0.02), start: lerp(0.9, 0.2, inner), end: lerp(1.35, 0.5, inner), stalk: 0.05, thick: 0.004,
      blade: { length: between(0.17, 0.25), width: between(0.075, 0.1), rows: spanned(4), fold: 0.25, droop: 0.9, wave: 0.05, heel: 0.08, tint: mixed(between, 0.95), foot: mixed(between, 0.55), loose: 0.006 },
    }));
    const color = [tone(0.72, 0.36, 0.62), tone(0.9, 0.78, 0.86), tone(0.62, 0.28, 0.58)][seed % 3]!;
    for (let i = 0; i < 2; i++) {
      const heading = i * 2.7 + between(0, 1);
      const height = between(0.72, 0.98) * (i ? 0.78 : 1);
      const { path } = arch(foot(heading, 0.02), heading, 0.02, 0.09, height, 7);
      leaf.stem(path, 0.006, 0.002, tone(1, 1, 0.85), 'steel', 6, 0.012);
      const curve = new THREE.CatmullRomCurve3(path);
      for (let j = 0; j < 5; j++) leaf.leaf('beuk', { at: curve.getPoint(0.1 + j * 0.07), along: toward(j * 2.4, 1), up: above(j * 2.4, 1), length: 0.11 - j * 0.013, width: 0.045 - j * 0.005, rows: 2, fold: 0.2, droop: 0.7, tint: mixed(between) });
      const bells = some(34);
      for (let j = 0; j < bells; j++) {
        const t = j / (bells - 1);
        // De meeste klokken hangen aan de zonkant, bovenin zitten nog groene knoppen.
        const side = heading + (j % 2 ? 0.75 : -0.75) + Math.sin(j * 1.7) * 0.9;
        const tint = color.clone().lerp(tone(0.75, 0.85, 0.5), clamp((t - 0.72) * 3.6, 0, 1)).multiplyScalar(between(0.85, 1.1));
        bell(leaf, curve.getPoint(lerp(0.42, 1, t)), toward(side, lerp(2.15, 1.0, t)), lerp(0.05, 0.01, t ** 1.2), tint, 0.27);
      }
    }
  },

  /** Een ruwe steel met grote bladeren en één zware bloem die een beetje voorover hangt. */
  zonnebloem({ leaf, between, seed }) {
    const heading = between(-0.25, 0.25);
    const { path, tip } = arch(new THREE.Vector3(), heading, 0.02, 0.12, between(1.35, 1.6), 8);
    leaf.stem(path, 0.015, 0.0095, tone(0.95, 0.98, 0.85), 'steel', 8, 0.01);
    const curve = new THREE.CatmullRomCurve3(path);
    const count = 15;
    for (let i = 0; i < count; i++) {
      const t = lerp(0.1, 0.92, i / (count - 1));
      const side = i * 2.4 + between(-0.3, 0.3);
      const stalk = arch(curve.getPoint(t), side, 0.75, 1.35, lerp(0.14, 0.05, t), 3);
      leaf.stem(stalk.path, 0.0045, 0.0032, tone(1, 1, 0.85), 'steel', 5);
      const isOld = i === 0;
      const size = lerp(0.33, 0.13, Math.abs(t - 0.4) * 1.5) * between(0.85, 1.12);
      leaf.leaf('hartblad', { at: stalk.tip, along: stalk.along, up: stalk.up, heel: 0.1, length: size, width: size * 0.82, rows: spanned(5), fold: 0.2, droop: 1.15, wave: 0.06, tint: isOld ? tone(1.45, 1.05, 0.7) : mixed(between, 0.95), foot: mixed(between, 0.7), loose: 0.014 });
    }
    // De hals buigt, zodat de bloem naar voren kijkt.
    const neck = arch(tip, heading, 0.25, 1.15, 0.1, 3);
    leaf.stem(neck.path, 0.0095, 0.012, tone(0.95, 0.98, 0.85), 'steel', 7);
    leaf.add(sunflowerHead(seed % 2), new THREE.Matrix4().compose(neck.tip.clone().addScaledVector(neck.along, 0.03), new THREE.Quaternion().setFromUnitVectors(UP, neck.along), new THREE.Vector3().setScalar(between(0.95, 1.2))), tone(1, 1, 1));
  },

  basilicum({ leaf, between }) {
    for (let i = 0; i < some(17); i++) {
      const [heading, lean] = onBall(i, some(17), 0.36);
      const { path, along } = arch(foot(heading, 0.012 * i ** 0.5), heading, lean * 0.4, lean * 0.7, between(0.1, 0.16), 4);
      leaf.stem(path, 0.0016, 0.001, tone(1, 1, 0.8), 'steel', 3);
      for (let j = 0; j < 8; j++) {
        const t = Math.floor(j / 2) / 3;
        const [side, open] = [i + Math.floor(j / 2) * 1.57 + (j % 2) * Math.PI, lerp(1.4, 0.7, t)];
        const size = lerp(0.045, 0.026, t) * between(0.85, 1.15);
        leaf.leaf('liguster', { at: path[1]!.clone().lerp(path[4]!, t), along: toward(side, open).addScaledVector(along, 0.3), up: above(side, open), length: size, width: size * 0.62, rows: 2, fold: -0.3, droop: 0.9, tint: tone(1.1, 1.25, 0.95, between(0.85, 1.15)), loose: 0.003 });
      }
    }
  },

  bieslook({ leaf, between }) {
    for (let i = 0; i < some(110); i++) {
      const heading = i * 2.4;
      const lean = (i / some(110)) * 0.5 + between(-0.06, 0.06);
      leaf.leaf('spriet', { at: foot(heading, 0.035 * (i / some(110)) ** 0.5), along: toward(heading, lean), up: above(heading, lean), length: between(0.13, 0.22), width: 0.0042, rows: 3, droop: between(0.2, 0.9), tint: tone(0.75, 0.95, 0.85, between(0.8, 1.05)), loose: 0.008 });
    }
    for (let i = 0; i < 6; i++) {
      const { path, tip } = arch(foot(i * 2.4, 0.015), i * 2.4, 0.05, between(0.1, 0.35), between(0.19, 0.24), 3);
      leaf.stem(path, 0.0013, 0.001, tone(0.8, 1, 0.8), 'steel', 3, 0.006);
      for (let j = 0; j < 44; j++) {
        const [heading, lean] = onBall(j, 44);
        leaf.leaf('leliebloem', { at: tip, along: toward(heading, lean), up: above(heading, lean), length: 0.013, width: 0.0045, tint: tone(0.58, 0.34, 0.72, between(0.8, 1.1)) });
      }
    }
  },

  tijm({ leaf, spray, between }) {
    for (let i = 0; i < some(40); i++) {
      const [heading, lean] = onBall(i, some(40), 0.52);
      spray.card('kruid', { at: foot(heading, 0.02 * lean), along: toward(heading, lean), up: above(heading, lean).applyAxisAngle(toward(heading, lean), between(-1, 1)), length: between(0.08, 0.13), width: 0.05, rows: 2, droop: 0.7, fold: 0.3, tint: tone(0.8, 0.86, 0.95, between(0.75, 1.1)), outward: toward(heading, lean).multiplyScalar(0.4), loose: 0.004 });
    }
    for (let i = 0; i < 24; i++) leaf.disc('geraniumbloem', { at: toward(i * 2.4, 0.15 + i * 0.045).multiplyScalar(between(0.075, 0.095)), up: toward(i * 2.4, 0.5), radius: between(0.004, 0.0065), tint: tone(0.85, 0.65, 0.9), sides: 5 });
  },

  /** Een stevige krop met grote, blauwgroene buitenbladeren. */
  kool(beds) {
    const { leaf, between } = beds;
    for (let i = 0; i < some(17); i++) {
      const heading = i * 2.4;
      const lean = lerp(1.5, 0.1, i / 16);
      leaf.leaf('kool', { at: toward(heading, lean).multiplyScalar(0.03).add(new THREE.Vector3(0, 0.045, 0)), along: toward(heading, lean + 0.75), up: toward(heading, lean).negate().add(above(heading, lean + 0.75)), length: 0.21, width: 0.17, rows: spanned(6), fold: 0.45, droop: -2.5, wave: 0.03, tint: tone(1.06, 1.08, 0.92, between(0.9, 1.08) * lerp(0.75, 1.08, i / 16)), outward: toward(heading, lean).multiplyScalar(0.35) });
    }
    rosette(beds, 'kool', 13, (inner, heading) => ({
      from: foot(heading, 0.03, 0.02), start: lerp(1.2, 0.9, inner), end: lerp(1.25, 0.75, inner) + between(-0.1, 0.1), stalk: 0.04, thick: 0.009,
      blade: { length: lerp(0.27, 0.22, inner) * between(0.9, 1.1), width: lerp(0.25, 0.2, inner), rows: spanned(7), fold: 0.3, droop: lerp(0.7, -0.75, inner), wave: 0.13, tint: tone(between(0.86, 1), 1, between(0.95, 1.1), between(0.82, 1)), foot: tone(1, 1, 1, 0.75), loose: 0.004 },
    }));
  },

  /** Losse, gekrulde slabladeren in een krans. */
  sla(beds) {
    const { between } = beds;
    rosette(beds, 'sla', 34, (inner, heading) => ({
      from: foot(heading, lerp(0.025, 0.004, inner), 0.005), start: lerp(1.1, 0.1, inner), end: lerp(1.2, 0.12, inner ** 0.8), stalk: 0.012, thick: 0,
      blade: { length: lerp(0.15, 0.09, inner) * between(0.9, 1.12), width: lerp(0.14, 0.085, inner), rows: spanned(7), fold: 0.35, droop: lerp(0.75, -1.5, inner), wave: 0.24, tint: tone(between(0.92, 1.08), 1, 0.9, lerp(0.85, 1.12, inner)), foot: tone(1.1, 1.1, 1.15), outward: toward(heading, 0.4).multiplyScalar(0.25), loose: 0.002 },
    }));
  },

  /** Fijn loof, met de oranje kop van de wortel net boven de grond. */
  wortel({ leaf, spray, between }) {
    leaf.stem([new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, 0.012, 0), new THREE.Vector3(0, 0.022, 0)], 0.017, 0.009, tone(2.3, 0.72, 0.18), 'steel', 9);
    for (let i = 0; i < some(13); i++) {
      const heading = i * 2.4 + between(-0.3, 0.3);
      const lean = between(0.1, 0.6);
      const { path, tip, along, up } = arch(foot(heading, 0.005, 0.018), heading, lean * 0.5, lean, between(0.05, 0.09), 2);
      leaf.stem(path, 0.0022, 0.0014, tone(1.05, 1.15, 0.8), 'steel', 3);
      const length = between(0.13, 0.2);
      spray.card('varenveer', { at: tip, along, up, length, width: length * between(0.5, 0.62), rows: spanned(4), fold: 0.35, droop: between(0.7, 1.3), tint: tone(1.0, 1.12, 0.8, between(0.85, 1.12)), foot: mixed(between, 0.7), loose: 0.012 });
    }
  },

  /** Ranken met grote ruwe bladeren over de grond, een gele bloem en krulletjes. De vrucht zelf is `pumpkin`. */
  pompoenblad({ leaf, between }) {
    for (let v = 0; v < 3; v++) {
      const start = v * 2.1 + between(-0.3, 0.3);
      const path = [new THREE.Vector3(0, 0.02, 0)];
      for (let i = 1; i < 7; i++) path.push(path[i - 1]!.clone().addScaledVector(toward(start + Math.sin(i * 1.3 + v) * 0.7, Math.PI / 2), 0.1).setY(0.012));
      leaf.stem(path, 0.006, 0.0035, tone(1, 1, 0.85), 'steel', 5);
      for (let i = 1; i < 7; i++) {
        const heading = start + (i % 2 ? 1.2 : -1.2) + between(-0.4, 0.4);
        const stalk = arch(path[i]!, heading, 0.2, 0.75, between(0.1, 0.17), 3);
        leaf.stem(stalk.path, 0.0038, 0.0028, tone(1.05, 1.05, 0.85), 'steel', 4);
        const size = between(0.14, 0.2);
        leaf.leaf('hartblad', { at: stalk.tip, along: toward(heading, 1.5), up: above(heading, 1.5), heel: 0.12, length: size, width: size * 1.12, rows: spanned(4), fold: 0.18, droop: 0.7, wave: 0.09, tint: mixed(between), loose: 0.006 });
      }
      for (let i = 0; i < 5; i++) leaf.leaf('zonneblaadje', { at: path[3]!.clone().setY(0.06), along: toward(i * 1.2566, 0.65), up: above(i * 1.2566, 0.65), length: 0.07, width: 0.038, rows: 2, fold: 0.4, droop: 0.6 });
    }
  },

  riet({ leaf, spray, between }) {
    for (let i = 0; i < some(15); i++) {
      const heading = i * 2.4;
      const { path, tip, along, up } = arch(foot(heading, between(0.01, 0.13)), heading, between(0, 0.08), between(0.08, 0.2), between(0.75, 1.15), 5);
      const dry = between(0, 1) > 0.75;
      const tint = dry ? tone(1.6, 1.2, 0.95) : mixed(between, 0.95);
      leaf.stem(path, 0.0035, 0.0018, tint, 'steel', 4, 0.03);
      const curve = new THREE.CatmullRomCurve3(path);
      for (let j = 0; j < 6; j++) {
        const side = heading + j * Math.PI + between(-0.5, 0.5);
        leaf.leaf('spriet', { at: curve.getPoint(0.2 + j * 0.13), along: toward(side, 0.4), up: above(side, 0.4), length: between(0.24, 0.36), width: 0.014, rows: spanned(4), fold: 0.3, droop: between(0.8, 1.6), tint, loose: 0.03 });
      }
      if (i % 2) for (const turn of [0, 1.5]) spray.card('bloemaar', { at: tip, along, up: up.clone().applyAxisAngle(along, turn), length: 0.17, width: 0.05, rows: 2, droop: 0.7, tint: tone(0.5, 0.34, 0.3, between(0.85, 1.1)), loose: 0.035 });
    }
  },

  lisdodde({ leaf, between }) {
    for (let i = 0; i < some(26); i++) {
      const heading = i * 2.4;
      const lean = between(0.03, 0.28);
      const tint = mixed(between, 0.92);
      leaf.leaf('spriet', { at: foot(heading, between(0.01, 0.09)), along: toward(heading, lean), up: above(heading, lean), length: between(0.6, 1), width: 0.016, rows: spanned(5), fold: 0.2, droop: between(0.1, 0.7), tint, foot: tint.clone().multiplyScalar(0.6), loose: 0.03 });
    }
    for (let i = 0; i < 4; i++) {
      const { path, tip } = arch(foot(i * 1.7, 0.04), i * 1.7, 0.02, between(0.03, 0.12), between(0.72, 0.95), 4);
      leaf.stem(path, 0.0035, 0.0025, mixed(between), 'steel', 5, 0.025);
      // De bruine sigaar, met daarboven een dor puntje.
      const cigar = [[0, 0.004], [0.008, 0.012], [0.05, 0.0135], [0.105, 0.0125], [0.115, 0.003], [0.17, 0.0015]] as const;
      leaf.tube('twijg', tip, new THREE.Quaternion(), cigar, 8, tone(0.75, 0.52, 0.4), 0);
    }
  },

  /** Drijvende bladeren met een open bloem ertussen. Zet hem op de hoogte van het water. */
  waterlelie(beds) {
    GROW.lelieblad(beds);
    const { leaf, between, seed } = beds;
    const color = [tone(1, 1, 1), tone(0.98, 0.72, 0.82)][seed % 2]!;
    leaf.add(lily(seed % 2), new THREE.Matrix4().compose(new THREE.Vector3(between(-0.06, 0.06), 0.012, between(-0.06, 0.06)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)), color);
  },

  lelieblad({ leaf, between }) {
    for (let i = 0; i < 6; i++) {
      const at = foot(i * 1.05 + between(-0.2, 0.2), between(0.12, 0.27), 0.003 + i * 0.0012);
      leaf.disc('lelieblad', { at, up: new THREE.Vector3(between(-0.03, 0.03), 1, between(-0.03, 0.03)), radius: between(0.065, 0.12), cup: 0.05, spin: between(0, 6.28), sides: 14, tint: mixed(between, between(0.85, 1.1), 0.16) });
    }
  },

  /** Een grote kamerplant met ingesneden bladeren op lange stelen, ruim een meter hoog. */
  gatenplant(beds) {
    const { between } = beds;
    rosette(beds, 'gatenplant', 17, (inner, heading) => ({
      from: foot(heading, 0.035, inner * 0.12), start: lerp(0.35, 0.05, inner), end: lerp(1.0, 0.35, inner) + between(-0.1, 0.1), stalk: lerp(0.42, 0.78, inner) * between(0.85, 1.1), thick: 0.0075,
      blade: { length: lerp(0.27, 0.33, inner) * between(0.85, 1.1), width: lerp(0.25, 0.31, inner), heel: 0.1, rows: spanned(6), fold: 0.18, droop: between(1.1, 1.7), tint: mixed(between, lerp(0.9, 1.08, inner)), foot: mixed(between, 0.8), loose: 0 },
    }));
  },

  /** Laag groen aan de rand van een bos: varens, sprieten en jonge loten door elkaar. */
  ondergroei({ leaf, spray, between }) {
    for (let i = 0; i < some(9); i++) {
      const heading = i * 2.4;
      const lean = between(0.35, 0.8);
      const length = between(0.3, 0.46);
      spray.card('varenveer', { at: foot(heading, 0.03), along: toward(heading, lean), up: above(heading, lean), length, width: length * 0.4, rows: spanned(5), fold: 0.2, droop: 1.1, tint: mixed(between, 0.85), foot: mixed(between, 0.45), loose: 0.015 });
    }
    for (let i = 0; i < some(16); i++) {
      const heading = i * 2.4 + 1;
      const from = foot(heading, between(0.04, 0.3));
      const lean = between(0.1, 0.6);
      spray.card(i % 3 ? 'braam' : 'beukentwijg', { at: from, along: toward(heading, lean), up: above(heading, lean), length: between(0.18, 0.32), width: between(0.16, 0.24), rows: 2, fold: 0.3, droop: 0.9, tint: mixed(between, between(0.6, 0.95)), foot: mixed(between, 0.45), outward: new THREE.Vector3(0, 0.3, 0), loose: 0.012 });
    }
    for (let i = 0; i < some(24); i++) {
      const heading = i * 2.4;
      leaf.leaf('spriet', { at: foot(heading, between(0.05, 0.32)), along: toward(heading, 0.25), up: above(heading, 0.25), length: between(0.12, 0.3), width: 0.007, rows: spanned(3), droop: between(0.5, 1.6), tint: mixed(between, 0.9), loose: 0.02 });
    }
  },

  /** Een pluk hoog gras, voor langs een hek of vijver. */
  grasrand({ leaf, between }) {
    for (let i = 0; i < some(46); i++) {
      const heading = i * 2.4;
      const lean = between(0.05, 0.5);
      const tint = between(0, 1) > 0.86 ? tone(1.6, 1.15, 0.9) : mixed(between, 0.95, 0.15);
      leaf.leaf('spriet', { at: foot(heading, between(0, 0.07)), along: toward(heading, lean), up: above(heading, lean), length: between(0.12, 0.32), width: between(0.005, 0.009), rows: spanned(4), droop: between(0.5, 1.8), tint, foot: tint.clone().multiplyScalar(0.55), outward: new THREE.Vector3(0, 0.3, 0), loose: 0.02 });
    }
  },
};

/** Van elke soort zijn er zoveel verschillende. */
const VARIANTS = 3;
interface Shapes { leaf: THREE.BufferGeometry; spray: THREE.BufferGeometry }

function shapesOf(kind: PlantKind, seed: number): Shapes {
  const variant = THREE.MathUtils.euclideanModulo(Math.floor(seed), VARIANTS);
  const make = () => {
    const random = seededRandom(variant * 97 + kind.length * 811 + 7);
    const beds: Beds = { leaf: new Weave(), spray: new Weave(), between: (from, to) => lerp(from, to, random()), seed: variant };
    GROW[kind](beds);
    return beds;
  };
  let beds: Beds | null = null;
  const part = (which: 'leaf' | 'spray') => once(`${kind} ${variant} ${which}`, () => (beds ??= make())[which].build());
  return { leaf: part('leaf'), spray: part('spray') };
}

const layersOf = ({ leaf, spray }: Shapes) => ([[leaf, leafMaterial()], [spray, sprayMaterial()]] as const).filter(([shape]) => shape.index!.count > 0);

/** Eén plant met de voet op nul. Alles eraan is los blad. */
export function plant(kind: PlantKind, { seed = 0, size = 1 }: { seed?: number; size?: number } = {}): THREE.Group {
  const root = new THREE.Group();
  for (const [shape, material] of layersOf(shapesOf(kind, seed))) root.add(markLoose(withShadow(new THREE.Mesh(shape, material)), 'leaves'));
  root.scale.setScalar(size);
  root.rotation.y = seed * 2.4;
  return root;
}

/** Veel planten van één soort. Ze krijgen vanzelf een andere stand, en een andere vorm en tint dan hun buren. */
export function plants(kind: PlantKind, spots: readonly Spot[]): THREE.Group {
  const root = new THREE.Group();
  for (let variant = 0; variant < VARIANTS; variant++) {
    const own = spots.filter((_, i) => i % VARIANTS === variant).map((spot, i): Spot => ({ spin: (i * VARIANTS + variant) * 2.4, tint: new THREE.Color().setScalar(0.88 + 0.2 * Math.abs(Math.sin(i * 5.7 + variant))), ...spot }));
    if (!own.length) continue;
    for (const [shape, material] of layersOf(shapesOf(kind, variant))) root.add(markLoose(scatter(shape, material, own), 'leaves'));
  }
  return root;
}

/** Een pompoen met ribben en een houterige steel, met de onderkant op nul. Hij is vast. */
export function pumpkin(radius: number, seed = 0): THREE.Mesh {
  const geometry = once(`pompoen ${seed % VARIANTS}`, () => {
    const random = seededRandom(seed * 41 + 3);
    const body = new THREE.SphereGeometry(1, isRich() ? 50 : 24, isRich() ? 22 : 12);
    const { position } = body.attributes;
    const colors: number[] = [];
    const [orange, deep, green] = [new THREE.Color('#d9791f'), new THREE.Color('#a94f12'), new THREE.Color('#8f8a3a')];
    for (let i = 0; i < position!.count; i++) {
      const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
      const angle = Math.atan2(x, z);
      const rib = Math.abs(Math.sin(angle * 5 + Math.sin(angle * 2 + seed) * 0.2)) ** 0.6;
      const flat = Math.hypot(x, z);
      const wide = (0.86 + 0.14 * rib) * (1 + 0.03 * Math.sin(angle * 2 + seed));
      // Boven en onder een kuil waar de ribben bij elkaar komen.
      const dip = 0.3 * Math.exp(-((flat / 0.32) ** 2));
      position!.setXYZ(i, x * wide, y * 0.76 - Math.sign(y) * dip + 0.72, z * wide);
      const c = deep.clone().lerp(orange, rib).lerp(green, clamp((flat < 0.4 && y > 0 ? 0.5 - flat : 0) + (random() - 0.5) * 0.08, 0, 1)).multiplyScalar(0.9 + random() * 0.12);
      colors.push(c.r, c.g, c.b);
    }
    body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const stalk = new THREE.CylinderGeometry(0.075, 0.13, 0.4, 7, 3).translate(0, 1.3, 0);
    const points = stalk.attributes.position!;
    for (let i = 0; i < points.count; i++) points.setX(i, points.getX(i) + Math.max(0, points.getY(i) - 1.2) ** 2 * 1.6);
    stalk.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: points.count }, () => [0.2, 0.19, 0.09]).flat(), 3));
    stalk.computeVertexNormals();
    const whole = merge(body, stalk);
    whole.computeVertexNormals();
    return whole;
  });
  const mesh = withShadow(new THREE.Mesh(geometry, plain('#ffffff', 0.45, 0, { vertexColors: true })));
  mesh.scale.setScalar(radius);
  mesh.rotation.y = seed * 1.9;
  return mesh;
}

/** Rand en aarde van de bak. De maten komen uit de map, waar ook de botsvorm vandaan komt. */
const SOIL = tub.height - 0.045;
const IN_TUBS: readonly PlantKind[] = ['hosta', 'varen'];

/** Een plant in een bak, met de onderkant op y = 0. `index` bepaalt de soort en hoe hij gegroeid is. De bak is vast, de bladeren zijn los. */
export function buildPlant(index: number): { tub: THREE.Mesh; leaves: THREE.Group } {
  const { top, bottom, height } = tub;
  const lip = 0.055;
  const wall = new THREE.LatheGeometry([
    [bottom - 0.02, 0], [bottom - 0.006, 0.003], [bottom, 0.015], [top - 0.035, height - lip - 0.012], [top - 0.006, height - lip - 0.004], [top, height - lip + 0.006], [top, height - 0.01],
    [top - 0.004, height - 0.002], [top - 0.01, height], [top - 0.032, height], [top - 0.04, height - 0.006], [top - 0.05, SOIL - 0.03],
  ].map(([x, y]) => new THREE.Vector2(x, y)), isRich() ? 40 : 18);
  const pot = withShadow(new THREE.Mesh(inMetres(wall), surface('beton', { tint: '#b9bec0', relief: 0.6, grime: 0.5 })));
  pot.name = 'plant';
  const random = seededRandom(index * 13 + 1);
  const earth = new THREE.CircleGeometry(top - 0.042, 28, 0).rotateX(-Math.PI / 2);
  pot.add(withShadow(new THREE.Mesh(inMetres(earth.translate(0, SOIL + 0.004, 0)), earthMaterial()), false));
  const leaves = plant(IN_TUBS[index % IN_TUBS.length]!, { seed: index, size: 1 + random() * 0.12 });
  leaves.position.y = SOIL;
  return { tub: pot, leaves };
}
