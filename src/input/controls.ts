const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const MOVEMENT = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT]);

const MIN_PITCH = -0.45;
const MAX_PITCH = 1.15;
const BASE_SENSITIVITY = 0.0024;

/** Toetsenbord en muis. Staat stil zolang er een menu open is. */
export class Controls {
  yaw = 0;
  pitch = 0.24;
  sensitivity = 1;
  onPeck: () => void = () => {};
  onJump: () => void = () => {};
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
    window.addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('mousedown', () => {
      if (!this.active) return;
      this.dragging = true;
      this.lock();
    });
    window.addEventListener('mouseup', () => (this.dragging = false));
    window.addEventListener('mousemove', (event) => {
      if (!this.active || !(this.locked || this.dragging)) return;
      this.yaw -= event.movementX * BASE_SENSITIVITY * this.sensitivity;
      this.pitch += event.movementY * BASE_SENSITIVITY * this.sensitivity;
      this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch));
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) return;
      this.dragging = false;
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
    this.held.clear();
    this.dragging = false;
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

  /** Looprichting in de wereld, gezien vanuit de camera. */
  movement(): { moveX: number; moveZ: number } {
    if (!this.active) return { moveX: 0, moveZ: 0 };
    const axis = (plus: string[], minus: string[]) =>
      Number(plus.some((k) => this.held.has(k))) - Number(minus.some((k) => this.held.has(k)));
    const forward = axis(FORWARD, BACK);
    const right = axis(RIGHT, LEFT);
    const length = Math.hypot(forward, right) || 1;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return {
      moveX: (-sin * forward + cos * right) / length,
      moveZ: (-cos * forward - sin * right) / length,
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
    } else if (event.code === 'Escape') {
      event.preventDefault();
      this.onMenu();
    }
  }
}
