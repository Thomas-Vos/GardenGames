import type { PetrykInfo } from '../sim/petryk';
import { el, setText } from './dom';

/** Waar iets is vanaf jou gezien, in radialen: 0 is recht vooruit en positief is rechts. */
export interface Directions {
  /** Naar het slablaadje, of null als jij het zelf hebt. */
  leaf: number | null;
  /** Naar het kindje, of null als het niet roept. */
  child: number | null;
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** De stand op volgorde, met de meeste punten bovenaan. */
export const ranking = ({ scores }: PetrykInfo) => [...scores].sort((a, b) => b.points - a.points);

/** Tijdens Petryk boven in beeld: de tijd, wie het blaadje heeft en of het kindje roept. */
export class PetrykHud {
  readonly root = el('section', { className: 'petryk', hidden: true });
  private readonly time = el('strong', { className: 'time' });
  private readonly leafArrow = arrow();
  private readonly leafText = el('span');
  private readonly childArrow = arrow();
  private readonly childText = el('span');
  private readonly call = el('p', { className: 'call', hidden: true }, this.childArrow, this.childText);

  constructor() {
    this.time.setAttribute('role', 'timer');
    this.time.setAttribute('aria-label', 'Resterende tijd');
    this.root.append(this.time, el('p', { className: 'leaf-line' }, this.leafArrow, this.leafText), this.call);
  }

  update(round: PetrykInfo | null, selfId: number, nameOf: (player: number) => string): void {
    this.root.hidden = round?.phase !== 'playing';
    if (!round) return;
    const { timeLeft, holder, callLeft } = round;
    const mine = holder === selfId;
    setText(this.time, clock(timeLeft));
    this.time.classList.toggle('hurry', timeLeft <= 30);
    setText(this.leafText, holder === null ? 'Het slablaadje ligt los' : mine ? 'Jij hebt het slablaadje!' : `${nameOf(holder)} heeft het slablaadje`);
    this.root.classList.toggle('mine', mine);
    this.call.hidden = callLeft === 0;
    setText(this.childText, mine ? `Ren naar het kindje: nog ${callLeft}` : `Het kindje roept: nog ${callLeft}`);
  }

  point({ leaf, child }: Directions): void {
    turn(this.leafArrow, leaf);
    turn(this.childArrow, child);
  }
}

export function arrow(): HTMLElement {
  const element = el('i', { className: 'arrow', hidden: true });
  element.setAttribute('aria-hidden', 'true');
  return element;
}

export function turn(element: HTMLElement, angle: number | null): void {
  element.hidden = angle === null;
  if (angle !== null) element.style.transform = `rotate(${angle.toFixed(2)}rad)`;
}
