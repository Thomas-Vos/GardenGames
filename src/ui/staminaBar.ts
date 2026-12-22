import { FULL, TIRED_UNTIL, type Stamina } from '../sim/stamina';
import { el, setText } from './dom';

/** Het balkje dat laat zien hoe lang jij nog kunt rennen. Van een ander zie je dit nooit. */
export class StaminaBar {
  private readonly fill = el('div', { className: 'fill' });
  private readonly text = el('span');
  private readonly bar = el('div', { className: 'bar' }, this.fill, el('div', { className: 'mark' }));
  readonly root = el('div', { className: 'stamina', hidden: true }, this.text, this.bar);

  constructor() {
    this.bar.setAttribute('role', 'meter');
    this.bar.setAttribute('aria-label', 'Rennen');
    this.bar.setAttribute('aria-valuemin', '0');
    this.bar.setAttribute('aria-valuemax', '100');
    this.bar.style.setProperty('--mark', `${(TIRED_UNTIL / FULL) * 100}%`);
  }

  /** Bij elk beeld. Zonder stamina is het balkje weg. */
  update(stamina: Stamina | null): void {
    this.root.hidden = stamina === null;
    if (!stamina) return;
    const share = stamina.left / FULL;
    this.fill.style.transform = `scaleX(${share.toFixed(3)})`;
    this.root.classList.toggle('tired', stamina.tired);
    this.root.classList.toggle('low', !stamina.tired && share < TIRED_UNTIL / FULL);
    setText(this.text, stamina.tired ? 'Buiten adem: wacht tot het streepje' : 'Rennen');
    const now = String(Math.round(share * 100));
    if (this.bar.getAttribute('aria-valuenow') !== now) this.bar.setAttribute('aria-valuenow', now);
  }
}
