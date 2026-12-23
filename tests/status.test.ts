import { describe, expect, it } from 'vitest';
import { FrameRate } from '../src/ui/frameRate';
import { readVersion } from '../src/version';

/** Tekent zoveel seconden beelden en geeft alle getallen die eruit komen. */
function draw(rate: FrameRate, fps: number, seconds: number, from = 0): number[] {
  return Array.from({ length: Math.round(fps * seconds) + 1 }, (_, i) => rate.frame(from + (i * 1000) / fps)).filter((value) => value !== null);
}

describe('fps', () => {
  it.each([24, 60, 90, 144])('telt %i beelden per seconde', (fps) => {
    const values = draw(new FrameRate(), fps, 5);
    expect(new Set(values)).toEqual(new Set([fps]));
  });

  it('geeft hooguit een paar keer per seconde een nieuw getal', () => {
    const values = draw(new FrameRate(), 144, 10);
    expect(values.length).toBeGreaterThanOrEqual(10);
    expect(values.length).toBeLessThanOrEqual(20);
  });

  it('laat het getal niet springen door één traag beeld', () => {
    const rate = new FrameRate();
    let now = 0;
    const values: number[] = [];
    for (let i = 0; i < 200; i++) {
      now += i === 100 ? 50 : 1000 / 60;
      const value = rate.frame(now);
      if (value !== null) values.push(value);
    }
    expect(Math.min(...values)).toBeGreaterThan(54);
  });

  it('telt de tijd in een verborgen tabblad niet mee', () => {
    const rate = new FrameRate();
    draw(rate, 60, 0.5);
    rate.reset();
    expect(new Set(draw(rate, 60, 3, 60_000))).toEqual(new Set([60]));
  });
});

describe('versie', () => {
  const answers: Record<string, string> = {
    'rev-parse --short HEAD': 'abc1234\n',
    'rev-parse --is-shallow-repository': 'false\n',
    'rev-list --count HEAD': '118\n',
  };
  const git = (changes: Record<string, string> = {}) => (...args: string[]) => ({ ...answers, ...changes })[args.join(' ')]!;

  it('is het aantal commits', () => {
    expect(readVersion(git(), false)).toEqual({ text: 'versie 118', commit: 'abc1234' });
  });

  it('laat zien dat het je eigen kopie is', () => {
    expect(readVersion(git(), true).text).toBe('versie 118 (lokaal)');
  });

  it('noemt geen verkeerd nummer als niet de hele geschiedenis er is', () => {
    expect(readVersion(git({ 'rev-parse --is-shallow-repository': 'true\n', 'rev-list --count HEAD': '1\n' }), false).text).toBe('versie abc1234');
  });

  it('werkt ook zonder git', () => {
    const broken = () => {
      throw new Error('git niet gevonden');
    };
    expect(readVersion(broken, true)).toEqual({ text: 'versie onbekend (lokaal)', commit: '' });
  });
});
