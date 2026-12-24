import type { Coat, Rgb, Sheet, Spine } from './coat';
import { spineOf } from './coat';
import { lay, wingRow, type WingRow } from './dress';
import { add, clamp, curve, lerp, type Flesh, type V3 } from './flesh';
import type { Steps } from './steps';

/** Hoe de vleugel van een soort in elkaar zit. Beschreven voor de kant met x boven nul. */
export interface WingPlan {
  /** De arm van een open vleugel, van schouder tot vingertop. */
  arm: readonly V3[];
  /** Hoe schuin naar buiten een slagpen op deze plek van de open vleugel wijst. */
  fan: (a: number) => V3;
  /** Plek op de zijkant van het lijf, van bijna bovenop (a is 0) tot onder de dichte vleugel (a is 1). */
  flank: (a: number, z: number) => V3;
  /** Van waar tot waar de arm in de dichte vleugel ligt. */
  elbow: readonly [from: V3, to: V3];
}

const UP: V3 = [0, 1, 0.08];
const DOWN: V3 = [0, -1, 0];

/** Legt veren op de goede plek in een vleugel, zowel dicht als open. */
export class Wing {
  constructor(private readonly body: Flesh, readonly plan: WingPlan) {}

  /** Een veer in de open vleugel: `a` langs de arm, `back` en `high` ten opzichte van de arm. */
  open(a: number, back: number, high: number, length: number, rows: number, up = UP): Spine[] {
    const { arm, fan } = this.plan;
    return spineOf({ at: add(curve(arm, a), [0, high, back]), along: fan(a), up, length, bend: up === UP ? 0.16 : -0.16 }, rows);
  }

  /** Een veer in de dichte vleugel, die op `height` boven de huid begint en op `lift` eindigt. */
  shut(a: number, z: number, tilt: number, length: number, rows: number, height: number, lift: number): Spine[] {
    return lay(this.body, this.plan.flank(a, z), [0, tilt, 1], length, rows, height, lift);
  }

  /** Een rij dekveren die in de dichte vleugel op `z` begint, van `top` tot `bottom`. */
  coverts(count: number, z: number, [top, bottom]: readonly [number, number], length: number, width: number, height: number, back: number, dab: WingRow['dab'], look: Partial<WingRow> = {}): WingRow {
    return {
      count, cell: 'laced', length: () => length, width: () => width, level: 'near', columns: 2, loose: false, messy: 0.9, dab,
      fold: (a, long) => this.shut(lerp(top, bottom, a), z - 0.008 * Math.sin(a * Math.PI), lerp(-0.08, 0.14, a), long, 2, height * 0.75, height + 0.004),
      open: (a, long) => this.open(lerp(0.02, 0.93, a), back, 0.006 + height * 0.3, long * 0.9, 2),
      ...look,
    };
  }

  /** De onderkant, die je alleen bij een open vleugel ziet. In een dichte vleugel ligt hij midden onder de andere veren. */
  lining(z: number, long: number, width: number, base: () => Rgb): WingRow[] {
    return [0, 1].map((row) => this.coverts(12, z, [0.32, 0.8], long * (1 - row * 0.38), width, 0.002 + row * 0.001, 0, () => ({ base: base(), open: 0.95 }), {
      loose: true, open: (a, length) => this.open(lerp(0.02, 0.95, a), row * -0.014, -0.006 - row * 0.003, length, 2, DOWN),
    }));
  }

  /** Veren van het lijf zelf die over de vleugel heen vallen. Ze blijven liggen als hij opengaat. */
  overlap(count: number, line: (a: number, length: number) => readonly Spine[], look: Pick<WingRow, 'cell' | 'length' | 'width' | 'dab'> & Partial<WingRow>): WingRow {
    return { count, level: 'near', columns: 2, still: 1, loose: false, messy: 1.4, blend: 0.7, fold: line, open: line, ...look };
  }

  /** De arm zelf, onder de dekveren. */
  *arm(coat: Coat, joints: readonly [number, number], dab: Sheet['dab'], thick: number): Steps<void> {
    const { arm, elbow: [from, to] } = this.plan;
    for (const [i, side] of ([-1, 1] as const).entries()) yield* coat.weave({
      size: [8, 9], cell: 'skin', level: 'both', dab, pull: [[joints[i]!, 1]],
      at: (u, v) => {
        const angle = u * Math.PI * 2;
        const near: V3 = [lerp(from[0], to[0], v), lerp(from[1], to[1], v) + Math.sin(angle) * thick * 1.9 * Math.sin(Math.PI * clamp(0.08 + v * 0.86)), lerp(from[2], to[2], v)];
        const [{ at: [x, y, z] }] = lay(this.body, near, [0, 0, 1], 0.01, 1, 0.003 - Math.cos(angle) * 0.004, 0.003) as [Spine];
        return [x * side, y, z];
      },
      open: (u, v) => {
        const [x, y, z] = curve(arm, v);
        const [angle, size] = [u * Math.PI * 2, thick * (1 - 0.5 * v)];
        return [side * x, y + Math.cos(angle) * -0.42 * size, z - 0.004 - Math.sin(angle) * size];
      },
    });
  }
}

/** Zet alle rijen op het lijf. Een eenvoudige vogel krijgt alleen de grote veren en `few` van de kleine rijen, in één stuk. */
export function* growWings(coat: Coat, rows: readonly WingRow[], few: readonly number[], wings: readonly [number, number], body: number, random: () => number): Steps<void> {
  const own = rows.filter(({ level }) => coat.rich || level !== 'near');
  const plain = coat.rich ? [] : few.map((i): WingRow => ({ ...rows[i]!, level: 'far', columns: 1 }));
  for (const row of [...own, ...plain]) yield* wingRow(coat, row, wings, body, random);
}
