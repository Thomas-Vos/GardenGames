import { JoinError } from './guestRoom';
import type { OpenGarden } from './openGardens';

export const GARDENS_EVERY_MS = 12_000;

/** `failed`: de lijst antwoordt niet. Vlak na een overname duurt dat even. */
export type GardensFound = OpenGarden[] | 'checking' | 'failed';

/** Haalt de lijst op, maar alleen zolang iemand ernaar kijkt. */
export class GardenWatch {
  found: GardensFound = 'checking';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private round = 0;

  constructor(private readonly ask: () => Promise<OpenGarden[]>, private readonly onChange: () => void) {}

  open(): void {
    this.close();
    this.found = 'checking';
    void this.look(this.round);
  }

  close(): void {
    this.round++;
    clearTimeout(this.timer);
  }

  private async look(round: number): Promise<void> {
    const found = await gardensOrNone(this.ask).catch((): GardensFound => 'failed');
    if (round !== this.round) return;
    this.found = found;
    this.onChange();
    this.timer = setTimeout(() => void this.look(round), GARDENS_EVERY_MS);
  }
}

/** Zonder open tuinen is er ook geen lijst-houder. Dat is dus geen fout maar een lege lijst. */
export async function gardensOrNone(ask: () => Promise<OpenGarden[]>): Promise<OpenGarden[]> {
  try {
    return await ask();
  } catch (error) {
    if (error instanceof JoinError && error.reason === 'not-found') return [];
    throw error;
  }
}
