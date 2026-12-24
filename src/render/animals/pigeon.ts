import { quality } from '../quality';
import { seededRandom } from '../textures';
import type { Motion } from './animal';
import { ball, beak, eye, foot } from './bareParts';
import { Bird, JOINT, pullOf, type BirdPlan } from './bird';
import { Coat, ink, spineOf, type BirdShape, type Dab, type Rgb } from './coat';
import { dress, lay, wingRow, type Contour, type Style, type WingRow } from './dress';
import { Flesh, add, clamp, curve, lerp, minus, mix, smooth, times, unit, type V3 } from './flesh';

const PLAN: BirdPlan = {
  body: [0, 0.19, 0],
  neck: [0, 0.245, -0.085],
  nape: [0, 0.308, -0.112],
  head: [0, 0.356, -0.13],
  tail: [0, 0.168, 0.14],
  shoulder: [0.055, 0.238, -0.05],
  hip: [0.042, 0.122, 0.004],
  hock: [0.043, 0.07, 0.022],
  ankle: [0.043, 0.013, 0],
  eye: [0.0216, 0.3755, -0.153],
  beak: [0, 0.3485, -0.2145],
};

/** Nummers van de lijnen waaruit het lijf bestaat. */
const PART = { breast: 0, rump: 1, crop: 2, neck: 3, head: 4, thighs: [5, 6], tail: 7 } as const;

const flesh = () => new Flesh([
  { from: [0, 0.2, -0.07], to: [0, 0.192, 0.02], thick: [0.069, 0.083], stretch: [1.04, 1, 1], flow: [0, -0.32, 1] },
  { from: [0, 0.192, 0.02], to: [0, 0.172, 0.135], thick: [0.08, 0.036], stretch: [1.08, 1, 1], flow: [0, -0.12, 1] },
  { from: [0, 0.234, -0.092], to: [0, 0.292, -0.108], thick: [0.052, 0.036], flow: [0, -1, 0.5] },
  { from: [0, 0.292, -0.108], to: [0, 0.35, -0.126], thick: [0.036, 0.027], flow: [0, -1, 0.3] },
  { from: [0, 0.37, -0.137], to: [0, 0.3665, -0.157], thick: [0.0295, 0.0215], stretch: [0.92, 1, 1], flow: [0, -0.45, 1] },
  ...([-1, 1] as const).map((side) => ({ from: [side * 0.04, 0.148, 0.006] as V3, to: [side * 0.043, 0.08, 0.019] as V3, thick: [0.028, 0.0105] as const, flow: [0, -1, 0.3] as V3 })),
  { from: [0, 0.168, 0.125], to: [0, 0.156, 0.195], thick: [0.028, 0.013], stretch: [1.6, 0.75, 1], flow: [0, -0.1, 1] },
], 78);

const COLORS = {
  head: ink('#444f5e'), neck: ink('#2f3b40'), crop: ink('#4c4c60'), breast: ink('#5d677a'), belly: ink('#6d788b'), back: ink('#76839a'), rump: ink('#97a2b1'),
  wing: ink('#73808f'), fringe: ink('#7f8b9e'), black: ink('#1f2127'), primary: ink('#343943'), primaryEdge: ink('#555d6b'), tail: ink('#66728a'), under: ink('#c9cdd2'),
  leg: ink('#7d3a3a'), legSeam: ink('#552427'), claw: ink('#2c2828'), beak: ink('#242428'), cere: ink('#b5b0a8'), iris: ink('#963712'), lid: ink('#50535d'),
};

const blend = (colors: readonly (readonly [Rgb, number])[]): Rgb => {
  let sum: V3 = [0, 0, 0];
  let total = 0;
  for (const [color, weight] of colors) {
    sum = add(sum, color, weight);
    total += weight;
  }
  return times(sum, 1 / total);
};

