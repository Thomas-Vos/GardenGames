import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GardenSounds, type Creature } from '../src/audio/gardenSounds';
import type { Ear, Heard } from '../src/audio/hearing';
import { Sounds } from '../src/audio/sounds';
import { MOMENTS, type Moment, type Recording } from '../src/audio/voices/recording';
import { garden, layout } from '../src/maps/garden';
import { orchard } from '../src/maps/orchard';
import type { GameMap } from '../src/maps/types';
import { HostRoom } from '../src/net/hostRoom';
import { PROTOCOL_VERSION } from '../src/net/protocol';
import { NO_EMOTE } from '../src/sim/emotes';
import { kindOf, toPose, type Channel } from '../src/net/room';
import { ANIMALS, type AnimalKind } from '../src/sim/animals';
import { Bot } from '../src/sim/bot';
import type { ImpostorRound } from '../src/sim/impostor';
import { NO_INPUT, STEP, stepPigeon, type PigeonState } from '../src/sim/pigeon';
import { ROUND_ANIMALS } from '../src/sim/round';
import { seeded } from './seeded';

// Een nagebootste geluidskaart die opschrijft wat er begint te klinken.

interface Played {
  time: number;
  kind?: AnimalKind;
  moment: Moment | 'land' | 'hit' | 'angry';
  gain?: number;
  pan?: number;
}

let clock = 0;
let log: Played[] = [];
let sources: FakeSource[] = [];
const active = () => sources.filter((source) => source.end > clock);
const SOUND_SECONDS = 0.5;

class FakeParam {
  constructor(public value = 0) {}
  setTargetAtTime(value: number) { this.value = value; }
  setValueAtTime(value: number) { this.value = value; }
  exponentialRampToValueAtTime(value: number) { this.value = value; }
  cancelScheduledValues() {}
}
class FakeNode {
  next: FakeNode | null = null;
  gain: FakeParam;
  pan: FakeParam;
  frequency = new FakeParam();
  constructor(_: unknown, options: { gain?: number; pan?: number } = {}) {
    this.gain = new FakeParam(options.gain ?? 1);
    this.pan = new FakeParam(options.pan);
  }
  connect(node: FakeNode) { return (this.next = node); }
  start() {}
  stop() {}
}
class FakeSource extends FakeNode {
  onended: (() => void) | null = null;
  end = 0;
  private readonly buffer: { samples: Float32Array };
  constructor(context: unknown, options: { buffer: { samples: Float32Array } }) {
    super(context);
    this.buffer = options.buffer;
  }
  override start() {
    const [kind, moment] = this.buffer.samples;
    this.end = clock + SOUND_SECONDS;
    sources.push(this);
    log.push({ time: clock, kind: ANIMALS[kind!]!.kind, moment: MOMENTS[moment!]!, gain: this.next!.gain.value, pan: this.next!.next!.pan.value });
  }
  override stop(time?: number) { this.end = Math.min(this.end, time ?? clock); }
}
class FakeContext {
  sampleRate = 48000;
  state = 'running';
  destination = new FakeNode(this);
  get currentTime() { return clock; }
  createGain() { return new FakeNode(this); }
  createOscillator() { return new FakeNode(this); }
  createBiquadFilter() { return new FakeNode(this); }
  createBufferSource() { return new FakeNode(this); }
  createBuffer(_: number, length: number) {
    const buffer = { samples: new Float32Array(length), getChannelData: () => buffer.samples, copyToChannel: (samples: Float32Array<ArrayBuffer>) => (buffer.samples = samples) };
    return buffer;
  }
}
/** Geeft in plaats van echte geluiden een briefje terug: welk dier en welk moment. */
class FakeWorker {
  onmessage: ((event: { data: Recording }) => void) | null = null;
  postMessage({ kind }: { kind: AnimalKind }) {
    const animal = ANIMALS.findIndex((other) => other.kind === kind);
    const sounds = Object.fromEntries(MOMENTS.map((moment, i) => [moment, [0, 1, 2, 3].map((take) => new Float32Array([animal, i, take]))]));
    this.onmessage!({ data: { kind, pause: [4, 12], sounds } as unknown as Recording });
  }
}

function listener() {
  const unlock: (() => void)[] = [];
  vi.stubGlobal('window', { addEventListener: (_: string, listen: () => void) => unlock.push(listen) });
  const sounds = new Sounds();
  unlock[0]!();
  const note = (moment: 'land' | 'hit' | 'angry') => (heard?: Heard) => void log.push({ time: clock, moment, ...heard });
  vi.spyOn(sounds, 'land').mockImplementation(note('land'));
  vi.spyOn(sounds, 'hit').mockImplementation(note('hit'));
  vi.spyOn(sounds, 'angry').mockImplementation(note('angry'));
  return { sounds, heard: new GardenSounds(sounds) };
}

function advance(seconds: number): void {
  clock += seconds;
  for (const source of sources.filter(({ end }) => end <= clock)) source.onended?.();
  sources = active();
}

