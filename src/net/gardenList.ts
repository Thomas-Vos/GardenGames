import { MAX_GARDENS, STALE, parseListMessage, type OpenGarden } from './openGardens';
import type { Channel } from './room';

/** Zoveel lijnen houdt de lijst-houder tegelijk open. */
export const MAX_LINES = 80;
/** Wie belt, moet binnen zoveel seconden iets zinnigs zeggen. */
const PATIENCE = 5;
/** Berichten achter elkaar per lijn, en daarna nog zoveel per seconde. */
const MAX_BURST = 5;
const PER_SECOND = 1;

interface Line {
  garden: OpenGarden | null;
  heard: number;
  credit: number;
}

/** De lijst zelf, bij de speler die hem nu bijhoudt. */
export class GardenList {
  private readonly lines = new Map<Channel, Line>();
  private now: number;

  /** `own` is de eigen open tuin van de lijst-houder. */
  constructor(private readonly own: () => OpenGarden, now: number) {
    this.now = now;
  }

  get gardens(): OpenGarden[] {
    const found = new Map<string, OpenGarden>();
    for (const garden of [this.own(), ...[...this.lines.values()].map((line) => line.garden)]) {
      if (garden && !found.has(garden.code) && found.size < MAX_GARDENS) found.set(garden.code, garden);
    }
    return [...found.values()];
  }

  accept(channel: Channel): void {
    if (this.lines.size >= MAX_LINES) return channel.close();
    const line: Line = { garden: null, heard: this.now, credit: MAX_BURST };
    this.lines.set(channel, line);
    channel.onClose = () => this.lines.delete(channel);
    channel.onMessage = (data) => {
      if (line.credit < 1) return this.drop(channel);
      line.credit--;
      const message = parseListMessage(data);
      if (!message) return;
      if (message.type === 'list') return channel.send({ type: 'gardens', gardens: this.gardens });
      line.heard = this.now;
      line.garden = message.garden;
      channel.send({ type: 'ok' });
    };
  }

  tick(now: number): void {
    const passed = Math.max(0, now - this.now);
    this.now = now;
    for (const [channel, line] of [...this.lines]) {
      line.credit = Math.min(MAX_BURST, line.credit + passed * PER_SECOND);
      if (now - line.heard > (line.garden ? STALE : PATIENCE)) this.drop(channel);
    }
  }

  close(): void {
    for (const channel of [...this.lines.keys()]) this.drop(channel);
  }

  private drop(channel: Channel): void {
    this.lines.delete(channel);
    channel.onMessage = channel.onClose = null;
    channel.close();
  }
}
