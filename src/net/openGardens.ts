import { parseCode } from './code';
import { isOwnVersion, parseStatus, type GardenStatus } from './gardenStatus';
import { JoinError } from './guestRoom';
import type { Channel } from './room';

/**
 * De lijst met open tuinen. Er is geen eigen server: één van de spelers met een open tuin houdt hem
 * bij, op een vast adres. Valt die weg, dan neemt een ander het over. Iedereen kan dat adres pakken en
 * iedereen kan er iets in zetten, dus geloof niets zonder het te controleren.
 */

/** Verhoog het nummer als de berichten hieronder veranderen. Dan krijgt de nieuwe versie een eigen lijst. */
export const LIST_ADDRESS = 'lijst-1';
export const MAX_GARDENS = 50;

/** Zo vaak meldt een open tuin zich, in seconden. */
export const BEAT = 10;
/** Een tuin die zo lang niets meldt, valt van de lijst. */
export const STALE = 30;
/** Zegt de lijst-houder zo lang niets terug, dan zoeken we een ander. */
export const DEAF = 25;

/** Een open tuin, met een code die alleen werkt zolang hij open staat. */
export type OpenGarden = Omit<GardenStatus, 'away'> & { code: string };

export type ListMessage =
  /** Wat staat er op de lijst? */
  | { type: 'list' }
  /** Mijn tuin staat open. Steeds opnieuw, zolang dat zo is. */
  | { type: 'open'; garden: OpenGarden };

export function parseGarden(data: unknown): OpenGarden | null {
  if (typeof data !== 'object' || data === null) return null;
  const { code } = data as Record<string, unknown>;
  const valid = typeof code === 'string' && code.length <= 20 ? parseCode(code) : null;
  const status = parseStatus({ ...data, type: 'status', away: false });
  if (!valid || !status || status.players < 1) return null;
  const { away: _away, ...garden } = status;
  return { ...garden, code: valid };
}

export function parseListMessage(data: unknown): ListMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, garden } = data as Record<string, unknown>;
  if (type === 'list') return { type };
  const parsed = type === 'open' ? parseGarden(garden) : null;
  return parsed && { type: 'open', garden: parsed };
}

/** Eén kapotte tuin maakt de rest van de lijst niet onbruikbaar. */
export function parseGardens(data: unknown): OpenGarden[] | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, gardens } = data as Record<string, unknown>;
  if (type !== 'gardens' || !Array.isArray(gardens)) return null;
  const found = new Map<string, OpenGarden>();
  for (const item of (gardens as unknown[]).slice(0, MAX_GARDENS)) {
    const garden = parseGarden(item);
    if (garden && !found.has(garden.code)) found.set(garden.code, garden);
  }
  return [...found.values()];
}

const ANSWER_TIMEOUT_MS = 5000;

/** Vraagt één keer de lijst op en hangt weer op. */
export function askGardens(channel: Channel): Promise<OpenGarden[]> {
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      channel.onMessage = channel.onClose = null;
      channel.close();
    };
    const fail = () => {
      finish();
      reject(new JoinError('failed'));
    };
    const timer = setTimeout(fail, ANSWER_TIMEOUT_MS);
    channel.onClose = fail;
    channel.onMessage = (data) => {
      const gardens = parseGardens(data);
      if (!gardens) return;
      finish();
      resolve(gardens);
    };
    channel.send({ type: 'list' });
  });
}

/** Of je er nu heen kunt. Is er een ronde bezig, dan kijk je eerst mee. */
export const isWelcoming = (garden: OpenGarden): boolean => isOwnVersion({ ...garden, away: false }) && garden.players < garden.max;

/** De tuinen waar Snel spelen heen gaat, de beste eerst: liefst nog in de lobby, en dan met zo veel mogelijk spelers. */
export const bestGardens = (gardens: OpenGarden[], ownCode: string | null): OpenGarden[] =>
  gardens.filter((garden) => isWelcoming(garden) && garden.code !== ownCode).sort((a, b) => Number(a.playing) - Number(b.playing) || b.players - a.players);

/**
 * Twee mensen die allebei alleen in hun open tuin staan te wachten, moeten niet tegelijk naar elkaar
 * toe vliegen. Dus gaat alleen de een: naar wie al gezelschap heeft, of anders naar de laagste code.
 */
export const worthMoving = (gardens: OpenGarden[], ownCode: string): OpenGarden | undefined =>
  bestGardens(gardens, ownCode).find(({ players, code }) => players > 1 || code < ownCode);