beforeEach(() => {
  clock = 0;
  log = [];
  sources = [];
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('GainNode', FakeNode);
  vi.stubGlobal('StereoPannerNode', FakeNode);
  vi.stubGlobal('DynamicsCompressorNode', FakeNode);
  vi.stubGlobal('AudioBufferSourceNode', FakeSource);
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stateAt = (x: number, z: number): PigeonState => ({ x, z, y: orchard.terrain(x, z), yaw: 0, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0, carries: false, life: 0, stamina: null, ...NO_EMOTE });
const SELF = 7;
const earAt = (x: number, z: number, reach = 4.5): Ear => {
  const body = { x, y: orchard.terrain(x, z), z };
  return { body, camera: { ...body, z: z + 1.5, yaw: 0 }, reach };
};
const creature = (id: number, kind: AnimalKind, x: number, z: number, change: Partial<Creature> = {}): Creature => ({ ...toPose(id, stateAt(x, z)), kind, ...change });

/** Een tuin met een host en een gast in een echte ronde Impostor Finder. */
function playingRoom(): HostRoom {
  const host = new HostRoom(garden, 'Thomas');
  const channel: Channel = { send: () => {}, close: () => {}, onMessage: null, onClose: null };
  host.accept(channel);
  channel.onMessage!({ type: 'join', v: PROTOCOL_VERSION, name: 'Sander', animal: 'frog' });
  channel.onMessage!({ type: 'ready', ready: true });
  host.setReady(true);
  for (let i = 0; i < 40 / STEP && host.round?.phase !== 'playing'; i++) {
    host.step(NO_INPUT, i * STEP);
    channel.onMessage!({ type: 'input', seq: i + 1, input: NO_INPUT });
  }
  expect(host.round?.phase).toBe('playing');
  return host;
}

/** Twee minuten uit het leven van een dier: rondscharrelen, springen, aanvallen en boos worden. */
function life(): Omit<Creature, 'id' | 'kind'>[] {
  const random = seeded(11);
  const bot = new Bot(random);
  let state = stateAt(0, 0);
  return Array.from({ length: 120 / STEP }, (_, i) => {
    const input = bot.wander(state, orchard);
    state = stepPigeon(state, { ...input, jump: input.jump || i % 50 === 0 }, orchard);
    const { id: _id, ...pose } = toPose(0, state, { attacks: Math.floor(i / 400), angry: i % 900 > 600, dead: false });
    return pose;
  });
}

describe('geluid verraadt niet wie een speler is', () => {
  it('een speler en een AI-dier die hetzelfde doen, klinken precies hetzelfde', () => {
    const host = playingRoom();
    // Welk dier de gast is, weten alleen de spelregels van de host.
    const player = (host as unknown as { game: ImpostorRound }).game.bodyOf(1)!.id;
    const kind = kindOf(host, player);
    const robots = host.round!.animals.filter((animal) => animal.kind === kind && animal.id !== player && animal.id !== host.bodyId);
    expect(robots.length).toBeGreaterThan(0);

    const script = life();
    const hear = (id: number) => {
      clock = 0;
      log = [];
      sources = [];
      vi.spyOn(Math, 'random').mockImplementation(seeded(5));
      const { heard } = listener();
      for (const pose of script) {
        const self = creature(host.bodyId, kindOf(host, host.bodyId), 1, 1);
        heard.update([self, { ...pose, id, kind: kindOf(host, id) }], host.bodyId, earAt(1, 1, 30), orchard, STEP);
        advance(STEP);
      }
      return log;
    };

    const fromPlayer = hear(player);
    for (const moment of ['calls', 'eat', 'step', 'jump', 'startle', 'land', 'hit', 'angry'] as const) {
      expect(fromPlayer.filter((played) => played.moment === moment).length, moment).toBeGreaterThan(0);
    }
    for (const { id } of robots) expect(hear(id)).toEqual(fromPlayer);
  });

  it('haalt in een ronde van elk dier de soort uit de ronde en nooit uit de spelerslijst', () => {
    const host = playingRoom();
    const poses = host.poses(1e9, 1);
    expect(poses).toHaveLength(ROUND_ANIMALS);
    for (const { id } of poses) {
      const kind = host.round!.animals.find((animal) => animal.id === id)!.kind;
      expect(kindOf(host, id)).toBe(kind);
      expect(kindOf({ round: host.round, lobby: { ...host.lobby, players: [] } }, id)).toBe(kind);
      // Zelfs een speler met hetzelfde nummer maakt geen verschil.
      const players = [{ id, name: 'X', ready: true, animal: 'rooster' as const, watching: false }];
      expect(kindOf({ round: host.round, lobby: { ...host.lobby, players } }, id)).toBe(kind);
    }
  });

  it('geeft bij drukte voorrang op afstand, niet op nummer of volgorde', () => {
    const crowd = Array.from({ length: 30 }, (_, i) => creature(1000 + i, 'frog', 0.7 + i * 0.12, 0));
    const near = (order: Creature[]) => {
      log = [];
      sources = [];
      const { heard } = listener();
      const ear = earAt(0, 0);
      heard.update(order, SELF, ear, orchard, 0);
      heard.update(order, SELF, ear, orchard, 0);
      heard.update(order.map((one) => ({ ...one, pecks: 1 })), SELF, ear, orchard, 0);
      return sources.filter(({ end }) => end === clock + SOUND_SECONDS).map((source) => source.next!.next!.pan.value).sort();
    };
    const straight = near(crowd);
    expect(straight).toHaveLength(12);
    expect(near([...crowd].reverse())).toEqual(straight);
  });
});

describe('wat je hoort', () => {
  /** Laat dieren een tijd staan en geeft terug wat er klonk. */
  const wait = (heard: GardenSounds, creatures: Creature[], seconds: number, ear = earAt(0, 0)) => {
    for (let i = 0; i < seconds / STEP; i++) {
      heard.update(creatures, SELF, ear, orchard, STEP);
      advance(STEP);
    }
    return log;
  };

  it('elk dier roept uit zichzelf, ook dat van jezelf, en nooit twee tegelijk', () => {
    const { heard } = listener();
    wait(heard, [creature(SELF, 'pigeon', 0, 0), creature(1, 'frog', 2, 0), creature(2, 'rooster', -2, 0)], 60);
    expect(new Set(log.map(({ kind }) => kind))).toEqual(new Set(['pigeon', 'frog', 'rooster']));
    expect(log.every(({ moment }) => moment === 'calls')).toBe(true);
    for (let i = 1; i < log.length; i++) expect(log[i]!.time - log[i - 1]!.time).toBeGreaterThan(0.55);
    expect(log.filter(({ kind }) => kind === 'frog').every(({ pan }) => pan! > 0.5)).toBe(true);
    expect(log.filter(({ kind }) => kind === 'rooster').every(({ pan }) => pan! < -0.5)).toBe(true);
  });

  it('wie te ver weg of dood is, hoor je niet', () => {
    const { heard } = listener();
    expect(wait(heard, [creature(1, 'frog', 5, 0), creature(2, 'frog', 1, 0, { dead: true })], 60)).toEqual([]);
  });

  it('een nieuw dier laat meteen van zich horen, een veranderd dier na de stofwolk', () => {
    const { heard } = listener();
    heard.arrived(1);
    wait(heard, [creature(1, 'frog', 1, 0)], 0.1);
    expect(log).toMatchObject([{ kind: 'frog', moment: 'calls' }]);
    wait(heard, [], 2);
    log = [];
    const start = clock;
    heard.changed(1, 0.44);
    wait(heard, [creature(1, 'hedgehog', 1, 0)], 1);
    expect(log).toMatchObject([{ kind: 'hedgehog', moment: 'calls' }]);
    expect(log[0]!.time - start).toBeCloseTo(0.44, 1);
  });

  it('wie blijft springen, schrikt niet elke keer', () => {
    const { heard } = listener();
    const ground = creature(1, 'chicken-brown', 1, 0);
    for (let i = 0; i < 6; i++) {
      wait(heard, [ground], 0.2);
      wait(heard, [{ ...ground, y: ground.y + 0.3 }], 0.3);
    }
    expect(log.filter(({ moment }) => moment === 'startle')).toHaveLength(1);
    expect(log.filter(({ moment }) => moment === 'jump')).toHaveLength(5);
  });

  it('een kip die een zandbad neemt, ritselt nu en dan, en alleen in de lobbytuin', () => {
    const { sandbox } = layout;
    const rustles = (kind: AnimalKind, map: GameMap, change: Partial<Creature> = {}) => {
      const { sounds, heard } = listener();
      const sand = vi.spyOn(sounds, 'sand');
      const bather = creature(1, kind, sandbox.x, sandbox.z, { y: 0.018, ...change });
      for (let i = 0; i < 10 / STEP; i++) heard.update([bather], SELF, earAt(sandbox.x, sandbox.z + 1), map, STEP);
      return sand.mock.calls.length;
    };
    expect(rustles('chicken-black', garden)).toBeGreaterThanOrEqual(2);
    expect(rustles('chicken-black', garden)).toBeLessThanOrEqual(4);
    expect(rustles('frog', garden)).toBe(0);
    expect(rustles('rooster', orchard)).toBe(0);
    expect(rustles('rooster', garden, { speed: 1 })).toBe(0);
  });

  it('snel dieren aanklikken stapelt niet op', () => {
    const { sounds } = listener();
    for (const { kind } of ANIMALS) sounds.animals.prepare(kind);
    for (const { kind } of ANIMALS) sounds.animals.sample(kind);
    expect(log).toHaveLength(ANIMALS.length);
    advance(0.11);
    expect(active()).toHaveLength(1);
  });
});
