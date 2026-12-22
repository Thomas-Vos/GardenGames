import { AnimalSounds } from './animalSounds';
import type { Heard } from './hearing';

/** Boven deze sterkte in decibel drukt de begrenzer alles samen, zodat het bij drukte niet kraakt. Losse geluiden blijven eronder. */
const LIMIT = -6;
const LIMIT_RATIO = 20;
/** Een begrenzer in de browser maakt uit zichzelf alles harder. Dit haalt dat er weer af. */
const LIMIT_REPAIR = 10 ** ((0.6 * LIMIT * (1 - 1 / LIMIT_RATIO)) / 20);

/** Alle geluiden worden in de browser gemaakt, dus er zijn geen geluidsbestanden. */
export class Sounds {
  private context: AudioContext | null = null;
  /** Hier komt alles samen, vóór de begrenzer en de volumeregelaar. */
  private output: AudioNode | null = null;
  private master: GainNode | null = null;
  private volume = 0.6;
  readonly animals = new AnimalSounds();

  constructor() {
    // Browsers laten pas geluid toe na een klik of toets.
    const unlock = () => {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = new DynamicsCompressorNode(this.context, { threshold: LIMIT, ratio: LIMIT_RATIO, knee: 0, attack: 0.001, release: 0.15 });
        this.master = new GainNode(this.context, { gain: this.volume * LIMIT_REPAIR });
        this.output.connect(this.master).connect(this.context.destination);
        this.animals.start(this.context, this.output);
      }
      if (this.context.state === 'suspended') void this.context.resume();
    };
    window.addEventListener('pointerdown', unlock);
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

  /** Een aanval die raak is. */
  hit(): void {
    this.noise(0.07, 1100, 0.4);
    this.tone(210, 90, 0.12, 0.2, 'square');
  }

  /** Een dier dat boos wordt. */
  angry(): void {
    for (let i = 0; i < 3; i++) this.tone(420 + i * 60, 260, 0.09, 0.16, 'sawtooth', i * 0.1);
  }

  /** Een speler ligt eruit. */
  fall(): void {
    this.tone(480, 120, 0.55, 0.18, 'triangle');
    setTimeout(() => this.noise(0.12, 260, 0.4), 480);
  }

  /** De schuurdeur gaat open. */
  door(): void {
    this.tone(150, 230, 0.5, 0.09, 'sawtooth');
    this.noise(0.25, 380, 0.2);
  }

  land(heard: Heard): void {
    this.noise(0.05, 420, 0.2, this.place(heard));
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
