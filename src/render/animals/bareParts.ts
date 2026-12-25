import { add, clamp, cross, curve, curveOf, lerp, mix, smooth, unit, type V3 } from './flesh';
import type { Coat, Dab, Level, Pull, Sheet } from './coat';

/** Alles van een vogel waar geen veren op zitten: poten, snavel, ogen, kam en lellen. */

const TURN = Math.PI * 2;
/** Punt op een ovaal rond de as `along`, met `up` als bovenkant. */
function around(center: V3, along: V3, up: V3, u: number, wide: number, high: number): V3 {
  const side = unit(cross(along, up));
  const top = cross(side, along);
  const angle = u * TURN;
  // Begint achteraan, dan ligt de naad waar je hem niet ziet.
  return add(add(center, side, -Math.sin(angle) * wide), top, -Math.cos(angle) * high);
}

export interface TubeLook { cell: 'scutes' | 'toe' | 'horn' | 'comb' | 'face' | 'skin' | 'flat'; dab: Sheet['dab']; pull: Pull | ((at: V3) => Pull); level: Level; size: readonly [number, number] }

/** Een buis door een rij punten, met per punt een dikte. `up` is de bovenkant. */
export function tube(coat: Coat, points: readonly V3[], thick: readonly number[], up: V3, flat: number, look: TubeLook): void {
  // Alle punten van één ring hebben hetzelfde midden.
  const rings = new Map<number, { center: V3; along: V3; r: number }>();
  const ringAt = (t: number) => {
    let ring = rings.get(t);
    if (!ring) {
      const along = unit(add(curve(points, Math.min(1, t + 0.02)), curve(points, Math.max(0, t - 0.02)), -1));
      rings.set(t, (ring = { center: curve(points, t), along, r: Math.max(0.0001, curveOf(thick, t)) }));
    }
    return ring;
  };
  coat.sheet({
    ...look,
    at: (u, v) => {
      const { center, along, r } = ringAt(clamp(v));
      return around(center, along, up, u, r, r * flat);
    },
  });
}

/** Een bol of ei, met de naad onderaan. */
export function ball(coat: Coat, center: V3, radius: V3, look: TubeLook): void {
  coat.sheet({
    ...look,
    at: (u, v) => {
      const [a, b] = [u * TURN, clamp(v, 0.004, 0.996) * Math.PI];
      return [center[0] + Math.sin(a) * Math.sin(b) * radius[0], center[1] - Math.cos(b) * radius[1], center[2] - Math.cos(a) * Math.sin(b) * radius[2]];
    },
  });
}

export interface Foot {
  hock: V3;
  ankle: V3;
  /** Dikte van de poot. */
  thick: number;
  toes: readonly { angle: number; length: number }[];
  skin: Sheet['dab'];
  claw: Dab;
  /** Lengte van het spoor van een haan. */
  spur?: number;
}

/** Poot met schubben, tenen met kussentjes en gebogen nagels. */
export function foot(coat: Coat, { hock, ankle, thick, toes, skin, claw, spur = 0 }: Foot, joints: { shank: number; foot: number }, level: Level): void {
  const isNear = level === 'near';
  const [shank, sole]: [Pull, Pull] = [[[joints.shank, 1]], [[joints.foot, 1]]];
  const top = add(hock, [0, 0.012, -0.001]);
  tube(coat, [top, hock, mix(hock, ankle, 0.35), mix(hock, ankle, 0.75), ankle, add(ankle, [0, -0.007, -0.001])], [1.05, 1.22, 0.92, 0.9, 1.15, 0.9].map((r) => r * thick), [0, 0, -1], 1.16, {
    cell: 'scutes', dab: skin, level, size: isNear ? [14, 16] : [5, 4],
    pull: ([, y]) => {
      const t = smooth(ankle[1] + 0.012, ankle[1] - 0.004, y);
      return [[joints.shank, 1 - t], [joints.foot, t]];
    },
  });
  if (isNear) ball(coat, add(ankle, [0, -0.003, -0.001]), [thick * 1.3, thick * 1.1, thick * 1.45], { cell: 'toe', dab: skin, pull: sole, level, size: [12, 8] });
  for (const { angle, length } of toes) {
    const way: V3 = [-Math.sin(angle), 0, -Math.cos(angle)];
    const isBack = Math.abs(angle) > 2;
    const at = (t: number, y: number) => add([ankle[0], y, ankle[2]], way, length * t);
    const knuckles = isBack ? 1 : 3;
    const pad = (t: number) => 1 + 0.16 * Math.cos(t * knuckles * TURN);
    const start = isBack ? ankle[1] + 0.004 : ankle[1] - 0.001;
    const points = [at(0, start), at(0.2, lerp(start, thick, 0.35)), at(0.45, thick * 1.02), at(0.72, thick * 0.92), at(0.9, thick * 0.92), at(0.98, thick * 0.86)];
    tube(coat, points, [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => thick * lerp(0.98, 0.58, t) * pad(t)), [0, 1, 0], 0.9, { cell: 'toe', dab: skin, pull: sole, level, size: isNear ? [10, 14] : [4, 3] });
    if (isNear) {
      const nail = [at(0.93, thick * 0.95), at(1.03, thick * 1.02), at(1.14, thick * 0.72), at(1.21, thick * 0.12)];
      tube(coat, nail, [0.4, 0.44, 0.27, 0.03].map((r) => r * thick), [0, 1, 0], 1.25, { cell: 'horn', dab: claw, pull: sole, level, size: [7, 6] });
    }
  }
  if (spur > 0) {
    const root = mix(hock, ankle, 0.66);
    const side = Math.sign(hock[0]);
    tube(coat, [root, add(root, [-side * 0.003, 0.001, spur * 0.45]), add(root, [-side * 0.006, 0.006, spur])], [0.62, 0.42, 0.04].map((r) => r * thick), [0, 1, 0], 1, { cell: 'horn', dab: claw, pull: shank, level, size: isNear ? [8, 6] : [4, 2] });
  }
}

