import type { HideInfo } from '../sim/hide';
import { isBlind, isSpectator } from '../net/room';
import { el, setText } from './dom';
import { clock } from './petrykHud';

/** Tijdens Hide & seek boven in beeld: de tijd en hoeveel dieren er nog verstopt zitten. Nooit waar. */
export class HideHud {
  readonly root = el('section', { className: 'petryk', hidden: true });
  private readonly time = el('strong', { className: 'time' });
  private readonly line = el('p');
  private readonly warning = el('p', { className: 'call', hidden: true });

  constructor() {
    this.time.setAttribute('role', 'timer');
    this.time.setAttribute('aria-label', 'Resterende tijd');
    this.root.append(this.time, this.line, this.warning);
  }

  update(round: HideInfo | null, selfId: number): void {
    // De zoeker heeft tijdens het verstoppen een eigen scherm.
    this.root.hidden = isBlind(round, selfId) || (round?.phase !== 'hiding' && round?.phase !== 'playing');
    if (!round) return;
    const { phase, timeLeft, seeker, found, hidden, caught, outside } = round;
    const left = `Nog ${hidden} van ${hidden + caught} verstopt`;
    setText(this.time, clock(timeLeft));
    this.time.classList.toggle('hurry', timeLeft <= (phase === 'hiding' ? 10 : 30));
    setText(this.line, isSpectator(round) ? (phase === 'hiding' ? 'De anderen verstoppen zich nu' : left)
      : phase === 'hiding' ? 'Ren het huis in en verstop je!'
      : seeker === selfId ? `Jij zoekt. ${left}`
      : found.includes(selfId) ? `Je bent gevonden en kijkt mee. ${left}`
      : `Blijf verstopt! ${left}`);
    this.warning.hidden = outside === null;
    setText(this.warning, `Terug naar binnen! Nog ${outside ?? 0}`);
  }
}
