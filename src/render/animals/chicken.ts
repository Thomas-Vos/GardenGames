import type { Cell } from '../surfaces/plumage';
import { quality } from '../quality';
import { seededRandom } from '../textures';
import type { Motion } from './animal';
import { ball, beak, comb, eye, foot, wattle } from './bareParts';
import { Bird, JOINT, pullOf, type BirdPlan } from './bird';
import { Coat, ink, spineOf, type BirdShape, type Dab, type Rgb } from './coat';
import { blendOf, dress, type Contour, type Style, type WingRow } from './dress';
import { Flesh, clamp, lerp, mix, smooth, unit, type V3 } from './flesh';
import { Gradual, type Steps } from './steps';
import { Wing, growWings, type WingPlan } from './wing';

const PLAN: BirdPlan = {
  body: [0, 0.23, 0],
  neck: [0, 0.29, -0.095],
  nape: [0, 0.35, -0.122],
  head: [0, 0.404, -0.136],
  tail: [0, 0.29, 0.125],
  shoulder: [0.062, 0.29, -0.055],
  hip: [0.048, 0.15, 0.012],
  hock: [0.05, 0.08, 0.03],
  ankle: [0.05, 0.0145, 0.002],
  eye: [0.0188, 0.4365, -0.155],
  beak: [0, 0.4135, -0.2125],
};

/** Een veer van één soort: welk plaatje, en welke kleuren daarin. */
interface Tint { cell: Cell; base: Rgb; accent?: Rgb; sheen?: number }

interface Plumage {
  head: Tint;
  /** De smalle veren van de kraag, van boven naar onder. */
  hackle: Tint & { low: Rgb };
  breast: Tint;
  back: Tint;
  /** Dons van buik en dijen. */
  fluff: Tint;
  /** De kleine dekveren op de schouder, en de grote daarachter. */
  bow: Tint;
  coverts: Tint;
  secondary: Tint;
  primary: Rgb;
  tail: Tint;
  leg: Rgb;
  beak: Rgb;
  lobe: Rgb;
  /** Een haan heeft lange sierveren, een grote kam en sporen. */
  rooster?: boolean;
}

const tint = (cell: Cell, base: string, accent = base, sheen = 0): Tint => ({ cell, base: ink(base), accent: ink(accent), sheen });

const YELLOW = ink('#8f6d2b');
const PLUMAGES = {
  brown: {
    head: tint('tiny', '#6c4830'), hackle: { ...tint('streaked', '#85603a', '#2a1d16'), low: ink('#93724a') }, breast: tint('laced', '#77513b', '#8a6449'), back: tint('pencilled', '#5a3d2c', '#33221a'),
    fluff: tint('downy', '#7b604b'), bow: tint('laced', '#614433', '#74543f'), coverts: tint('pencilled', '#5d4131', '#36261d'), secondary: tint('secondary', '#523a2d', '#33241d'), primary: ink('#38241b'), tail: tint('tail', '#33221b', '#53351f'),
    leg: YELLOW, beak: ink('#80602c'), lobe: ink('#7a2420'),
  },
  white: {
    head: tint('tiny', '#c3bca9'), hackle: { ...tint('streaked', '#c6bda5', '#aea38a'), low: ink('#cbc5b6') }, breast: tint('laced', '#c6c1b5', '#cfcbc1'), back: tint('laced', '#c2bdb1', '#cdc9bf'),
    fluff: tint('downy', '#c4beb0'), bow: tint('laced', '#c1bcb0', '#cdc9bf'), coverts: tint('plain', '#c2bdb2'), secondary: tint('secondary', '#beb9ae'), primary: ink('#b8b3a8'), tail: tint('tail', '#bdb8ad'),
    leg: YELLOW, beak: ink('#94753a'), lobe: ink('#8a3530'),
  },
  black: {
    head: tint('tiny', '#1c1b1e', '#1c1b1e', -0.2), hackle: { ...tint('streaked', '#1b1c1f', '#0c0d0e', -0.7), low: ink('#141619') }, breast: tint('laced', '#1b1b1e', '#232427', -0.3), back: tint('laced', '#18191c', '#1f2123', -0.6),
    fluff: tint('downy', '#222226'), bow: tint('laced', '#18191c', '#1f2123', -0.6), coverts: tint('plain', '#15171a', '#15171a', -0.8), secondary: tint('secondary', '#17181b', '#17181b', -0.5), primary: ink('#17171a'), tail: tint('tail', '#131518', '#131518', -0.7),
    leg: ink('#5f5434'), beak: ink('#2e2a26'), lobe: ink('#7a2420'),
  },
  rooster: {
    head: tint('tiny', '#7d4a28'), hackle: { ...tint('streaked', '#8f5626', '#20150f'), low: ink('#a97f3c') }, breast: tint('laced', '#16171a', '#1d1f22', -0.4), back: tint('streaked', '#5d2c1a', '#1d1210'),
    fluff: tint('downy', '#1f1e20'), bow: tint('laced', '#4f2518', '#5c2e1e'), coverts: tint('plain', '#14171a', '#14171a', -1), secondary: tint('secondary', '#5e3a24', '#1f1613'), primary: ink('#241b17'), tail: tint('sickle', '#101315', '#101315', -1),
    leg: YELLOW, beak: ink('#80602c'), lobe: ink('#93493f'), rooster: true,
  },
} satisfies Record<string, Plumage>;