export interface Eye {
  center: V3;
  /** Waar het oog heen kijkt. */
  out: V3;
  radius: number;
  iris: Dab;
  lid: Dab;
  joints: { head: number; lid: number };
}

/** Een glimmend oog met een iris, een randje huid eromheen en een ooglid dat dicht kan. */
export function eye(coat: Coat, { center, out, radius, iris, lid, joints }: Eye, level: Level): void {
  const isNear = level === 'near';
  const forward = unit(cross(out, [0, 1, 0]));
  const up = cross(forward, out);
  const direction = (a: number, b: number): V3 => add(add([out[0] * Math.cos(b), out[1] * Math.cos(b), out[2] * Math.cos(b)], forward, Math.cos(a) * Math.sin(b)), up, Math.sin(a) * Math.sin(b));
  const pull: Pull = [[joints.head, 1]];
  coat.sheet({
    size: isNear ? [20, 8] : [8, 3], cell: 'eye', dab: iris, pull, level,
    at: (u, v) => add(center, direction(-u * TURN, 0.02 + v * 1.45), radius),
    uv: (u, v) => {
      const r = Math.sin(0.02 + v * 1.45) * 0.5;
      return [0.5 + Math.cos(u * TURN) * r, 0.5 + Math.sin(u * TURN) * r];
    },
  });
  if (!isNear) return;
  // Van het randje om het oog loopt de huid naar achteren tot onder de veren.
  const rim = [[0.98, 0.8], [1.07, 0.86], [1.12, 0.98], [1.14, 1.2], [1.12, 1.6]] as const;
  coat.sheet({
    size: [22, 8], cell: 'face', dab: lid, pull, level,
    at: (u, v) => {
      const a = -u * TURN;
      // Een oog is niet precies rond: het loopt naar voren toe iets spits uit.
      const wide = 0.1 * Math.max(0, Math.cos(a)) ** 3 + 0.05 * Math.abs(Math.cos(a));
      return add(center, direction(a, curveOf(rim.map(([, angle]) => angle), v) + wide), radius * curveOf(rim.map(([size]) => size), v));
    },
  });
  // Het ooglid zit opgevouwen boven het oog. Dicht is een stand van zijn gewricht.
  const side = Math.sign(out[0]);
  const folded = ([x, y, z]: V3): V3 => {
    const angle = side * LID_ANGLE;
    const [dx, dy] = [x - center[0], y - center[1]];
    return [center[0] + dx * Math.cos(angle) - dy * Math.sin(angle), center[1] + dx * Math.sin(angle) + dy * Math.cos(angle), z];
  };
  coat.sheet({
    size: [14, 6], cell: 'face', dab: lid, pull: [[joints.lid, 1]], level,
    at: (u, v) => folded(add(center, direction(-u * TURN, 0.02 + v * 0.95), radius * 1.05)),
  });
}

/** Zo ver draait een ooglid om dicht te gaan. */
export const LID_ANGLE = 2.15;

export interface Beak {
  /** Waar de snavel uit de kop komt, en de punt. */
  root: V3;
  tip: V3;
  wide: number;
  high: number;
  /** Hoe ver de bovensnavel bol staat. */
  arch: number;
  dab: Sheet['dab'];
  pull: Pull;
}

