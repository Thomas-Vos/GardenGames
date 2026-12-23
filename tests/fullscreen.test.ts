import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FullScreen } from '../src/ui/fullScreen';

/** Een nagebootste browser. Standaard een Android-telefoon waarop net getikt is. */
function device(change: Partial<typeof base> = {}) {
  Object.assign(state, base, change);
}
const base = {
  can: true, agent: 'Android', coarse: true, standalone: undefined as boolean | undefined,
  mode: 'browser', tapped: true, allowed: true, hidden: false,
};
const state = { ...base };
let saved: string | null = null;
let filled = false;
let changed: () => void = () => {};
const request = vi.fn();
const lock = vi.fn();

function leave(): void {
  filled = false;
  changed();
}

beforeEach(() => {
  saved = null;
  filled = false;
  device();
  request.mockReset().mockImplementation(async () => {
    if (!state.allowed) throw new TypeError('mag niet');
    filled = true;
    changed();
  });
  lock.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('localStorage', { getItem: () => saved, setItem: (_key: string, value: string) => (saved = value) });
  vi.stubGlobal('document', {
    get fullscreenEnabled() { return state.can || undefined; },
    get fullscreenElement() { return filled ? {} : null; },
    get hidden() { return state.hidden; },
    documentElement: { requestFullscreen: request },
    exitFullscreen: async () => leave(),
    addEventListener: (_type: string, listener: () => void) => (changed = listener),
  });
  vi.stubGlobal('navigator', {
    get userAgent() { return state.agent; },
    get standalone() { return state.standalone; },
    get userActivation() { return { isActive: state.tapped }; },
  });
  vi.stubGlobal('screen', { orientation: { lock } });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)' ? state.coarse : query === `(display-mode: ${filled ? 'fullscreen' : state.mode})`,
  }));
});
afterEach(() => vi.unstubAllGlobals());

/** Wacht tot de browser antwoord heeft gegeven. */
const settle = () => new Promise((done) => setTimeout(done));

describe('volledig scherm', () => {
  it('begint vanzelf bij de eerste tik op een telefoon', async () => {
    const screen = new FullScreen();
    screen.fill();
    await settle();
    expect(screen.isOn).toBe(true);
  });

  it('laat het beeld meedraaien en zet het niet vast', async () => {
    new FullScreen().fill();
    await settle();
    expect(lock).toHaveBeenCalledExactlyOnceWith('any');
  });

  it.each([
    ['op een laptop met een touchscherm', { agent: 'Windows', coarse: false }],
    ['zonder tik, want dan weigert de browser', { tapped: false }],
    ['als de browser het niet kan', { can: false }],
    ['als het spel al vanaf het beginscherm draait', { mode: 'fullscreen' }],
    ['op een iPad, want die stopt ermee zodra je omlaag veegt', { agent: 'Macintosh', standalone: false }],
  ])('begint niet %s', async (_when, change) => {
    device(change);
    new FullScreen().fill();
    await settle();
    expect(request).not.toHaveBeenCalled();
  });

  it('probeert het bij een volgende tik opnieuw als er eerst geen tik was', async () => {
    const screen = new FullScreen();
    device({ tapped: false });
    screen.fill();
    device();
    screen.fill();
    await settle();
    expect(screen.isOn).toBe(true);
  });

  it('dringt zich niet op als je het zelf verlaat', async () => {
    const screen = new FullScreen();
    screen.fill();
    await settle();
    leave();
    screen.fill();
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('komt wel terug als een andere app het onderbrak', async () => {
    const screen = new FullScreen();
    screen.fill();
    await settle();
    device({ hidden: true });
    leave();
    device();
    screen.fill();
    await settle();
    expect(screen.isOn).toBe(true);
  });

  it('geeft geen fout en blijft niet proberen als het niet mag', async () => {
    device({ allowed: false });
    const screen = new FullScreen();
    screen.fill();
    await settle();
    screen.fill();
    await settle();
    expect(screen.isOn).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('werkt ook als draaien niet te regelen is', async () => {
    lock.mockRejectedValue(new Error('kan niet'));
    const screen = new FullScreen();
    screen.fill();
    await settle();
    expect(screen.isOn).toBe(true);
  });

  it('vraagt het maar één keer als je het in het menu aanzet en het menu dichtgaat', async () => {
    const screen = new FullScreen();
    void screen.toggle();
    screen.fill();
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('onthoudt dat je het in het menu uitzet, tot je het weer aanzet', async () => {
    const screen = new FullScreen();
    screen.fill();
    await settle();
    await screen.toggle();
    expect(screen.isOn).toBe(false);

    const later = new FullScreen();
    later.fill();
    await settle();
    expect(later.isOn).toBe(false);
    await later.toggle();
    leave();

    const again = new FullScreen();
    again.fill();
    await settle();
    expect(again.isOn).toBe(true);
  });
});

describe('uitleg over het beginscherm', () => {
  const iPhone = { can: false, agent: 'iPhone', standalone: false };

  it('komt op een iPhone één keer vanzelf en blijft in het menu', () => {
    device(iPhone);
    const screen = new FullScreen();
    expect(screen.shouldExplain).toBe(true);
    screen.explained();
    expect(screen.shouldExplain).toBe(false);
    expect(new FullScreen().shouldExplain).toBe(false);
    expect(new FullScreen().needsHomeScreen).toBe(true);
  });

  it('komt ook op een iPad', () => {
    device({ agent: 'Macintosh', standalone: false });
    expect(new FullScreen().shouldExplain).toBe(true);
    expect(new FullScreen().isPossible).toBe(false);
  });

  it.each([
    ['vanaf het beginscherm', { ...iPhone, standalone: true, mode: 'standalone' }],
    ['op Android', {}],
    ['op een computer', { agent: 'Windows', coarse: false }],
    ['in een browser op Android die geen volledig scherm kan', { can: false }],
  ])('komt niet %s', (_when, change) => {
    device(change);
    expect(new FullScreen().needsHomeScreen).toBe(false);
  });

  it.each(['kapot', 'null', '3', '{"explained":"ja"}'])('kan tegen vreemde opslag: %s', (text) => {
    saved = text;
    device(iPhone);
    expect(new FullScreen().shouldExplain).toBe(true);
  });
});
