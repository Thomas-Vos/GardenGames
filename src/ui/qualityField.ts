import { quality, tierOf, type Tier } from '../render/quality';
import { QUALITY_CHOICES, type QualityChoice } from '../settings';
import { el, setText } from './dom';
import type { UiActions, UiState } from './ui';

const NAMES: Record<QualityChoice, string> = { auto: 'Automatisch', laag: 'Laag', middel: 'Middel', hoog: 'Hoog' };
const ABOUT: Record<Tier, string> = {
  laag: 'Minder gras en eenvoudiger licht. Dit draait het soepelst.',
  middel: 'Met mooi licht, maar met minder gras en blad.',
  hoog: 'Alles staat aan. Hier is een snelle computer voor nodig.',
};

/** Wat er met je tuin of je ronde gebeurt als je de pagina opnieuw laadt. `host` is van wie de tuin is waar je nu bent. */
export function reloadCost({ isHost, round, trip, lobby, open }: UiState, host: string): string {
  if (trip) return '';
  if (!isHost) return `Je vliegt daarna vanzelf terug naar de tuin van ${host}.${round ? ' In deze ronde kijk je dan alleen nog mee.' : ''}`;
  const hasGuests = lobby.players.length > 1;
  return [
    round && (hasGuests ? 'De ronde stopt dan voor iedereen.' : 'Je ronde stopt dan.'),
    hasGuests && !round && 'Iedereen in je tuin is dan even weg.',
    open !== 'closed' && 'Je tuin is daarna weer dicht voor onbekenden.',
  ].filter(Boolean).join(' ');
}

/** De keuze voor hoe rijk het beeld is. De tuinen zijn er al voor gebouwd, dus een andere keuze zie je pas na opnieuw laden. */
export function qualityField({ changeSettings, reload }: Pick<UiActions, 'changeSettings' | 'reload'>, chosen: QualityChoice) {
  const choices = el('div', { className: 'choices' },
    ...QUALITY_CHOICES.map((choice) =>
      el('label', {},
        el('input', { type: 'radio', name: 'quality', value: choice, checked: choice === chosen, onchange: () => changeSettings({ quality: choice }) }),
        NAMES[choice],
      ),
    ),
  );
  choices.setAttribute('role', 'radiogroup');
  choices.setAttribute('aria-labelledby', 'quality');
  const note = el('p', { className: 'note' });
  note.setAttribute('aria-live', 'polite');
  const again = el('button', { type: 'button', onclick: reload }, 'Nu opnieuw laden');
  return {
    elements: [el('p', { id: 'quality', className: 'field' }, 'Beeldkwaliteit'), choices, note, again],
    update(state: UiState, host: string): void {
      const choice = state.settings.quality;
      const next = tierOf(choice);
      const needsReload = next !== quality().tier;
      const about = choice === 'auto' ? `Het spel kiest op dit apparaat ${NAMES[next]}.` : ABOUT[next];
      setText(note, needsReload ? `${about} Je ziet dit pas als het spel opnieuw laadt. ${reloadCost(state, host)}`.trim() : about);
      again.hidden = !needsReload;
    },
  };
}
