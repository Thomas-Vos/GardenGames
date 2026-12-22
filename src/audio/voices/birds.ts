import type { Random, Render, Voice } from './voice';

/** Een verloop als punten [moment van 0 tot 1, waarde], vloeiend verbonden. */
type Curve = readonly (readonly [number, number])[];

/** Een holte die meeklinkt: toonhoogte met de snavel dicht en open, scherpte en sterkte. */
type Resonance = readonly [closed: number, open: number, sharpness: number, gain: number];

/** Eén uitademing: het trillende vlies in de keel, gekleurd door luchtpijp en snavel. */
interface Note {
  start: number;
  seconds: number;
  /** Toonhoogte in hertz. */
  pitch: Curve;
  loud: Curve;
  /** Hoe ver de snavel open is, van 0 tot 1. */
  beak: Curve;
  throat: readonly Resonance[];
  /** Hoger geeft smallere stootjes en dus meer boventonen. */
  bright: number;
  breath: number;
  /** Van 0 tot 1: hoe schor. Om en om sterke en zwakke trillingen, zoals bij een gillende kip. */
  rough: Curve;
  /** Rollen van de keel: aantal per seconde, diepte in sterkte en in toonhoogte. */
  roll?: readonly [rate: number, depth: number, bend: number];
}

/** Een zucht of tik van ruis: veren, gras, snavel. */
interface Gust {
  start: number;
  seconds: number;
  from: number;
  to: number;
  sharpness: number;
  gain: number;
  /** Deel van de duur waarin de ruis aanzwelt. */
  attack: number;
}

/** Zoveel punten achter elkaar houden de resonanties dezelfde stand. */
const BLOCK = 32;

const between = (random: Random, low: number, high: number): number => low + (high - low) * random();

function at(curve: Curve, time: number): number {
  let i = 1;
  while (i < curve.length - 1 && time > curve[i]![0]) i++;
  const [t0, v0] = curve[i - 1]!;
  const [t1, v1] = curve[i]!;
  const x = Math.min(1, Math.max(0, (time - t0) / (t1 - t0)));
  return v0 + (v1 - v0) * x * x * (3 - 2 * x);
}

const steady = (value: number): Curve => [[0, value], [1, value]];

const scale = (curve: Curve, factor: number): Curve => curve.map(([time, value]) => [time, value * factor] as const);

/** Langzaam dwalende waarde tussen -1 en 1. */
function wander(random: Random, rate: number): (seconds: number) => number {
  let step = 0;
  let from = random() * 2 - 1;
  let to = random() * 2 - 1;
  return (seconds) => {
    while (seconds * rate > step + 1) {
      step++;
      from = to;
      to = random() * 2 - 1;
    }
    const x = seconds * rate - step;
    return from + (to - from) * x * x * (3 - 2 * x);
  };
}

/** Filter dat één holte laat meeklinken en tijdens het geluid kan bewegen. */
class Cavity {
  private low = 0;
  private band = 0;
  private a = 0;
  private b = 0;
  private damping = 1;

  constructor(private readonly rate: number) {}

  tune(hz: number, sharpness: number): void {
    const g = Math.tan(Math.PI * Math.min(0.45, hz / this.rate));
    this.damping = 1 / sharpness;
    this.a = 1 / (1 + g * (g + this.damping));
    this.b = g * this.a;
  }

  pass(input: number): number {
    const high = input - this.low;
    const band = this.a * this.band + this.b * high;
    const low = this.low + (this.b / this.a) * band;
    this.band = 2 * band - this.band;
    this.low = 2 * low - this.low;
    return band * this.damping;
  }
}

