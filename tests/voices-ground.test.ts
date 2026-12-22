import { describe, expect, it } from 'vitest';
import { frog, hedgehog, rabbit } from '../src/audio/voices/ground';
import type { Random, Render, Voice } from '../src/audio/voices/voice';

const RATES = [44100, 48000];
const SEEDS = Array.from({ length: 12 }, (_, i) => i * 977 + 1);
const VOICES: Record<string, Voice> = {
  'bruin konijn': rabbit('brown'),
  'wit konijn': rabbit('white'),
  'zwart-wit konijn': rabbit('dutch'),
  hangoorkonijn: rabbit('lop'),
  egel: hedgehog,
  kikker: frog,
};
const KINDS = { calls: 2, eat: 0.35, startle: 0.8, step: 0.12 } as const;
const SOUNDS = Object.entries(VOICES).flatMap(([animal, voice]) =>
  (Object.keys(KINDS) as (keyof typeof KINDS)[]).flatMap((kind) =>
    voice[kind].map((render, i) => ({ name: `${animal} ${kind} ${i + 1}`, render, longest: KINDS[kind] })),
  ),
);

/** Een vaste willekeurige reeks. */
function seeded(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const highest = (samples: Float32Array): number => samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
const loudness = (samples: Float32Array): number => Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
const average = (render: Render, measure: (samples: Float32Array) => number): number =>
  SEEDS.reduce((sum, seed) => sum + measure(render(48000, seeded(seed))), 0) / SEEDS.length;

describe.each(SOUNDS)('$name', ({ render, longest }) => {
  it.each(RATES)('is een net geluid op %i Hz', (rate) => {
    for (const seed of SEEDS) {
      const samples = render(rate, seeded(seed));
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(samples.length / rate).toBeGreaterThan(0.05);
      expect(samples.length / rate).toBeLessThanOrEqual(longest);
      const peak = highest(samples);
      expect(peak).toBeGreaterThanOrEqual(0.1);
      expect(peak).toBeLessThanOrEqual(0.9);
      // Geen tik: de eerste en laatste halve milliseconde zijn bijna stil.
      const edge = Math.round(rate * 0.0005);
      expect(highest(samples.subarray(0, edge))).toBeLessThan(peak * 0.03);
      expect(highest(samples.subarray(-edge))).toBeLessThan(peak * 0.03);
      expect(Math.abs(samples[0]!)).toBeLessThan(0.001);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001);
      expect(Math.abs(samples.reduce((sum, sample) => sum + sample, 0) / samples.length)).toBeLessThan(peak * 0.005);
    }
  });

  it('klinkt elke keer anders, maar met dezelfde reeks hetzelfde', () => {
    const first = render(48000, seeded(1));
    expect(render(48000, seeded(1))).toEqual(first);
    expect(render(48000, seeded(2))).not.toEqual(first);
  });

  it('is snel berekend', () => {
    // De snelste van een paar keer, zodat een drukke computer de test niet laat mislukken.
    const times = SEEDS.map((seed) => {
      const start = performance.now();
      render(48000, seeded(seed));
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(30);
  });
});

describe('verhoudingen', () => {
  it('laat een konijn veel zachter snuffelen dan een kikker kwaakt', () => {
    expect(average(rabbit('brown').calls[0]!, loudness)).toBeLessThan(average(frog.calls[0]!, loudness) / 3);
  });

  it.each(Object.entries(VOICES))('houdt de passen van %s zachter dan de rest', (_, voice) => {
    const step = average(voice.step[0]!, highest);
    for (const render of [...voice.eat, ...voice.startle]) expect(step).toBeLessThan(average(render, highest));
  });

  it('laat de hangoor het laagst knorren', () => {
    // Hoe vaak het geluid door nul gaat, is een maat voor de hoogte.
    const height = (samples: Float32Array) => samples.reduce((sum, sample, i) => sum + (i > 0 && sample > 0 !== samples[i - 1]! > 0 ? 1 : 0), 0) / samples.length;
    const lop = average(rabbit('lop').calls[1]!, height);
    for (const kind of ['brown', 'white', 'dutch'] as const) expect(lop).toBeLessThan(average(rabbit(kind).calls[1]!, height));
  });

  it('laat konijnen het langst stil zijn', () => {
    for (const { pause } of [hedgehog, frog]) expect(rabbit('white').pause[0]).toBeGreaterThan(pause[0]);
  });
});
