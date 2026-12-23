import type { DataConnection, Peer } from 'peerjs';
import { JoinError, type JoinProblem } from './guestRoom';
import { PREFIX, type MakePeer } from './network';
import { randomText } from './ownCode';
import { PeerChannel } from './peerChannel';
import type { Channel } from './room';

const SERVER_TIMEOUT_MS = 10_000;
/** Zo lang mag verbinden duren. Op een traag netwerk is dat soms echt nodig. */
export const CONNECT_TIMEOUT_MS = 12_000;
/** Zo lang blijft de lijn naar de PeerJS-server open nadat hij voor het laatst nodig was. */
const IDLE_MS = 20_000;

/**
 * Belt andere tuinen. Dat gaat met een willekeurige naam en niet met je eigen kamercode. Een host
 * waar je langsgaat, komt je vaste code dus niet te weten.
 */
export class Caller {
  private peer: Peer | null = null;
  private opening: Promise<Peer> | null = null;
  private readonly calls = new Map<string, Set<(reason: JoinProblem) => void>>();
  private readonly lines = new Set<DataConnection>();
  private idle: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly makePeer: MakePeer) {}

  /** `address` is de naam op de PeerJS-server, zonder het voorvoegsel van dit spel. */
  async call(address: string, timeout = CONNECT_TIMEOUT_MS): Promise<Channel> {
    clearTimeout(this.idle);
    const peer = await this.ready();
    return new Promise((resolve, reject) => {
      const connection = peer.connect(PREFIX + address, { reliable: true, serialization: 'json' }) as DataConnection | undefined;
      if (!connection) return reject(new JoinError('offline'));
      this.lines.add(connection);
      connection.on('close', () => this.hungUp(connection));
      const calls = this.calls.get(PREFIX + address) ?? new Set();
      this.calls.set(PREFIX + address, calls);
      const finish = () => {
        clearTimeout(timer);
        calls.delete(fail);
        if (!calls.size) this.calls.delete(PREFIX + address);
      };
      const fail = (reason: JoinProblem) => {
        finish();
        channel.onClose = null;
        connection.close();
        this.hungUp(connection);
        reject(new JoinError(reason));
      };
      const timer = setTimeout(() => fail('failed'), timeout);
      calls.add(fail);
      const channel = new PeerChannel(connection);
      channel.onClose = () => fail('failed');
      connection.on('open', () => {
        finish();
        channel.onClose = null;
        resolve(channel);
      });
    });
  }

  /** Verbreekt alles, ook de tuin waar je op bezoek bent. */
  close(): void {
    clearTimeout(this.idle);
    this.peer?.destroy();
    this.peer = this.opening = null;
    this.failAll('offline');
  }

  private ready(): Promise<Peer> {
    if (this.peer?.open) return Promise.resolve(this.peer);
    return (this.opening ??= this.open().finally(() => (this.opening = null)));
  }

  private open(): Promise<Peer> {
    return new Promise((resolve, reject) => {
      const old = this.peer && !this.peer.destroyed ? this.peer : null;
      const peer = old ?? this.makePeer(`${PREFIX}gast-${randomText()}`);
      this.peer = peer;
      const finish = () => {
        clearTimeout(timer);
        peer.off('open', opened);
        peer.off('error', failed);
        peer.off('close', failed);
      };
      const opened = () => {
        finish();
        resolve(peer);
      };
      const failed = () => {
        finish();
        // Wie op bezoek is, houdt zijn verbinding: die loopt niet via de server.
        if (!this.lines.size) this.close();
        reject(new JoinError('offline'));
      };
      const timer = setTimeout(failed, SERVER_TIMEOUT_MS);
      peer.on('open', opened);
      peer.on('error', failed);
      peer.on('close', failed);
      if (old) return peer.disconnected ? peer.reconnect() : undefined;
      peer.on('error', (error) => {
        if (error.type === 'webrtc') return this.failAll('failed');
        if (error.type !== 'peer-unavailable') return this.failAll('offline');
        // PeerJS vertelt alleen in de tekst om wie het gaat.
        for (const [id, calls] of [...this.calls]) {
          if (error.message.endsWith(` ${id}`)) for (const fail of [...calls]) fail('not-found');
        }
      });
      // Alleen wie nog moet opnemen, is nu onbereikbaar. Een lopend gesprek gaat niet via de server.
      peer.on('disconnected', () => {
        if (this.calls.size) this.failAll('offline');
      });
    });
  }

  private failAll(reason: JoinProblem): void {
    for (const calls of [...this.calls.values()]) for (const fail of [...calls]) fail(reason);
  }

  private hungUp(connection: DataConnection): void {
    if (!this.lines.delete(connection) || this.lines.size) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      if (!this.lines.size && !this.opening) this.close();
    }, IDLE_MS);
  }
}
