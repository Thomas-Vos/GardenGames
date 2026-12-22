export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 2;
export const COUNTDOWN_SECONDS = 5;
export const MAX_NAME_LENGTH = 16;
export const DEFAULT_NAME = 'Duif';

export type Phase = 'garden' | 'countdown' | 'started';

export interface LobbyPlayer {
  id: number;
  name: string;
  ready: boolean;
}

export interface LobbyState {
  hostId: number;
  phase: Phase;
  /** Hele seconden die nog te gaan zijn tijdens het aftellen. */
  countdown: number;
  players: LobbyPlayer[];
}

/** Maakt een naam veilig en kort. Lege namen worden "Duif". */
export function cleanName(name: string): string {
  const visible = name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/gu, ' ').trim();
  return Array.from(visible).slice(0, MAX_NAME_LENGTH).join('').trim() || DEFAULT_NAME;
}

/** De regels van de lobby: wie is er, wie is klaar en wanneer begint het. Alleen de host gebruikt dit. */
export class Lobby {
  private readonly players: LobbyPlayer[] = [];
  private phase: Phase = 'garden';
  private timeLeft = 0;

  constructor(private readonly hostId: number, hostName: string) {
    this.add(hostId, hostName);
  }

  get isFull(): boolean {
    return this.players.length >= MAX_PLAYERS;
  }

  get hasStarted(): boolean {
    return this.phase === 'started';
  }

  add(id: number, name: string): void {
    this.players.push({ id, name: this.uniqueName(name, id), ready: false });
    this.check();
  }

  remove(id: number): void {
    const index = this.players.findIndex((p) => p.id === id);
    if (index >= 0) this.players.splice(index, 1);
    this.check();
  }

  rename(id: number, name: string): void {
    const player = this.players.find((p) => p.id === id);
    if (player) player.name = this.uniqueName(name, id);
  }

  setReady(id: number, ready: boolean): void {
    if (this.phase === 'started') return;
    const player = this.players.find((p) => p.id === id);
    if (player) player.ready = ready;
    this.check();
  }

  /** Terug naar de tuin. Iedereen moet opnieuw klaar zijn. */
  reset(): void {
    this.phase = 'garden';
    for (const player of this.players) player.ready = false;
  }

  /** Geeft true terug als er iets veranderd is dat de spelers moeten zien. */
  tick(seconds: number): boolean {
    if (this.phase !== 'countdown') return false;
    const before = Math.ceil(this.timeLeft);
    this.timeLeft -= seconds;
    if (this.timeLeft <= 1e-9) this.phase = 'started';
    return this.phase === 'started' || Math.ceil(this.timeLeft) !== before;
  }

  state(): LobbyState {
    return {
      hostId: this.hostId,
      phase: this.phase,
      countdown: this.phase === 'countdown' ? Math.ceil(this.timeLeft) : 0,
      players: this.players.map((p) => ({ ...p })),
    };
  }

  private check(): void {
    if (this.phase === 'started') return;
    const everyoneReady = this.players.length >= MIN_PLAYERS && this.players.every((p) => p.ready);
    if (everyoneReady && this.phase === 'garden') {
      this.phase = 'countdown';
      this.timeLeft = COUNTDOWN_SECONDS;
    } else if (!everyoneReady) {
      this.phase = 'garden';
    }
  }

  private uniqueName(wanted: string, id: number): string {
    const name = cleanName(wanted);
    const taken = (candidate: string) =>
      this.players.some((p) => p.id !== id && p.name.toLowerCase() === candidate.toLowerCase());
    if (!taken(name)) return name;
    for (let number = 2; ; number++) {
      const suffix = ` ${number}`;
      const candidate = Array.from(name).slice(0, MAX_NAME_LENGTH - suffix.length).join('').trim() + suffix;
      if (!taken(candidate)) return candidate;
    }
  }
}
