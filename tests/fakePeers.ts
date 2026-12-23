import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import type { MakePeer } from '../src/net/network';
import type { Hold } from '../src/net/ownCode';
import type { Store } from '../src/storage';

type Listener = (...args: never[]) => void;

class Emitter {
  private readonly listeners = new Map<string, Listener[]>();
  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  off(event: string, listener: Listener): this {
    this.listeners.set(event, (this.listeners.get(event) ?? []).filter((other) => other !== listener));
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) (listener as (...args: unknown[]) => void)(...args);
  }
}

class FakeConnection extends Emitter {
  open = false;
  other!: FakeConnection;
  constructor(readonly peer: string) {
    super();
  }
  send(message: unknown): void {
    const copy = JSON.parse(JSON.stringify(message)) as unknown;
    setTimeout(() => this.other.open && this.other.emit('data', copy), 1);
  }
  close(): void {
    this.shut();
    setTimeout(() => this.other.shut(), 1);
  }
  /** De computer aan deze kant is ineens weg: de ander hoort niets. */
  shut(): void {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
}

class FakePeer extends Emitter {
  open = false;
  disconnected = false;
  destroyed = false;
  readonly connections: FakeConnection[] = [];

  constructor(private readonly server: FakeServer, readonly id: string, private readonly token: string) {
    super();
    this.register();
  }

  private register(): void {
    setTimeout(() => {
      if (this.destroyed || this.disconnected) return;
      if (this.server.down) return this.abort('network');
      const holder = this.server.registered.get(this.id);
      if (holder && holder.token !== this.token) return this.abort('unavailable-id');
      this.server.registered.set(this.id, this);
      this.open = true;
      this.emit('open', this.id);
    }, 10);
  }

  private abort(type: string): void {
    this.emit('error', Object.assign(new Error(type), { type }));
    if (this.server.everOpen.has(this)) this.disconnect();
    else this.destroy();
  }

  connect(id: string): FakeConnection {
    this.server.everOpen.add(this);
    const near = new FakeConnection(id);
    const far = new FakeConnection(this.id);
    near.other = far;
    far.other = near;
    this.connections.push(near);
    setTimeout(() => {
      const target = this.server.registered.get(id);
      if (!target?.open) return this.emit('error', Object.assign(new Error(`Could not connect to peer ${id}`), { type: 'peer-unavailable' }));
      this.server.visits.push({ from: this.id, to: id });
      target.connections.push(far);
      target.emit('connection', far);
      near.open = far.open = true;
      far.emit('open');
      near.emit('open');
    }, 10);
    return near;
  }

  disconnect(): void {
    if (this.disconnected) return;
    this.disconnected = true;
    this.open = false;
    if (this.server.registered.get(this.id) === this) this.server.registered.delete(this.id);
    this.emit('disconnected', this.id);
  }

  reconnect(): void {
    this.disconnected = false;
    this.register();
  }

  /** De computer valt uit: niemand hoort nog iets, en niemand krijgt bericht. */
  die(): void {
    this.server.registered.delete(this.id);
    this.disconnected = this.destroyed = true;
    for (const connection of this.connections) connection.open = false;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.disconnect();
    for (const connection of this.connections) connection.close();
    this.destroyed = true;
    this.emit('close');
  }
}

/** Een nagemaakte PeerJS-server. Tests gebruiken nooit de echte. */
export class FakeServer {
  down = false;
  readonly registered = new Map<string, FakePeer>();
  readonly everOpen = new Set<FakePeer>();
  readonly visits: { from: string; to: string }[] = [];
  readonly make: MakePeer = (id: string, options?: PeerOptions) => new FakePeer(this, id, options?.token ?? String(Math.random())) as unknown as Peer;

  /** Alsof een ander, of een dode verbinding, deze naam bezet houdt. */
  occupy(id: string): FakePeer {
    const peer = new FakePeer(this, id, 'van een ander');
    peer.open = true;
    this.registered.set(id, peer);
    return peer;
  }
}

export type { DataConnection };

/** Een geheugen dat zich gedraagt als localStorage: alles gaat er als tekst in. */
export function memoryStore(saved: Record<string, unknown> = {}): Store & { data: Map<string, string> } {
  const data = new Map(Object.entries(saved).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    data,
    read: (key) => (data.has(key) ? (JSON.parse(data.get(key)!) as unknown) : undefined),
    write: (key, value) => void (value === undefined ? data.delete(key) : data.set(key, JSON.stringify(value))),
  };
}

/** Alle tabbladen van één browser delen deze sloten. `closeTab` laat los wat een tabblad vasthield. */
export function fakeLocks() {
  const held = new Set<string>();
  const openTab = () => {
    const mine = new Set<string>();
    const hold: Hold = async (name) => {
      if (held.has(name)) return null;
      held.add(name);
      mine.add(name);
      return () => {
        held.delete(name);
        mine.delete(name);
      };
    };
    return { hold, closeTab: () => mine.forEach((name) => held.delete(name)) };
  };
  return { held, openTab };
}
