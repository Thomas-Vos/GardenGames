import type { AnimalKind } from '../sim/animals';
import { CENTER, nextTake, silence, type Heard } from './hearing';
import type { Moment, Recording } from './voices/recording';

/** Sterkte per soort geluid, voor je eigen dier en voor dat van anderen. */
const LOUDNESS: Record<Moment, { own: number; other: number }> = {
  calls: { own: 0.3, other: 0.5 },
  eat: { own: 0.45, other: 0.5 },
  startle: { own: 0.25, other: 0.35 },
  jump: { own: 0.25, other: 0.25 },
  step: { own: 0.22, other: 0.14 },
};
/** Deze komen uit de bek. Een dier heeft er maar één, dus een nieuw geluid kapt het vorige af. */
const FROM_MOUTH: readonly Moment[] = ['calls', 'eat', 'startle'];
/** Meer geluiden tegelijk hoor je toch niet uit elkaar. Wat het zachtst aankomt, valt af. */
const MOST = 12;
/** Zoveel seconden zit er minstens tussen het begin van twee roepen, ook van verschillende dieren. */
const BREATHER = 0.6;
/** Zoveel seconden na een schrik fladdert of springt een dier gewoon, hoe vaak je ook springt. */
const CALM = [4, 8] as const;

interface Speaker {
  kind?: AnimalKind;
  heard: Heard;
  /** Seconden tot de volgende roep. Nog onbekend zolang de stem niet berekend is. */
  wait?: number;
  /** Seconden tot het dier weer kan schrikken. */
  calm: number;
}

interface Playing {
  id: number;
  moment: Moment;
  loudness: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
}

interface Takes {
  pause: Recording['pause'];
  buffers: Record<Moment, AudioBuffer[]>;
  last: Partial<Record<Moment, number>>;
}

/** Laat elk dier met zijn eigen stem horen: uit zichzelf, en bij alles wat het doet. */
export class AnimalSounds {
  private context: AudioContext | null = null;
  private output: AudioNode | null = null;
  private worker: Worker | null = null;
  /** Berekende stemmen. Leeg zolang de worker er nog mee bezig is. */
  private readonly takes = new Map<AnimalKind, Takes | null>();
  private readonly speakers = new Map<number, Speaker>();
  private playing: Playing[] = [];
  private selfId = -1;
  private breather = 0;
  /** Wordt gespeeld zodra de stem berekend is. */
  private wanted: { kind: AnimalKind; moment: Moment } | null = null;

