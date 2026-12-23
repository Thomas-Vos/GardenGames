import type { TouchButton } from '../input/controls';
import { STICK_RADIUS, type Stick } from '../input/touchPad';
import { el, setText } from './dom';

/** De knoppen en de joystick op een touchscherm. */
export class TouchHud {
  readonly menu = el('button', { type: 'button', className: 'touch-menu' }, 'Menu');
  readonly buttons: ReadonlyMap<TouchButton, HTMLElement>;
  readonly root: HTMLElement;
  private readonly peck = thumbButton('peck', 'Pik');
  private readonly jump = thumbButton('jump', 'Spring');
  private readonly emote = thumbButton('emote', 'Emote');
  private readonly knob = el('i');
  private readonly stick = el('div', { className: 'stick', hidden: true }, this.knob);

  constructor(openMenu: () => void) {
    this.menu.onclick = openMenu;
    this.buttons = new Map([['peck', this.peck], ['jump', this.jump], ['emote', this.emote]]);
    this.stick.style.setProperty('--radius', `${STICK_RADIUS}px`);
    this.root = el('div', { className: 'touch-hud' }, this.stick, el('div', { className: 'thumb-buttons' }, this.jump, this.peck, this.emote), this.menu);
  }

  /** `steers` is onwaar als je dier vanzelf loopt, `watches` is waar als je eruit ligt en meekijkt. */
  update(steers: boolean, watches: boolean): void {
    this.root.classList.toggle('waiting', !steers);
    this.jump.hidden = this.emote.hidden = watches;
    setText(this.peck, watches ? 'Volgend dier' : 'Pik');
  }

  showStick(stick: Stick | null): void {
    this.stick.hidden = stick === null;
    if (!stick) return;
    this.stick.style.transform = `translate(${stick.x}px, ${stick.y}px)`;
    this.stick.classList.toggle('running', stick.running);
    this.knob.style.transform = `translate(${stick.dx}px, ${stick.dy}px)`;
  }
}

function thumbButton(kind: TouchButton, text: string): HTMLButtonElement {
  return el('button', { type: 'button', className: `thumb ${kind}` }, text);
}

/** In een menu mag je inzoomen om te lezen. Terug in het spel zou je dan vastzitten, dus dat zet dit recht. */
export function resetZoom(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta || (visualViewport?.scale ?? 1) <= 1.01) return;
  const { content } = meta;
  meta.content = `${content}, maximum-scale=1`;
  setTimeout(() => (meta.content = content), 300);
}

/** Houdt een venster boven het schermtoetsenbord, met het tekstvak waarin je typt in beeld. */
export function keepAboveKeyboard(dialog: HTMLElement): void {
  const screen = visualViewport;
  if (!screen) return;
  const place = () => {
    const typing = document.activeElement;
    // Zonder inzoomen is er alleen minder hoogte als er een toetsenbord staat.
    const keyboard = typing instanceof HTMLInputElement && dialog.contains(typing) && screen.scale < 1.01
      && document.documentElement.clientHeight - screen.height > 100;
    dialog.classList.toggle('typing', keyboard);
    if (!keyboard) return;
    dialog.style.setProperty('--typing-top', `${screen.offsetTop}px`);
    dialog.style.setProperty('--typing-height', `${screen.height}px`);
    typing.scrollIntoView({ block: 'center' });
  };
  screen.addEventListener('resize', place);
  // Een iPhone schuift de pagina soms pas daarna omhoog.
  screen.addEventListener('scroll', place);
  // Terug op zijn plek gaat het pas als het toetsenbord weg is. Anders verspringt een knop net als je erop tikt.
  dialog.addEventListener('focusin', (event) => event.target instanceof HTMLInputElement && place());
}
