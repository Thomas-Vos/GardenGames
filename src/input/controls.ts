import { Look } from './look';
import { TouchPad } from './touchPad';

const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const SPRINT = ['ShiftLeft', 'ShiftRight'];
const MOVEMENT = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...SPRINT]);
const PLAY_KEYS = new Set([...MOVEMENT, 'KeyE', 'KeyQ', 'Space', 'Escape']);

const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;
const BASE_SENSITIVITY = 0.0024;
/** Vegen draait sneller dan de muis, want je duim komt minder ver. Een half scherm is ongeveer een halve draai. */
const TOUCH_SENSITIVITY = 0.0065;

/** De knoppen op een touchscherm. */
export type TouchButton = 'peck' | 'jump' | 'around';

/**
 * Toetsenbord, muis en touchscherm. De muis draait de duif en de camera samen. Met de
 * rechtermuisknop ingedrukt kijk je rond zonder dat je duif meedraait. Op een touchscherm loop je met je
 * linkerduim en stuur je met je rechter. Staat stil zolang er een menu open is.
 */
export class Controls {
  readonly look = new Look();
  readonly pad = new TouchPad();
  sensitivity = 1;
  onPeck: () => void = () => {};
  onJump: () => void = () => {};
  onSwitchShoulder: () => void = () => {};
  onMenu: () => void = () => {};
  /** De speler drukte op Esc terwijl de muis vastzat. */
  onUnlock: () => void = () => {};
  /** De speler ging over op aanraken, of juist terug naar muis en toetsenbord. */
  onTouchChange: () => void = () => {};

