import { describe, expect, it } from 'vitest';
import { heardFrom, nextTake, silence } from '../src/audio/hearing';
import { VOICES } from '../src/audio/voices';
import { MOMENTS, record } from '../src/audio/voices/recording';
import { ANIMALS, isBird } from '../src/sim/animals';
import { seeded } from './seeded';

const body = { x: 2, y: 0.5, z: -1 };
const REACH = 9;
/** Je dier met de camera er recht boven, die in de richting `yaw` kijkt. */
const ear = (yaw = 0) => ({ body, camera: { ...body, yaw }, reach: REACH });
/** Een plek op `distance` meter van je dier. Hoek 0 is recht vooruit, een kwartslag is rechts. */
const at = (distance: number, angle: number, yaw = 0) => ({
  x: body.x + distance * Math.sin(angle - yaw),
  y: body.y,
  z: body.z - distance * Math.cos(angle - yaw),
});

describe.each(ANIMALS)('de stem van $name', ({ kind }) => {
  const voice = VOICES[kind];

  it('heeft een geluid voor alles wat elk dier doet', () => {
    for (const moment of ['calls', 'eat', 'startle', 'step'] as const) expect(voice[moment].length).toBeGreaterThan(0);
  });

  it('heeft een redelijke stilte tussen twee roepen', () => {
    const [shortest, longest] = voice.pause;
    expect(shortest).toBeGreaterThanOrEqual(3);
    expect(longest).toBeGreaterThan(shortest);
  });

  it('krijgt genoeg opnames, verdeeld zoals in de lijst', () => {
    const { sounds } = record(kind, voice, 8000, seeded(1));
    for (const moment of MOMENTS) {
      const count = voice[moment].length;
      if (count === 0) expect(sounds[moment]).toEqual([]);
      else {
        expect(sounds[moment].length).toBeGreaterThanOrEqual(4);
        expect(sounds[moment].length % count).toBe(0);
      }
    }
  });
});

it('elk dier heeft een eigen stem', () => {
  expect(new Set(Object.values(VOICES)).size).toBe(ANIMALS.length);
});

it('alleen vogels fladderen bij een gewone sprong', () => {
  for (const { kind } of ANIMALS) expect(VOICES[kind].jump.length > 0).toBe(isBird(kind));
});

describe('richting en afstand', () => {
  it('rechts klinkt rechts, links klinkt links en vooruit in het midden', () => {
    expect(heardFrom(ear(), at(3, Math.PI / 2)).pan).toBeGreaterThan(0.7);
    expect(heardFrom(ear(), at(3, -Math.PI / 2)).pan).toBeLessThan(-0.7);
    expect(heardFrom(ear(), at(3, 0)).pan).toBeCloseTo(0);
  });

  it('draait mee met de camera', () => {
    for (const yaw of [0.5, 2, -2.5]) {
      expect(heardFrom(ear(yaw), at(3, 0, yaw)).pan).toBeCloseTo(0);
      expect(heardFrom(ear(yaw), at(3, Math.PI / 2, yaw)).pan).toBeGreaterThan(0.7);
    }
  });

  it('wordt steeds zachter en is buiten bereik stil', () => {
    const gains = [0.5, 2, 4, 6, 8, REACH, 20].map((distance) => heardFrom(ear(), at(distance, 1)).gain);
    expect(gains[0]).toBe(1);
    for (let i = 1; i < 6; i++) expect(gains[i]).toBeLessThan(gains[i - 1]!);
    expect(gains[5]).toBeCloseTo(0);
    expect(gains[6]).toBe(0);
  });

  it('springt vlakbij niet van oor naar oor', () => {
    expect(Math.abs(heardFrom(ear(), at(0.05, Math.PI / 2)).pan)).toBeLessThan(0.1);
    expect(heardFrom(ear(), body)).toEqual({ gain: 1, pan: 0 });
  });
});

describe('afwisseling', () => {
  it('een stilte blijft tussen de kortste en de langste', () => {
    const random = seeded(3);
    const pauses = Array.from({ length: 500 }, () => silence([4, 12], random));
    expect(Math.min(...pauses)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...pauses)).toBeLessThanOrEqual(12);
    expect(Math.max(...pauses) - Math.min(...pauses)).toBeGreaterThan(7);
  });

  it('kiest nooit twee keer achter elkaar dezelfde opname en gebruikt ze allemaal', () => {
    const random = seeded(4);
    const seen = new Set<number>();
    let last: number | undefined;
    for (let i = 0; i < 200; i++) {
      const take = nextTake(4, last, random);
      expect(take).not.toBe(last);
      seen.add(take);
      last = take;
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    expect(nextTake(1, 0, random)).toBe(0);
  });
});