export type ChickenPlumage = keyof typeof PLUMAGES;

/** De veren die de kip nu aanheeft. Alleen de kleuren hangen ervan af: hennen delen hun vorm. */
type Worn = () => Plumage;

const RED = { skin: ink('#82352c'), comb: ink('#7f2a25'), rim: ink('#91372f') };
const [CLAW, SEAM, IRIS, PUPIL] = [ink('#5b4a30'), ink('#5b431c'), ink('#8a4a14'), ink('#0b0909')];

/** Nummers van de lijnen waaruit het lijf bestaat. */
const PART = { breast: 0, rump: 1, crop: 2, neck: 3, head: 4, thighs: [5, 6], tail: 7, fluff: 8 } as const;

const flesh = (isRooster: boolean) => new Flesh([
  { from: [0, 0.24, -0.068], to: [0, 0.226, 0.01], thick: [0.081, 0.099], stretch: [1.02, 1, 1], flow: [0, -0.4, 1] },
  { from: [0, 0.226, 0.01], to: [0, 0.268, 0.108], thick: isRooster ? [0.094, 0.044] : [0.098, 0.055], flow: isRooster ? [0, -0.25, 1] : [0, 0.12, 1] },
  { from: [0, 0.29, -0.1], to: [0, 0.342, -0.12], thick: isRooster ? [0.064, 0.05] : [0.06, 0.044], flow: [0, -1, 0.5] },
  { from: [0, 0.342, -0.12], to: [0, 0.402, -0.137], thick: isRooster ? [0.049, 0.032] : [0.043, 0.03], flow: [0, -1, 0.35] },
  { from: [0, 0.433, -0.139], to: [0, 0.4285, -0.163], thick: [0.0285, 0.0205], stretch: [0.94, 1, 1], flow: [0, -0.5, 1] },
  ...([-1, 1] as const).map((side) => ({ from: [side * 0.046, 0.175, 0.008] as V3, to: [side * 0.05, 0.094, 0.026] as V3, thick: [0.044, 0.0125] as const, flow: [0, -1, 0.35] as V3 })),
  { from: [0, 0.292, 0.108], to: [0, 0.335, 0.148], thick: [0.036, 0.015], stretch: [0.85, 1, 1], flow: [0, 0.8, 1] },
  { from: [0, 0.215, 0.08], to: [0, 0.236, 0.115], thick: isRooster ? [0.055, 0.035] : [0.068, 0.047], flow: [0, -0.35, 1] },
], 66);

/** Of een plek van de kop bij het kale, rode gezicht hoort: van de snavel tot net achter het oog. */
const isFace = (head: number, [, y, z]: V3, size: number) => head > 0.3 && (z < -0.1685 || Math.hypot(z + 0.158, y - 0.426) < size);

