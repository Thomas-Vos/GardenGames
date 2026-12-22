import { describe, expect, it } from 'vitest';
import { hen, pigeon, rooster } from '../src/audio/voices/birds';
import type { Random, Render, Voice } from '../src/audio/voices/voice';

/** Vaste willekeurige reeks, zodat elke test hetzelfde geluid hoort. */
function seeded(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RATES = [44100, 48000];
const SEEDS = [1, 2, 3, 4, 5];
const KINDS = ['calls', 'eat', 'startle', 'step'] as const;
const VOICES: Record<string, Voice> = {
  duif: pigeon,
  'bruine kip': hen('brown'),
  'witte kip': hen('white'),
  'zwarte kip': hen('black'),
  haan: rooster,
};

/** De kraai is de enige roep van de haan die maar één keer in de lijst staat. */
const crow = rooster.calls.find((call) => rooster.calls.filter((other) => other === call).length === 1)!;

const sounds = Object.entries(VOICES).flatMap(([animal, voice]) =>
  KINDS.flatMap((kind) => [...new Set(voice[kind])].map((render, i) => ({ name: `${animal}, ${kind} ${i + 1}`, kind, render }))),
);

const peakOf = (samples: Float32Array): number => samples.reduce((top, value) => Math.max(top, Math.abs(value)), 0);
const powerOf = (samples: Float32Array): number => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

/** Toonhoogte van het hardste stuk: de kortste verschuiving waarbij het geluid op zichzelf lijkt. */
function pitchOf(samples: Float32Array, rate: number): number {
  const size = Math.round(rate * 0.025);
  let start = 0;
  let loudest = 0;
  for (let i = 0; i + 2 * size < samples.length; i += size / 4) {
    const power = powerOf(samples.subarray(i, i + size));
    if (power > loudest) [loudest, start] = [power, i];
  }
  const match = (shift: number) => {
    let both = 0;
    let first = 0;
    let second = 0;
    for (let i = start; i < start + size; i++) {
      both += samples[i]! * samples[i + shift]!;
      first += samples[i]! ** 2;
      second += samples[i + shift]! ** 2;
    }
    return both / Math.sqrt(first * second);
  };
  const shifts = Array.from({ length: Math.floor(rate / 160) }, (_, shift) => (shift < rate / 1300 ? -1 : match(shift)));
  const best = Math.max(...shifts);
  return rate / shifts.findIndex((value, i) => value > best * 0.9 && value >= shifts[i + 1]!);
}

describe.each(sounds)('$name', ({ kind, render }) => {
  it.each(RATES)('is een net geluid op %i Hz', (rate) => {
    for (const seed of SEEDS) {
      const samples = render(rate, seeded(seed));
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(peakOf(samples)).toBeGreaterThanOrEqual(0.2);
      expect(peakOf(samples)).toBeLessThanOrEqual(0.9);
      // Geen tik aan de randen en geen gelijkspanning.
      const edge = Math.round(rate * 0.0002);
      expect(peakOf(samples.subarray(0, edge))).toBeLessThan(0.02);
      expect(peakOf(samples.subarray(-edge))).toBeLessThan(0.02);
      expect(Math.abs(samples.reduce((sum, value) => sum + value, 0) / samples.length)).toBeLessThan(0.001);
      const seconds = samples.length / rate;
      expect(seconds).toBeLessThanOrEqual({ calls: 4, eat: 0.35, startle: 1.2, step: 0.12 }[kind]);
    }
  });

  it('is herhaalbaar, maar klinkt elke keer anders', () => {
    const first = render(48000, seeded(1));
    expect(render(48000, seeded(1))).toEqual(first);
    expect(render(48000, seeded(2))).not.toEqual(first);
  });

  it('is snel berekend', () => {
    // De snelste van een paar keer telt, want de computer kan net met iets anders bezig zijn.
    const times = SEEDS.map((seed) => {
      const start = performance.now();
      render(48000, seeded(seed));
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(render === crow ? 60 : 30);
  });
});

describe('verhoudingen', () => {
  it('een pas is veel zachter dan een kraai', () => {
    const loud = powerOf(crow(48000, seeded(1)));
    for (const voice of Object.values(VOICES))
      for (const step of voice.step) expect(powerOf(step(48000, seeded(1)))).toBeLessThan(loud / 3);
  });

  it('de kraai duurt ongeveer twee seconden en is zeldzaam', () => {
    for (const seed of SEEDS) {
      const seconds = crow(48000, seeded(seed)).length / 48000;
      expect(seconds).toBeGreaterThan(1.8);
      expect(seconds).toBeLessThan(2.3);
    }
    expect(rooster.calls.length).toBeGreaterThanOrEqual(6);
  });

  it('elke kip en de haan tokken op een eigen hoogte', () => {
    const middle = (call: Render) => {
      const pitches = Array.from({ length: 15 }, (_, seed) => pitchOf(call(48000, seeded(seed)), 48000)).sort((a, b) => a - b);
      return pitches[7]!;
    };
    const [white, brown, black, cock] = [hen('white'), hen('brown'), hen('black'), rooster].map((voice) => middle(voice.calls[0]!));
    expect(white).toBeGreaterThan(brown! * 1.12);
    expect(brown).toBeGreaterThan(black! * 1.12);
    expect(black).toBeGreaterThan(cock! * 1.12);
  });
});
