import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, saveSettings } from '../src/settings';

let saved: string | null = null;
beforeEach(() => {
  saved = null;
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_key: string, value: string) => (saved = value) });
});
afterEach(() => vi.unstubAllGlobals());

describe('schouder', () => {
  it('begint rechts en onthoudt links', () => {
    expect(loadSettings().settings.shoulder).toBe('right');
    saveSettings({ ...loadSettings().settings, shoulder: 'left' });
    expect(loadSettings().settings.shoulder).toBe('left');
  });
});

describe('gekozen dier', () => {
  it('begint als duif', () => expect(loadSettings().settings.animal).toBe('pigeon'));

  it('onthoudt je keuze', () => {
    saveSettings({ ...loadSettings().settings, animal: 'hedgehog' });
    expect(loadSettings().settings.animal).toBe('hedgehog');
  });

  it.each(['draak', 3, null])('wordt een duif bij een onbekend dier: %j', (animal) => {
    saved = JSON.stringify({ name: 'Sander', animal });
    expect(loadSettings().settings.animal).toBe('pigeon');
  });
});

describe('beeldkwaliteit', () => {
  it('kiest eerst zelf', () => expect(loadSettings().settings.quality).toBe('auto'));

  it.each(['laag', 'middel', 'hoog', 'auto'] as const)('onthoudt %s', (quality) => {
    saveSettings({ ...loadSettings().settings, quality });
    expect(loadSettings().settings.quality).toBe(quality);
  });

  it.each(['ultra', 2, null, 'constructor'])('kiest zelf bij een onbekende stand: %j', (quality) => {
    saved = JSON.stringify({ name: 'Sander', quality });
    expect(loadSettings().settings.quality).toBe('auto');
  });
});
