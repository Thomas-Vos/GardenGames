import { MAX_PLAYERS, cleanName } from '../sim/lobby';
import { isGameMode, type GameMode } from '../sim/modes';
import { JoinError } from './guestRoom';
import { PROTOCOL_VERSION } from './protocol';
import type { Channel } from './room';

/**
 * Hoe het met een tuin gaat, voor wie dat vraagt zonder binnen te komen. Een andere versie van het
 * spel moet dit ook kunnen lezen. Zet er dus alleen velden bij en verander de oude niet.
 */
export interface GardenStatus {
  v: number;
  /** De naam van de host. */
  name: string;
  players: number;
  max: number;
  /** Null als deze versie de gamemode niet kent. */
  mode: GameMode | null;
  /** Er is een ronde bezig. */
  playing: boolean;
  /** De host is op bezoek bij iemand anders. Bij wie, vertellen we niet. */
  away: boolean;
}

const ANSWER_TIMEOUT_MS = 6000;

export const isOwnVersion = (status: GardenStatus): boolean => status.v === PROTOCOL_VERSION;

export function parseStatus(data: unknown): GardenStatus | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, v, name, players, max, mode, playing, away } = data as Record<string, unknown>;
  const isSmall = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 99;
  if (type !== 'status' || !Number.isSafeInteger(v) || typeof name !== 'string' || name.length > 200) return null;
  if (!isSmall(players) || !isSmall(max) || typeof playing !== 'boolean' || typeof away !== 'boolean') return null;
  return { v: v as number, name: cleanName(name), players, max: max || MAX_PLAYERS, mode: isGameMode(mode) ? mode : null, playing, away };
}

/** Vraagt één keer hoe het met de tuin gaat en hangt dan weer op. */
export function askStatus(channel: Channel): Promise<GardenStatus> {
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
      const status = parseStatus(data);
      if (!status) return;
      finish();
      resolve(status);
    };
    channel.send({ type: 'ask' });
  });
}
