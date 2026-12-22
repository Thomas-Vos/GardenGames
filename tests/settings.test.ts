import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, saveSettings } from '../src/settings';

let saved: string | null = null;
beforeEach(() => {
  saved = null;
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_key: string, value: string) => (saved = value) });
});
afterEach(() => vi.unstubAllGlobals());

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