function sing(out: Float32Array, rate: number, random: Random, note: Note): void {
  const first = Math.floor(note.start * rate);
  const length = Math.min(out.length - first, Math.floor(note.seconds * rate));
  const cavities = note.throat.map(() => new Cavity(rate));
  const gains = note.throat.map(([, , , gain]) => gain);
  const drift = wander(random, 9);
  const flutter = wander(random, 35);
  const unevenRoll = wander(random, 6);
  let phase = -Math.PI;
  let rolled = random();
  let cycle = 0;
  let strength = 1;
  let stretch = 1;
  let rough = 0;
  let loud = 0;
  for (let from = 0; from < length; from += BLOCK) {
    const seconds = from / rate;
    const time = from / length;
    let swell = 1;
    let bend = 1;
    if (note.roll) {
      const [rollRate, depth, amount] = note.roll;
      rolled += (rollRate * (1 + 0.18 * unevenRoll(seconds)) * BLOCK) / rate;
      // Snel open, trager dicht: zo klappert de keel in plaats van te golven.
      const wave = Math.exp(1.6 * (Math.cos(2 * Math.PI * rolled + 0.6 * Math.sin(2 * Math.PI * rolled)) - 1));
      swell = 1 - depth + depth * wave;
      bend = 1 + amount * (wave - 0.5);
    }
    const target = at(note.loud, (from + BLOCK) / length) * swell * (1 + 0.1 * flutter(seconds));
    const rise = (target - loud) / BLOCK;
    const hz = at(note.pitch, time) * bend * (1 + 0.015 * drift(seconds) + 0.006 * flutter(seconds));
    const beak = at(note.beak, time);
    rough = at(note.rough, time);
    note.throat.forEach(([closed, open, sharpness], i) => cavities[i]!.tune(closed + (open - closed) * beak, sharpness));
    // Harder zingen maakt de klank scherper.
    const bright = note.bright * (0.35 + 0.65 * Math.min(1, target));
    const height = 1.65 * Math.sqrt(bright);
    const advance = (2 * Math.PI * hz) / rate;
    const end = Math.min(length, from + BLOCK);
    for (let i = from; i < end; i++) {
      phase += advance * stretch;
      if (phase > Math.PI) {
        phase -= 2 * Math.PI;
        cycle++;
        const odd = cycle % 2;
        strength = (1 - 0.85 * rough * odd) * (1 + (0.08 + 0.3 * rough) * (random() - 0.5));
        stretch = 1 + (0.012 + 0.09 * rough) * (random() - 0.5) + 0.07 * rough * (odd - 0.5);
      }
      loud += rise;
      const opening = Math.cos(phase) - 1;
      const pulse = Math.exp(bright * opening);
      const sharp = Math.exp(5 * bright * opening);
      const air = note.breath * (random() * 2 - 1) * (0.4 + pulse);
      const source = (height * Math.sin(phase) * (pulse + 0.6 * sharp) * strength + air) * loud;
      let sum = 0;
      for (let c = 0; c < cavities.length; c++) sum += gains[c]! * cavities[c]!.pass(source);
      out[first + i]! += sum;
    }
  }
}

function blow(out: Float32Array, rate: number, random: Random, gust: Gust): void {
  const first = Math.floor(gust.start * rate);
  const length = Math.min(out.length - first, Math.floor(gust.seconds * rate));
  const cavity = new Cavity(rate);
  // Een smalle band laat minder ruis door; dit maakt elke band even sterk.
  const gain = gust.gain * Math.sqrt((rate * gust.sharpness) / (gust.from + gust.to));
  for (let i = 0; i < length; i++) {
    const time = i / length;
    if (i % BLOCK === 0) cavity.tune(gust.from + (gust.to - gust.from) * time, gust.sharpness);
    const fade = time < gust.attack ? Math.sin((Math.PI / 2) * (time / gust.attack)) : ((1 - time) / (1 - gust.attack)) ** 2.5;
    out[first + i]! += cavity.pass(random() * 2 - 1) * fade * gain;
  }
}

/** Maakt er een heel geluid van: zonder gebrom onderin, met zachte randen en een vaste sterkte. */
function sound(peak: number, build: (random: Random) => { notes?: Note[]; gusts?: Gust[] }): Render {
  return (rate, random) => {
    const { notes = [], gusts = [] } = build(random);
    const seconds = Math.max(...[...notes, ...gusts].map((part) => part.start + part.seconds)) + 0.008;
    const out = new Float32Array(Math.ceil(seconds * rate));
    for (const note of notes) sing(out, rate, random, note);
    for (const gust of gusts) blow(out, rate, random, gust);

    const keep = Math.exp((-2 * Math.PI * 70) / rate);
    let before = 0;
    let level = 0;
    let highest = 1e-9;
    for (let i = 0; i < out.length; i++) {
      const input = out[i]!;
      level = keep * (level + input - before);
      before = input;
      const edge = Math.min(1, i / (0.0015 * rate), (out.length - 1 - i) / (0.008 * rate));
      out[i] = level * edge;
      highest = Math.max(highest, Math.abs(out[i]!));
    }
    const gain = (peak * between(random, 0.92, 1)) / highest;
    for (let i = 0; i < out.length; i++) out[i]! *= gain;
    return out;
  };
}

