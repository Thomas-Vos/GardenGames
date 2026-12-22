import { Look } from './look';

const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const SPRINT = ['ShiftLeft', 'ShiftRight'];
const MOVEMENT = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...SPRINT]);

const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;
const BASE_SENSITIVITY = 0.0024;

/**
 * Toetsenbord en muis. De muis draait de duif en de camera samen. Met de
 * rechtermuisknop ingedrukt kijk je rond zonder dat je duif meedraait. Staat stil zolang er een menu open is.
 */
export class Controls {
  readonly look = new Look();
  sensitivity = 1;
  onPeck: () => void = () => {};
  onJump: () => void = () => {};
  onSwitchShoulder: () => void = () => {};
  onMenu: () => void = () => {};
  /** De speler drukte op Esc terwijl de muis vastzat. */
  onUnlock: () => void = () => {};

  private readonly held = new Set<string>();
  private active = true;
  private dragging = false;
  private releasing = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (event) => this.keyDown(event));
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.release());
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('mousedown', (event) => {
      if (!this.active) return;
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
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Zet de besturing uit zolang een menu open is. */
  setActive(active: boolean): void {
    this.active = active;
    this.release();
    if (!active && this.locked) {
      this.releasing = true;
      document.exitPointerLock();
    }
  }

  /** Mag mislukken, bijvoorbeeld vlak na Esc. Slepen met de muis werkt dan nog. */
  lock(): void {
    try {
      const result = this.canvas.requestPointerLock() as Promise<void> | undefined;
      result?.catch(() => {});
    } catch {
      // Niet ondersteund: slepen blijft werken.
    }
  }

  private release(): void {
    this.held.clear();
    this.dragging = false;
    this.look.stop();
  }

  /** Looprichting in de wereld, gezien vanuit de duif, en of hij rent. */
  movement(): { moveX: number; moveZ: number; sprint: boolean } {
    if (!this.active) return { moveX: 0, moveZ: 0, sprint: false };
    const axis = (plus: string[], minus: string[]) =>
      Number(plus.some((k) => this.held.has(k))) - Number(minus.some((k) => this.held.has(k)));
    const forward = axis(FORWARD, BACK);
    const right = axis(RIGHT, LEFT);
    const length = Math.hypot(forward, right) || 1;
    const sin = Math.sin(this.look.heading);
    const cos = Math.cos(this.look.heading);
    return {
      moveX: (-sin * forward + cos * right) / length,
      moveZ: (-cos * forward - sin * right) / length,
      sprint: SPRINT.some((k) => this.held.has(k)),
    };
  }

  private keyDown(event: KeyboardEvent): void {
    if (!this.active || event.metaKey || event.ctrlKey || event.altKey) return;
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