/** Een bovensnavel die over de ondersnavel heen valt, met een lijn ertussen. */
export function beak(coat: Coat, { root, tip, wide, high, arch, dab, pull }: Beak, level: Level): void {
  const isNear = level === 'near';
  const along = unit(add(tip, root, -1));
  const up = unit(cross(cross(along, [0, 1, 0]), along));
  const side: V3 = [1, 0, 0];
  const at = (t: number, reach: number) => mix(root, tip, t * reach);
  /** `top` en `bottom` zijn hoe hoog en laag de doorsnede is, als deel van de hoogte. */
  const half = (reach: number, lift: number, top: number, bottom: number, bow: number) => (u: number, v: number): V3 => {
    const t = clamp(v);
    const angle = u * TURN;
    const [s, c] = [Math.sin(angle), -Math.cos(angle)];
    const size = Math.sqrt(Math.max(0.0004, 1 - t ** 1.7));
    const y = lift * (1 - t * 0.6) + bow * Math.sin(t * Math.PI * 0.62) * (1 - t * 0.55) + (c > 0 ? c * top * size : c * bottom * size) * high;
    return add(add(at(t, reach), up, y), side, -s * wide * size * (c > 0 ? 1 : 0.97));
  };
  const size = isNear ? [16, 12] as const : [6, 3] as const;
  coat.sheet({ size, cell: 'horn', dab, pull, level, at: half(1, 0.0006, 1, 0.2, arch) });
  if (isNear) coat.sheet({ size, cell: 'horn', dab, pull, level, at: half(0.93, -0.0006 - high * 0.1, 0.12, 0.6, arch * 0.6) });
}

export interface Comb {
  /** Van voren naar achteren over de kop. */
  line: readonly V3[];
  height: number;
  points: number;
  thick: number;
  dab: (u: number, v: number) => Dab;
  pull: Pull;
}

/** Een enkele kam met punten, dun aan de bovenrand en dik waar hij op de kop staat. */
export function comb(coat: Coat, { line, height, points, thick, dab, pull }: Comb, level: Level): void {
  const isNear = level === 'near';
  /** Hoe hoog de rand is op een plek van voren (0) naar achteren (1). */
  const edge = (s: number) => {
    const tooth = Math.abs(Math.sin(Math.PI * (s * points + 0.06))) ** 0.8;
    const whole = Math.sin(Math.PI * clamp(0.1 + s * 0.86)) ** 0.7;
    return height * whole * (0.5 + 0.5 * tooth * (0.8 + 0.2 * Math.sin(s * 9)));
  };
  coat.sheet({
    size: isNear ? [points * 14, 7] : [points * 4, 2], cell: 'comb', dab: (u, v) => dab(u, v), pull, level,
    uv: (u, v) => [1 - Math.abs(u * 2 - 1), v * 0.5],
    at: (u, v) => {
      const s = 1 - Math.abs((((u % 1) + 1) % 1) * 2 - 1);
      const sign = u < 0.5 ? 1 : -1;
      const up = clamp(v);
      const body = Math.sqrt(Math.max(0, 1 - up ** 2.6)) * Math.min(1, Math.sin(Math.PI * s) * 2.4) ** 0.5;
      const base = curve(line, s);
      const h = edge(s) * up;
      // De punten hellen achterover, en een kam staat nooit helemaal recht.
      return [base[0] + sign * thick * body * (1 - 0.45 * up) + Math.sin(s * 5 + 0.6) * h * 0.07, base[1] - thick * 0.6 + h, base[2] + h * 0.34 * s];
    },
  });
}

/** Een lel: een platte druppel die onder de snavel hangt. */
export function wattle(coat: Coat, top: V3, size: V3, dab: Dab, pull: Pull, level: Level): void {
  coat.sheet({
    size: level === 'near' ? [16, 12] : [6, 4], cell: 'comb', dab, pull, level, uv: (u, v) => [Math.abs(u * 2 - 1), v * 0.6],
    at: (u, v) => {
      const a = u * TURN;
      const t = clamp(v, 0.004, 0.996);
      // Smal waar hij vastzit, breed onderaan.
      const round = Math.sin(Math.PI * t ** 0.72) * (0.55 + 0.45 * t);
      const fold = 1 + 0.12 * Math.sin(a * 3 + t * 5);
      return [top[0] + Math.sin(a) * size[0] * round * fold + Math.sign(top[0]) * t * t * size[0] * 0.5, top[1] - t * size[1], top[2] - Math.cos(a) * size[2] * round + t * size[2] * 0.25];
    },
  });
}
