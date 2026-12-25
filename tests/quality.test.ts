import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QualityTrial } from '../src/qualityTrial';
import { MODES } from '../src/sim/modes';
import type { Store } from '../src/storage';
import { reloadCost } from '../src/ui/qualityField';
import type { UiState } from '../src/ui/ui';

/** Een apparaat met een scherm. De keuze staat vast zolang de pagina open is, dus elke keer wordt alles opnieuw geladen. */
async function visit({ touch = false, card = 'Apple M1 Max', saved = {}, search = '' }) {
  vi.resetModules();
  const gl = {
    getExtension: (name: string) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : { loseContext: () => {} }),
    getParameter: () => card,
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => gl }) });
  vi.stubGlobal('matchMedia', () => ({ matches: touch }));
  vi.stubGlobal('location', { search });
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved) });
  return import('../src/render/quality');
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('hoe rijk het beeld is', () => {
  it.each([
    ['een telefoon', { touch: true }, 'laag'],
    ['een eenvoudige videokaart', { card: 'Intel(R) UHD Graphics 620' }, 'middel'],
    ['een snelle computer', {}, 'hoog'],
  ])('kiest zelf wat past bij %s', async (_name, device, tier) => {
    expect((await visit(device)).quality().tier).toBe(tier);
  });

  it('volgt je eigen keuze, ook als het spel iets anders zou kiezen', async () => {
    expect((await visit({ saved: { quality: 'laag' } })).quality().tier).toBe('laag');
    expect((await visit({ touch: true, saved: { quality: 'hoog' } })).quality().tier).toBe('hoog');
  });

  it('laat het adres voorgaan, maar alleen met een stand die bestaat', async () => {
    expect((await visit({ saved: { quality: 'hoog' }, search: '?beeld=laag' })).quality().tier).toBe('laag');
    expect((await visit({ saved: { quality: 'middel' }, search: '?beeld=toString' })).quality().tier).toBe('middel');
  });

  it('noemt alleen een zwaardere keuze dan die van het spel zelf gewaagd', async () => {
    const phone = await visit({ touch: true });
    expect((['auto', 'laag', 'middel', 'hoog'] as const).map(phone.isDaring)).toEqual([false, false, true, true]);
    const computer = await visit({});
    expect((['auto', 'laag', 'middel', 'hoog'] as const).map(computer.isDaring)).toEqual([false, false, false, false]);
  });
});

describe('een beeld dat te zwaar is', () => {
  let kept: Map<string, unknown>;
  let store: Store;
  beforeEach(() => {
    kept = new Map();
    store = { read: (key) => kept.get(key), write: (key, value) => void (value === undefined ? kept.delete(key) : kept.set(key, value)) };
  });

  it('merkt de keer daarna dat het spel vastliep, en maar één keer', () => {
    new QualityTrial(store).start();
    const next = new QualityTrial(store);
    expect(next.takeFailure()).toBe(true);
    expect(next.takeFailure()).toBe(false);
  });

  it('ziet zelf weggaan of lang genoeg spelen niet als vastlopen', () => {
    const trial = new QualityTrial(store);
    trial.start();
    trial.pass();
    expect(new QualityTrial(store).takeFailure()).toBe(false);
  });

  it('onthoudt dat de videokaart het opgaf, ook als je daarna zelf ververst', () => {
    const trial = new QualityTrial(store);
    trial.start();
    trial.fail();
    trial.pass();
    expect(new QualityTrial(store).takeFailure()).toBe(true);
  });

  it('doet niets als er geen gewaagde keuze was', () => {
    const trial = new QualityTrial(store);
    trial.fail();
    trial.pass();
    expect(kept.size).toBe(0);
  });
});

describe('wat opnieuw laden kost', () => {
  const cost = (change: { players?: number; round?: boolean } & Pick<Partial<UiState>, 'isHost' | 'open' | 'trip'> = {}) => {
    const { players = 1, round = false, ...rest } = change;
    const names = ['Sander', 'Thomas', 'Eva'].slice(0, players).map((name, id) => ({ id, name }));
    return reloadCost({
      isHost: true, open: 'closed', trip: null, round: round ? { mode: MODES[0]!.mode } : null, lobby: { hostId: 0, players: names }, ...rest,
    } as unknown as UiState, 'Sander');
  };

  it('zegt niets als je alleen in je tuin bent of onderweg bent', () => {
    expect(cost()).toBe('');
    expect(cost({ isHost: false, trip: { host: 'Eva' } as UiState['trip'] })).toBe('');
  });

  it('waarschuwt de host', () => {
    expect(cost({ round: true })).toBe('Je ronde stopt dan.');
    expect(cost({ players: 3 })).toBe('Iedereen in je tuin is dan even weg.');
    expect(cost({ players: 3, round: true, open: 'open' })).toBe('De ronde stopt dan voor iedereen. Je tuin is daarna weer dicht voor onbekenden.');
  });

  it('vertelt een gast dat hij vanzelf terugkomt', () => {
    expect(cost({ isHost: false, players: 2 })).toBe('Je vliegt daarna vanzelf terug naar de tuin van Sander.');
    expect(cost({ isHost: false, players: 2, round: true })).toContain('kijk je dan alleen nog mee');
  });
});
