import { animalName } from '../sim/animals';
import { HEARTS, type FighterInfo, type FreeForAllInfo } from '../sim/freeForAll';
import { isSpectator } from '../net/room';
import { el, setText } from './dom';
import { arrow, clock, turn } from './petrykHud';

export const heartsText = (hearts: number) => '♥'.repeat(hearts) + '♡'.repeat(Math.max(0, HEARTS - hearts));

/** Bij een AI-dier staat er altijd AI voor, zodat je het niet met een speler verwart. */
export function fighterName({ player, body }: FighterInfo, { animals }: FreeForAllInfo, nameOf: (player: number) => string): string {
  if (player !== null) return nameOf(player);
  const kind = animals.find(({ id }) => id === body)?.kind;
  return kind ? `AI ${animalName(kind)}` : 'AI-dier';
}

/** Tijdens Free for All boven in beeld: de tijd, je harten, hoeveel vechters er nog zijn en later de pijl. */
export class FreeForAllHud {
  readonly root = el('section', { className: 'petryk fight', hidden: true });
  private readonly time = el('strong', { className: 'time' });
  private readonly hearts = el('span', { className: 'hearts' });
  private readonly line = el('p', { className: 'count' });
  private readonly arrow = arrow();
  private readonly enemy = el('span');
  private readonly hunt = el('p', { className: 'call', hidden: true }, this.arrow, this.enemy);

  constructor() {
    this.time.setAttribute('role', 'timer');
    this.time.setAttribute('aria-label', 'Resterende tijd');
    this.hearts.setAttribute('role', 'img');
    this.root.append(el('p', {}, this.time, this.hearts), this.line, this.hunt);
  }

  update(round: FreeForAllInfo | null): void {
    this.root.hidden = round?.phase !== 'playing';
    if (!round) return;
    const { timeLeft, fighters, bodyId } = round;
    const own = fighters.find(({ body }) => body === bodyId)?.hearts ?? 0;
    setText(this.time, clock(timeLeft));
    this.time.classList.toggle('hurry', timeLeft <= 30);
    setText(this.hearts, heartsText(own));
    this.hearts.setAttribute('aria-label', `Jouw harten: ${own}`);
    this.hearts.hidden = own === 0;
    setText(this.line, `${own || isSpectator(round) ? '' : 'Je kijkt mee. '}Nog ${fighters.filter(({ hearts }) => hearts > 0).length} van ${fighters.length} over`);
  }

  /** Wijst naar de dichtstbijzijnde tegenstander, of naar niemand. */
  point(enemy: { name: string; angle: number } | null): void {
    this.hunt.hidden = enemy === null;
    if (!enemy) return;
    turn(this.arrow, enemy.angle);
    setText(this.enemy, enemy.name);
  }
}