/** Wat er waar op het lijf groeit. */
function plumageOf(body: Flesh): Style {
  return (at, normal) => {
    body.distance(...at);
    const [breast, rump, crop, neck, head, left, right, tail] = body.share as unknown as [number, number, number, number, number, number, number, number];
    const [x, y, z] = at;
    // Rond het oog en de washuid is een duif kaal.
    if (Math.hypot(Math.abs(x) - PLAN.eye[0] - 0.007, y - PLAN.eye[1], z - PLAN.eye[2]) < 0.0074 || (z < -0.1785 && head > 0.6)) return null;
    const thigh = left + right;
    const trunk = breast + rump;
    const width = head * 0.0066 + neck * 0.0095 + crop * 0.0145 + trunk * 0.021 + thigh * 0.014 + tail * 0.024;
    const above = smooth(0.17, 0.24, y);
    const base = blend([[COLORS.head, head], [COLORS.neck, neck], [COLORS.crop, crop], [mix(mix(COLORS.breast, COLORS.belly, smooth(-0.08, 0.03, z)), COLORS.back, above), breast], [mix(COLORS.belly, mix(COLORS.back, COLORS.rump, smooth(0.04, 0.1, z)), above), rump], [COLORS.belly, thigh], [COLORS.tail, tail]]);
    // Onder de dichte vleugel liggen de veren plat en is het donker.
    const winged = smooth(0.06, 0.085, Math.abs(x)) * smooth(0.155, 0.175, y) * smooth(-0.09, -0.07, z) * smooth(0.13, 0.1, z);
    const low = thigh > 0.35 || (y < 0.14 && trunk > 0.5);
    const contour: Contour = {
      cell: head + neck > 0.6 ? 'tiny' : low ? 'downy' : 'plain',
      length: width * (head > 0.5 ? 1.7 : 1.9), width, lift: 0.0018 + width * 0.09 * (1 - winged),
      dab: { base, sheen: smooth(0.45, 0.1, head) * (neck * 0.95 + crop * 0.6 + breast * smooth(-0.06, -0.12, z) * 0.35), open: body.openness(at, normal) * (1 - winged * 0.35), soft: 0.35 },
      rows: head > 0.5 ? 1 : 2, columns: head + neck > 0.5 ? 1 : 2,
    };
    return contour;
  };
}

/** De arm van een open vleugel, van schouder tot vingertop. */
const ARM: readonly V3[] = [[0.045, 0.238, -0.052], [0.105, 0.243, -0.022], [0.165, 0.246, -0.068], [0.232, 0.246, -0.05]];
/** Hoe schuin naar buiten een slagpen op deze plek van de open vleugel wijst. */
const fan = (a: number): V3 => unit([a < 0.6 ? lerp(-0.05, 0.4, a / 0.6) : lerp(0.4, 2.7, ((a - 0.6) / 0.4) ** 1.3), -0.03, 1]);
const UP: V3 = [0, 1, 0.08];

/** Plek op de zijkant van het lijf, van bijna bovenop (a is 0) tot onder de vleugel (a is 1). */
const flank = (a: number, z: number): V3 => {
  const angle = lerp(0.36, 1.9, a);
  return [Math.sin(angle) * 0.12, 0.19 + Math.cos(angle) * 0.12, z];
};

