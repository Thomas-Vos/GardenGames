import type { Store } from './storage';

const KEY = 'garden-games-quality-trial';
/** Houdt het spel het zo lang vol, dan past de keuze bij dit apparaat. */
export const TRIAL_MS = 30_000;

/**
 * Een te zwaar beeld kan een telefoon laten vastlopen. De keuze is onthouden, dus zonder dit zou het spel daarna bij elk
 * bezoek opnieuw vastlopen en kon je nooit meer bij de instellingen. Tijdens het laden ligt er daarom een briefje klaar.
 * Ligt dat er de volgende keer nog, dan ging het mis. Het briefje hoort bij het tabblad, want een tweede tabblad dat
 * tegelijk laadt, zegt niets over het eerste.
 */
export class QualityTrial {
  private isRunning = false;

  constructor(private readonly store: Store) {}

  /** Of het de vorige keer misging. Het briefje is daarna weg. */
  takeFailure(): boolean {
    const failed = this.store.read(KEY) === true;
    if (failed) this.store.write(KEY, undefined);
    return failed;
  }

  start(): void {
    this.isRunning = true;
    this.store.write(KEY, true);
  }

  /** Het ging goed, of de speler ging zelf weg. */
  pass(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    this.store.write(KEY, undefined);
  }

  /** De videokaart gaf het op. Laat het briefje liggen, ook als de speler nu zelf ververst. */
  fail(): void {
    this.isRunning = false;
  }
}
