import { AnimalSounds } from './animalSounds';
import type { Heard } from './hearing';
import petrykUrl from './petryk.mp3?url';

/** Boven deze sterkte in decibel drukt de begrenzer alles samen, zodat het bij drukte niet kraakt. Losse geluiden blijven eronder. */
const LIMIT = -6;
const LIMIT_RATIO = 20;
/** Een begrenzer in de browser maakt uit zichzelf alles harder. Dit haalt dat er weer af. */
const LIMIT_REPAIR = 10 ** ((0.6 * LIMIT * (1 - 1 / LIMIT_RATIO)) / 20);

/** Waar de roep van het kindje in petryk.mp3 begint, en hoe lang hij duurt, in seconden. Er zitten twee keer roepen in. */
const CALL_START = 5.35;
const CALL_LENGTH = 4.75;
/** Stilte tussen twee keer afspelen. */
const CALL_PAUSE = 0.4;
/** Zo snel sterft de roep weg als iemand het kindje bereikt. */
const CALL_FADE = 0.3;
/** Zo hard klinkt de roep nog aan de andere kant van de tuin. Vlak bij het kindje is het 1. */
const CALL_FAR = 0.3;

/** Alle geluiden worden in de browser gemaakt, behalve de roep van het kindje in Petryk. */
export class Sounds {
  private context: AudioContext | null = null;
  /** Hier komt alles samen, vóór de begrenzer en de volumeregelaar. */
  private output: AudioNode | null = null;
  private master: GainNode | null = null;
  private volume = 0.6;
  readonly animals = new AnimalSounds();
  private readonly callFile: Promise<ArrayBuffer | null>;
  private callSound: AudioBuffer | null = null;
  private calling: { gain: GainNode; sources: AudioBufferSourceNode[] } | null = null;

