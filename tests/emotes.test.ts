import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Controls } from '../src/input/controls';
import { SLICES, WheelPointer, sliceAt } from '../src/input/wheelPointer';
import { garden } from '../src/maps/garden';
import { layout } from '../src/maps/layout';
import { GuestRoom } from '../src/net/guestRoom';
import { HostRoom } from '../src/net/hostRoom';
import { packPigeon, parseClientMessage, parseHostMessage } from '../src/net/protocol';
import { toPose, type Channel } from '../src/net/room';
import { createAnimal } from '../src/render/animals';
import type { AnimalModel, AnimalPose } from '../src/render/animals/animal';
import { ANIMALS, type AnimalKind } from '../src/sim/animals';
import { EMOTES, EMOTE_PAUSE, EMOTE_TIME, trickOf, type Emote } from '../src/sim/emotes';
import { NO_INPUT, STEP, spawnPigeon, stepPigeon, type PigeonInput, type PigeonState } from '../src/sim/pigeon';
import { isBathing, restInSand } from '../src/sim/sandBath';
import { fakeCanvas } from './fakeCanvas';

const film = (state: PigeonState, input: Partial<PigeonInput>, seconds: number) => {
  for (let t = 0; t < seconds - 1e-9; t += STEP) state = stepPigeon(state, { ...NO_INPUT, ...input }, garden);
  return state;
};
const rested = () => film(spawnPigeon(garden, 0), {}, 1);
const step = (state: PigeonState, input: Partial<PigeonInput>) => film(state, input, STEP);

describe('spelregels van een emote', () => {
  it.each(EMOTES)('emote %i begint stilstaand, duurt even en stopt vanzelf', (emote) => {
    let state = step(rested(), { emote });
    expect(state).toMatchObject({ emotes: 1, emote });
    state = film(state, {}, EMOTE_TIME[emote] - 0.2);
    expect(state.emote).toBe(emote);
    expect(film(state, {}, 0.4)).toMatchObject({ emotes: 1, emote: 0 });
  });

  it.each([['lopen', { moveX: 1 }], ['springen', { jump: true }], ['pikken', { peck: true }]] as [string, Partial<PigeonInput>][])('stopt meteen bij %s, en begint dan ook niet', (_, input) => {
    expect(step(step(rested(), { emote: 2 }), input).emote).toBe(0);
    expect(step(rested(), { ...input, emote: 2 })).toMatchObject({ emotes: 0, emote: 0 });
  });

  it('kan niet in de lucht of tijdens een pik', () => {
    expect(film(film(rested(), { jump: true }, 0.2), { emote: 1 }, 0.1).emotes).toBe(0);
    expect(step(step(rested(), { peck: true }), { emote: 1 }).emotes).toBe(0);
  });

  it('begrenst hoe vaak je kunt herhalen, ook als je steeds onderbreekt', () => {
    let state = rested();
    for (let i = 0; i < 90; i++) state = step(state, i % 2 ? { moveX: 0.01 } : { emote: 1 });
    expect(state.emotes).toBeGreaterThan(1);
    expect(state.emotes).toBeLessThanOrEqual(3 / EMOTE_PAUSE + 1);
  });

  it('verandert niets aan plek, richting of stamina', () => {
    const start = rested();
    for (const emote of EMOTES) {
      const { emotes: _a, emote: _b, emoteTime: _c, ...after } = film(step(start, { emote }), {}, 0.5);
      const { emotes: _d, emote: _e, emoteTime: _f, ...without } = film(step(start, {}), {}, 0.5);
      expect(after).toEqual(without);
    }
  });

  it('gaat voor het zandbad', () => {
    const { x, z } = layout.sandbox;
    const pose = { ...toPose(0, rested()), x, z, y: garden.terrain(x, z) };
    expect(isBathing(restInSand(5, 'rooster', pose, pose, pose.y, garden, STEP))).toBe(true);
    expect(restInSand(5, 'rooster', pose, { ...pose, emote: 1 }, pose.y, garden, STEP)).toBe(0);
  });

  it('heeft voor elk dier eigen gedrag', () => {
    const kinds = (trick: string) => ANIMALS.filter(({ kind }) => trickOf(kind) === trick).map(({ kind }) => kind);
    expect(kinds('wings')).toEqual(['pigeon', 'chicken-brown', 'chicken-white', 'chicken-black', 'rooster']);
    expect(kinds('ears')).toEqual(['rabbit-brown', 'rabbit-white', 'rabbit-dutch', 'rabbit-lop']);
    expect([kinds('tongue'), kinds('nose')]).toEqual([['frog'], ['hedgehog']]);
  });
});