/** Wat er waar op het lijf groeit. */
function plumageOf(body: Flesh, isRooster: boolean, worn: Worn): Style {
  const hackle = PLUMAGES[isRooster ? 'rooster' : 'brown'].hackle.cell;
  return (at, normal) => {
    body.distance(...at);
    const [breast, rump, crop, neck, head, left, right, tail, fluff] = body.share as unknown as [number, number, number, number, number, number, number, number, number];
    const [x, y, z] = at;
    if (isFace(head, at, 0.0215)) return null;
    const thigh = left + right;
    const above = smooth(0.2, 0.27, y);
    const low = fluff + thigh + (breast + rump) * smooth(0.19, 0.15, y);
    const winged = smooth(0.06, 0.09, Math.abs(x)) * smooth(0.185, 0.205, y) * smooth(-0.075, -0.055, z) * smooth(0.12, 0.09, z);
    const dabOf = ({ base, accent, sheen = 0 }: Tint, open: number, soft = 0.35): Dab => ({ base, accent, sheen, open: open * (1 - winged * 0.3), soft });

    // Korte veertjes op de kop en vlak onder het gezicht, over het begin van de kraag heen.
    if (head > 0.42 || (head + neck > 0.6 && y > 0.383)) {
      return {
        cell: 'tiny', length: 0.0145, width: 0.0076, lift: 0.0032, base: -0.0006, rows: 2, columns: 1,
        dab: (open) => ({ ...dabOf(worn().head, open), base: mix(worn().hackle.base, worn().head.base, smooth(0.2, 0.6, head)) }),
      };
    }
    // De kraag: smalle, spitse veren die van de nek over de borst en de schouders vallen.
    const collar = neck + crop * smooth(-0.128, -0.105, z - (y - 0.32) * 0.35);
    if (collar > 0.42) {
      const long = lerp(0.03, isRooster ? 0.088 : 0.058, smooth(0.42, 0.34, y));
      return {
        cell: hackle, length: long, width: isRooster ? 0.0125 : 0.0145, lift: 0.0065, rows: isRooster ? 3 : 2, columns: 1, loose: 0.34, base: 0,
        dab: (open) => ({ ...dabOf(worn().hackle, open), base: mix(worn().hackle.base, worn().hackle.low, smooth(0.38, 0.29, y)) }),
      };
    }
    // Onder de staart zit bij een haan een dikke pluk dons.
    if (isRooster && z > 0.1 && Math.abs(x) < 0.034 && y < 0.3 && normal[1] < 0.25) return { cell: 'downy', length: 0.05, width: 0.026, lift: 0.013, flow: [x * 6, -1, 0.35], dab: () => ({ ...dabOf(worn().fluff, 1, 0.7), open: 0.9 }), rows: 2, columns: 2, loose: 0.7 };
    // De zadelveren van een haan hangen als franjes langs zijn flanken.
    if (isRooster && rump + tail + fluff * 0.7 > 0.45 && y > 0.248 && z > 0.015) {
      const golden = smooth(0.03, 0.1, z);
      return {
        cell: () => worn().back.cell, length: lerp(0.05, 0.095, golden), width: 0.0125, lift: 0.006, flow: [clamp(x * 20, -1, 1) * 0.25, -0.85, 0.8], rows: 3, columns: 1, loose: 0.3, base: 0,
        dab: (open) => ({ ...dabOf(worn().back, open), base: mix(worn().back.base, worn().hackle.low, golden * 0.85) }),
      };
    }
    if (tail > 0.5) return { cell: () => (isRooster ? 'plain' : worn().back.cell), length: 0.05, width: 0.023, lift: 0.004, dab: (open) => dabOf(isRooster ? worn().tail : worn().back, open), rows: 2, columns: 2 };
    if (low > 0.55) {
      const width = lerp(0.03, 0.018, thigh);
      return { cell: 'downy', length: width * 1.6, width, lift: 0.0065, dab: (open) => dabOf(worn().fluff, open, 0.7), rows: 2, columns: 2, loose: 0.7 };
    }
    const part = () => (above > 0.5 && z > -0.075 ? worn().back : worn().breast);
    const width = lerp(0.0245, 0.0185, crop);
    // Vlak voor de vleugel staan ze wat op, zodat je de wortels van de veren daarachter niet ziet.
    const bow = smooth(0.045, 0.07, Math.abs(x)) * smooth(-0.15, -0.125, z) * smooth(-0.072, -0.086, z);
    const contour: Contour = {
      cell: () => (isRooster ? 'laced' : part().cell), length: width * (1.85 + bow * 0.7), width, lift: 0.0018 + width * 0.11 * (1 - winged) + bow * 0.01, rows: 2, columns: 2,
      dab: (open) => {
        const { back, breast: front, fluff: down, hackle: { low: gold } } = worn();
        const base = blendOf([[back.base, above * (breast + rump) * smooth(-0.09, -0.06, z)], [front.base, (1 - above * smooth(-0.09, -0.06, z)) * (breast + rump) + crop], [down.base, low * 0.6 + 0.001], [gold, isRooster ? 0 : collar * 0.7]]);
        return { ...dabOf(part(), open), base };
      },
    };
    return contour;
  };
}

