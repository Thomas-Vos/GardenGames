import type { Random } from './voices/voice';

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Vanaf waar je luistert. */
export interface Ear {
  /** Het dier waar je mee loopt: hoe verder daarvandaan, hoe zachter. */
  body: Point;
  /** De camera bepaalt wat links en rechts is. */
  camera: Point & { yaw: number };
  /** Vanaf zoveel meter hoor je niets meer. */
  reach: number;
}

/** Hoe een geluid bij je aankomt: sterkte van 0 tot 1 en richting van -1 (links) tot 1 (rechts). */
export interface Heard {
  gain: number;
  pan: number;
}

export const CENTER: Heard = { gain: 1, pan: 0 };

/** Tot deze afstand klinkt alles even hard. */
const CLOSE = 0.6;
/** Ook recht van opzij hoor je iets in je andere oor. */
const WIDEST = 0.85;

export function heardFrom({ body, camera, reach }: Ear, source: Point): Heard {
  const distance = Math.hypot(source.x - body.x, source.y - body.y, source.z - body.z);
  const near = Math.min(1, Math.max(0, (reach - distance) / (reach - CLOSE)));
  const x = source.x - camera.x;
  const z = source.z - camera.z;
  const right = Math.cos(camera.yaw) * x - Math.sin(camera.yaw) * z;
  // Heel dichtbij blijft het geluid in het midden, anders springt het van oor naar oor.
  return { gain: near * near, pan: (WIDEST * right) / Math.max(1, Math.hypot(x, z)) };
}

/** Hoeveel seconden een dier stil blijft tot het weer iets laat horen. */
export const silence = ([shortest, longest]: readonly [number, number], random: Random): number =>
  shortest + (longest - shortest) * random();

/** Kiest een opname, maar nooit twee keer achter elkaar dezelfde als er meer zijn. */
export function nextTake(count: number, last: number | undefined, random: Random): number {
  if (last === undefined || count < 2) return Math.floor(random() * count);
  return (last + 1 + Math.floor(random() * (count - 1))) % count;
}