/** Poot in het gras: een dof plofje met wat ritselende sprietjes. */
const footstep = (peak: number, weight: number): Render =>
  sound(peak, (random) => ({
    gusts: [
      { start: 0, seconds: 0.055, from: 420 / weight, to: 260 / weight, sharpness: 1.1, gain: 1, attack: 0.2 },
      ...[0.008, 0.028, 0.05].map((start) => ({
        start: start + between(random, 0, 0.01),
        seconds: between(random, 0.02, 0.045),
        from: between(random, 1500, 2600) / weight,
        to: between(random, 1100, 1900) / weight,
        sharpness: 1.2,
        gain: between(random, 0.25, 0.6),
        attack: 0.35,
      })),
    ],
  }));

/** Snavel op de grond: een droge tik, een dof plofje aarde en soms een korrel die wegschiet. */
const peck = (peak: number, weight: number, times: number): Render =>
  sound(peak, (random) => {
    const gusts: Gust[] = [];
    for (let i = 0, start = 0; i < times; i++, start += between(random, 0.12, 0.15)) {
      const force = i === 0 ? 1 : between(random, 0.5, 0.8);
      const beak = between(random, 2100, 2700) / weight;
      gusts.push(
        { start, seconds: 0.016, from: beak, to: beak * 0.9, sharpness: 5, gain: force, attack: 0.08 },
        { start, seconds: 0.012, from: beak * 1.9, to: beak * 1.7, sharpness: 4, gain: 0.4 * force, attack: 0.08 },
        { start: start + 0.002, seconds: 0.05, from: 420 / weight, to: 260 / weight, sharpness: 1.8, gain: 0.35 * force, attack: 0.08 },
        { start: start + between(random, 0.03, 0.05), seconds: 0.02, from: 3600, to: 3000, sharpness: 2, gain: 0.18 * force, attack: 0.2 },
      );
    }
    return { gusts };
  });

/** Vleugelslagen: elke slag is een zucht lucht met een zachte klap van veren. */
function flaps(random: Random, start: number, count: number, rate: number, gain: number, weight: number): Gust[] {
  const gusts: Gust[] = [];
  for (let i = 0; i < count; i++) {
    const beat = start + i / rate + between(random, 0, 0.012);
    const force = gain * (1 - (0.55 * i) / count) * between(random, 0.8, 1);
    gusts.push(
      { start: beat, seconds: 0.085, from: 500 / weight, to: 1100 / weight, sharpness: 0.9, gain: 0.6 * force, attack: 0.5 },
      { start: beat + 0.035, seconds: 0.035, from: 1500 / weight, to: 900 / weight, sharpness: 0.9, gain: force, attack: 0.12 },
      { start: beat + 0.05, seconds: 0.06, from: 2800 / weight, to: 1900 / weight, sharpness: 1, gain: 0.25 * force, attack: 0.3 },
    );
  }
  return gusts;
}

// Een duif koert met dichte snavel. De opgeblazen krop laat vooral de grondtoon door.
const CROP: readonly Resonance[] = [
  [270, 345, 2, 1],
  [720, 860, 3, 0.3],
  [1500, 1700, 3, 0.1],
];

function coo(random: Random, start: number, seconds: number, pitch: Curve, loud: Curve, roll?: Note['roll']): Note {
  return {
    start,
    seconds,
    pitch: scale(pitch, between(random, 0.97, 1.03)),
    loud,
    beak: [[0, 0], [0.5, 1], [1, 0]],
    throat: CROP,
    bright: 1.6,
    breath: 0.12,
    rough: steady(0.05),
    ...(roll && { roll }),
  };
}

