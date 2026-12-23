import { cleanName } from '../sim/lobby';
import type { Store } from '../storage';
import { parseCode } from './code';
import type { GardenStatus } from './gardenStatus';
import { JoinError } from './guestRoom';

const KEY = 'garden-games-friends';
export const MAX_FRIENDS = 20;
/** Zo vaak kijken we opnieuw wie er is, zolang het lijstje open staat. */
export const FRIENDS_EVERY_MS = 30_000;
/** Niet iedereen tegelijk bellen. */
const AT_ONCE = 3;

export interface Friend {
  code: string;
  name: string;
}

/** `unknown`: je hebt zelf geen verbinding met de server. */
export type Presence = 'checking' | 'offline' | 'unknown' | GardenStatus;
export type FriendRow = Friend & { presence: Presence };

/** De tuinen waar je eerder was, de laatste bovenaan. Staat alleen in deze browser. */
export class Friends {
  list: Friend[] = [];

  constructor(private readonly store: Store) {
    const saved = store.read(KEY);
    for (const item of Array.isArray(saved) ? (saved as unknown[]).slice(0, MAX_FRIENDS) : []) {
      if (typeof item !== 'object' || item === null) continue;
      const { code, name } = item as Record<string, unknown>;
      const valid = typeof code === 'string' ? parseCode(code) : null;
      if (valid && typeof name === 'string' && !this.has(valid)) this.list.push({ code: valid, name: cleanName(name) });
    }
  }

  has(code: string): boolean {
    return this.list.some((friend) => friend.code === code);
  }

  /** Je bent hier net geweest. */
  add(code: string, name: string): void {
    this.save([{ code, name: cleanName(name) }, ...this.list.filter((friend) => friend.code !== code)].slice(0, MAX_FRIENDS));
  }

  rename(code: string, name: string): void {
    if (!this.list.some((friend) => friend.code === code && friend.name !== cleanName(name))) return;
    this.save(this.list.map((friend) => (friend.code === code ? { code, name: cleanName(name) } : friend)));
  }

  remove(code: string): void {
    this.save(this.list.filter((friend) => friend.code !== code));
  }

  private save(list: Friend[]): void {
    this.list = list;
    this.store.write(KEY, list);
  }
}

/** Kijkt wie er online is, maar alleen zolang het lijstje open staat. */
export class FriendWatch {
  private readonly seen = new Map<string, Presence>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Verandert bij openen en sluiten, zodat een laat antwoord niets meer doet. */
  private round = 0;

  constructor(
    private readonly friends: Friends,
    private readonly ask: (code: string) => Promise<GardenStatus>,
    private readonly onChange: () => void,
  ) {}

  get rows(): FriendRow[] {
    return this.friends.list.map((friend) => ({ ...friend, presence: this.seen.get(friend.code) ?? 'checking' }));
  }

  open(): void {
    this.close();
    this.seen.clear();
    void this.look(this.round);
  }

  close(): void {
    this.round++;
    clearTimeout(this.timer);
  }

  private async look(round: number): Promise<void> {
    const queue = [...this.friends.list];
    const work = async () => {
      for (let next = queue.shift(); next && round === this.round; next = queue.shift()) {
        const { code } = next;
        if (!this.friends.has(code)) continue;
        const presence = await this.ask(code).catch((error: unknown): Presence =>
          (error instanceof JoinError && error.reason === 'offline' ? 'unknown' : 'offline'));
        if (round !== this.round) return;
        this.seen.set(code, presence);
        if (typeof presence === 'object') this.friends.rename(code, presence.name);
        this.onChange();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    if (round === this.round) this.timer = setTimeout(() => void this.look(round), FRIENDS_EVERY_MS);
  }
}
