import type { Random, Render, Voice } from './voice';

/** Een waarde die verandert in de tijd, bijvoorbeeld een toonhoogte of sterkte. De tijd is in seconden. */
type Curve = (time: number) => number;

/** Een holte die een deel van het geluid versterkt, zoals een bek, neus of keelzak. */
interface Cavity {
  hz: number | Curve;
  /** Hoger is smaller en zingt langer na. */
  q: number;
  gain: number;
}

const between = (random: Random, low: number, high: number): number => low + random() * (high - low);
const vary = (random: Random, value: number, part: number): number => value * between(random, 1 - part, 1 + part);
const count = (random: Random, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
const mix = (from: number, to: number, part: number): number => from + (to - from) * Math.min(1, Math.max(0, part));

/** Zwelt zacht aan en loopt zacht uit. `peak` is het deel van de tijd waarop het geluid het sterkst is. */
const swell = (time: number, start: number, length: number, peak: number): number => {
  const part = (time - start) / length;
  if (part <= 0 || part >= 1) return 0;
  return part < peak ? Math.sin((part / peak) * (Math.PI / 2)) ** 2 : Math.cos(((part - peak) / (1 - peak)) * (Math.PI / 2)) ** 2;
};

/** Langzaam en onregelmatig zwalken rond 1, want geen dier houdt iets precies gelijk. */
function drift(random: Random, perSecond: number, amount: number): Curve {
  const points = Array.from({ length: 64 }, () => 1 + (random() * 2 - 1) * amount);
  return (time) => {
    const at = Math.max(0, time * perSecond);
    const i = Math.floor(at);
    const part = at - i;
    return mix(points[i % 64]!, points[(i + 1) % 64]!, part * part * (3 - 2 * part));
  };
}

/** Eén geluid in opbouw: eerst lucht, pulsen en tikjes, en die klinken daarna door holtes. */
class Sketch {
  private readonly out: Float32Array;

  constructor(
    private readonly rate: number,
    private readonly random: Random,
    private readonly seconds: number,
  ) {
    this.out = new Float32Array(Math.floor(rate * seconds));
  }

  source(): Float32Array {
    return new Float32Array(this.out.length);
  }

  /** Stromende lucht: ruis die aanzwelt en wegebt. */
  breath(source: Float32Array, start: number, length: number, strength: number, peak = 0.4, flutter: Curve = () => 1): void {
    this.each(start, length, (i, time) => {
      source[i]! += (this.random() * 2 - 1) * strength * swell(time, start, length, peak) * flutter(time);
    });
  }

  /** Losse, ongelijke tikjes, zoals brekend gras. */
  grains(source: Float32Array, start: number, length: number, perSecond: number, strength: number, peak = 0.3): void {
    const chance = perSecond / this.rate;
    this.each(start, length, (i, time) => {
      if (this.random() < chance) source[i]! += (this.random() * 2 - 1) * (0.3 + this.random()) * strength * swell(time, start, length, peak) * 6;
    });
  }

  /** Een klap of tik die meteen uitdooft. */
  hit(source: Float32Array, start: number, length: number, strength: number): void {
    this.breath(source, start, length, strength, 0.15);
  }

  /** Een doffe duw tegen de grond die meteen terugveert, met wat geschuur erbij. Korter klinkt hoger. */
  thud(source: Float32Array, start: number, length: number, strength: number): void {
    this.each(start, length, (i, time) => {
      const part = ((time - start) / length) * Math.PI;
      source[i]! += strength * (Math.sin(2 * part) + (this.random() * 2 - 1) * Math.sin(part) * 0.7);
    });
  }

  /**
   * Een keel die open en dicht klapt. Elke puls verschilt iets in tijd en sterkte en neemt wat ruis mee.
   * `rough` is hoe onregelmatig, `air` hoeveel ruis, `width` hoe lang de keel per puls open is.
   */
  throat(
    source: Float32Array,
    start: number,
    length: number,
    hz: Curve,
    strength: Curve,
    { rough, air, width }: { rough: number; air: number; width: number },
  ): void {
    for (let at = start; at < start + length; at += vary(this.random, 1 / hz(at), rough)) {
      const loud = strength(at) * vary(this.random, 1, rough * 3);
      const open = vary(this.random, width, rough);
      this.each(at, open, (i, time) => {
        const part = (time - at) / open;
        // De keel gaat rustig open en klapt snel dicht. Samen is dat nul, dus zonder gelijkspanning.
        const flow = part < 0.7 ? Math.sin((part / 0.7) * Math.PI) * 0.43 : -Math.sin(((part - 0.7) / 0.3) * Math.PI);
        source[i]! += loud * (flow + (this.random() * 2 - 1) * air * Math.sin(part * Math.PI));
      });
    }
  }

  /** Laat een bron door holtes klinken en voegt het resultaat toe aan het geluid. Boven `dull` wordt de bron doffer. */
  through(source: Float32Array, dull: number, cavities: readonly Cavity[]): void {
    const speed = 1 - Math.exp((-2 * Math.PI * dull) / this.rate);
    let first = 0;
    let second = 0;
    for (let i = 0; i < source.length; i++) {
      first += speed * (source[i]! - first);
      second += speed * (first - second);
      source[i] = second;
    }
    for (const { hz, q, gain } of cavities) {
      let low = 0;
      let band = 0;
      let g = 0;
      let scale = 0;
      for (let i = 0; i < source.length; i++) {
        if (i % 16 === 0) {
          const wanted = typeof hz === 'number' ? hz : hz(i / this.rate);
          g = Math.tan((Math.PI * Math.min(wanted, this.rate * 0.42)) / this.rate);
          scale = 1 / (1 + g * (g + 1 / q));
        }
        const input = source[i]! - low;
        const v1 = scale * (band + g * input);
        const v2 = low + g * v1;
        band = 2 * v1 - band;
        low = 2 * v2 - low;
        this.out[i]! += (v1 / q) * gain;
      }
    }
  }

  /** Haalt gerommel onder de `floor` weg, maakt begin en eind stil en zet de sterkte goed. */
  finish(level: number, floor = 50): Float32Array {
    const { out, rate } = this;
    const keep = Math.exp((-2 * Math.PI * floor) / rate);
    let before = 0;
    let smooth = 0;
    let peak = 1e-9;
    const fadeIn = rate * 0.002;
    const fadeOut = Math.min(rate * 0.03, out.length * 0.25);
    for (let i = 0; i < out.length; i++) {
      const now = out[i]!;
      smooth = keep * (smooth + now - before);
      before = now;
      out[i] = smooth * Math.min(1, i / fadeIn) * Math.min(1, (out.length - 1 - i) / fadeOut);
      peak = Math.max(peak, Math.abs(out[i]!));
    }
    const gain = vary(this.random, level, 0.08) / peak;
    for (let i = 0; i < out.length; i++) out[i]! *= gain;
    return out;
  }

  private each(start: number, length: number, visit: (index: number, time: number) => void): void {
    const end = Math.min(this.out.length, Math.ceil(Math.min(this.seconds, start + length) * this.rate));
    for (let i = Math.max(0, Math.ceil(start * this.rate)); i < end; i++) visit(i, i / this.rate);
  }
}

// Konijnen

type RabbitKind = 'brown' | 'white' | 'dutch' | 'lop';

/** Hoe hoog alles klinkt. Een klein dier heeft kleine holtes en klinkt dus hoger. */
const RABBIT_PITCH: Record<RabbitKind, number> = { brown: 1.05, white: 0.97, dutch: 1.16, lop: 0.8 };

/** Snelle, zachte teugjes door een trillende neus. */
const rabbitSniff = (pitch: number): Render => (rate, random) => {
  const sniffs = count(random, 4, 7);
  const gap = between(random, 0.15, 0.2);
  const sketch = new Sketch(rate, random, sniffs * gap + 0.1);
  const inward = sketch.source();
  const outward = sketch.source();
  let at = 0.01;
  for (let i = 0; i < sniffs; i++) {
    const loud = vary(random, 1, 0.35);
    sketch.breath(inward, at, vary(random, 0.075, 0.2), loud, 0.6);
    sketch.breath(outward, at + gap * 0.52, vary(random, 0.06, 0.2), loud * 0.45, 0.3);
    at += vary(random, gap, 0.14);
  }
  const wander = drift(random, 9, 0.12);
  sketch.through(inward, 4500, [
    { hz: (t) => 2300 * pitch * wander(t), q: 1.6, gain: 1 },
    { hz: (t) => 4700 * pitch * wander(t + 1), q: 2.2, gain: 0.55 },
  ]);
  sketch.through(outward, 3000, [{ hz: (t) => 1350 * pitch * wander(t), q: 1.3, gain: 1 }]);
  return sketch.finish(0.125, 300);
};

/** Een of twee korte, lage knorretjes met dichte bek. */
const rabbitGrunt = (pitch: number): Render => (rate, random) => {
  const grunts = count(random, 1, 2);
  const lengths = Array.from({ length: grunts }, () => between(random, 0.12, 0.19));
  const sketch = new Sketch(rate, random, lengths.reduce((sum, length) => sum + length + 0.09, 0.02));
  const throat = sketch.source();
  const air = sketch.source();
  let at = 0.01;
  for (const length of lengths) {
    const start = at;
    const top = vary(random, 118 * pitch, 0.07);
    const loud = vary(random, 1, 0.2);
    const strength: Curve = (t) => loud * swell(t, start, length, 0.3);
    sketch.throat(throat, start, length, (t) => mix(top, top * 0.72, (t - start) / length), strength, { rough: 0.07, air: 0.7, width: 0.003 });
    sketch.breath(air, start, length + 0.04, 0.12 * loud, 0.35);
    at += length + between(random, 0.05, 0.08);
  }
  const wander = drift(random, 12, 0.08);
  const cavities: Cavity[] = [
    { hz: (t) => 330 * pitch * wander(t), q: 3, gain: 1 },
    { hz: (t) => 820 * pitch * wander(t + 1), q: 4, gain: 0.9 },
    { hz: 1900 * pitch, q: 4, gain: 0.4 },
  ];
  sketch.through(throat, 2500, cavities);
  sketch.through(air, 2500, cavities);
  return sketch.finish(0.26);
};

/** Tevreden tandenknarsen: kiezen die zacht en snel over elkaar tikken. */
const rabbitTeeth = (pitch: number): Render => (rate, random) => {
  const strokes = count(random, 7, 11);
  const gap = between(random, 0.085, 0.11);
  const length = strokes * gap + 0.08;
  const sketch = new Sketch(rate, random, length);
  const teeth = sketch.source();
  let at = 0.015;
  for (let i = 0; i < strokes; i++) {
    const loud = (0.35 + 0.65 * swell(at, -0.1, length + 0.2, 0.4)) * vary(random, 1, 0.3);
    sketch.hit(teeth, at, 0.004, loud);
    // Na de tik schuiven de kiezen nog even over elkaar.
    sketch.grains(teeth, at + 0.004, vary(random, 0.035, 0.25), 1300, loud * 0.16);
    at += vary(random, gap, 0.12);
  }
  sketch.through(teeth, 6000, [
    { hz: 950 * pitch, q: 3, gain: 0.7 },
    { hz: vary(random, 2100 * pitch, 0.06), q: 5, gain: 1 },
    { hz: vary(random, 3900 * pitch, 0.06), q: 5, gain: 0.5 },
  ]);
  return sketch.finish(0.14, 200);
};

/** Twee snelle hapjes in vers gras. */
const rabbitNibble = (pitch: number): Render => (rate, random) => {
  const sketch = new Sketch(rate, random, between(random, 0.29, 0.34));
  const grass = sketch.source();
  const jaw = sketch.source();
  let at = 0.008;
  for (let i = 0; i < 2; i++) {
    const loud = vary(random, i ? 0.8 : 1, 0.2);
    sketch.thud(jaw, at, 0.003, loud * 0.3);
    sketch.grains(grass, at, vary(random, 0.085, 0.15), 1500, loud, 0.25);
    sketch.breath(grass, at, 0.07, loud * 0.12, 0.3);
    at += between(random, 0.13, 0.16);
  }
  sketch.through(grass, 5500, [
    { hz: vary(random, 1700 * pitch, 0.1), q: 1.5, gain: 0.8 },
    { hz: vary(random, 4300 * pitch, 0.1), q: 1.6, gain: 0.8 },
  ]);
  sketch.through(jaw, 900, [{ hz: 420 * pitch, q: 2.5, gain: 0.9 }]);
  return sketch.finish(0.2, 120);
};

/** Een doffe roffel met de achterpoot op de grond, als waarschuwing. */
const rabbitThump = (pitch: number, low: number, high: number): Render => (rate, random) => {
  const beats = count(random, low, high);
  const gap = between(random, 0.1, 0.13);
  const sketch = new Sketch(rate, random, beats * gap + 0.12);
  const ground = sketch.source();
  const grass = sketch.source();
  let at = 0.005;
  for (let i = 0; i < beats; i++) {
    const loud = vary(random, 1 - i * 0.12, 0.15);
    sketch.thud(ground, at, vary(random, 0.0035, 0.15), loud);
    sketch.grains(grass, at + 0.004, 0.06, 1200, loud * 0.5);
    at += vary(random, gap, 0.1);
  }
  const deep = Math.sqrt(pitch);
  sketch.through(ground, 800, [
    { hz: vary(random, 92 * deep, 0.06), q: 2.4, gain: 0.7 },
    { hz: vary(random, 205 * deep, 0.06), q: 2.6, gain: 1 },
    { hz: 430 * deep, q: 2, gain: 1 },
  ]);
  sketch.through(grass, 2500, [{ hz: 2400, q: 1, gain: 0.25 }]);
  return sketch.finish(0.72, 45);
};

/** Een zachte poot die in het gras landt. */
const rabbitHop = (pitch: number): Render => (rate, random) => {
  const sketch = new Sketch(rate, random, between(random, 0.095, 0.115));
  const ground = sketch.source();
  const grass = sketch.source();
  sketch.thud(ground, 0.004, 0.0045, 0.35);
  sketch.grains(grass, 0.002, 0.085, 1800, 0.45, 0.3);
  sketch.breath(grass, 0.002, 0.08, 0.12, 0.3);
  sketch.through(ground, 400, [
    { hz: vary(random, 150 * pitch, 0.1), q: 1.6, gain: 1 },
    { hz: 330 * pitch, q: 1.4, gain: 0.5 },
  ]);
  sketch.through(grass, 3500, [{ hz: vary(random, 2700, 0.15), q: 0.9, gain: 0.8 }]);
  return sketch.finish(0.13, 60);
};

/** Konijnen zijn bijna stil: ze snuffelen, knorren zacht en stampen als ze schrikken. */
export function rabbit(kind: RabbitKind): Voice {
  const pitch = RABBIT_PITCH[kind];
  return {
    calls: [rabbitSniff(pitch), rabbitGrunt(pitch), rabbitTeeth(pitch)],
    eat: [rabbitNibble(pitch)],
    startle: [rabbitThump(pitch, 2, 2), rabbitThump(pitch, 3, 4)],
    step: [rabbitHop(pitch)],
    pause: [14, 40],
  };
}

// Egel

/** Nat en druk snuiven. Bij het uitblazen flapperen de neusvleugels. */
function snuffle(sketch: Sketch, random: Random, start: number, snuffs: number, gap: number): void {
  const inward = sketch.source();
  const outward = sketch.source();
  const flap = between(random, 48, 66);
  const uneven = drift(random, 40, 0.5);
  const flutter: Curve = (t) => uneven(t) * (0.25 + 0.75 * Math.max(0, Math.sin(2 * Math.PI * flap * t)) ** 2);
  let at = start;
  for (let i = 0; i < snuffs; i++) {
    const loud = vary(random, 1, 0.35);
    sketch.breath(inward, at, vary(random, 0.08, 0.2), loud, 0.65, uneven);
    sketch.breath(outward, at + gap * 0.5, vary(random, 0.085, 0.2), loud * 2.2, 0.25, flutter);
    at += vary(random, gap, 0.16);
  }
  const wander = drift(random, 10, 0.15);
  sketch.through(inward, 4500, [
    { hz: (t) => 1900 * wander(t), q: 2, gain: 0.8 },
    { hz: (t) => 3800 * wander(t + 1), q: 2.5, gain: 0.6 },
  ]);
  sketch.through(outward, 3000, [
    { hz: (t) => 780 * wander(t), q: 2.2, gain: 1 },
    { hz: (t) => 1650 * wander(t + 2), q: 2.5, gain: 0.6 },
  ]);
}

/** Laag gepruttel in lettergrepen, half grom en half adem. */
function grumble(sketch: Sketch, random: Random, start: number, parts: number, gap: number): void {
  const throat = sketch.source();
  const base = between(random, 38, 50);
  const wobble = drift(random, 14, 0.14);
  let at = start;
  for (let i = 0; i < parts; i++) {
    const begin = at;
    const length = vary(random, gap * 0.85, 0.12);
    const loud = vary(random, 1, 0.3);
    sketch.throat(throat, begin, length, (t) => base * wobble(t) * mix(1.12, 0.9, (t - begin) / length), (t) => loud * swell(t, begin, length, 0.35), {
      rough: 0.1,
      air: 1.1,
      width: 0.0035,
    });
    at += vary(random, gap, 0.12);
  }
  const wander = drift(random, 11, 0.14);
  sketch.through(throat, 3000, [
    { hz: (t) => 430 * wander(t), q: 3, gain: 1 },
    { hz: (t) => 1050 * wander(t + 1), q: 3.5, gain: 1 },
    { hz: (t) => 2300 * wander(t + 2), q: 3, gain: 0.6 },
  ]);
}

const hedgehogSnuffle: Render = (rate, random) => {
  const snuffs = count(random, 5, 8);
  const gap = between(random, 0.17, 0.21);
  const sketch = new Sketch(rate, random, snuffs * gap + 0.14);
  snuffle(sketch, random, 0.01, snuffs, gap);
  return sketch.finish(0.32, 150);
};

const hedgehogGrumble: Render = (rate, random) => {
  const parts = count(random, 3, 5);
  const gap = between(random, 0.16, 0.2);
  const sketch = new Sketch(rate, random, parts * gap + 0.12);
  grumble(sketch, random, 0.01, parts, gap);
  return sketch.finish(0.34, 60);
};

/** Eerst wat pruttelen en dan verder snuffelen. */
const hedgehogSearch: Render = (rate, random) => {
  const gap = between(random, 0.17, 0.2);
  const snuffs = count(random, 3, 5);
  const sketch = new Sketch(rate, random, (2 + snuffs) * gap + 0.22);
  grumble(sketch, random, 0.01, 2, gap);
  snuffle(sketch, random, 2 * gap + 0.07, snuffs, gap);
  return sketch.finish(0.33, 60);
};

/** Smakken: natte lippen die loslaten, waarbij de bek steeds verder opengaat. */
const hedgehogSmack: Render = (rate, random) => {
  const sketch = new Sketch(rate, random, between(random, 0.305, 0.34));
  const starts = [0.008, between(random, 0.095, 0.115), between(random, 0.19, 0.215)];
  const wet = sketch.source();
  const lengths = starts.map(() => between(random, 0.05, 0.07));
  starts.forEach((start, i) => {
    const loud = vary(random, 1, 0.3);
    sketch.hit(wet, start, 0.005, loud);
    sketch.breath(wet, start, lengths[i]!, loud * 0.3, 0.2);
    sketch.grains(wet, start + 0.01, lengths[i]!, 700, loud * 0.35);
  });
  const opening = (from: number, to: number): Curve => (t) => {
    const i = t >= starts[2]! ? 2 : t >= starts[1]! ? 1 : 0;
    return mix(from, to, (t - starts[i]!) / lengths[i]!);
  };
  sketch.through(wet, 4000, [
    { hz: opening(550, 1250), q: 4, gain: 1 },
    { hz: opening(1500, 2700), q: 4.5, gain: 0.7 },
  ]);
  return sketch.finish(0.3, 150);
};

/** Fel puffen: korte stoten lucht met een harde aanzet. */
const hedgehogPuff: Render = (rate, random) => {
  const puffs = count(random, 2, 3);
  const gap = between(random, 0.14, 0.18);
  const sketch = new Sketch(rate, random, puffs * gap + 0.1);
  const air = sketch.source();
  let at = 0.005;
  for (let i = 0; i < puffs; i++) {
    const loud = vary(random, i ? 0.8 : 1, 0.2);
    sketch.breath(air, at, vary(random, 0.12, 0.2), loud, 0.1);
    at += vary(random, gap, 0.14);
  }
  const wander = drift(random, 14, 0.12);
  sketch.through(air, 6000, [
    { hz: (t) => 900 * wander(t), q: 1.8, gain: 0.7 },
    { hz: (t) => 2500 * wander(t + 1), q: 1.6, gain: 0.8 },
    { hz: (t) => 5600 * wander(t + 2), q: 1.4, gain: 0.7 },
  ]);
  return sketch.finish(0.58, 150);
};

/** Eén puf die overgaat in een schurend gesis. */
const hedgehogHiss: Render = (rate, random) => {
  const length = between(random, 0.4, 0.6);
  const sketch = new Sketch(rate, random, length + 0.03);
  const air = sketch.source();
  sketch.breath(air, 0.004, 0.09, 0.8, 0.12);
  sketch.breath(air, 0.02, length, 0.8, 0.2, drift(random, 60, 0.4));
  const wander = drift(random, 8, 0.1);
  sketch.through(air, 7000, [
    { hz: (t) => mix(1500, 1900, t / length) * wander(t), q: 1.6, gain: 0.5 },
    { hz: (t) => mix(3400, 4300, t / length) * wander(t + 1), q: 1.5, gain: 0.8 },
    { hz: 7200, q: 1.3, gain: 0.6 },
  ]);
  return sketch.finish(0.5, 300);
};

/** Trippelen: drie pootjes vlak na elkaar. */
const hedgehogPatter: Render = (rate, random) => {
  const sketch = new Sketch(rate, random, between(random, 0.105, 0.118));
  const ground = sketch.source();
  const grass = sketch.source();
  for (let i = 0; i < 3; i++) {
    const at = 0.003 + i * 0.032 + between(random, 0, 0.006);
    const loud = vary(random, 1, 0.35);
    sketch.thud(ground, at, 0.002, loud * 0.6);
    sketch.grains(grass, at, 0.024, 2200, loud * 0.5);
  }
  sketch.through(ground, 900, [
    { hz: vary(random, 310, 0.12), q: 2, gain: 1 },
    { hz: 900, q: 2, gain: 0.4 },
  ]);
  sketch.through(grass, 4500, [{ hz: vary(random, 3300, 0.12), q: 1.1, gain: 0.8 }]);
  return sketch.finish(0.13, 100);
};

/** Een egel hoor je vaak voordat je hem ziet. */
export const hedgehog: Voice = {
  calls: [hedgehogSnuffle, hedgehogGrumble, hedgehogSearch],
  eat: [hedgehogSmack],
  startle: [hedgehogPuff, hedgehogHiss],
  step: [hedgehogPatter],
  pause: [6, 18],
};

// Kikker

interface Croak {
  start: number;
  length: number;
  /** Pulsen per seconde aan het begin en aan het eind. */
  pulse: readonly [number, number];
  loud: number;
  /** Wanneer de bek het verst open is, als deel van de duur. */
  open: number;
}

/** Kwaken: elke puls van de keel laat de keelzak even nagalmen. De bek gaat open en weer dicht. */
function croaks(sketch: Sketch, random: Random, list: readonly Croak[], pitch: number): void {
  const throat = sketch.source();
  for (const { start, length, pulse, loud, open } of list) {
    const wobble = drift(random, 25, 0.04);
    sketch.throat(
      throat,
      start,
      length,
      (t) => mix(pulse[0], pulse[1], (t - start) / length) * wobble(t),
      (t) => loud * swell(t, start - 0.004, length + 0.004, open) ** 0.6,
      { rough: 0.035, air: 0.35, width: 0.0016 },
    );
  }
  const mouth = (closed: number, open: number): Curve => (t) => {
    const now = list.find(({ start, length }) => t < start + length + 0.02) ?? list[list.length - 1]!;
    return mix(closed, open, swell(t, now.start - 0.01, now.length + 0.03, now.open)) * pitch;
  };
  sketch.through(throat, 3500, [
    { hz: mouth(620, 1080), q: 6, gain: 1 },
    { hz: mouth(1500, 2250), q: 8, gain: 1.2 },
    { hz: mouth(2900, 3500), q: 7, gain: 0.5 },
    { hz: 260 * pitch, q: 2.5, gain: 0.25 },
  ]);
}

/** Eén kwaak waarin de keel van `from` naar `to` pulsen per seconde gaat. */
const croak = (random: Random, start: number, length: number, from: number, to: number, loud = 1): Croak => ({
  start,
  length,
  pulse: [vary(random, from, 0.07), vary(random, to, 0.07)],
  loud,
  open: between(random, 0.25, 0.45),
});

const frogPitch = (random: Random): number => vary(random, 1, 0.06);

/** Een enkel kort "kwak". */
const frogQuack: Render = (rate, random) => {
  const length = between(random, 0.17, 0.24);
  const sketch = new Sketch(rate, random, length + 0.06);
  croaks(sketch, random, [croak(random, 0.006, length, 72, 96)], frogPitch(random));
  return sketch.finish(0.68, 90);
};

/** Een langzame kwaak waarin je de losse pulsen hoort ratelen. */
const frogCroak: Render = (rate, random) => {
  const length = between(random, 0.5, 0.75);
  const sketch = new Sketch(rate, random, length + 0.06);
  croaks(sketch, random, [croak(random, 0.006, length, 34, 50)], frogPitch(random) * 0.9);
  return sketch.finish(0.7, 90);
};

/** Een reeks kwaken die op gang komt en weer afzakt. */
const frogChorus: Render = (rate, random) => {
  const list: Croak[] = [];
  const times = count(random, 4, 6);
  const gap = between(random, 0.25, 0.3);
  let at = 0.006;
  for (let i = 0; i < times; i++) {
    const loud = (i === 0 ? 0.6 : i === times - 1 ? 0.75 : 1) * vary(random, 1, 0.12);
    list.push(croak(random, at, vary(random, 0.17, 0.1), 70, 90, loud));
    at += vary(random, gap, 0.07);
  }
  const last = list[times - 1]!;
  const sketch = new Sketch(rate, random, last.start + last.length + 0.06);
  croaks(sketch, random, list, frogPitch(random));
  return sketch.finish(0.72, 90);
};

/** De tong klapt nat uit de bek en weer terug. */
const frogTongue: Render = (rate, random) => {
  const sketch = new Sketch(rate, random, between(random, 0.17, 0.22));
  const wet = sketch.source();
  const back = between(random, 0.075, 0.095);
  sketch.hit(wet, 0.004, 0.007, 1);
  sketch.breath(wet, 0.006, 0.05, 0.25, 0.15);
  sketch.hit(wet, back, 0.01, 0.7);
  sketch.grains(wet, back, 0.06, 900, 0.25);
  sketch.through(wet, 3500, [
    { hz: (t) => (t < back ? mix(1500, 700, t / 0.05) : mix(480, 1150, (t - back) / 0.06)), q: 4, gain: 1 },
    { hz: (t) => (t < back ? mix(3200, 2000, t / 0.05) : mix(1700, 2600, (t - back) / 0.06)), q: 3, gain: 0.5 },
    { hz: 240, q: 2, gain: 0.5 },
  ]);
  return sketch.finish(0.38, 100);
};

/** Een kort, hoog kwakje van schrik. */
const frogYelp: Render = (rate, random) => {
  const length = between(random, 0.075, 0.11);
  const sketch = new Sketch(rate, random, length + 0.05);
  croaks(sketch, random, [croak(random, 0.005, length, 190, 150)], vary(random, 1.45, 0.06));
  return sketch.finish(0.55, 150);
};

/** Natte poten die op de grond ploffen. */
const frogPlop: Render = (rate, random) => {
  const sketch = new Sketch(rate, random, between(random, 0.095, 0.115));
  const wet = sketch.source();
  const from = between(random, 230, 290);
  sketch.thud(wet, 0.003, 0.003, 0.5);
  // Water dat onder de poot wegglipt: de holte wordt kleiner en klinkt dus steeds hoger.
  sketch.breath(wet, 0.004, 0.065, 0.35, 0.3);
  sketch.grains(wet, 0.012, 0.06, 900, 0.3);
  sketch.through(wet, 1800, [
    { hz: (t) => mix(from, from * 2, t / 0.07), q: 4, gain: 1 },
    { hz: (t) => mix(850, 1700, t / 0.07), q: 4, gain: 0.7 },
  ]);
  return sketch.finish(0.15, 80);
};

export const frog: Voice = {
  calls: [frogQuack, frogCroak, frogChorus],
  eat: [frogTongue],
  startle: [frogYelp],
  step: [frogPlop],
  pause: [7, 22],
};