describe('emotes over het netwerk', () => {
  const message = (emote: unknown) => ({ type: 'input', seq: 1, input: { ...NO_INPUT, emote } });

  it('de host neemt alleen 1 tot en met 4 aan', () => {
    for (const emote of EMOTES) expect(parseClientMessage(message(emote))).toEqual(message(emote));
    expect(parseClientMessage({ type: 'input', seq: 1, input: NO_INPUT })).toEqual({ type: 'input', seq: 1, input: NO_INPUT });
    for (const wrong of [0, 5, -1, 1.5, NaN, '1', true, null, [1], {}]) expect(parseClientMessage(message(wrong))).toBeNull();
  });

  it('een gast weigert onzin van de host', () => {
    const positions = (change: object) => parseHostMessage({ type: 'positions', ack: 0, stamina: null, pigeons: [{ ...packPigeon(1, spawnPigeon(garden, 1)), ...change }] });
    expect(positions({ emotes: 2, emote: 4, emoteTime: 0.1 })).toMatchObject({ pigeons: [{ emotes: 2, emote: 4, emoteTime: 0.1 }] });
    for (const wrong of [{ emotes: -1 }, { emotes: undefined }, { emote: 5 }, { emote: '1' }, { emoteTime: -1 }, { emoteTime: null }]) expect(positions(wrong)).toBeNull();
  });

  /** Een lijn met vertraging: berichten komen pas aan bij de volgende `deliver`. */
  function line() {
    const make = (): Channel & { inbox: unknown[] } => ({ inbox: [], send() {}, close() {}, onMessage: null, onClose: null });
    const [a, b] = [make(), make()];
    a.send = (sent) => void b.inbox.push(JSON.parse(JSON.stringify(sent)));
    b.send = (sent) => void a.inbox.push(JSON.parse(JSON.stringify(sent)));
    return { a, b, deliver: () => { for (const end of [a, b]) for (const sent of end.inbox.splice(0)) end.onMessage?.(sent); } };
  }

  async function together() {
    const host = new HostRoom(garden, 'Thomas');
    const lines = [line(), line()];
    const guests: GuestRoom[] = [];
    for (const { a, b, deliver } of lines) {
      host.accept(a);
      const joining = GuestRoom.join(b, garden, 'Gast');
      deliver();
      guests.push(await joining);
    }
    let now = 0;
    const run = (seconds: number, inputs: Partial<PigeonInput>[] = []) => {
      for (let t = 0; t < seconds - 1e-9; t += STEP) {
        now += STEP;
        [host, ...guests].forEach((room, i) => room.step({ ...NO_INPUT, ...inputs[i] }, now));
        for (const { deliver } of lines) deliver();
      }
    };
    run(1.2);
    const seen = (room: HostRoom | GuestRoom, id: number) => {
      const { emote, emotes } = room.poses(now, 1).find((pose) => pose.id === id)!;
      return [emotes, emote];
    };
    return { rooms: [host, ...guests], run, seen };
  }

  it.each([['de host', 0], ['een gast', 1]] as [string, number][])('iedereen ziet de emote van %s, en die zelf meteen', async (_, who) => {
    const { rooms, run, seen } = await together();
    run(STEP, Array.from({ length: 3 }, (__, i) => (i === who ? { emote: 2 as Emote } : {})));
    const { selfId } = rooms[who]!;
    expect(seen(rooms[who]!, selfId)).toEqual([1, 2]);
    run(0.5);
    for (const room of rooms) {
      expect(seen(room, selfId)).toEqual([1, 2]);
      for (const other of rooms) if (other.selfId !== selfId) expect(seen(room, other.selfId)).toEqual([0, 0]);
    }
    run(STEP, Array.from({ length: 3 }, (__, i) => (i === who ? { moveX: 0.5 } : {})));
    run(0.5);
    for (const room of rooms) expect(seen(room, selfId)).toEqual([1, 0]);
  });
});

