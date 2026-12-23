import type { FriendRow, Presence } from '../net/friends';
import { isOwnVersion } from '../net/gardenStatus';
import { el, setText } from './dom';

/** Wat er achter een vriend staat, en of je erheen kunt. */
export function presenceText(presence: Presence): { text: string; canJoin: boolean } {
  if (presence === 'checking') return { text: 'even kijken…', canJoin: false };
  if (presence === 'offline') return { text: 'offline', canJoin: false };
  if (presence === 'unknown') return { text: 'geen verbinding', canJoin: false };
  if (presence.away) return { text: 'online, op bezoek in een andere tuin', canJoin: false };
  const players = `${presence.players} van ${presence.max} spelers`;
  if (!isOwnVersion(presence)) return { text: 'online, met een andere versie van het spel', canJoin: false };
  if (presence.players >= presence.max) return { text: `vol, ${players}`, canJoin: false };
  if (presence.playing) return { text: `speelt een ronde, ${players}`, canJoin: false };
  return { text: `online, ${players}`, canJoin: true };
}

interface Row {
  element: HTMLElement;
  go: HTMLButtonElement;
  name: HTMLElement;
  note: HTMLElement;
}

/** De rijen met vrienden. Een rij blijft hetzelfde element, zodat je niet de knop kwijtraakt waar je net op wilt tikken. */
export class FriendList {
  readonly root = el('ul', { className: 'people' });
  private readonly rows = new Map<string, Row>();

  constructor(private readonly actions: { go(friend: FriendRow, button: HTMLButtonElement): void; forget(friend: FriendRow): void }) {}

  update(friends: FriendRow[], busy: boolean): void {
    for (const [code, { element }] of this.rows) {
      if (friends.some((friend) => friend.code === code)) continue;
      element.remove();
      this.rows.delete(code);
    }
    for (const friend of friends) {
      const { name, note, go } = this.rows.get(friend.code) ?? this.add(friend);
      const { text, canJoin } = presenceText(friend.presence);
      setText(name, friend.name);
      setText(note, text);
      note.className = canJoin ? 'online' : '';
      go.disabled = !canJoin || busy;
    }
  }

  private add(friend: FriendRow): Row {
    const name = el('b');
    const note = el('small');
    const go: HTMLButtonElement = el('button', { type: 'button', className: 'main', onclick: () => this.actions.go(friend, go) }, 'Ga erheen');
    const forget = el('button', { type: 'button', className: 'quiet', title: 'Haal uit de lijst', onclick: () => this.actions.forget(friend) }, '✕');
    forget.setAttribute('aria-label', `Haal ${friend.name} uit de lijst`);
    const element = el('li', {}, el('span', {}, name, note), go, forget);
    this.root.append(element);
    const row = { element, go, name, note };
    this.rows.set(friend.code, row);
    return row;
  }
}
