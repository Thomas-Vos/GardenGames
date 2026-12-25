import { afterEach, describe, expect, it, vi } from 'vitest';
import { addressNearby, androidVersion, askPermission, findQuestion } from '../src/net/localNetwork';

const chrome = (platform: string, platformVersion: string) => ({
  userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0',
  userAgentData: { platform, getHighEntropyValues: async () => ({ platformVersion }) },
});

/** Een nagemaakte browser die deze adressen van zichzelf laat zien. */
function addresses(...found: string[]) {
  const close = vi.fn();
  vi.stubGlobal('RTCPeerConnection', class {
    onicecandidate: (event: { candidate: { candidate: string } | null }) => void = () => {};
    close = close;
    createDataChannel() {}
    async setLocalDescription() {
      for (const address of found) this.onicecandidate({ candidate: { candidate: `candidate:1 1 udp 2 ${address} 5000 typ host` } });
      this.onicecandidate({ candidate: null });
    }
  });
  return close;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('toestemming voor je eigen wifi', () => {
  it('kiest één adres op dezelfde wifi, en nooit dat van jezelf', () => {
    expect(addressNearby('192.168.86.23')).toBe('192.168.86.1');
    expect(addressNearby('192.168.86.1')).toBe('192.168.86.2');
    expect(addressNearby('10.0.2.15')).toBe('10.0.2.1');
    expect(addressNearby('172.20.10.4')).toBe('172.20.10.1');
  });

  it.each(['143.178.1.2', '172.32.0.4', '100.64.0.9', 'fd27::1', 'a1b2.local', '0.0.0.0', ''])('vraagt niets bij %s', (address) => {
    expect(addressNearby(address)).toBeNull();
  });

  it('leest de echte Android-versie, want in de naam van Chrome staat altijd 10', async () => {
    vi.stubGlobal('navigator', chrome('Android', '17.0.0'));
    expect(await androidVersion()).toBe(17);
    vi.stubGlobal('navigator', chrome('macOS', '27.2.0'));
    expect(await androidVersion()).toBeNull();
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Android 17; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0' });
    expect(await androidVersion()).toBe(17);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) Safari/604.1' });
    expect(await androidVersion()).toBeNull();
  });

  it('komt alleen met de vraag op Android 17 of nieuwer, op wifi', async () => {
    const close = addresses('fd27::5', '192.168.1.40');
    vi.stubGlobal('navigator', chrome('Android', '17.0.0'));
    expect(await findQuestion()).toBe('192.168.1.1');
    expect(close).toHaveBeenCalledTimes(1);
    vi.stubGlobal('navigator', chrome('Android', '16.0.0'));
    expect(await findQuestion()).toBeNull();
    vi.stubGlobal('navigator', chrome('Windows', '19.0.0'));
    expect(await findQuestion()).toBeNull();
    // Een verborgen adres, of mobiel internet.
    addresses('1b2c.local', '100.70.1.2');
    vi.stubGlobal('navigator', chrome('Android', '18.0.0'));
    expect(await findQuestion()).toBeNull();
  });

  it('doet één verzoek en wacht op het antwoord', async () => {
    let answer = () => {};
    const request = vi.fn((_url: string, _options: RequestInit) => new Promise((_, reject) => (answer = () => reject(new TypeError()))));
    vi.stubGlobal('fetch', request);
    const done = vi.fn();
    const asking = askPermission('192.168.1.1').then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    answer();
    await asking;
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![0]).toMatch(/^https:\/\/192\.168\.1\.1:\d+\/$/);
    expect(request.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('blijft niet eeuwig wachten', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const done = vi.fn();
    void askPermission('192.168.1.1').then(done);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(done).toHaveBeenCalled();
  });
});
