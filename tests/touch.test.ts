import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Controls } from '../src/input/controls';
import { STICK_RADIUS, TouchPad } from '../src/input/touchPad';
import { Sharpness } from '../src/render/sharpness';

const WIDTH = 800;

describe('joystick', () => {
  const push = (dx: number, dy: number) => {
    const pad = new TouchPad();
    pad.touch(1, 200, 300, WIDTH, 0);
    pad.move(1, 200 + dx * STICK_RADIUS, 300 + dy * STICK_RADIUS);
    return pad.walk!;
  };

  it('verschijnt waar je de linkerhelft aanraakt', () => {
    const pad = new TouchPad();
    expect(pad.walk).toBeNull();
    pad.touch(1, 120, 250, WIDTH, 0);
    expect(pad.stick).toMatchObject({ x: 120, y: 250, dx: 0, dy: 0 });
  });

  it('laat je stilstaan zolang je duim alleen trilt', () => {
    expect(push(0.1, 0.1)).toEqual({ forward: 0, right: 0, sprint: false });
  });

  it('wijst de kant op waar je duim heen gaat', () => {
    expect(push(0, -1).forward).toBeCloseTo(1);
    expect(push(0, 1).forward).toBeCloseTo(-1);
    expect(push(1, 0).right).toBeCloseTo(1);
    const { forward, right } = push(0.7, -0.7);
    expect(forward).toBeCloseTo(Math.SQRT1_2);
    expect(right).toBeCloseTo(Math.SQRT1_2);
  });

  it('loopt traploos sneller, en al ruim voor de ring op volle snelheid', () => {
    const [slow, half, full] = [0.3, 0.5, 0.75].map((dy) => push(0, -dy).forward);
    expect(slow).toBeGreaterThan(0);
    expect(half).toBeGreaterThan(slow!);
    expect(half).toBeLessThan(1);
    expect(full).toBe(1);
  });

  it('rent pas voorbij de ring, en wisselt niet steeds op de grens', () => {
    const pad = new TouchPad();
    pad.touch(1, 200, 300, WIDTH, 0);
    const at = (dy: number) => {
      pad.move(1, 200, 300 - dy * STICK_RADIUS);
      return pad.walk!.sprint;
    };
    expect([1, 1.25, 1.4, 1.25, 1.1, 1.25].map(at)).toEqual([false, false, true, true, false, false]);
  });

  it('schuift mee met je duim, zodat je snel omkeert', () => {
    const pad = new TouchPad();
    pad.touch(1, 100, 100, WIDTH, 0);
    pad.move(1, 100, 400);
    pad.move(1, 100, 400 - 3 * STICK_RADIUS);
    expect(pad.walk!.forward).toBeGreaterThan(0.9);
  });
});

describe('vingers', () => {
  it('laat je tegelijk lopen en sturen', () => {
    const pad = new TouchPad();
    pad.touch(1, 100, 300, WIDTH, 0);
    pad.touch(2, 700, 200, WIDTH, 0);
    expect(pad.move(1, 100, 250)).toBeNull();
    expect(pad.move(2, 720, 195)).toEqual({ dx: 20, dy: -5 });
    expect(pad.walk!.forward).toBe(1);
    pad.lift(2, 1);
    expect(pad.walk!.forward).toBe(1);
    pad.lift(1, 1);
    expect(pad.walk).toBeNull();
  });

  it('maakt van een tweede vinger links geen tweede joystick', () => {
    const pad = new TouchPad();
    pad.touch(1, 100, 300, WIDTH, 0);
    pad.touch(2, 200, 300, WIDTH, 0);
    expect(pad.move(2, 210, 300)).toEqual({ dx: 10, dy: 0 });
    expect(pad.stick!.x).toBe(100);
  });

  it('onderscheidt een tik van een veeg', () => {
    const tap = (steps: number[], seconds: number, x = 600) => {
      const pad = new TouchPad();
      pad.touch(1, x, 200, WIDTH, 10);
      for (const step of steps) pad.move(1, x + step, 200);
      return pad.lift(1, 10 + seconds);
    };
    expect(tap([], 0.1)).toBe(true);
    expect(tap([4], 0.1)).toBe(true);
    expect(tap([40], 0.1)).toBe(false);
    expect(tap([20, 0], 0.1)).toBe(false);
    expect(tap([], 0.6)).toBe(false);
    expect(tap([], 0.1, 100)).toBe(false);
  });

  it('ziet een afgebroken vinger nooit als tik', () => {
    const pad = new TouchPad();
    pad.touch(1, 600, 200, WIDTH, 0);
    pad.drop(1);
    expect(pad.lift(1, 0.1)).toBe(false);
  });
});