const WING: WingPlan = {
  arm: [[0.055, 0.288, -0.058], [0.115, 0.296, -0.02], [0.168, 0.3, -0.058], [0.222, 0.3, -0.042]],
  fan: (a) => unit([a < 0.6 ? lerp(-0.05, 0.35, a / 0.6) : lerp(0.35, 1.7, ((a - 0.6) / 0.4) ** 1.2), -0.03, 1]),
  flank: (a, z) => {
    const angle = lerp(0.62, 1.86, a);
    return [Math.sin(angle) * 0.145, 0.232 + Math.cos(angle) * 0.145, z];
  },
  elbow: [[0.14, 0.262, -0.085], [0.14, 0.252, 0.05]],
};

function wingRows(body: Flesh, isRooster: boolean, worn: Worn): WingRow[] {
  const wing = new Wing(body, WING);
  /** Een deel van het verenkleed, zo te gebruiken in een rij. */
  const tinted = (name: 'coverts' | 'bow') => ({
    cell: () => worn()[name].cell,
    dab: () => {
      const { base, accent, sheen } = worn()[name];
      return { base, accent, sheen };
    },
  });
  const [coverts, bow] = [tinted('coverts'), tinted('bow')];
  return [
    // Handpennen: in de dichte vleugel bijna helemaal onder de armpennen.
    {
      count: 9, cell: 'primary', length: (a) => lerp(0.115, 0.135, a), width: () => 0.03, level: 'both', columns: 2, camber: 0.16, blend: 0,
      fold: (a, length, i) => wing.shut(lerp(0.4, 0.75, a), -0.022, lerp(-0.02, 0.16, a), length, 4, 0.004, 0.0065 - i * 0.0003),
      open: (a, length, i) => wing.open(lerp(0.62, 1, a), 0.004, -i * 0.0008, length, 4),
      dab: () => ({ base: worn().primary, accent: mix(worn().primary, worn().secondary.base, 0.5), soft: 0.4 }),
    },
    {
      count: 12, cell: 'secondary', length: (a) => lerp(0.118, 0.105, a), width: () => 0.034, level: 'both', columns: 2, camber: 0.2,
      fold: (a, length, i) => wing.shut(lerp(0.08, 0.95, a), lerp(0.004, -0.008, a), lerp(-0.1, 0.22, a), length, 4, lerp(0.012, 0.0085, a), lerp(0.013, 0.01, a) - i * 0.0001),
      open: (a, length, i) => wing.open(lerp(0.03, 0.6, a), 0.004, 0.0085 - i * 0.0007, length * 1.05, 4),
      dab: () => ({ base: worn().secondary.base, accent: worn().secondary.accent, sheen: worn().secondary.sheen, open: 0.96, soft: 0.4 }),
    },
    wing.coverts(14, -0.036, [0.04, 0.94], 0.07, 0.03, 0.0125, 0, coverts.dab, { cell: coverts.cell, level: 'both' }),
    wing.coverts(14, -0.058, [0.08, 0.92], 0.05, 0.026, 0.014, -0.008, bow.dab, { cell: bow.cell }),
    wing.coverts(14, -0.074, [0.14, 0.9], 0.04, 0.022, 0.0122, -0.014, bow.dab, { cell: bow.cell }),
    wing.coverts(14, -0.086, [0.2, 0.88], 0.032, 0.019, 0.0075, -0.02, bow.dab, { cell: bow.cell }),
    ...wing.lining(-0.028, 0.08, 0.034, () => mix(worn().secondary.base, worn().fluff.base, 0.6)),
    // De veren van de borst vallen over de boeg van de vleugel heen, en de kraag over de schouder.
    ...[0, 1].map((row) => wing.overlap(14, (a, length) => wing.shut(lerp(0.05, 0.98, a), -0.095 - row * 0.01 + 0.012 * a, -0.12, length, 2, -0.004, 0.0145 - row * 0.004), {
      cell: () => worn().breast.cell, length: () => 0.042, width: () => 0.022,
      // Bovenaan horen ze bij de rug, onderaan bij de borst.
      dab: (a) => {
        const low = smooth(0.25, 0.5, a);
        const { back, breast, bow: shoulder } = worn();
        return { base: mix(back.base, breast.base, low), accent: mix(shoulder.accent ?? shoulder.base, breast.accent ?? breast.base, low), sheen: lerp(back.sheen ?? 0, breast.sheen ?? 0, low) };
      },
    })),
    ...[0, 1].map((row) => wing.overlap(10, (a, length) => wing.shut(-0.06 - row * 0.12, lerp(-0.075, 0.035, a) - row * 0.006, isRooster ? -0.35 : -0.05, length, 2, 0.001, lerp(0.006, 0.0165, a) - row * 0.003), {
      cell: () => worn().back.cell, length: (a) => lerp(0.045, isRooster ? 0.085 : 0.058, a), width: () => (isRooster ? 0.017 : 0.027), still: 0.6, messy: 0.5, blend: 0.3,
      dab: () => {
        const { back: { base, accent, sheen }, hackle } = worn();
        return { base: isRooster ? mix(base, hackle.low, 0.25) : base, accent, sheen };
      },
    })),
  ];
}

