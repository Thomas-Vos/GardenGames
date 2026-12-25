import type { GameMap } from '../maps/types';

/** Wat er op het bord staat terwijl je naar een andere tuin gaat. */
const ON_THE_WAY: Record<string, string> = {
  garden: 'Terug naar de achtertuin…',
  orchard: 'Op weg naar de boomgaard…',
  yard: 'Op weg naar de schuurtjestuin…',
  falcon: 'Op weg naar de Valkentuin…',
};
const HIDE_HOUSE = 'De deur van het huis gaat open…';

/** Wat er bij het opstarten gebeurt, vanaf welk deel van het balkje. */
const STARTING: readonly (readonly [from: number, text: string])[] = [
  [0, 'De tuin wordt wakker…'],
  [0.2, 'Het gras wordt gemaaid…'],
  [0.45, 'De dieren poetsen hun veren…'],
  [0.8, 'Het picknickkleed ligt klaar…'],
];
/** Het deel van het balkje dat al vol is als de tuin gebouwd is en de videokaart begint. */
const BUILT = 0.4;
/** Zo lang duurt het vervagen, in milliseconden. Dezelfde tijd staat in index.html. */
const FADE_MS = 450;

/**
 * Het laadscherm. Het staat in index.html, zodat je het al ziet voordat het spel zelf binnen is. Hier loopt het balkje vol
 * en vervaagt het als de tuin klaar is. Het komt terug als je naar een tuin gaat die nog gemaakt moet worden.
 */
export class LoadingScreen {
  private readonly text: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly fill: HTMLElement;
  private isFirst = true;
  private share = 0;
  private fading = 0;

  constructor(private readonly root: HTMLElement) {
    this.text = root.querySelector<HTMLElement>('p')!;
    this.bar = root.querySelector<HTMLElement>('[role="progressbar"]')!;
    this.fill = root.querySelector<HTMLElement>('i')!;
  }

  /** Wacht tot het scherm er echt staat. Het bouwen van de tuin houdt de browser daarna even bezig. */
  async painted(): Promise<void> {
    this.show(0.15);
    await new Promise<void>((done) => {
      requestAnimationFrame(() => setTimeout(done));
      // In een tabblad op de achtergrond wordt er niets getekend.
      setTimeout(done, 150);
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden && !this.fading;
  }

  /** `ready` is hoe ver de tuin is, van 0 tot 1. Bij 1 is hij klaar en verdwijnt het laadscherm. Zegt of dat nu voor het eerst is. */
  update(ready: number): boolean {
    this.show(this.isFirst ? BUILT + (1 - BUILT) * ready : ready);
    if (ready < 1) return false;
    const { isFirst } = this;
    this.isFirst = false;
    document.documentElement.classList.remove('loading');
    this.root.classList.add('done');
    this.fading = window.setTimeout(() => {
      this.root.hidden = true;
      this.fading = 0;
    }, FADE_MS);
    return isFirst;
  }

  /** Het spel start niet. Dan moet je de melding kunnen lezen. */
  stop(): void {
    this.root.hidden = true;
    document.documentElement.classList.remove('loading');
  }

  /** Je gaat naar een andere tuin. */
  travel({ id, hide }: GameMap): void {
    if (this.isFirst) return;
    clearTimeout(this.fading);
    this.fading = 0;
    this.share = 0;
    this.root.hidden = false;
    this.root.classList.remove('done');
    this.root.classList.add('again');
    this.text.textContent = hide ? HIDE_HOUSE : (ON_THE_WAY[id] ?? 'De tuin wordt klaargemaakt…');
    this.show(0.05);
  }

  private show(share: number): void {
    // Het balkje loopt nooit terug.
    this.share = Math.max(this.share, share);
    this.fill.style.transform = `scaleX(${this.share.toFixed(3)})`;
    this.bar.setAttribute('aria-valuenow', String(Math.round(this.share * 100)));
    if (this.isFirst) this.text.textContent = STARTING.findLast(([from]) => this.share >= from)![1];
  }
}