/** Oe-rrroe-koe: zachte inzet, rollend omhoog en omlaag, en een ronde uitloop. */
function rollingCoo(random: Random, start: number, tune: number): Note[] {
  const slow = between(random, 0.93, 1.08);
  const roll = between(random, 21, 26);
  return [
    coo(random, start, 0.24 * slow, scale([[0, 235], [0.5, 285], [1, 255]], tune), [[0, 0], [0.35, 0.5], [0.7, 0.42], [1, 0]]),
    coo(random, start + 0.27 * slow, 0.78 * slow, scale([[0, 265], [0.4, 385], [0.7, 350], [1, 285]], tune),
      [[0, 0], [0.12, 0.55], [0.45, 1], [0.8, 0.75], [1, 0]], [roll, 0.85, 0.24]),
    coo(random, start + 1.07 * slow, 0.46 * slow, scale([[0, 300], [0.25, 345], [1, 225]], tune),
      [[0, 0], [0.2, 0.8], [0.5, 0.65], [1, 0]], [roll * 0.9, 0.35, 0.08]),
  ];
}

/** Zacht inademen door de neus tussen twee roepen. */
const inhale = (random: Random, start: number): Gust => ({
  start,
  seconds: between(random, 0.12, 0.16),
  from: 700,
  to: 1100,
  sharpness: 1.5,
  gain: 0.035,
  attack: 0.6,
});

const cooOnce = sound(0.5, (random) => ({ notes: rollingCoo(random, 0, between(random, 0.96, 1.04)) }));

const cooTwice = sound(0.5, (random) => {
  const tune = between(random, 0.96, 1.04);
  const second = between(random, 1.78, 1.9);
  return {
    notes: [...rollingCoo(random, 0, tune), ...rollingCoo(random, second, tune * 0.97)],
    gusts: [inhale(random, second - 0.17)],
  };
});

/** De rustige roep vanaf het nest: lang, laag en bijna zonder rollen. */
const cooLow = sound(0.42, (random) => ({
  notes: [
    coo(random, 0, between(random, 0.85, 1), [[0, 215], [0.35, 290], [0.7, 275], [1, 205]],
      [[0, 0], [0.3, 0.8], [0.6, 1], [1, 0]], [between(random, 17, 20), 0.35, 0.08]),
  ],
}));

const pigeonFlight = (count: number, grunt: boolean): Render =>
  sound(0.42, (random) => ({
    gusts: flaps(random, 0, count, between(random, 8.5, 10), 1, 1),
    notes: grunt ? [coo(random, 0.01, 0.13, [[0, 300], [0.3, 390], [1, 260]], [[0, 0], [0.2, 0.9], [1, 0]])] : [],
  }));

export const pigeon: Voice = {
  calls: [cooOnce, cooTwice, cooOnce, cooLow],
  eat: [peck(0.32, 0.85, 1), peck(0.32, 0.8, 2)],
  startle: [pigeonFlight(4, false), pigeonFlight(5, true)],
  step: [footstep(0.22, 0.85), footstep(0.22, 0.95)],
  pause: [6, 16],
};

/** Wat de ene kip anders laat klinken dan de andere. */
interface Fowl {
  /** Toonhoogte van een gewone tok in hertz. */
  pitch: number;
  throat: readonly Resonance[];
  bright: number;
  breath: number;
  rough: number;
  /** Hoger is trager. */
  slow: number;
}

/** Een kortere keel klinkt hoger. */
const fowlThroat = (length: number, middle: number, top: number): readonly Resonance[] => [
  [620 / length, 1150 / length, 3, 1],
  [1500 / length, 2150 / length, 5, middle],
  [2900 / length, 3500 / length, 5, top],
];

const HENS: Record<'brown' | 'white' | 'black', Fowl> = {
  brown: { pitch: 390, throat: fowlThroat(1, 0.6, 0.3), bright: 7, breath: 0.25, rough: 0.12, slow: 1 },
  white: { pitch: 500, throat: fowlThroat(0.84, 0.8, 0.5), bright: 9, breath: 0.18, rough: 0.05, slow: 0.86 },
  black: { pitch: 305, throat: fowlThroat(1.2, 0.45, 0.18), bright: 6, breath: 0.35, rough: 0.28, slow: 1.15 },
};

const COCK: Fowl = { pitch: 225, throat: fowlThroat(1.35, 0.55, 0.25), bright: 8, breath: 0.35, rough: 0.25, slow: 1.2 };

function cry(fowl: Fowl, start: number, seconds: number, pitch: Curve, loud: Curve, beak: Curve, more: Partial<Note> = {}): Note {
  const { throat, bright, breath, rough } = fowl;
  return { start, seconds, pitch: scale(pitch, fowl.pitch), loud, beak, throat, bright, breath, rough: steady(rough), ...more };
}

