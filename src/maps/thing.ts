import type { Loose } from './loose';
import type { Collider } from './types';

type Triple = readonly [number, number, number];

interface Extra {
  /** Draait het stuk om zijn as, in radialen. */
  turn?: number;
  /** Laat het stuk hellen om de x-as en om de z-as, in radialen. */
  tilt?: readonly [number, number];
  /** Waarom je hier wel doorheen kunt. Zonder is het stuk solide. */
  loose?: Loose;
  /** Een buis zonder deksel. */
  open?: true;
  /** Zacht doek: zie `Collider`. */
  cloth?: true;
  /** Heeft geen eigen beeld: de render tekent dit stuk zelf, of het is de kern van iets. */
  hidden?: true;
}

/**
 * Eén stuk van een voorwerp. Het beeld en de botsvorm komen allebei hieruit, dus alles wat
 * je hier neerzet is vanzelf solide. `Look` is de naam van een materiaal.
 */
export type Part<Look extends string = string> = Extra & {
  look: Look;
  /** Het midden van de onderkant, vanaf het midden van het voorwerp. */
  at: Triple;
  h: number;
} & (
  | { shape: 'block'; w: number; d: number }
  | { shape: 'round'; top: number; bottom: number; sides: number }
  | { shape: 'bush'; r: number; detail: number; lump: number }
  | { shape: 'shell'; top: number; bottom: number; from: number; span: number }
);

export interface Thing<Look extends string = string> {
  name: string;
  x: number;
  z: number;
  /** Hoogte boven de grond, voor iets dat ergens op staat. */
  raise?: number;
  turn?: number;
  size?: number;
  /** Breedte en diepte van de donkere vlek eronder. */
  shadow?: readonly [number, number];
  /** Eén blok om het hele ding, van buitenkant tot buitenkant. Voor iets met veel stukjes waar je niet tussen kunt. */
  whole?: true;
  parts: readonly Part<Look>[];
}

/** Een blok van breedte, hoogte en diepte. */
export const block = <Look extends string>(look: Look, [w, h, d]: Triple, at: Triple, extra: Extra = {}): Part<Look> =>
  ({ shape: 'block', look, w, h, d, at, ...extra });

/** Een pot, paal of kegel: straal boven, straal onder en hoogte. */
export const round = <Look extends string>(look: Look, [top, bottom, h]: Triple, at: Triple, extra: Extra & { sides?: number } = {}): Part<Look> =>
  ({ shape: 'round', look, top, bottom, h, at, sides: 10, ...extra });

/** Een bol of struik. `lump` maakt hem onregelmatig. */
export const bush = <Look extends string>(look: Look, r: number, at: Triple, extra: Extra & { detail?: number; lump?: number } = {}): Part<Look> =>
  ({ shape: 'bush', look, r, h: r * 2, at, detail: 0, lump: 0, ...extra });

/** Een gebogen wand, zoals een ronde rugleuning: loopt van hoek `from` over `span` radialen. */
export const shell = <Look extends string>(look: Look, [top, bottom, h]: Triple, at: Triple, from: number, span: number): Part<Look> =>
  ({ shape: 'shell', look, top, bottom, h, at, from, span });

/** Lager dan dit kan er niets onderdoor, dus dan loopt een stuk door tot de grond. */
const LOWEST_GAP = 0.05;
const SHELL_THICKNESS = 0.05;

/** Een botsvorm staat altijd rechtop; een gebogen wand wordt daarom een rij rechte blokken. */
function straighten(part: Part): readonly Part[] {
  if (part.shape !== 'shell') return [part];
  const count = Math.ceil(part.span / 0.5);
  const r = (part.top + part.bottom) / 2;
  const w = 2 * r * Math.tan(part.span / count / 2);
  return Array.from({ length: count }, (_, i) => {
    const angle = part.from + ((i + 0.5) / count) * part.span;
    const [x, y, z] = part.at;
    return block(part.look, [w, part.h, SHELL_THICKNESS], [x + Math.sin(angle) * r, y, z + Math.cos(angle) * r], { turn: angle });
  });
}

/** Hoe breed, hoog en diep een stuk is als het schuin staat. */
function leaning(part: Part): { h: number; w: number; d: number } {
  const [w, d] = part.shape === 'block' ? [part.w, part.d] : [0, 0];
  const [x, z] = (part.tilt ?? [0, 0]).map(Math.abs) as [number, number];
  return {
    w: w * Math.cos(z) + part.h * Math.sin(z),
    d: d * Math.cos(x) + part.h * Math.sin(x),
    h: part.h * Math.cos(x) * Math.cos(z) + w * Math.sin(z) + d * Math.sin(x),
  };
}

/** Het kleinste blok waar alle stukken in passen. */
function wrap(parts: readonly Part[]): Part {
  const sides = parts.map((part) => {
    const [x, , z] = part.at;
    if (part.shape === 'block') return { x, z, w: part.w / 2, d: part.d / 2 };
    // Een ding met vier kanten staat met zijn platte kant naar voren.
    const flat = part.shape === 'round' && part.sides === 4 ? Math.SQRT1_2 : 1;
    const r = (part.shape === 'bush' ? part.r : Math.max(part.top, part.bottom)) * flat;
    return { x, z, w: r, d: r };
  });
  const minX = Math.min(...sides.map((s) => s.x - s.w));
  const maxX = Math.max(...sides.map((s) => s.x + s.w));
  const minZ = Math.min(...sides.map((s) => s.z - s.d));
  const maxZ = Math.max(...sides.map((s) => s.z + s.d));
  return block(parts[0]!.look, [maxX - minX, 1, maxZ - minZ], [(minX + maxX) / 2, 0, (minZ + maxZ) / 2]);
}

/** Maakt van een voorwerp de vormen waar je tegenaan botst. `ground` is de hoogte van het gras. */
export function collidersOf(thing: Thing, ground = 0): Collider[] {
  const { size = 1, turn = 0, raise = 0 } = thing;
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  const solid = thing.parts.filter((part) => !part.loose).flatMap(straighten);
  const floor = ground + raise;

  const collider = (part: Part, bottom: number, top: number): Collider => {
    const [x, , z] = part.at;
    const low = floor + bottom * size;
    const place = {
      x: thing.x + (x * cos + z * sin) * size,
      z: thing.z + (z * cos - x * sin) * size,
      height: floor + top * size,
      ...(low - ground > LOWEST_GAP ? { base: low } : {}),
      ...(part.cloth ? { cloth: part.cloth } : {}),
    };
    const { w, d } = leaning(part);
    if (part.shape === 'block') {
      const angle = turn + (part.turn ?? 0);
      return { kind: 'box', ...place, halfW: (w * size) / 2, halfD: (d * size) / 2, ...(angle ? { turn: angle } : {}) };
    }
    const r = part.shape === 'bush' ? part.r : Math.max(part.top, part.bottom);
    // Een schuine paal krijgt de helft van zijn helling erbij: in het midden iets te ruim, aan de punten iets te krap.
    return { kind: 'circle', ...place, r: (r + Math.hypot(w, d) / 4) * size };
  };

  if (thing.whole) return [collider(wrap(solid), 0, Math.max(...solid.map((part) => part.at[1] + part.h)))];
  return solid.map((part) => {
    const middle = part.at[1] + part.h / 2;
    const half = leaning(part).h / 2;
    return collider(part, middle - half, middle + half);
  });
}
