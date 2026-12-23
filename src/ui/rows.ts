import type { Presence } from '../net/friends';
import { isOwnVersion, type GardenStatus } from '../net/gardenStatus';
import { isWelcoming, type OpenGarden } from '../net/openGardens';
import { modeName } from '../sim/modes';
import { el, setText } from './dom';

const playersText = ({ players, max }: Pick<GardenStatus, 'players' | 'max'>) => `${players} van ${max} spelers`;

/** Wat er achter een vriend staat, en of je erheen kunt. */
export function presenceText(presence: Presence): { text: string; canJoin: boolean } {
  if (presence === 'checking') return { text: 'even kijken…', canJoin: false };
  if (presence === 'offline') return { text: 'offline', canJoin: false };
  if (presence === 'unknown') return { text: 'geen verbinding', canJoin: false };
  if (presence.away) return { text: 'online, op bezoek in een andere tuin', canJoin: false };
  if (!isOwnVersion(presence)) return { text: 'online, met een andere versie van het spel', canJoin: false };
  if (presence.players >= presence.max) return { text: `vol, ${playersText(presence)}`, canJoin: false };
  if (presence.playing) return { text: `speelt een ronde, ${playersText(presence)}. Je kijkt eerst mee`, canJoin: true };
  return { text: `online, ${playersText(presence)}`, canJoin: true };
}

/** Wat er achter een open tuin staat, en of je erheen kunt. */
export function gardenText(garden: OpenGarden): { text: string; canJoin: boolean } {
  const parts = [garden.mode && modeName(garden.mode), playersText(garden)];
  if (!isOwnVersion({ ...garden, away: false })) parts.push('andere versie van het spel');
  else if (garden.players >= garden.max) parts.push('vol');
  else if (garden.playing) parts.push('ronde bezig, je kijkt eerst mee');
  return { text: parts.filter(Boolean).join(', '), canJoin: isWelcoming(garden) };
}

/** Een regel met een naam, een toelichting en knoppen. */
export interface Row {
  key: string;
  name: string;
  note: string;
  isGood?: boolean;
  isDisabled?: boolean;
}

export interface RowButton {
  text: string;
  /** Voor wie het scherm laat voorlezen. */
  label?(row: Row): string;
  className: string;
  /** Blijft ook werken als de rij uit staat. */
  always?: boolean;
  onClick(row: Row, button: HTMLButtonElement): void;
}

/**
 * Een lijst die steeds ververst. Een rij blijft hetzelfde element, zodat je niet de knop kwijtraakt
 * waar je net op wilt tikken.
 */
export class RowList {
  readonly root = el('ul', { className: 'people' });
  private readonly shown = new Map<string, { row: Row; element: HTMLElement; name: HTMLElement; note: HTMLElement; buttons: HTMLButtonElement[] }>();

  constructor(private readonly buttons: RowButton[]) {}

  update(rows: Row[]): void {
    for (const [key, { element }] of this.shown) {
      if (rows.some((row) => row.key === key)) continue;
      element.remove();
      this.shown.delete(key);
    }
    for (const row of rows) {
      const entry = this.shown.get(row.key) ?? this.add(row);
      entry.row = row;
      setText(entry.name, row.name);
      setText(entry.note, row.note);
      entry.note.className = row.isGood ? 'online' : '';
      entry.buttons.forEach((button, index) => {
        const { always, label } = this.buttons[index]!;
        button.disabled = !always && row.isDisabled === true;
        if (label) button.setAttribute('aria-label', label(row));
      });
    }
  }

  private add(row: Row) {
    const name = el('b');
    const note = el('small');
    const buttons = this.buttons.map(({ text, className, onClick }): HTMLButtonElement => {
      const button: HTMLButtonElement = el('button', { type: 'button', className, onclick: () => onClick(this.shown.get(row.key)?.row ?? row, button) }, text);
      return button;
    });
    const element = el('li', {}, el('span', {}, name, note), ...buttons);
    this.root.append(element);
    const entry = { row, element, name, note, buttons };
    this.shown.set(row.key, entry);
    return entry;
  }
}