/** Eén tok: harde inzet, zakkende toon en een snavel die meteen weer sluit. */
function tok(fowl: Fowl, random: Random, start: number, loud: number, lift = 1): Note {
  const tune = lift * between(random, 0.94, 1.07);
  return cry(fowl, start, fowl.slow * between(random, 0.075, 0.1), scale([[0, 1.12], [0.2, 1.08], [0.6, 0.95], [1, 0.72]], tune),
    scale([[0, 0], [0.05, 1], [0.3, 0.7], [0.7, 0.2], [1, 0]], loud), [[0, 0.5], [0.3, 0.4], [1, 0]],
    { rough: [[0, fowl.rough + 0.35], [0.4, fowl.rough], [1, fowl.rough + 0.4]] });
}

/** Het sluiten van de keel aan het eind van een lange roep. */
const closing = (fowl: Fowl, start: number, gain: number): Gust => ({
  start,
  seconds: 0.022,
  from: fowl.throat[1]![0] * 1.1,
  to: fowl.throat[1]![0] * 0.9,
  sharpness: 3,
  gain,
  attack: 0.15,
});

const clucks = (fowl: Fowl, least: number, most: number): Render =>
  sound(0.4, (random) => {
    const count = Math.round(between(random, least, most));
    const notes: Note[] = [];
    for (let i = 0, start = 0; i < count; i++, start += fowl.slow * between(random, 0.2, 0.34))
      notes.push(tok(fowl, random, start, between(random, 0.6, 1), between(random, 0.94, 1.06)));
    return { notes };
  });

/** Tooook: een trage, wat bibberende roep die oploopt en plots dichtklapt. */
const drawl = (fowl: Fowl): Render =>
  sound(0.42, (random) => {
    const start = fowl.slow * between(random, 0.2, 0.28);
    const seconds = fowl.slow * between(random, 0.6, 0.95);
    const top = between(random, 1.2, 1.4);
    return {
      notes: [
        tok(fowl, random, 0, 0.6),
        cry(fowl, start, seconds, [[0, 0.95], [0.15, 1.02], [0.8, top], [0.94, top * 0.96], [1, top * 0.8]],
          [[0, 0], [0.08, 0.55], [0.5, 0.6], [0.88, 1], [0.96, 0.7], [1, 0]], [[0, 0.1], [0.6, 0.3], [0.88, 0.7], [1, 0]],
          { roll: [between(random, 12, 16), 0.5, 0.07], rough: [[0, fowl.rough + 0.2], [0.3, fowl.rough], [0.8, fowl.rough + 0.1], [1, fowl.rough + 0.4]] }),
      ],
      gusts: [closing(fowl, start + seconds - 0.014, 0.1)],
    };
  });

/** Tok-tok-tok-TOKÈÈ, zoals na het leggen van een ei. */
const cackle = (fowl: Fowl): Render =>
  sound(0.65, (random) => {
    const notes: Note[] = [];
    const count = Math.round(between(random, 3, 5));
    let start = 0;
    for (let i = 0; i < count; i++) {
      notes.push(tok(fowl, random, start, 0.4 + 0.08 * i, 1.05 + 0.04 * i));
      start += fowl.slow * between(random, 0.19, 0.25);
    }
    notes.push(tok(fowl, random, start, 0.75, 1.35));
    start += fowl.slow * 0.11;
    notes.push(
      cry(fowl, start, fowl.slow * between(random, 0.38, 0.5), scale([[0, 1.3], [0.18, 1.9], [0.55, 1.78], [1, 1.1]], between(random, 0.95, 1.05)),
        [[0, 0], [0.12, 1], [0.55, 0.85], [1, 0]], [[0, 0.3], [0.2, 1], [0.6, 0.9], [1, 0.2]],
        { bright: fowl.bright * 1.3, rough: [[0, fowl.rough + 0.3], [0.3, fowl.rough], [0.6, fowl.rough], [1, fowl.rough + 0.5]] }),
    );
    return { notes };
  });

