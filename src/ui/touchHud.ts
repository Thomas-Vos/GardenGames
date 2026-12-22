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
  private readonly around = thumbButton('around', 'Kijk rond');
  private readonly knob = el('i');
  private readonly stick = el('div', { className: 'stick', hidden: true }, this.knob);

  constructor(openMenu: () => void) {
    this.menu.onclick = openMenu;
    this.buttons = new Map([['peck', this.peck], ['jump', this.jump], ['around', this.around]]);
    this.stick.style.setProperty('--radius', `${STICK_RADIUS}px`);
    this.root = el('div', { className: 'touch-hud' }, this.stick, el('div', { className: 'thumb-buttons' }, this.around, this.jump, this.peck), this.menu);
  }

  /** `steers` is onwaar als je dier vanzelf loopt, `watches` is waar als je eruit ligt en meekijkt. */
  update(steers: boolean, watches: boolean): void {
    this.root.classList.toggle('waiting', !steers);
    this.jump.hidden = watches;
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

/** Op een telefoon verdwijnen zo de balken van de browser. Een iPhone kan dit niet. */
export const canFillScreen = () => document.fullscreenEnabled === true;

export async function toggleFullScreen(): Promise<void> {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // Niet elke browser kan dit, en TypeScript kent het daarom niet overal.
    await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // Mag of kan niet: dan speel je gewoon verder zoals het was.
  }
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
    const keyboard = typing instanceof HTMLInputElement && dialog.contains(typing) && screen.scale < 1.01 && innerHeight - screen.height > 100;
    dialog.classList.toggle('typing', keyboard);
    if (!keyboard) return;
    dialog.style.setProperty('--typing-top', `${screen.offsetTop}px`);
    dialog.style.setProperty('--typing-height', `${screen.height}px`);
    typing.scrollIntoView({ block: 'center' });
  };
  screen.addEventListener('resize', place);
  dialog.addEventListener('focusin', place);
  dialog.addEventListener('focusout', () => dialog.classList.remove('typing'));
}