function wingRows(body: Flesh): WingRow[] {
  const open = (a: number, back: number, high: number, length: number, rows: number, up = UP) =>
    spineOf({ at: add(curve(ARM, a), [0, high, back]), along: fan(a), up, length, bend: up === UP ? 0.16 : -0.16 }, rows);
  /** Een rij dekveren die in de dichte vleugel op `z` begint. */
  const coverts = (count: number, z: number, [top, bottom]: readonly [number, number], length: number, width: number, height: number, back: number, look: Partial<WingRow>): WingRow => ({
    count, cell: 'laced', length: () => length, width: () => width, level: 'near', columns: 2, loose: false, messy: 0.9,
    fold: (a, long) => lay(body, flank(lerp(top, bottom, a), z - 0.008 * Math.sin(a * Math.PI)), [0, lerp(-0.08, 0.14, a), 1], long, 2, height * 0.75, height + 0.004),
    open: (a, long) => open(lerp(0.02, 0.93, a), back, 0.006 + height * 0.3, long * 0.9, 2),
    // Een smal, licht randje om elke veer.
    dab: () => ({ base: COLORS.wing, accent: COLORS.fringe }),
    ...look,
  });
  return [
    // Handpennen: de punten kruisen boven de staart.
    {
      count: 10, cell: 'primary', length: (a) => lerp(0.15, 0.235, a), width: () => 0.03, level: 'both', columns: 2, camber: 0.14, blend: 0,
      fold: (a, length, i) => {
        const tip: V3 = [lerp(0.045, 0.004, a), lerp(0.2, 0.177, a), lerp(0.2, 0.292, a)];
        const from = tip[2] - length * 0.97;
        // Eerst langs het lijf op zijn kant, onder de armpennen door, en dan vrij en plat boven de staart.
        const path = [body.settle([0.12, lerp(0.2, 0.185, a), from], 0.006), body.settle([0.09, 0.2, 0.135], 0.007), tip];
        const outward = [body.normal(path[0]!), unit([0.55, 1, 0]), unit([0.12, 1, 0])];
        return Array.from({ length: 5 }, (_, k) => {
          const t = k / 4;
          const up = curve(outward, t);
          return { at: add(curve(path, t), up, -i * 0.0006), along: unit(minus(curve(path, Math.min(1, t + 0.1)), curve(path, Math.max(0, t - 0.1)))), up: unit(up) };
        });
      },
      open: (a, length, i) => open(lerp(0.63, 1, a), 0.004, -i * 0.0008, length * 0.72, 4),
      dab: (a, t) => ({ base: mix(COLORS.wing, COLORS.primary, smooth(0.1, 0.5, t + a * 0.2)), accent: COLORS.primaryEdge, soft: 0.4 }),
    },
    // Armpennen, met de achterste zwarte streep.
    {
      count: 13, cell: (a) => (a < 0.1 ? 'secondary' : 'barred'), length: (a) => lerp(0.142, 0.105, a), width: () => 0.036, level: 'both', columns: 2, camber: 0.2,
      fold: (a, length, i) => lay(body, flank(a * 0.94, lerp(0.002, -0.012, a)), [0, lerp(-0.12, 0.12, a), 1], length, 4, lerp(0.012, 0.0085, a), lerp(0.0155, 0.011, a) - i * 0.0001),
      open: (a, length, i) => open(lerp(0.03, 0.6, a), 0.004, 0.0085 - i * 0.0007, length * 0.92, 4),
      dab: () => ({ base: COLORS.wing, accent: COLORS.black, open: 0.97, soft: 0.4 }),
    },
    // Grote dekveren, met de voorste streep.
    coverts(15, -0.043, [0.02, 0.92], 0.084, 0.03, 0.013, 0.0, { cell: (a) => (a < 0.12 ? 'plain' : 'barTip'), level: 'both', dab: () => ({ base: COLORS.wing, accent: COLORS.black }) }),
    coverts(15, -0.066, [0.06, 0.9], 0.056, 0.026, 0.0148, -0.008, {}),
    coverts(15, -0.083, [0.12, 0.88], 0.044, 0.021, 0.0128, -0.014, {}),
    coverts(15, -0.094, [0.24, 0.86], 0.032, 0.018, 0.0075, -0.02, { fold: (a, long) => lay(body, flank(lerp(0.24, 0.86, a), -0.094), [0, lerp(-0.08, 0.14, a), 1], long, 2, 0.001, 0.0085) }),
    // Onderkant van de open vleugel.
    coverts(12, -0.03, [0.1, 0.9], 0.08, 0.034, 0.002, 0.002, { loose: true, dab: () => ({ base: COLORS.under, open: 0.95 }), open: (a, long) => open(lerp(0.02, 0.95, a), 0, -0.006, long, 2, [0, -1, 0]) }),
    coverts(12, -0.06, [0.1, 0.9], 0.05, 0.032, 0.003, 0.002, { loose: true, dab: () => ({ base: COLORS.under, open: 0.95 }), open: (a, long) => open(lerp(0.02, 0.95, a), -0.014, -0.009, long, 2, [0, -1, 0]) }),
    // De veren van de borst vallen over de boeg van de vleugel heen.
    ...[0, 1].map((row): WingRow => {
      const line = (a: number, length: number) => lay(body, flank(lerp(0.16, 0.95, a), -0.102 - row * 0.009 + 0.012 * a), [0, -0.12, 1], length, 2, -0.001, 0.0145 - row * 0.004);
      return {
        count: 15, cell: 'plain', length: () => 0.036, width: () => 0.019, level: 'near', columns: 2, still: 1, loose: false, messy: 1.4, blend: 0.7, fold: line, open: line,
        dab: (a) => ({ base: mix(COLORS.crop, COLORS.breast, smooth(0.2, 0.9, a) * 0.6 + 0.2), sheen: 0.45 * (1 - a * 0.6), soft: 0.35 }),
      };
    }),
    // Schouderveren dekken de overgang van rug naar vleugel af.
    ...[0, 1].map((row): WingRow => ({
      count: 9, cell: 'plain', length: (a) => lerp(0.04, 0.062, a), width: () => 0.028, level: 'near', columns: 2, still: 0.55, loose: false,
      fold: (a, length) => lay(body, flank(-0.02 - row * 0.1, lerp(-0.07, 0.03, a) - row * 0.006), [0, -0.05, 1], length, 2, 0.001, lerp(0.005, 0.0165, a) - row * 0.003),
      open: (a, length) => lay(body, flank(-0.02 - row * 0.1, lerp(-0.07, 0.03, a) - row * 0.006), [0.12, -0.05, 1], length, 2, 0.001, lerp(0.005, 0.0135, a)),
      dab: () => ({ base: mix(COLORS.wing, COLORS.back, 0.5) }),
    })),
  ];
}