/** Een hen draagt haar staart als een smalle tent, met de hoogste veren in het midden. */
function henTail(coat: Coat, worn: Worn): void {
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    const a = i / 6;
    const line = spineOf({
      at: [side * lerp(0.004, 0.017, a), lerp(0.322, 0.296, a), lerp(0.128, 0.14, a)], along: [side * lerp(0.03, 0.24, a), lerp(1, 0.42, a), lerp(0.62, 1, a)],
      up: [side, lerp(0.12, 0.45, a), -0.25], length: lerp(0.125, 0.108, a), bend: -0.1, sweep: side * 0.18,
    }, 4);
    coat.vane(line, { cell: 'tail', width: 0.037, camber: 0.14, columns: 2, loose: true, mirror: side < 0, dab: () => ({ ...worn().tail, open: 0.94 }), pull: [[JOINT.tail, 1]], level: 'both' });
  }
}

/** De staart van een haan: korte stuurpennen, en daaroverheen lange sikkels die in een boog omlaag vallen. */
function* roosterTail(coat: Coat, worn: Worn, random: () => number): Steps<void> {
  henTail(coat, worn);
  const { tail, hackle } = worn();
  const plume = (side: number, a: number, length: number, width: number, arc: number, level: 'both' | 'near', at: V3, dab: Dab) => coat.vane(
    spineOf({ at: [side * at[0], at[1], at[2]], along: [side * lerp(0.05, 0.5, a), lerp(1, 0.55, a), lerp(0.34, 0.8, a)], up: [side, 0.15 + a * 0.4, -0.05], length, bend: 0.12 + a * 0.2, sweep: side * arc }, level === 'both' ? 9 : 6),
    { cell: 'sickle', width, taper: 0.85, camber: 0.3, columns: 2, loose: true, mirror: side < 0, dab, pull: [[JOINT.tail, 1]], level },
  );
  for (const side of [-1, 1]) {
    yield;
    plume(side, 0, 0.36, 0.032, 2.3, 'both', [0.006, 0.322, 0.13], { ...tail, open: 1 });
    plume(side, 0.15, 0.31, 0.03, 2.2, 'both', [0.011, 0.318, 0.134], { ...tail, open: 1 });
    plume(side, 0.32, 0.25, 0.027, 2.05, 'both', [0.015, 0.312, 0.136], { ...tail, open: 0.95 });
    plume(side, 0.5, 0.2, 0.023, 1.9, 'both', [0.018, 0.306, 0.136], { ...tail, open: 0.92 });
    // Dekveren van de staart, deels nog met een gouden rand.
    for (let i = 0; i < 15; i++) {
      const a = 0.25 + (i / 14) * 0.9;
      plume(side, a, lerp(0.15, 0.1, i / 14) * (0.85 + random() * 0.3), 0.017, 1.5 + random() * 0.4, 'near', [0.014 + random() * 0.012, lerp(0.318, 0.285, i / 14), 0.115 + random() * 0.02], { ...tail, base: mix(tail.base, hackle.low, i > 10 ? 0.35 : 0), open: 0.9 });
    }
  }
}