  private readonly held = new Set<string>();
  private active = true;
  private dragging = false;
  private releasing = false;
  /** Een telefoon of tablet begint met aanraken. Verder beslist wat je het laatst gebruikte. */
  private touching = matchMedia('(pointer: coarse)').matches;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (event) => this.keyDown(event));
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.release());
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('mousedown', (event) => {
      if (!this.active || this.touching) return;
      // Op een Mac is Ctrl met een klik hetzelfde als de rechtermuisknop.
      if (event.button === RIGHT_BUTTON || (event.button === LEFT_BUTTON && event.ctrlKey)) this.look.start();
      this.dragging = true;
      // De eerste klik pakt alleen de muis vast.
      if (!this.locked) this.lock();
      else if (event.button === LEFT_BUTTON && !event.ctrlKey) this.onPeck();
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === RIGHT_BUTTON || event.ctrlKey || event.buttons === 0) this.look.stop();
      if (event.buttons === 0) this.dragging = false;
    });
    window.addEventListener('mousemove', (event) => {
      if (!this.active || !(this.locked || this.dragging)) return;
      const scale = BASE_SENSITIVITY * this.sensitivity;
      this.look.turn(-event.movementX * scale, event.movementY * scale);
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) return;
      this.dragging = false;
      this.look.stop();
      if (!this.releasing) this.onUnlock();
      this.releasing = false;
    });
    this.listenToTouch();
  }

  /** Of de speler nu met een touchscherm speelt. */
  get usesTouch(): boolean {
    return this.touching;
  }

  /** Een knop werkt zodra je hem aanraakt. Schuif je door, dan stuur je met dezelfde duim. */
  addButton(element: HTMLElement, button: TouchButton): void {
    element.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (!this.active) return;
      this.setTouching(event.pointerType !== 'mouse');
      this.pad.press(event.pointerId, event.clientX, event.clientY, button === 'around' ? 'around' : 'steer', event.timeStamp / 1000);
      if (button === 'around') this.look.start();
      else if (button === 'peck') this.onPeck();
      else this.onJump();
    });
    keepTouch(element);
  }

  private listenToTouch(): void {
    const { canvas, pad } = this;
    keepTouch(canvas);
    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      event.preventDefault();
      this.setTouching(true);
      if (this.active) pad.touch(event.pointerId, event.clientX, event.clientY, canvas.clientWidth, event.timeStamp / 1000);
    });
    window.addEventListener('pointerdown', (event) => this.setTouching(event.pointerType !== 'mouse'));
    window.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') {
        // Een browser meldt soms een muis die niet bewogen heeft.
        if (event.movementX || event.movementY) this.setTouching(false);
        return;
      }
      const swipe = pad.move(event.pointerId, event.clientX, event.clientY);
      const scale = TOUCH_SENSITIVITY * this.sensitivity;
      if (swipe) this.look.turn(-swipe.dx * scale, swipe.dy * scale);
    });
    window.addEventListener('pointerup', (event) => {
      if (pad.lift(event.pointerId, event.timeStamp / 1000)) this.onPeck();
      this.fingerGone();
    });
    window.addEventListener('pointercancel', (event) => {
      pad.drop(event.pointerId);
      this.fingerGone();
    });
    // Een andere app of een vergrendeld scherm meldt niet altijd dat je vingers weg zijn.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.release();
    });
  }

  private fingerGone(): void {
    if (this.touching && !this.pad.isLookingAround) this.look.stop();
  }

  private setTouching(touching: boolean): void {
    if (touching === this.touching) return;
    this.touching = touching;
    this.release();
    if (touching && this.locked) this.unlock();
    this.onTouchChange();
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Zet de besturing uit zolang een menu open is. */
  setActive(active: boolean): void {
    this.active = active;
    this.release();
    if (!active && this.locked) this.unlock();
  }

  private unlock(): void {
    this.releasing = true;
    document.exitPointerLock();
  }

  /** Mag mislukken, bijvoorbeeld vlak na Esc. Slepen met de muis werkt dan nog. */
  lock(): void {
    if (this.touching) return;
    try {
      const result = this.canvas.requestPointerLock() as Promise<void> | undefined;
      result?.catch(() => {});
    } catch {
      // Niet ondersteund: slepen blijft werken.
    }
  }

  private release(): void {
    this.held.clear();
    this.pad.clear();
    this.dragging = false;
    this.look.stop();
  }

  /** Looprichting in de wereld, gezien vanuit de duif, en of hij rent. */
  movement(): { moveX: number; moveZ: number; sprint: boolean } {
    if (!this.active) return { moveX: 0, moveZ: 0, sprint: false };
    const axis = (plus: string[], minus: string[]) =>
      Number(plus.some((k) => this.held.has(k))) - Number(minus.some((k) => this.held.has(k)));
    const { walk } = this.pad;
    const forward = walk?.forward ?? axis(FORWARD, BACK);
    const right = walk?.right ?? axis(RIGHT, LEFT);
    // Twee toetsen samen is niet sneller, maar een half ingedrukte joystick mag wel langzamer.
    const length = Math.max(1, Math.hypot(forward, right));
    const sin = Math.sin(this.look.heading);
    const cos = Math.cos(this.look.heading);
    // Door afronding kan er net iets meer dan 1 uitkomen, en dat weigert de host.
    const limit = (move: number) => Math.min(1, Math.max(-1, move));
    return {
      moveX: limit((-sin * forward + cos * right) / length),
      moveZ: limit((-cos * forward - sin * right) / length),
      sprint: walk?.sprint ?? SPRINT.some((k) => this.held.has(k)),
    };
  }

  private keyDown(event: KeyboardEvent): void {
    if (!this.active || event.metaKey || event.ctrlKey || event.altKey) return;
    if (PLAY_KEYS.has(event.code)) this.setTouching(false);
    if (MOVEMENT.has(event.code)) {
      this.held.add(event.code);
      event.preventDefault();
    } else if (event.repeat) {
      return;
    } else if (event.code === 'KeyE') {
      event.preventDefault();
      this.onPeck();
    } else if (event.code === 'Space') {
      event.preventDefault();
      this.onJump();
    } else if (event.code === 'KeyQ') {
      event.preventDefault();
      this.onSwitchShoulder();
    } else if (event.code === 'Escape') {
      event.preventDefault();
      this.onMenu();
    }
  }
}

/** Voorkomt dat de browser zelf iets met de vinger doet: scrollen, zoomen, tekst kiezen of er alsnog een muisklik van maken. */
function keepTouch(element: HTMLElement): void {
  for (const type of ['touchstart', 'touchmove', 'touchend'] as const) {
    element.addEventListener(type, (event) => event.cancelable && event.preventDefault(), { passive: false });
  }
}