/** Schrikken: een paar snelle, schelle kreten met geklapper van vleugels. */
const alarm = (fowl: Fowl, count: number): Render =>
  sound(0.75, (random) => {
    const notes: Note[] = [];
    let start = 0;
    for (let i = 0; i < count; i++) {
      const long = i === 1;
      const seconds = fowl.slow * (long ? between(random, 0.2, 0.26) : between(random, 0.08, 0.11));
      const tune = between(random, 0.92, 1.08) * (long ? 1.1 : 1 - 0.05 * i);
      notes.push(
        cry(fowl, start, seconds, scale([[0, 1.35], [0.25, 1.85], [1, 1.15]], tune), scale([[0, 0], [0.12, 1], [0.5, 0.7], [1, 0]], long ? 1 : 0.75),
          [[0, 0.4], [0.25, 1], [1, 0.2]], { bright: fowl.bright * 1.3, rough: steady(fowl.rough + 0.25) }),
      );
      start += seconds + fowl.slow * between(random, 0.03, 0.06);
    }
    return { notes, gusts: flaps(random, 0.03, 4, 9, 0.22, 1.3) };
  });

export function hen(size: 'brown' | 'white' | 'black'): Voice {
  const fowl = HENS[size];
  const few = clucks(fowl, 1, 3);
  const many = clucks(fowl, 3, 5);
  const long = drawl(fowl);
  return {
    calls: [few, many, few, long, few, many, few, long, many, cackle(fowl)],
    eat: [peck(0.36, fowl.slow, 1), peck(0.36, fowl.slow, 2)],
    startle: [alarm(fowl, 3), alarm(fowl, 4)],
    step: [footstep(0.23, 1.1 * fowl.slow), footstep(0.23, 1.2 * fowl.slow)],
    pause: [4, 12],
  };
}

/** Ku-ke-le-KUUU. De snavel gaat bij elke lettergreep verder open en de laatste zakt langzaam weg. */
const crow = sound(0.88, (random) => {
  const tune = between(random, 0.95, 1.05) / COCK.pitch;
  const pace = between(random, 0.95, 1.06);
  // Met gestrekte hals en open snavel klinkt de keel veel helderder dan bij het tokken.
  const throat = fowlThroat(1.05, 0.9, 0.5);
  const syllable = (start: number, seconds: number, pitch: Curve, loud: Curve, beak: Curve, rough: Curve): Note =>
    cry(COCK, start * pace, seconds * pace, scale(pitch, tune), loud, beak, { throat, bright: 9, breath: 0.2, rough });
  return {
    notes: [
      syllable(0, 0.19, [[0, 390], [0.4, 540], [1, 470]],
        [[0, 0], [0.2, 0.5], [0.7, 0.45], [1, 0]], [[0, 0.2], [0.5, 0.5], [1, 0.3]], [[0, 0.6], [0.5, 0.25], [1, 0.5]]),
      syllable(0.23, 0.17, [[0, 560], [0.4, 720], [1, 640]],
        [[0, 0], [0.2, 0.7], [0.7, 0.6], [1, 0]], [[0, 0.4], [0.5, 0.8], [1, 0.5]], [[0, 0.4], [0.4, 0.1], [1, 0.3]]),
      syllable(0.43, 0.34, [[0, 640], [0.3, 830], [0.7, 790], [1, 660]],
        [[0, 0], [0.15, 0.8], [0.7, 0.75], [1, 0]], [[0, 0.5], [0.4, 0.9], [1, 0.6]], [[0, 0.3], [0.3, 0.06], [1, 0.25]]),
      syllable(0.81, 1.2, [[0, 620], [0.12, 890], [0.45, 860], [0.75, 720], [1, 430]],
        [[0, 0], [0.08, 0.95], [0.4, 1], [0.7, 0.65], [1, 0]], [[0, 0.5], [0.15, 1], [0.5, 0.9], [1, 0.1]], [[0, 0.4], [0.15, 0.08], [0.6, 0.1], [0.85, 0.5], [1, 0.8]]),
    ],
  };
});

const cockFew = clucks(COCK, 1, 3);
const cockMany = clucks(COCK, 3, 5);

export const rooster: Voice = {
  calls: [cockFew, cockMany, cockFew, cockMany, cockFew, cockMany, cockFew, crow],
  eat: [peck(0.38, 1.25, 1), peck(0.38, 1.3, 2)],
  startle: [alarm(COCK, 3), alarm(COCK, 4)],
  step: [footstep(0.25, 1.45), footstep(0.25, 1.55)],
  pause: [5, 14],
};
