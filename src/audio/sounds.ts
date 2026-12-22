import petrykUrl from './petryk.mp3?url';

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
  private output: GainNode | null = null;
  private volume = 0.6;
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
        this.output = this.context.createGain();
        this.output.gain.value = this.volume;
        this.output.connect(this.context.destination);
        void this.loadCall(this.context);
      }
      if (this.context.state === 'suspended') void this.context.resume();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.output) this.output.gain.value = volume;
  }

  step(): void {
    this.noise(0.03, 1400 + Math.random() * 500, 0.05);
  }

  peck(): void {
    this.noise(0.04, 2600, 0.22);
    this.tone(320, 180, 0.06, 0.12, 'triangle');
  }

  flap(): void {
    for (let i = 0; i < 3; i++) setTimeout(() => this.noise(0.07, 700 + i * 120, 0.16), i * 75);
  }

  /** Opwaaiende veren en stof. */
  transform(): void {
    this.noise(0.35, 500, 0.3);
    for (let i = 0; i < 6; i++) setTimeout(() => this.noise(0.08, 900 + Math.random() * 900, 0.12), 60 + i * 65);
    this.tone(260, 620, 0.3, 0.1, 'triangle', 0.1);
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
    for (let i = 0; i < 3; i++) setTimeout(() => this.noise(0.05, 3200 + i * 700, 0.22), i * 45);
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

  land(): void {
    this.noise(0.05, 420, 0.2);
  }

  coo(): void {
    this.tone(330, 390, 0.16, 0.12, 'sine');
    this.tone(400, 300, 0.34, 0.14, 'sine', 0.17);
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

  private tone(from: number, to: number, seconds: number, loudness: number, shape: OscillatorType, delay = 0): void {
    if (!this.context || !this.output) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
    oscillator.connect(this.envelope(start, seconds, loudness, this.output));
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  private noise(seconds: number, frequency: number, loudness: number): void {
    if (!this.context || !this.output) return;
    const length = Math.ceil(this.context.sampleRate * seconds);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    const start = this.context.currentTime;
    source.connect(filter).connect(this.envelope(start, seconds, loudness, this.output));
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