  start(context: AudioContext, output: AudioNode): void {
    this.context = context;
    this.output = output;
    this.worker = new Worker(new URL('./voices/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<Recording>) => this.keep(data);
  }

  /** Bij elk beeld: wie er rondloopt, hoe die bij je aankomt en wie jij bent. */
  update(animals: readonly { id: number; kind: AnimalKind; heard: Heard }[], selfId: number, dt: number): void {
    this.selfId = selfId;
    this.breather -= dt;
    let next: { id: number; heard: Heard } | null = null;
    for (const { id, kind, heard } of animals) {
      const speaker = this.speaker(id);
      Object.assign(speaker, { kind, heard });
      speaker.calm -= dt;
      const takes = this.prepare(kind);
      if (!takes) continue;
      // Iedereen begint op een ander moment.
      speaker.wait = (speaker.wait ?? Math.random() * takes.pause[1]) - dt;
      if (speaker.wait > 0) continue;
      // Wie te ver weg is, roept ongehoord. Van de rest gaat de dichtstbijzijnde eerst.
      if (heard.gain === 0) speaker.wait = silence(takes.pause, Math.random);
      else if (!next || heard.gain > next.heard.gain) next = { id, heard };
    }
    if (next && this.breather <= 0) {
      this.breather = BREATHER;
      const speaker = this.speaker(next.id);
      speaker.wait = silence(this.prepare(speaker.kind!)!.pause, Math.random);
      this.play(next.id, 'calls');
    }
    for (const { id, loudness, gain, panner } of this.playing) {
      const heard = this.speakers.get(id)?.heard;
      if (!heard) continue;
      gain.gain.setTargetAtTime(loudness * heard.gain, this.context!.currentTime, 0.05);
      panner.pan.setTargetAtTime(heard.pan, this.context!.currentTime, 0.05);
    }
  }

  play(id: number, moment: Moment): void {
    const speaker = this.speakers.get(id);
    if (!speaker?.kind || speaker.heard.gain === 0) return;
    const own = id === this.selfId;
    const takes = this.prepare(speaker.kind);
    const count = takes?.buffers[moment].length;
    if (!takes || !count || !this.makeRoom(speaker.heard)) return;
    const take = (takes.last[moment] = nextTake(count, takes.last[moment], Math.random));
    this.sound(id, moment, takes.buffers[moment][take]!, LOUDNESS[moment][own ? 'own' : 'other'], speaker.heard);
  }

  /** Eén keer schrikken is leuk. Wie blijft springen, hoor je daarna alleen nog fladderen. */
  jump(id: number): void {
    const speaker = this.speaker(id);
    this.play(id, speaker.calm > 0 ? 'jump' : 'startle');
    if (speaker.calm <= 0) speaker.calm = silence(CALM, Math.random);
  }

  /** Laat een nieuw of veranderd dier na `delay` seconden van zich horen. */
  greet(id: number, delay = 0): void {
    this.hush(id);
    this.speaker(id).wait = delay;
  }

  /** Laat een dier los van de tuin horen. Elke keer komt de volgende opname aan de beurt. */
  sample(kind: AnimalKind, moment: Moment = 'calls'): void {
    this.wanted = null;
    if (!this.context) return;
    const takes = this.prepare(kind);
    if (!takes) {
      this.wanted = { kind, moment };
      return;
    }
    const buffers = takes.buffers[moment];
    if (buffers.length === 0) return;
    const take = (takes.last[moment] = ((takes.last[moment] ?? -1) + 1) % buffers.length);
    this.hush(this.selfId);
    this.sound(this.selfId, moment, buffers[take]!, LOUDNESS[moment].other, CENTER);
  }

  forget(id: number): void {
    this.hush(id);
    this.speakers.delete(id);
  }

  clear(): void {
    for (const id of [...this.speakers.keys()]) this.forget(id);
  }

  /** Vraagt de stem aan als dat nog niet gebeurd is. */
  prepare(kind: AnimalKind): Takes | null {
    const takes = this.takes.get(kind);
    if (takes || !this.worker) return takes ?? null;
    if (takes === undefined) {
      this.takes.set(kind, null);
      this.worker.postMessage({ kind, rate: this.context!.sampleRate });
    }
    return null;
  }

  private keep({ kind, pause, sounds }: Recording): void {
    const context = this.context!;
    const buffers = Object.fromEntries(
      Object.entries(sounds).map(([moment, list]) => [
        moment,
        list.map((samples) => {
          const buffer = context.createBuffer(1, samples.length, context.sampleRate);
          buffer.copyToChannel(samples, 0);
          return buffer;
        }),
      ]),
    ) as Takes['buffers'];
    this.takes.set(kind, { pause, buffers, last: {} });
    if (this.wanted?.kind === kind) this.sample(kind, this.wanted.moment);
  }

  private speaker(id: number): Speaker {
    let speaker = this.speakers.get(id);
    if (!speaker) this.speakers.set(id, (speaker = { heard: { gain: 0, pan: 0 }, calm: 0 }));
    return speaker;
  }

  private sound(id: number, moment: Moment, buffer: AudioBuffer, strength: number, heard: Heard): void {
    if (FROM_MOUTH.includes(moment)) this.hush(id);
    const context = this.context!;
    const loudness = strength * (0.85 + 0.3 * Math.random());
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: 0.96 + 0.08 * Math.random() });
    const gain = new GainNode(context, { gain: loudness * heard.gain });
    const panner = new StereoPannerNode(context, { pan: heard.pan });
    source.connect(gain).connect(panner).connect(this.output!);
    source.start();
    const playing: Playing = { id, moment, loudness, source, gain, panner };
    this.playing.push(playing);
    source.onended = () => (this.playing = this.playing.filter((other) => other !== playing));
  }

  /** Of er plaats is. Zo niet, dan maakt het zachtste geluid plaats voor iets dat dichterbij is. */
  private makeRoom({ gain }: Heard): boolean {
    if (this.playing.length < MOST) return true;
    const loudness = (playing: Playing) => this.speakers.get(playing.id)?.heard.gain ?? 0;
    const softest = this.playing.reduce((least, other) => (loudness(other) < loudness(least) ? other : least));
    if (loudness(softest) >= gain) return false;
    this.stop(softest);
    return true;
  }

  /** Laat de bek van een dier snel, maar zonder tik, zwijgen. */
  private hush(id: number): void {
    for (const playing of this.playing) if (playing.id === id && FROM_MOUTH.includes(playing.moment)) this.stop(playing);
  }

  private stop(playing: Playing): void {
    const now = this.context!.currentTime;
    playing.gain.gain.cancelScheduledValues(now);
    playing.gain.gain.setTargetAtTime(0, now, 0.015);
    playing.source.stop(now + 0.1);
    this.playing = this.playing.filter((other) => other !== playing);
  }
}
