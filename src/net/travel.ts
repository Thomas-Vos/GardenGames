import type { Store } from '../storage';
import { cleanName } from '../sim/lobby';
import { parseCode } from './code';
import { JoinError, type GuestRoom, type JoinProblem } from './guestRoom';

const VISIT_KEY = 'garden-games-visit';

/** Waarom je onderweg bent: via een uitnodiging, na verversen, of omdat de host even weg is. */
export type TripKind = 'invite' | 'return' | 'lost';

export interface Trip {
  code: string;
  /** De naam van de host, als je die al kent. */
  host: string | null;
  kind: TripKind;
  /** Deze code hoort bij een open tuin. Die is weg zodra de host ververst. */
  open: boolean;
}

/**
 * Zo lang blijven we het proberen. De host is na verversen meestal in een paar tellen terug, maar
 * als de server zijn code nog bezet houdt, duurt het langer dan een minuut.
 */
export const TRIP_LIMIT_MS: Record<TripKind, number> = { invite: 20_000, return: 30_000, lost: 100_000 };
/** Een open tuin is na verversen weer dicht. Lang wachten heeft dan geen zin. */
const OPEN_LIMIT_MS = 20_000;
const RETRY_MS = [700, 1500, 2500, 3000];
/**
 * Vlak nadat een host wegging, antwoordt de PeerJS-server soms helemaal niet. Daarom hangen we eerst snel
 * op om het opnieuw te proberen, maar krijgt een traag netwerk ook steeds een langere kans.
 */
const PATIENCE_MS = [4000, 6000, 12_000];
/** Een beetje geluk erbij, zodat niet alle gasten precies tegelijk aankloppen. */
const SPREAD_MS = 600;

/** Bij deze problemen kan het zo meteen wel lukken. Bij de rest heeft de host iets duidelijks gezegd. */
const PATIENT: readonly JoinProblem[] = ['not-found', 'offline', 'failed', 'lost', 'host-gone'];

export interface TravelActions {
  /** Eén poging om binnen te komen. Mislukt dat, dan is de fout een `JoinError`. */
  visit(trip: Trip, timeout: number): Promise<GuestRoom>;
  arrive(room: GuestRoom, trip: Trip): void;
  /** Het lukte niet, of het heeft lang genoeg geduurd. Je staat al in je eigen tuin. */
  failed(problem: JoinProblem, trip: Trip): void;
  /** Er begint of eindigt een reis. */
  changed(): void;
}

/**
 * Brengt je naar de tuin van een ander en weer terug als die even wegviel. Ondertussen
 * loop je in je eigen tuin. Onthoudt per tabblad waar je was, dus ook na verversen.
 */
export class Travel {
  trip: Trip | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly tab: Store, private readonly actions: TravelActions) {}

  /** Waar je was voordat de pagina ververste. */
  get remembered(): Omit<Trip, 'kind'> | null {
    const saved = this.tab.read(VISIT_KEY);
    if (typeof saved !== 'object' || saved === null) return null;
    const { code, host, open } = saved as Record<string, unknown>;
    const valid = typeof code === 'string' ? parseCode(code) : null;
    return valid === null ? null : { code: valid, host: typeof host === 'string' ? cleanName(host) : null, open: open === true };
  }

  /** Je bent aangekomen. */
  remember({ code, host, open }: Omit<Trip, 'kind'>): void {
    this.tab.write(VISIT_KEY, { code, host, open });
  }

  depart(trip: Trip): void {
    this.end();
    this.trip = trip;
    this.remember(trip);
    this.actions.changed();
    void this.attempt(trip, Date.now() + (trip.open ? OPEN_LIMIT_MS : TRIP_LIMIT_MS[trip.kind]), 0);
  }

  /** Je blijft waar je bent en gaat ook na verversen niet meer terug. */
  stop(): void {
    const wasTravelling = this.trip !== null;
    this.end();
    this.tab.write(VISIT_KEY, undefined);
    if (wasTravelling) this.actions.changed();
  }

  private end(): void {
    clearTimeout(this.timer);
    this.trip = null;
  }

  private async attempt(trip: Trip, deadline: number, tries: number): Promise<void> {
    try {
      const room = await this.actions.visit(trip, PATIENCE_MS[tries % PATIENCE_MS.length]!);
      // Ondertussen toch niet meer, of ergens anders heen.
      if (this.trip !== trip) return room.leave();
      this.end();
      this.actions.arrive(room, trip);
    } catch (error) {
      if (this.trip !== trip) return;
      const problem = error instanceof JoinError ? error.reason : 'failed';
      const wait = RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]! + Math.random() * SPREAD_MS;
      if (PATIENT.includes(problem) && Date.now() + wait < deadline) {
        this.timer = setTimeout(() => void this.attempt(trip, deadline, tries + 1), wait);
        return;
      }
      this.end();
      // Na verversen heb je misschien wel de goede versie, dus dan gaan we het nog eens proberen.
      if (problem !== 'version') this.tab.write(VISIT_KEY, undefined);
      this.actions.failed(problem, trip);
      this.actions.changed();
    }
  }
}
