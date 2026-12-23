import type { DataConnection } from 'peerjs';
import type { Channel } from './room';

/** Een lijn van PeerJS, in de vorm die de rest van het spel gebruikt. */
export class PeerChannel implements Channel {
  onClose: (() => void) | null = null;
  private listener: ((message: unknown) => void) | null = null;
  private readonly early: unknown[] = [];
  private closed = false;

  constructor(private readonly connection: DataConnection) {
    connection.on('data', (data) => {
      if (this.closed) return;
      if (this.listener) this.listener(data);
      else if (this.early.length < 50) this.early.push(data);
    });
    connection.on('close', () => this.lost());
    connection.on('error', () => this.lost());
  }

  get onMessage(): ((message: unknown) => void) | null {
    return this.listener;
  }

  /** Wat er al binnen was voordat iemand luisterde, komt alsnog door. */
  set onMessage(listener: ((message: unknown) => void) | null) {
    this.listener = listener;
    while (this.listener && this.early.length) this.listener(this.early.shift());
  }

  send(message: unknown): void {
    if (!this.closed && this.connection.open) void this.connection.send(message);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    // Even wachten, zodat een laatste bericht (zoals een reden) nog aankomt.
    setTimeout(() => this.connection.close(), 300);
  }

  private lost(): void {
    if (this.closed) return;
    this.closed = true;
    this.connection.close();
    this.onClose?.();
  }
}
