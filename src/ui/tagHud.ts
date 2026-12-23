import { isWaiting } from '../net/room';
import type { TagInfo, TagScore } from '../sim/tag';
import { el, setText } from './dom';
import { clock } from './petrykHud';

/** Zo lang staat er groot in beeld dat jij de tikker bent. */
const SHOUT_MS = 2500;

type NameOf = (player: number) => string;

export const tagSeconds = ({ seconds }: TagScore) => (seconds === 1 ? '1 seconde' : `${seconds} seconden`);

/** Wat er boven een speler staat. De kleur alleen is niet genoeg om de tikker te herkennen. */
export function tagLabel({ tagger, safe }: TagInfo, player: number, name: string): { text: string; look?: 'seeker' } {
  if (player === tagger) return { text: `${name}: tikker!`, look: 'seeker' };
  return { text: player === safe ? `${name} (nog veilig)` : name };
}

/** De melding als er een andere tikker is. Ben je het zelf, dan staat dat al groot in beeld. */
export function tagNews(before: TagInfo | null, after: TagInfo, selfId: number, nameOf: NameOf): string | null {
  const { tagger } = after;
  if (after.phase !== 'playing' || tagger === null || tagger === selfId || tagger === (before?.tagger ?? null)) return null;
  const name = nameOf(tagger);
  if (after.headStart > 0) return `${name} is de tikker. Ren weg!`;
  if (after.safe === selfId) return `Je hebt ${name} getikt. Ren weg!`;
  return `${name} is nu de tikker`;
}

/** Tijdens Tikkertje boven in beeld: de tijd en wie de tikker is. En groot midden in beeld als jij het wordt. */
export class TagHud {
  readonly root = el('section', { className: 'petryk tag', hidden: true });
  private readonly time = el('strong', { className: 'time' });
  private readonly line = el('p');
  private readonly note = el('p', { className: 'call', hidden: true });
  private readonly shoutNote = el('span');
  readonly shout = el('p', { className: 'tag-shout', hidden: true }, el('strong', {}, 'Jij bent de tikker!'), this.shoutNote);
  private wasTagger = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.time.setAttribute('role', 'timer');
    this.time.setAttribute('aria-label', 'Resterende tijd');
    this.shout.setAttribute('role', 'status');
    this.root.append(this.time, this.line, this.note);
  }

  update(round: TagInfo | null, selfId: number, nameOf: NameOf): void {
    this.root.hidden = round?.phase !== 'playing';
    const isTagger = round?.phase === 'playing' && round.tagger === selfId;
    this.root.classList.toggle('it', isTagger);
    this.callOut(isTagger, isWaiting(round, selfId));
    if (!round) return;
    const { timeLeft, tagger, headStart, wait } = round;
    setText(this.time, clock(timeLeft));
    this.time.classList.toggle('hurry', timeLeft <= 30);
    setText(this.line, isTagger ? 'Jij bent de tikker!' : `${tagger === null ? 'Iemand' : nameOf(tagger)} is de tikker`);
    this.note.hidden = headStart === 0 && !(isTagger && wait > 0);
    setText(this.note, headStart === 0 ? `Tikken kan over ${wait}` : isTagger ? `Lopen kan over ${headStart}` : `De tikker wacht nog ${headStart}`);
    setText(this.shoutNote, headStart ? `Blijf staan: de anderen krijgen ${headStart} ${headStart === 1 ? 'seconde' : 'seconden'} voorsprong` : 'Pik vlak bij een ander om die te tikken');
  }

  /** Blijft staan zolang je nog moet wachten, en anders even. */
  private callOut(isTagger: boolean, waits: boolean): void {
    if (isTagger && (waits || !this.wasTagger)) {
      this.shout.hidden = false;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => (this.shout.hidden = true), SHOUT_MS);
    }
    if (!isTagger) this.shout.hidden = true;
    this.wasTagger = isTagger;
  }
}