describe('kiezen in het ronde menu', () => {
  it('verdeelt de cirkel in vijf even grote punten, met 1 bovenaan', () => {
    expect([sliceAt(0, -9), sliceAt(9, -3), sliceAt(5, 8), sliceAt(-5, 8), sliceAt(-9, -3)]).toEqual([1, 2, 3, 4, 5]);
    const counts = new Array<number>(SLICES + 1).fill(0);
    for (let degree = 0; degree < 360; degree++) counts[sliceAt(Math.sin(((degree + 0.5) * Math.PI) / 180), -Math.cos(((degree + 0.5) * Math.PI) / 180))]!++;
    expect(counts).toEqual([0, 72, 72, 72, 72, 72]);
  });

  it('kiest pas buiten het midden, en keert snel om na een grote veeg', () => {
    const pointer = new WheelPointer();
    expect(pointer.move(3, 3)).toBeNull();
    expect(pointer.move(900, -200)).toBe(2);
    expect(pointer.move(-130, 0)).toBe(5);
    pointer.reset();
    expect(pointer.move(2, 0)).toBeNull();
  });

  describe('met de besturing', () => {
    let doc: EventTarget & { pointerLockElement: unknown };
    let win: EventTarget;
    let canvas: EventTarget;
    let clock = 0;
    beforeEach(() => {
      clock = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      win = new EventTarget();
      canvas = Object.assign(new EventTarget(), { clientWidth: 800, requestPointerLock: vi.fn() });
      doc = Object.assign(new EventTarget(), { pointerLockElement: canvas as unknown, hidden: false, exitPointerLock: vi.fn() });
      vi.stubGlobal('window', win);
      vi.stubGlobal('document', doc);
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    const start = () => {
      const did: string[] = [];
      const wheel = {
        isOpen: false,
        move: () => did.push('wijs'), confirm: () => { did.push('kies'); wheel.isOpen = false; },
        pick: (slice: number) => { did.push(`kies ${slice}`); wheel.isOpen = false; }, close: () => { did.push('dicht'); wheel.isOpen = false; },
      };
      const controls = new Controls(canvas as HTMLCanvasElement);
      controls.look.face(0);
      controls.wheel = wheel;
      controls.onEmote = () => { did.push('open'); wheel.isOpen = true; };
      controls.onPeck = () => did.push('pik');
      controls.onJump = () => did.push('spring');
      controls.onMenu = controls.onUnlock = () => did.push('menu');
      const send = (target: EventTarget, type: string, details: object = {}) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), details));
      return { controls, did, wheel, send, key: (code: string) => send(win, 'keydown', { code }) };
    };

    it('stuurt muis en klik naar het menu, en laat je doorlopen', () => {
      const { controls, did, send, key } = start();
      key('KeyF');
      key('KeyW');
      send(win, 'mousemove', { movementX: 50, movementY: 0 });
      expect(controls.look.heading).toBe(0);
      expect(controls.movement().moveZ).toBeCloseTo(-1);
      key('KeyE');
      send(canvas, 'mousedown', { button: 0 });
      expect(did).toEqual(['open', 'wijs', 'kies']);
      send(canvas, 'mousedown', { button: 0 });
      expect(did.at(-1)).toBe('pik');
    });

    it('kiest met F en met de cijfers', () => {
      const { did, key } = start();
      for (const code of ['Digit2', 'KeyF', 'KeyF', 'KeyF', 'Digit3', 'KeyF', 'Numpad5']) key(code);
      expect(did).toEqual(['open', 'kies', 'open', 'kies 3', 'open', 'kies 5']);
    });

    it('sluit met Esc alleen dit menu, in welke volgorde de browser het ook meldt', () => {
      for (const order of [['toets', 'los'], ['los', 'toets'], ['los'], ['toets']]) {
        doc.pointerLockElement = canvas;
        const { did, send, key } = start();
        key('KeyF');
        did.length = 0;
        for (const event of order) {
          if (event === 'toets') key('Escape');
          else {
            doc.pointerLockElement = null;
            send(doc, 'pointerlockchange');
          }
        }
        expect(did.filter((what) => what !== 'open')).toEqual(['dicht']);
        clock += 1000;
        key('Escape');
        expect(did.at(-1)).toBe('menu');
        win = new EventTarget();
        doc = Object.assign(new EventTarget(), { pointerLockElement: canvas as unknown, hidden: false });
        vi.stubGlobal('window', win);
        vi.stubGlobal('document', doc);
      }
    });
  });
});