function createShape(): BirdShape {
  const random = seededRandom(2024);
  const rich = quality().tier !== 'laag';
  const coat = new Coat(random, rich);
  const body = flesh();
  const pull = pullOf(body, PLAN, [PART.crop, PART.neck, PART.head], PART.thighs, PART.tail);
  const style = plumageOf(body);
  const bare: Dab = { base: COLORS.lid };
  const under = (at: V3, normal: V3): Dab => {
    const contour = style(at, normal);
    if (!contour) return bare;
    const dab = contour.dab as Dab;
    return { ...dab, open: dab.open! * 0.95 };
  };
  const box: [V3, V3] = [[-0.125, 0.05, -0.2], [0.125, 0.42, 0.24]];
  const plain = coat.skin(body, box, 0.0165, 0.001, 'skin', under, pull, 'solid');
  dress(coat, body, plain, style, pull, 'far', 1.9, random);
  if (rich) dress(coat, body, coat.skin(body, box, 0.0085, 0.0012, 'skin', under, pull, 'near'), style, pull, 'near', 1, random);

  for (const row of wingRows(body)) if (rich || row.level !== 'near') wingRow(coat, row, JOINT.wings, JOINT.body, random);
  if (!rich) for (const row of wingRows(body).slice(3, 6)) wingRow(coat, { ...row, level: 'far', columns: 1 }, JOINT.wings, JOINT.body, random);
  for (const [i, side] of ([-1, 1] as const).entries()) {
    // De arm zelf, onder de dekveren.
    coat.sheet({
      size: [8, 9], cell: 'skin', level: 'both', dab: { base: COLORS.wing, open: 0.9 }, pull: [[JOINT.wings[i]!, 1]],
      at: (u, v) => {
        const [spine] = lay(body, [0.12, 0.218 + Math.sin(u * Math.PI * 2) * 0.034 * Math.sin(Math.PI * clamp(0.08 + v * 0.86)), lerp(-0.1, 0.05, v)], [0, 0, 1], 0.01, 1, 0.003 - Math.cos(u * Math.PI * 2) * 0.004, 0.003);
        return [spine!.at[0] * side, spine!.at[1], spine!.at[2]];
      },
      open: (u, v) => {
        const [x, y, z] = curve(ARM, v);
        const size = 1 - 0.5 * v;
        return [side * x, y + Math.cos(u * Math.PI * 2) * -0.0075 * size, z - 0.004 - Math.sin(u * Math.PI * 2) * 0.018 * size];
      },
    });
  }

  // Staart: twaalf pennen, de middelste bovenop.
  for (let i = 0; i < 12; i++) {
    const a = (i - 5.5) / 5.5;
    const line = spineOf({ at: [a * 0.02, 0.1635 - Math.abs(a) * 0.006 + (i % 2) * 0.0004, 0.158], along: [a * 0.15, -0.2, 1], up: [a * 0.35, 1, 0.2], length: 0.17 - Math.abs(a) * 0.008, bend: -0.05 }, 4);
    coat.vane(line, { cell: 'banded', width: 0.039, camber: 0.08, columns: 2, loose: true, mirror: a < 0, dab: { base: COLORS.tail, accent: COLORS.black, open: 0.95 }, pull: [[JOINT.tail, 1]], level: 'both' });
  }

  const head = [[JOINT.head, 1]] as const;
  for (const level of rich ? ['near', 'solid'] as const : ['solid'] as const) {
    beak(coat, {
      root: [0, 0.3625, -0.1705], tip: PLAN.beak, wide: 0.0068, high: 0.0072, arch: 0.0028, pull: head,
      dab: (_u, v) => ({ base: mix(COLORS.beak, ink('#3b3a3e'), smooth(0.5, 1, v)), soft: 0.1 }),
    }, level);
    for (const side of [-1, 1]) {
      // De witte washuid boven de snavel.
      ball(coat, [side * 0.0022, 0.3662, -0.1818], [0.0042, 0.0034, 0.0096], { cell: 'face', dab: { base: COLORS.cere, soft: 0.4 }, pull: head, level, size: level === 'near' ? [14, 10] : [5, 3] });
      const [x, y, z] = PLAN.eye;
      const i = side < 0 ? 0 : 1;
      eye(coat, {
        center: [side * x, y, z], out: unit([side, 0.06, -0.22]), radius: 0.0095, joints: { head: JOINT.head, lid: JOINT.lids[i]! },
        iris: { base: COLORS.iris, accent: ink('#0c0a0a'), soft: 0.05 }, lid: { base: COLORS.lid },
      }, level);
      const at = ([px, py, pz]: V3): V3 => [side * px, py, pz];
      foot(coat, {
        hock: at(PLAN.hock), ankle: at(PLAN.ankle), thick: 0.0066,
        toes: [{ angle: 0.05 * side, length: 0.052 }, { angle: 0.62, length: 0.042 }, { angle: -0.62, length: 0.042 }, { angle: Math.PI + 0.25 * side, length: 0.026 }],
        skin: { base: COLORS.leg, accent: COLORS.legSeam, soft: 0.4 }, claw: { base: COLORS.claw, soft: 0.05 },
      }, { shank: JOINT.shanks[i]!, foot: JOINT.feet[i]! }, level);
    }
  }
  return coat.build();
}

