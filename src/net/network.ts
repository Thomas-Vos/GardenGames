import { Peer, type DataConnection } from 'peerjs';
import { createCode } from './code';
import { JoinError } from './guestRoom';
import type { Channel } from './room';

/** Alle spellen op de gratis PeerJS-server delen één lijst met namen, dus een eigen voorvoegsel. */
const PREFIX = 'garden-games-';
const CONNECT_TIMEOUT_MS = 12_000;
const RETRY_MS = [1000, 2000, 5000, 10_000];

export type NetworkStatus = 'connecting' | 'online' | 'offline';

class PeerChannel implements Channel {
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

/** Houdt je kamercode in de lucht en maakt verbindingen met anderen. */
export class Network {
  code = createCode();
  status: NetworkStatus = 'connecting';
  /** De code of status is veranderd. */
  onChange: () => void = () => {};
  /** Iemand wil naar jouw tuin. */
  onVisitor: (channel: Channel) => void = () => {};

  private peer: Peer | null = null;
  private attempts = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private failPending: ((error: JoinError) => void) | null = null;

  start(): void {
    this.open();
    // Netjes afsluiten, zodat vrienden meteen zien dat je weg bent.
    window.addEventListener('pagehide', () => this.peer?.destroy());
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload();
    });
    window.addEventListener('online', () => {
      this.attempts = 0;
      if (this.status !== 'online') this.reopen(0);
    });
  }

  connect(code: string): Promise<Channel> {
    return new Promise((resolve, reject) => {
      if (code === this.code) return reject(new JoinError('own-code'));
      if (!this.peer || this.status !== 'online') return reject(new JoinError('offline'));

      const connection = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      if (!connection) return reject(new JoinError('offline'));
      const finish = () => {
        clearTimeout(timer);
        this.failPending = null;
      };
      const fail = (error: JoinError) => {
        finish();
        connection.close();
        reject(error);
      };
      const timer = setTimeout(() => fail(new JoinError('failed')), CONNECT_TIMEOUT_MS);
      this.failPending = fail;
      const channel = new PeerChannel(connection);
      channel.onClose = () => fail(new JoinError('failed'));
      connection.on('open', () => {
        finish();
        channel.onClose = null;
        resolve(channel);
      });
    });
  }

  private open(): void {
    const peer = new Peer(PREFIX + this.code);
    let wasOnline = false;
    this.peer = peer;
    peer.on('open', () => {
      wasOnline = true;
      this.attempts = 0;
      this.setStatus('online');
    });
    peer.on('connection', (connection) => {
      const channel = new PeerChannel(connection);
      connection.on('open', () => this.onVisitor(channel));
    });
    // Alleen de PeerJS-server is weg. Wie al verbonden is, merkt daar niets van.
    peer.on('disconnected', () => {
      if (peer === this.peer) this.lostServer();
    });
    peer.on('error', (error) => {
      if (peer !== this.peer) return;
      // Deze twee gaan over één verbinding, niet over de server.
      if (error.type === 'peer-unavailable') return this.failPending?.(new JoinError('not-found'));
      if (error.type === 'webrtc') return this.failPending?.(new JoinError('failed'));
      // Een ander heeft deze code al. Hadden we hem zelf al, dan is hij straks weer vrij.
      if (error.type === 'unavailable-id' && !wasOnline) this.code = createCode();
      this.lostServer();
    });
  }

  private lostServer(): void {
    this.failPending?.(new JoinError('offline'));
    this.setStatus('offline');
    if (this.retry === undefined) this.reopen(RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)]!);
  }

  private reopen(delay: number): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.retry = undefined;
      // Opnieuw aanmelden houdt bestaande verbindingen heel, een nieuwe Peer niet.
      if (!this.peer || this.peer.destroyed) this.open();
      else if (this.peer.disconnected) this.peer.reconnect();
    }, delay);
  }

  private setStatus(status: NetworkStatus): void {
    this.status = status;
    this.onChange();
  }
}
