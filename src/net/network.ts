import { Peer, type PeerOptions } from 'peerjs';
import { PeerChannel } from './peerChannel';
import type { Channel } from './room';

/** Alle spellen op de gratis PeerJS-server delen één lijst met namen, dus een eigen voorvoegsel. */
export const PREFIX = 'garden-games-';
const RETRY_MS = [1000, 2000, 5000, 10_000];
/** Zo lang proberen we je vaste code terug te krijgen. De server ruimt een dode verbinding na een minuut op. */
export const OCCUPIED_LIMIT_MS = 90_000;
const OCCUPIED_RETRY_MS = 3000;

/** `occupied`: de server denkt dat je code nog in gebruik is. */
export type NetworkStatus = 'connecting' | 'online' | 'offline' | 'occupied';
/** Tests geven hier een nagemaakte PeerJS-server aan. */
export type MakePeer = (id: string, options?: PeerOptions) => Peer;
export const makePeer: MakePeer = (id, options) => new Peer(id, options);

/** Waar de code vandaan komt, zie `OwnCode` en `OpenCode`. */
export interface CodeSource {
  readonly code: string;
  readonly token: string;
  claim(): Promise<void>;
  /** De code is te lang bezet, dus kies een andere. */
  useSpare(): Promise<void>;
  renew(): Promise<void>;
}

/** Houdt je kamercode in de lucht, zodat anderen naar je tuin kunnen komen. */
export class Network<Source extends CodeSource = CodeSource> {
  status: NetworkStatus = 'connecting';
  /** De code of status is veranderd. */
  onChange: () => void = () => {};
  /** Iemand wil naar jouw tuin. */
  onVisitor: (channel: Channel) => void = () => {};

  private peer: Peer | null = null;
  private attempts = 0;
  private occupiedSince: number | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(readonly own: Source, private readonly makePeer: MakePeer) {}

  get code(): string {
    return this.own.code;
  }

  async start(): Promise<void> {
    await this.own.claim();
    if (!this.stopped) this.open();
  }

  /** De oude code werkt meteen niet meer. Wie er al was, krijgt nog even de tijd voor een laatste bericht. */
  async renew(): Promise<void> {
    const old = this.peer;
    this.peer = null;
    clearTimeout(this.retry);
    this.retry = undefined;
    this.occupiedSince = null;
    this.setStatus('connecting');
    old?.disconnect();
    setTimeout(() => old?.destroy(), 1000);
    await this.own.renew();
    if (!this.stopped) this.open();
  }

  /** Internet is terug of de telefoon is weer wakker: niet langer wachten. */
  wake(): void {
    this.attempts = 0;
    if (this.peer && this.status !== 'online') this.reopen(0);
  }

  /** Niemand kan er meer bij, maar wie al binnen is mag blijven. */
  retire(): void {
    this.stopped = true;
    clearTimeout(this.retry);
    this.peer?.disconnect();
  }

  /** Netjes afsluiten, zodat vrienden meteen zien dat je weg bent en je code vrij is. */
  stop(): void {
    this.stopped = true;
    clearTimeout(this.retry);
    this.peer?.destroy();
  }

  private open(): void {
    const { code, token } = this.own;
    const peer = this.makePeer(PREFIX + code, { token });
    let wasOnline = false;
    this.peer = peer;
    peer.on('open', () => {
      if (peer !== this.peer) return;
      wasOnline = true;
      this.attempts = 0;
      this.occupiedSince = null;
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
      if (error.type === 'peer-unavailable' || error.type === 'webrtc') return;
      // Waren we al online, dan blijft de code van ons, want er kunnen gasten in de tuin zijn.
      if (error.type === 'unavailable-id' && !wasOnline) return this.occupied();
      this.lostServer();
    });
  }

  /** Meestal is dit je eigen vorige bezoek, dat niet netjes is afgesloten. Dat gaat vanzelf voorbij. */
  private occupied(): void {
    this.occupiedSince ??= Date.now();
    this.setStatus('occupied');
    if (Date.now() - this.occupiedSince < OCCUPIED_LIMIT_MS) return this.reopen(OCCUPIED_RETRY_MS);
    this.occupiedSince = null;
    this.peer = null;
    void this.own.useSpare().then(() => {
      if (!this.stopped && !this.peer) this.open();
    });
  }

  private lostServer(): void {
    if (this.stopped) return;
    if (this.status !== 'occupied') this.setStatus('offline');
    if (this.retry === undefined) this.reopen(RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)]!);
  }

  private reopen(delay: number): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.retry = undefined;
      if (this.stopped) return;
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