let shape: BirdShape | null = null;

/** Een duif heeft een lange nek: zijn lijf draait bijna niet mee. */
const TWIST = 0.1;
/** Bij het pikken wel: ver bukken met een gedraaide nek kan niet, dus dan draait zijn lijf boven de poten mee. */
const PECK_TWIST = 0.8;

export class PigeonModel extends Bird {
  constructor() {
    super(0.34, 0.5, PLAN, (shape ??= createShape()));
  }

  protected animate(motion: Readonly<Motion>): void {
    const { air, jump, flying, time, peck, look, walking, distance, dance, beat, trick, trickTime } = motion;
    const { body, neck, tail } = this;
    const stride = distance * 11;
    body.position.y = 0.19 + Math.abs(Math.cos(stride)) * 0.008 * walking - peck * 0.045;
    body.rotation.x = -peck * 0.92 + air * 0.35 + jump * 0.18 + trick * 0.22;
    body.rotation.z = Math.sin(stride) * walking * 0.03;
    neck.rotation.x = -peck * 1.18 - air * 0.2;
    this.lookAside(look, TWIST + (PECK_TWIST - TWIST) * peck, neck, body);
    this.sway(motion, -0.02, 1, neck, body);
    this.curlNeck();
    // Een duif houdt zijn kop stil en trekt hem daarna met een schokje bij.
    this.pushHead(Math.sin(stride * 2) * walking * 0.022);
    tail.rotation.x = air * 0.3 - peck * 0.1 + Math.sin(stride * 2) * walking * 0.03;

    this.walk(stride, 0.072, 0.03, walking);
    // Om de beurt een poot optillen, en in de lucht allebei intrekken.
    const lift = Math.sin(beat * Math.PI) * dance;
    if (flying > 0.01 || Math.abs(lift) > 0.01) {
      [lift, -lift].forEach((up, i) => this.step(i, flying * 0.045 + Math.max(0, up) * 0.02, flying * 0.05 + Math.max(0, up) * 0.035, flying * 0.9 + Math.max(0, up) * 0.6));
    }
    const calm = 1 - flying;
    this.spread(
      flying + calm * (trick * 0.9 + dance * (0.35 + Math.sin(beat * Math.PI * 2) * 0.2)),
      flying * (0.15 + Math.sin(time * 42) * 0.75) + calm * (trick * (0.3 + Math.sin(trickTime * 26) * 0.6) - dance * 0.35),
    );
    this.blink(motion);
  }
}
