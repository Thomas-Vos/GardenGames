import { GardenList } from './gardenList';
import { BEAT, DEAF, type OpenGarden } from './openGardens';
import type { Channel } from './room';

/** Het vaste adres van de lijst, zolang jij het hebt. */
export interface Seat {
  onVisitor: (channel: Channel) => void;
  /** Je bent het adres kwijt, bijvoorbeeld door haperend internet. Dan heeft een ander het misschien al. */
  onLost: () => void;
  leave(): void;
}

export interface ListLine {
  /** Bel de lijst-houder. Mislukt als er geen is. */
  call(): Promise<Channel>;
  /** Word zelf de lijst-houder. Mislukt als iemand anders dat al is. */
  claim(): Promise<Seat>;
  random(): number;
}

type State =
  | { is: 'closed' }
  /** Er loopt een poging. */
  | { is: 'busy' }
  | { is: 'waiting'; until: number; next: 'call' | 'claim' }
  | { is: 'telling'; channel: Channel; sent: number; heard: number; last: string }
  | { is: 'keeping'; seat: Seat; list: GardenList };

/** Zoveel seconden na een verandering meldt een tuin zich op zijn vroegst opnieuw. */
const CHANGE_PAUSE = 2;

/**
 * Zorgt dat je open tuin op de lijst staat. Is er geen lijst-houder, dan word jij het. Vraag dat meteen
 * aan de server: die antwoordt snel of het adres bezet is, terwijl bellen naar een adres dat er niet is
 * soms seconden stil blijft. Valt een lijst-houder weg, dan wacht iedereen eerst een willekeurig stukje,
 * zodat niet allemaal tegelijk hetzelfde adres pakken. Alles loopt op `tick`, want gewone timers staan in een tabblad op de achtergrond bijna stil.
 */
export class Announcer {
  private state: State = { is: 'closed' };
  private garden: (() => OpenGarden) | null = null;
  private now = 0;
  /** Verandert bij openen en sluiten, zodat een late verbinding niets meer doet. */
  private turn = 0;
  /** Aantal keer achter elkaar dat bellen niet lukte. Dan proberen we het steeds rustiger. */
  private misses = 0;

  constructor(private readonly line: ListLine) {}

  get isKeeper(): boolean {
    return this.state.is === 'keeping';
  }

  open(garden: () => OpenGarden): void {
    this.close();
    this.garden = garden;
    this.misses = 0;
    this.claim();
  }

  close(): void {
    this.turn++;
    this.garden = null;
    const { state } = this;
    this.state = { is: 'closed' };
    if (state.is === 'telling') hangUp(state.channel);
    if (state.is === 'keeping') {
      state.list.close();
      state.seat.leave();
    }
  }

  /** Voor een telefoon die naar de achtergrond gaat: laat de lijst liever over aan iemand die wakker blijft. */
  rest(): void {
    if (this.state.is !== 'keeping') return;
    const { garden } = this;
    this.close();
    this.garden = garden;
    this.wait('call', 5);
  }

  tick(now: number): void {
    this.now = now;
    const { state, garden } = this;
    if (!garden) return;
    if (state.is === 'waiting' && now >= state.until) {
      if (state.next === 'call') this.call();
      else this.claim();
    }
    if (state.is === 'keeping') state.list.tick(now);
    if (state.is !== 'telling') return;
    if (now - state.heard > DEAF) {
      hangUp(state.channel);
      return this.wait('claim', 0.5, 3);
    }
    const text = JSON.stringify(garden());
    if (now - state.sent < (text === state.last ? BEAT : CHANGE_PAUSE)) return;
    state.sent = now;
    state.last = text;
    state.channel.send({ type: 'open', garden: garden() });
  }

  private wait(next: 'call' | 'claim', seconds: number, spread = 2): void {
    this.state = { is: 'waiting', until: this.now + seconds + this.line.random() * spread, next };
  }

  private call(): void {
    const turn = ++this.turn;
    this.state = { is: 'busy' };
    this.line.call().then((channel) => {
      if (turn !== this.turn) return hangUp(channel);
      const state: State = { is: 'telling', channel, sent: -Infinity, heard: this.now, last: '' };
      this.state = state;
      this.misses = 0;
      channel.onMessage = (data) => {
        if ((data as { type?: unknown } | null)?.type === 'ok') state.heard = this.now;
      };
      channel.onClose = () => {
        if (this.state === state) this.wait('claim', 0.5, 3);
      };
    }, () => {
      if (turn === this.turn) this.wait('claim', Math.min(20, 2 ** this.misses++ / 2));
    });
  }

  private claim(): void {
    const turn = ++this.turn;
    this.state = { is: 'busy' };
    this.line.claim().then((seat) => {
      if (turn !== this.turn || !this.garden) return seat.leave();
      const list = new GardenList(this.garden, this.now);
      this.state = { is: 'keeping', seat, list };
      this.misses = 0;
      seat.onVisitor = (channel) => list.accept(channel);
      seat.onLost = () => {
        if (turn !== this.turn) return;
        list.close();
        seat.leave();
        this.wait('call', 1, 3);
      };
    }, () => {
      if (turn === this.turn) this.call();
    });
  }
}

function hangUp(channel: Channel): void {
  channel.onMessage = channel.onClose = null;
  channel.close();
}