describe('besturing', () => {
  let canvas: EventTarget & { clientWidth: number; requestPointerLock: () => void };
  let doc: EventTarget & { pointerLockElement: EventTarget | null; hidden: boolean; exitPointerLock: () => void };
  let win: EventTarget;
  let coarse = false;

  const send = (target: EventTarget, type: string, details: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), details);
    Object.defineProperty(event, 'timeStamp', { value: 0 });
    target.dispatchEvent(event);
    // In een browser komt elke gebeurtenis ook bij het venster aan.
    if (target !== win) {
      const above = Object.assign(new Event(type), details);
      Object.defineProperty(above, 'timeStamp', { value: 0 });
      win.dispatchEvent(above);
    }
    return event;
  };
  const finger = (type: string, pointerId: number, clientX: number, clientY: number, target: EventTarget = canvas) =>
    send(target, type, { pointerType: 'touch', pointerId, clientX, clientY });
  const start = () => {
    const controls = new Controls(canvas as unknown as HTMLCanvasElement);
    controls.look.face(0);
    const did: string[] = [];
    controls.onPeck = () => did.push('pik');
    controls.onJump = () => did.push('spring');
    return { controls, did };
  };

  const expectStill = (controls: Controls) => {
    const { moveX, moveZ, sprint } = controls.movement();
    expect(Math.hypot(moveX, moveZ)).toBe(0);
    expect(sprint).toBe(false);
  };

  beforeEach(() => {
    coarse = false;
    win = new EventTarget();
    canvas = Object.assign(new EventTarget(), { clientWidth: WIDTH, requestPointerLock: vi.fn(() => void (doc.pointerLockElement = canvas)) });
    doc = Object.assign(new EventTarget(), { pointerLockElement: null, hidden: false, exitPointerLock: vi.fn(() => void (doc.pointerLockElement = null)) });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('blijft met muis en toetsenbord zoals het was', () => {
    const { controls, did } = start();
    const mouse = { pointerType: 'mouse', button: 0, buttons: 1 };
    send(canvas, 'pointerdown', mouse);
    send(canvas, 'mousedown', mouse);
    expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
    expect(did).toEqual([]);
    send(canvas, 'mousedown', mouse);
    expect(did).toEqual(['pik']);
    send(win, 'mousemove', { movementX: 100, movementY: 0 });
    expect(controls.look.heading).toBeCloseTo(-0.24);
    controls.look.face(0);
    for (const code of ['KeyW', 'KeyD', 'ShiftLeft']) send(win, 'keydown', { code });
    const { moveX, moveZ, sprint } = controls.movement();
    expect([moveX, moveZ, sprint]).toEqual([expect.closeTo(Math.SQRT1_2), expect.closeTo(-Math.SQRT1_2), true]);
    expect(controls.usesTouch).toBe(false);
  });

  it('loopt, stuurt en springt met drie vingers tegelijk', () => {
    const { controls, did } = start();
    const jump = new EventTarget();
    controls.addButton(jump as HTMLElement, 'jump');
    finger('pointerdown', 1, 100, 300);
    finger('pointermove', 1, 100, 200, win);
    finger('pointerdown', 2, 600, 200);
    finger('pointermove', 2, 700, 200, win);
    finger('pointerdown', 3, 750, 350, jump);
    expect(did).toEqual(['spring']);
    expect(controls.look.heading).toBeCloseTo(-0.65);
    expect(controls.movement()).toMatchObject({ sprint: true });
    controls.look.face(0);
    expect(controls.movement().moveZ).toBeCloseTo(-1);
    // Met dezelfde duim kun je na het springen doorsturen, en loslaten is geen pik.
    finger('pointermove', 3, 760, 350, win);
    expect(controls.look.heading).toBeCloseTo(-0.065);
    finger('pointerup', 3, 760, 350);
    expect(did).toEqual(['spring']);
  });

  it('pikt met een tik rechts, en pakt nooit de muis vast', () => {
    const { controls, did } = start();
    expect(finger('pointerdown', 1, 600, 200).defaultPrevented).toBe(true);
    send(canvas, 'mousedown', { button: 0, buttons: 1 });
    finger('pointerup', 1, 600, 200);
    controls.lock();
    expect(did).toEqual(['pik']);
    expect(canvas.requestPointerLock).not.toHaveBeenCalled();
  });

  it('doet niets met de rechtermuisknop, en laat ook geen menu van de browser zien', () => {
    const { controls, did } = start();
    // Op een Mac is Ctrl met een klik hetzelfde.
    for (const press of [{ button: 2, buttons: 2 }, { button: 0, buttons: 1, ctrlKey: true }]) {
      send(canvas, 'mousedown', { pointerType: 'mouse', ...press });
      send(win, 'mousemove', { movementX: 100, movementY: 0 });
      send(win, 'mouseup', { ...press, buttons: 0 });
    }
    expect(send(canvas, 'contextmenu', {}).defaultPrevented).toBe(true);
    expect(controls.look.heading).toBe(0);
    expect(did).toEqual([]);
    expect(canvas.requestPointerLock).not.toHaveBeenCalled();
  });

  it.each([
    ['het systeem de vinger overneemt', () => finger('pointercancel', 1, 100, 200)],
    ['je naar een andere app gaat', () => { doc.hidden = true; send(doc, 'visibilitychange'); }],
    ['het venster de aandacht verliest', () => send(win, 'blur')],
  ])('blijft niet doorlopen als %s', (_name, interrupt) => {
    const { controls } = start();
    finger('pointerdown', 1, 100, 300);
    finger('pointermove', 1, 100, 200, win);
    expect(controls.movement().sprint).toBe(true);
    interrupt();
    expectStill(controls);
  });

  it('staat stil in een menu, ook als je vinger nog op het scherm ligt', () => {
    const { controls, did } = start();
    finger('pointerdown', 1, 100, 300);
    finger('pointermove', 1, 100, 200, win);
    controls.setActive(false);
    finger('pointerdown', 2, 600, 200);
    finger('pointerup', 2, 600, 200);
    controls.setActive(true);
    finger('pointermove', 1, 100, 150, win);
    expectStill(controls);
    expect(did).toEqual([]);
  });

  it('wisselt tussen aanraken en muis of toetsenbord', () => {
    coarse = true;
    const { controls } = start();
    const seen: boolean[] = [];
    controls.onTouchChange = () => seen.push(controls.usesTouch);
    expect(controls.usesTouch).toBe(true);
    send(win, 'pointermove', { pointerType: 'mouse', movementX: 0, movementY: 0 });
    expect(controls.usesTouch).toBe(true);
    send(win, 'pointermove', { pointerType: 'mouse', movementX: 3, movementY: 0 });
    finger('pointerdown', 1, 100, 300);
    send(win, 'keydown', { code: 'KeyW' });
    expect(seen).toEqual([false, true, false]);
    expect(controls.movement().moveZ).toBeCloseTo(-1);
  });

  it('stuurt nooit meer dan 1 door, anders weigert de host de invoer', () => {
    const { controls } = start();
    for (let i = 0; i < 400; i++) {
      controls.look.face(i * 0.0173);
      finger('pointerdown', 1, 300, 300);
      finger('pointermove', 1, 300 + Math.cos(i) * 60, 300 + Math.sin(i) * 60, win);
      const { moveX, moveZ } = controls.movement();
      expect(Math.max(Math.abs(moveX), Math.abs(moveZ))).toBeLessThanOrEqual(1);
      finger('pointerup', 1, 0, 0);
    }
  });
});

describe('scherpte op een telefoon', () => {
  const play = (sharpness: Sharpness, dt: number, frames = 600) => {
    for (let i = 0; i < frames; i++) sharpness.frame(dt);
    return sharpness.ratio;
  };

  it('blijft scherp zolang het vloeiend gaat, ook in de spaarstand', () => {
    expect(play(new Sharpness(3), 1 / 60)).toBe(2);
    expect(play(new Sharpness(3), 1 / 30)).toBe(2);
  });

  it('tekent grover als het hapert, tot een ondergrens', () => {
    expect(play(new Sharpness(3), 0.06, 90)).toBe(1.5);
    expect(play(new Sharpness(3), 0.06)).toBe(1.15);
    expect(play(new Sharpness(1), 0.06)).toBe(1);
  });
});