/** Een of meer kippen met dezelfde vorm, elk in hun eigen kleuren. */
function* createShapes<Name extends ChickenPlumage>(names: readonly Name[]): Steps<Record<Name, BirdShape>> {
  let look: Plumage = PLUMAGES[names[0]!];
  const worn = () => look;
  const isRooster = !!look.rooster;
  const random = seededRandom(isRooster ? 77 : 2025);
  const rich = quality().tier !== 'laag';
  const coat = new Coat(random, rich);
  const body = flesh(isRooster);
  const pull = pullOf(body, PLAN, [PART.crop, PART.neck, PART.head], PART.thighs, PART.tail);
  const style = plumageOf(body, isRooster, worn);
  const red: Dab = { base: RED.skin, soft: 0.95 };
  const under = (at: V3, normal: V3) => {
    const contour = style(at, normal);
    // Het rood loopt door tot onder de eerste veertjes, zodat je de overgang niet ziet.
    if (!contour || isFace(body.share[PART.head]!, at, 0.0275)) return () => red;
    const open = body.openness(at, normal);
    return () => {
      const dab = contour.dab(open);
      return { base: dab.base, soft: 0.4, open: dab.open! * 0.85 };
    };
  };
  const box: [V3, V3] = [[-0.14, 0.06, -0.21], [0.14, 0.49, 0.2]];
  yield* dress(coat, body, yield* coat.skin(body, box, 0.0175, 0.001, 'skin', under, pull, 'solid'), style, pull, 'far', 1.9, random);
  if (rich) yield* dress(coat, body, yield* coat.skin(body, box, 0.0092, 0.0012, 'skin', under, pull, 'near'), style, pull, 'near', 1, random);
  yield* growWings(coat, wingRows(body, isRooster, worn), [3, 4, 5], JOINT.wings, JOINT.body, random);
  yield* new Wing(body, WING).arm(coat, JOINT.wings, () => ({ base: worn().bow.base, open: 0.85 }), 0.018);
  if (isRooster) yield* roosterTail(coat, worn, random);
  else henTail(coat, worn);

  const head = [[JOINT.head, 1]] as const;
  const size = isRooster ? 1.75 : 1;
  for (const level of rich ? ['near', 'solid'] as const : ['solid'] as const) {
    const isNear = level === 'near';
    yield;
    beak(coat, {
      root: [0, 0.4275, -0.1735], tip: PLAN.beak, wide: 0.0088, high: 0.0098, arch: 0.0046, pull: head,
      dab: (_u, v) => ({ base: mix(worn().beak, ink('#a89468'), smooth(0.45, 1, v) * 0.6), soft: 0.15 }),
    }, level);
    yield;
    comb(coat, {
      line: [[0, 0.4435, -0.1755], [0, 0.4555, -0.162], [0, 0.4575, -0.142], [0, 0.4515, -0.122]], height: 0.0235 * size, points: 5, thick: 0.0036 * (isRooster ? 1.25 : 1), pull: head,
      dab: (_u, v) => ({ base: mix(RED.comb, RED.rim, v), soft: 1 }),
    }, level);
    for (const [i, side] of ([-1, 1] as const).entries()) {
      yield;
      wattle(coat, [side * 0.0075, 0.416, -0.1715], [0.0046 * Math.sqrt(size), 0.028 * size, 0.0115 * Math.sqrt(size)], { base: RED.comb, soft: 1 }, head, level);
      ball(coat, [side * 0.0232, 0.414, -0.1395], [0.0055, 0.0105 * Math.sqrt(size), 0.0078], { cell: 'face', dab: () => ({ base: worn().lobe, soft: 0.9 }), pull: head, level, size: isNear ? [12, 8] : [4, 3] });
      const at = ([x, y, z]: V3): V3 => [side * x, y, z];
      eye(coat, {
        center: at(PLAN.eye), out: unit([side, 0.05, -0.24]), radius: 0.0088, joints: { head: JOINT.head, lid: JOINT.lids[i]! },
        iris: { base: IRIS, accent: PUPIL, soft: 0.05 }, lid: { base: mix(RED.skin, ink('#6b4a40'), 0.4), soft: 0.6 },
      }, level);
      yield;
      foot(coat, {
        hock: at(PLAN.hock), ankle: at(PLAN.ankle), thick: isRooster ? 0.0092 : 0.0082, spur: isRooster ? 0.024 : 0,
        toes: [{ angle: 0.04 * side, length: 0.066 }, { angle: 0.6, length: 0.054 }, { angle: -0.6, length: 0.054 }, { angle: Math.PI + 0.3 * side, length: 0.03 }],
        skin: () => ({ base: worn().leg, accent: SEAM, soft: 0.4 }), claw: { base: CLAW, soft: 0.1 },
      }, { shank: JOINT.shanks[i]!, foot: JOINT.feet[i]! }, level);
    }
  }
  const shapes = {} as Record<Name, BirdShape>;
  for (const name of names) {
    look = PLUMAGES[name];
    shapes[name] = yield* coat.build();
  }
  return shapes;
}