  constructor() {
    // Alvast ophalen. Lukt dat niet, dan blijft het kindje stil en gaat het spel gewoon door.
    this.callFile = fetch(petrykUrl).then((answer) => (answer.ok ? answer.arrayBuffer() : null)).catch(() => null);
    // Browsers laten pas geluid toe na een klik of toets.
    const unlock = () => {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = new DynamicsCompressorNode(this.context, { threshold: LIMIT, ratio: LIMIT_RATIO, knee: 0, attack: 0.001, release: 0.15 });
        this.master = new GainNode(this.context, { gain: this.volume * LIMIT_REPAIR });
        this.output.connect(this.master).connect(this.context.destination);
        this.animals.start(this.context, this.output);
        void this.loadCall(this.context);
      }
      // Een iPhone zet het geluid ook stil na bijvoorbeeld een telefoontje, en noemt dat anders.
      if (this.context.state !== 'running') this.context.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock);
    // Aanraken telt pas als je vinger weer omhoog gaat.
    window.addEventListener('pointerup', unlock);
    window.addEventListener('touchend', unlock);
    window.addEventListener('keydown', unlock);
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master) this.master.gain.value = volume * LIMIT_REPAIR;
  }

  /** Opwaaiende veren en stof. */
  transform(heard: Heard): void {
    const output = this.place(heard);
    this.noise(0.35, 500, 0.3, output);
    for (let i = 0; i < 6; i++) this.noise(0.08, 900 + Math.random() * 900, 0.12, output, 0.06 + i * 0.065);
    this.tone(260, 620, 0.3, 0.1, 'triangle', 0.1, output);
  }

  /**
   * Het kindje roept, en wacht daarna zoveel seconden. Het fragment klinkt nog een keer als het
   * dan helemaal past, en nooit twee keer tegelijk.
   */
  childCall(waiting: number, distance: number): void {
    this.stopChildCall();
    if (!this.context || !this.output || !this.callSound) return;
    const gain = this.context.createGain();
    gain.connect(this.output);
    const sources: AudioBufferSourceNode[] = [];
    for (let at = 0; at + CALL_LENGTH <= waiting; at += CALL_LENGTH + CALL_PAUSE) {
      const source = this.context.createBufferSource();
      source.buffer = this.callSound;
      source.connect(gain);
      source.start(this.context.currentTime + at, CALL_START, CALL_LENGTH);
      sources.push(source);
    }
    this.calling = { gain, sources };
    gain.gain.value = callLoudness(distance);
  }

  /** Hoe dichterbij het kindje, hoe harder. */
  setChildDistance(distance: number): void {
    if (this.calling && this.context) this.calling.gain.gain.setTargetAtTime(callLoudness(distance), this.context.currentTime, 0.1);
  }

  stopChildCall(): void {
    if (!this.calling || !this.context) return;
    const { gain, sources } = this.calling;
    const now = this.context.currentTime;
    gain.gain.setTargetAtTime(0, now, CALL_FADE / 4);
    for (const source of sources) source.stop(now + CALL_FADE);
    this.calling = null;
  }

  /** Het slablaadje wisselt van eigenaar. */
  leaf(): void {
    for (let i = 0; i < 3; i++) this.noise(0.05, 3200 + i * 700, 0.22, this.output, i * 0.045);
    this.tone(480, 760, 0.12, 0.1, 'triangle', 0.05);
  }

  /** Extra punten bij het kindje. */
  reward(): void {
    [659, 784, 988, 1319].forEach((note, i) => this.tone(note, note, 0.16, 0.11, 'triangle', i * 0.08));
  }

  /** Een aanval die raak is. */
  hit(): void {
    this.noise(0.07, 1100, 0.4);
    this.tone(210, 90, 0.12, 0.2, 'square');
  }

  /** Een dier dat boos wordt. */
  angry(): void {
    for (let i = 0; i < 3; i++) this.tone(420 + i * 60, 260, 0.09, 0.16, 'sawtooth', i * 0.1);
  }

  /** Een speler ligt eruit, of valt in de lobbytuin om. In een ronde zou de richting te veel verraden. */
  fall(heard?: Heard): void {
    const output = heard ? this.place(heard) : this.output;
    this.tone(480, 120, 0.55, 0.18, 'triangle', 0, output);
    this.noise(0.12, 260, 0.4, output, 0.48);
  }

  /** De schuurdeur gaat open. */
  door(): void {
    this.tone(150, 230, 0.5, 0.09, 'sawtooth');
    this.noise(0.25, 380, 0.2);
  }

  land(heard: Heard): void {
    this.noise(0.05, 420, 0.2, this.place(heard));
  }

  /** Een kip schudt zich uit in het zand, of een konijn graaft erin: zacht geritsel. */
  sand(heard: Heard): void {
    const output = this.place(heard);
    for (let i = 0; i < 9; i++) this.noise(0.1, 2300 + Math.random() * 1800, 0.05 + Math.random() * 0.04, output, i * 0.14 + Math.random() * 0.05);
  }

  ready(on: boolean): void {
    this.tone(on ? 520 : 440, on ? 780 : 300, 0.14, 0.14, 'triangle');
  }

  tick(): void {
    this.tone(620, 600, 0.09, 0.14, 'square');
  }

  start(): void {
    [523, 659, 784].forEach((note, i) => this.tone(note, note, 0.22, 0.12, 'triangle', i * 0.1));
  }

  private async loadCall(context: AudioContext): Promise<void> {
    const file = await this.callFile;
    if (!file) return;
    try {
      this.callSound = await context.decodeAudioData(file);
    } catch {
      // Kapot of onbekend bestand: het kindje blijft stil.
    }
  }

  /** Een plek in de tuin waar een geluid vandaan komt. */
  private place({ gain, pan }: Heard): AudioNode | null {
    if (!this.context || !this.output) return null;
    const place = new GainNode(this.context, { gain });
    place.connect(new StereoPannerNode(this.context, { pan })).connect(this.output);
    return place;
  }

  private tone(from: number, to: number, seconds: number, loudness: number, shape: OscillatorType, delay = 0, output: AudioNode | null = this.output): void {
    if (!this.context || !output) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
    oscillator.connect(this.envelope(start, seconds, loudness, output));
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  private noise(seconds: number, frequency: number, loudness: number, output: AudioNode | null = this.output, delay = 0): void {
    if (!this.context || !output) return;
    const length = Math.ceil(this.context.sampleRate * seconds);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    const start = this.context.currentTime + delay;
    source.connect(filter).connect(this.envelope(start, seconds, loudness, output));
    source.start(start);
  }

  private envelope(start: number, seconds: number, loudness: number, output: AudioNode): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(loudness, start + Math.min(0.02, seconds / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    gain.connect(output);
    return gain;
  }
}

const callLoudness = (distance: number) => CALL_FAR + (1 - CALL_FAR) * Math.exp(-distance / 5);