describe('beweging van het model', () => {
  beforeEach(() => vi.stubGlobal('document', { createElement: () => fakeCanvas() }));
  afterEach(() => vi.unstubAllGlobals());

  const DT = 1 / 60;
  const still: AnimalPose = { x: 0, y: 0, z: 0, yaw: 0.4, speed: 0, pecks: 0, emotes: 0, emote: 0 };
  /** Hoe elk onderdeel staat, zonder de tijd die altijd doorloopt. */
  const stance = (model: AnimalModel) => {
    const numbers: number[] = [];
    model.root.traverse((part) => {
      if (part instanceof THREE.Group) numbers.push(...part.position.toArray(), part.rotation.x, part.rotation.y, part.rotation.z, Number(part.visible));
    });
    return numbers;
  };
  const play = (model: AnimalModel, pose: AnimalPose, seconds: number) => {
    let most = 0;
    const rest = stance(model);
    for (let t = 0; t < seconds; t += DT) {
      model.update(pose, 0, DT);
      stance(model).forEach((value, i) => (most = Math.max(most, Math.abs(value - rest[i]!))));
    }
    return most;
  };
  const ready = (kind: AnimalKind) => {
    const model = createAnimal(kind);
    model.settle();
    play(model, still, 0.5);
    return model;
  };
  const expectRest = (model: AnimalModel, before: number[]) => stance(model).forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 2));

  it.each(ANIMALS.map(({ kind }) => kind))('%s beweegt bij elke emote en staat daarna weer net als eerst', (kind) => {
    const model = ready(kind);
    const before = stance(model);
    EMOTES.forEach((emote, i) => {
      expect(play(model, { ...still, emotes: i + 1, emote }, EMOTE_TIME[emote])).toBeGreaterThan(0.1);
      play(model, { ...still, emotes: i + 1 }, 1);
      expectRest(model, before);
      // En ook als hij halverwege stopt.
      play(model, { ...still, emotes: i + 1.5, emote }, EMOTE_TIME[emote] * 0.45);
      play(model, { ...still, emotes: i + 1.5 }, 1);
      expectRest(model, before);
    });
  });

  it('herkent emotes ook in de rustige stand', () => {
    for (const emote of EMOTES) {
      const model = ready('pigeon');
      model.calm = true;
      expect(play(model, { ...still, emotes: 1, emote }, EMOTE_TIME[emote])).toBeGreaterThan(0.1);
    }
  });

  it('begint niet halverwege voor wie later binnenkomt', () => {
    const model = createAnimal('frog');
    model.settle();
    model.update({ ...still, emotes: 3, emote: 4 }, 0, DT);
    const before = stance(model);
    play(model, { ...still, emotes: 3, emote: 4 }, 0.5);
    expectRest(model, before);
  });

  it('ligt na omvallen tijdens een emote net zo als anders', () => {
    for (const emote of EMOTES) {
      const [dancer, other] = [ready('rabbit-lop'), ready('rabbit-lop')];
      play(dancer, { ...still, emotes: 1, emote }, 0.6);
      for (const model of [dancer, other]) play(model, { ...still, dead: true }, 1);
      expectRest(dancer, stance(other));
    }
  });

  it('gaat door als het dier in een ander dier verandert, en eindigt gewoon', () => {
    const old = ready('pigeon');
    play(old, { ...still, emotes: 1, emote: 4 }, 0.6);
    const { y } = old.root.rotation;
    const next = createAnimal('hedgehog');
    next.takeOver(old);
    next.update({ ...still, emotes: 1, emote: 4 }, 0, DT);
    expect(Math.abs(next.root.rotation.y - y)).toBeLessThan(0.3);
    play(next, { ...still, emotes: 1 }, 1);
    expect(next.root.rotation.y).toBeCloseTo(still.yaw);
  });
});