/** De hennen in één keer, en de haan met zijn eigen vorm. */
export const henShapes = new Gradual(() => createShapes(['brown', 'white', 'black']));
export const roosterShape = new Gradual(() => createShapes(['rooster']));

/** Zo ver zakt ze in het zand: haar buik ligt er net in. Haar tenen gaan er helemaal onder. */
const SINK = 0.125;
const TOE_SINK = 0.03;
/** Een kip heeft een lange nek: haar lijf draait bijna niet mee. */
const TWIST = 0.1;
/** Bij het pikken wel, en in het zand een beetje: ver bukken met een gedraaide nek kan niet, dus dan draait haar lijf boven de poten mee. */
const PECK_TWIST = 0.8;

export class ChickenModel extends Bird {
  constructor(plumage: ChickenPlumage) {
    super(0.4, 0.55, PLAN, plumage === 'rooster' ? roosterShape.get().rooster : henShapes.get()[plumage]);
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, flying, time, peck, look, walking, distance, bath, shake, dance, beat, trick, trickTime } = motion;
    const { body, neck, tail } = this;
    const stride = distance * 9;
    const pace = walking * (1 - bath);
    const swing = Math.sin(stride) * pace;
    body.position.y = PLAN.body[1] + Math.abs(Math.cos(stride)) * 0.008 * pace - peck * 0.06 - bath * SINK + shake * Math.sin(time * 31) * 0.006;
    body.rotation.x = -peck * 0.95 + air * 0.3 + jump * 0.15 + trick * 0.2;
    body.rotation.z = swing * 0.04 + shake * Math.sin(time * 27) * 0.2;
    neck.rotation.x = -peck * 0.92 - air * 0.15 - shake * 0.35;
    neck.rotation.z = shake * Math.sin(time * 27 + 1) * 0.3;
    this.lookAside(look, TWIST + (PECK_TWIST - TWIST) * Math.max(peck, bath * 0.5), neck, body);
    body.rotation.y += shake * Math.sin(time * 13) * 0.12;
    // Met opgezette veren komt het zand overal bij.
    body.scale.set(1 + bath * 0.06 + shake * 0.05, 1 - bath * 0.05, 1 + bath * 0.03);
    this.sway(motion, -0.02, 1, neck, body);
    // Bij het bukken komt de nek vooral bij de borst omlaag, zodat de snavel naar de grond wijst en niet de kam.
    this.curlNeck(lerp(0.34, 0.5, peck));
    // De kop schokt naar voren bij elke stap.
    this.pushHead(Math.sin(stride * 2) * pace * 0.022);
    tail.rotation.x = air * 0.25 - peck * 0.12 + Math.sin(stride * 2) * pace * 0.03;

    this.walk(stride, 0.08, 0.035, pace);
    // Om de beurt een poot optillen, in de lucht allebei intrekken en in het zand allebei opvouwen.
    const lift = Math.sin(beat * Math.PI) * dance;
    if (flying > 0.01 || bath > 0.01 || Math.abs(lift) > 0.01) {
      [lift, -lift].forEach((up, i) => {
        const high = Math.max(0, up);
        this.step(i, flying * 0.03 + high * 0.02 + bath * 0.03, flying * 0.045 + high * 0.04 - bath * TOE_SINK, flying * 0.9 + high * 0.6);
      });
    }
    const calm = 1 - flying;
    this.spread(
      clamp(flying + bath * 0.1 + shake * 0.45 + calm * (trick + dance * (0.45 + Math.sin(beat * Math.PI * 2) * 0.2))),
      flying * (0.2 + Math.sin(time * 48) * 0.7) + shake * Math.sin(time * 34) * 0.5 + calm * (trick * (0.35 + Math.sin(trickTime * 26) * 0.6) - dance * 0.3),
    );
    this.blink(motion);
  }
}
