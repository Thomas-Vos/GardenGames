import type { Store } from '../storage';
import { createCode, parseCode } from './code';
import type { CodeSource } from './network';

const CODE_KEY = 'garden-games-code';
const SPARE_KEY = 'garden-games-spare-code';
const TAB_KEY = 'garden-games-tab';

/**
 * Houdt een naam vast zolang dit tabblad open is, zodat een ander tabblad hem niet ook gebruikt.
 * Geeft null terug als een ander tabblad hem al heeft, en anders een functie om los te laten.
 */
export type Hold = (name: string) => Promise<(() => void) | null>;

/** Bij verversen laat de vorige pagina soms net iets later los. */
const HOLD_PATIENCE_MS = 800;

export const canHold = (): boolean => navigator.locks !== undefined;

export const browserHold: Hold = (name) => {
  // Bestaat dit niet, bijvoorbeeld zonder https, dan merkt de PeerJS-server wel dat een code bezet is.
  if (!canHold()) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), HOLD_PATIENCE_MS);
    navigator.locks
      .request(`garden-games ${name}`, { signal: giveUp.signal }, () => new Promise<void>((release) => {
        clearTimeout(timer);
        resolve(release);
      }))
      .catch(() => resolve(null));
  });
};

interface Saved {
  code: string;
  /** Alleen wie dit geheim kent, mag de code op de PeerJS-server overnemen. */
  token: string;
}

/**
 * De kamercode van deze browser. Die blijft altijd hetzelfde, tot je zelf een nieuwe kiest.
 * Een tweede tabblad krijgt een tijdelijke code, anders zouden ze om dezelfde vechten.
 */
export class OwnCode implements CodeSource {
  code = '';
  /**
   * Laat de PeerJS-server weten dat jij het weer bent. Na een refresh hoef je dan niet te wachten tot
   * die merkt dat je oude verbinding weg is.
   */
  token = '';
  /** Deze code geldt alleen voor nu en is dus niets om te bewaren. */
  temporary = false;
  private release: (() => void) | null = null;

  /** `canHold` is onwaar als tabbladen niet van elkaar kunnen weten wie een code heeft. */
  constructor(private readonly browser: Store, private readonly tab: Store, private readonly hold: Hold, private readonly canHold = true) {}

  async claim(): Promise<void> {
    let own = parseSaved(this.browser.read(CODE_KEY));
    if (!own) this.browser.write(CODE_KEY, (own = create()));
    const release = await this.hold(own.code);
    if (release) this.set(own, false, release);
    else await this.useSpare();
  }

  /** Of dit de vaste code van deze browser is, ook als een ander tabblad hem nu gebruikt. */
  isMine(code: string): boolean {
    return parseSaved(this.browser.read(CODE_KEY))?.code === code;
  }

  /** Ook voor als de vaste code te lang bezet blijft. Die blijft wel bewaard voor de volgende keer. */
  async useSpare(): Promise<void> {
    const saved = parseSaved(this.tab.read(SPARE_KEY));
    let spare = saved && saved.code !== this.code ? saved : create();
    let release = await this.hold(spare.code);
    // Een gekopieerd tabblad neemt ook de tijdelijke code mee.
    while (!release) release = await this.hold((spare = create()).code);
    this.tab.write(SPARE_KEY, spare);
    this.set(spare, true, release);
  }

  /** Een nieuwe code. De oude is daarna van niemand meer. */
  async renew(): Promise<void> {
    const fresh = create();
    if (this.temporary) this.tab.write(SPARE_KEY, fresh);
    else this.browser.write(CODE_KEY, fresh);
    this.set(fresh, this.temporary, await this.hold(fresh.code));
  }

  private set({ code, token }: Saved, temporary: boolean, release: (() => void) | null): void {
    this.release?.();
    this.release = release;
    this.code = code;
    this.token = this.canHold ? token : randomText();
    this.temporary = temporary;
  }
}

const isRandomText = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{24}$/.test(value);
const create = (): Saved => ({ code: createCode(), token: randomText() });

function parseSaved(data: unknown): Saved | null {
  if (typeof data !== 'object' || data === null) return null;
  const { code, token } = data as Record<string, unknown>;
  const valid = typeof code === 'string' ? parseCode(code) : null;
  return valid && isRandomText(token) ? { code: valid, token } : null;
}

export const randomText = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** De code van een open tuin: elke keer een andere. Zo komen onbekenden je vaste code niet te weten. */
export class OpenCode implements CodeSource {
  code = '';
  token = '';

  async claim(): Promise<void> {
    ({ code: this.code, token: this.token } = create());
  }

  useSpare(): Promise<void> {
    return this.claim();
  }

  renew(): Promise<void> {
    return this.claim();
  }
}

/**
 * Een willekeurig kenmerk van dit tabblad. Komt iemand terug na een haperende verbinding, dan weet
 * de host hiermee dat het dezelfde speler is en niet een tweede. Het zegt niets over wie je bent.
 */
export async function claimTabKey(tab: Store, hold: Hold): Promise<string> {
  const saved = tab.read(TAB_KEY);
  if (isRandomText(saved) && (await hold(saved))) return saved;
  const key = randomText();
  tab.write(TAB_KEY, key);
  await hold(key);
  return key;
}
