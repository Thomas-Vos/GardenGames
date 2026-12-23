import type { GardenStatus } from './gardenStatus';
import { parseClientMessage, type ClientMessage, type HostReason } from './protocol';
import { SILENCE_LIMIT, type Channel } from './room';

export type JoinMessage = Extract<ClientMessage, { type: 'join' }>;

/** Zoveel mensen mogen er tegelijk voor de deur staan zonder iets te zeggen. */
export const MAX_WAITING = 16;
/** Zoveel vragen achter elkaar beantwoorden we, en daarna nog één per seconde. */
export const MAX_ANSWERS = 10;

/**
 * De deur van een tuin. Wie aanklopt, vraagt hoe het gaat of wil naar binnen. Meer kan er niet
 * voordat je binnen bent, en te veel vragen blijven onbeantwoord. Zo kan niemand de host ophouden.
 */
export class Door {
  private readonly waiting = new Map<Channel, number>();
  private answers = MAX_ANSWERS;
  private now: number | null = null;

  constructor(private readonly status: () => GardenStatus) {}

  knock(channel: Channel, onJoin: (message: JoinMessage) => void): void {
    if (this.waiting.size >= MAX_WAITING) return shut(channel);
    this.waiting.set(channel, this.now ?? 0);
    channel.onClose = () => this.waiting.delete(channel);
    channel.onMessage = (data) => {
      const message = parseClientMessage(data);
      if (message?.type !== 'ask' && message?.type !== 'join') return;
      this.waiting.delete(channel);
      if (message.type === 'join') return onJoin(message);
      if (this.answers >= 1) {
        this.answers--;
        channel.send({ type: 'status', ...this.status() });
      }
      shut(channel);
    };
  }

  /** Regelmatig aanroepen, met de tijd in seconden. Stuurt weg wie te lang niets zegt. */
  tick(now: number): void {
    // De eerste keer is pas bekend hoe laat het is. Wie er al stond, wacht vanaf nu.
    if (this.now === null) for (const channel of this.waiting.keys()) this.waiting.set(channel, now);
    this.answers = Math.min(MAX_ANSWERS, this.answers + Math.max(0, now - (this.now ?? now)));
    this.now = now;
    for (const [channel, since] of [...this.waiting]) {
      if (now - since <= SILENCE_LIMIT) continue;
      this.waiting.delete(channel);
      shut(channel);
    }
  }

  close(reason: HostReason): void {
    for (const channel of this.waiting.keys()) refuse(channel, reason);
    this.waiting.clear();
  }
}

function shut(channel: Channel): void {
  channel.onMessage = channel.onClose = null;
  channel.close();
}

export function refuse(channel: Channel, reason: HostReason): void {
  channel.send({ type: 'error', reason });
  shut(channel);
}
