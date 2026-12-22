// Gereedschap waar alle dierenstemmen mee gemaakt worden.
import type { Random, Samples } from './voice';

export const between = (random: Random, low: number, high: number): number => low + (high - low) * random();

/** Een holte die meeklinkt, zoals een snavel, neus of keelzak. Hij mag tijdens het geluid van vorm veranderen. */
export class Cavity {
  private low = 0;
  private band = 0;
  private step = 0;
  private scale = 1;
  private damping = 1;

  constructor(private readonly rate: number) {}

  /** Een hogere scherpte klinkt smaller en zingt langer na. */
  tune(hz: number, sharpness: number): void {
    this.step = Math.tan(Math.PI * Math.min(0.42, hz / this.rate));
    this.damping = 1 / sharpness;
    this.scale = 1 / (1 + this.step * (this.step + this.damping));
  }

  pass(input: number): number {
    const band = this.scale * (this.band + this.step * (input - this.low));
    const low = this.low + this.step * band;
    this.band = 2 * band - this.band;
    this.low = 2 * low - this.low;
    return band * this.damping;
  }
}

/** Haalt gebrom onder `floor` hertz weg, maakt begin en eind zacht en zet het hoogste punt op `peak`. Tijden zijn in seconden. */
export function finish(out: Samples, rate: number, peak: number, floor: number, fadeIn: number, fadeOut: number): Samples {
  const keep = Math.exp((-2 * Math.PI * floor) / rate);
  let before = 0;
  let level = 0;
  let highest = 1e-9;
  for (let i = 0; i < out.length; i++) {
    const input = out[i]!;
    level = keep * (level + input - before);
    before = input;
    out[i] = level * Math.min(1, i / (fadeIn * rate)) * Math.min(1, (out.length - 1 - i) / (fadeOut * rate));
    highest = Math.max(highest, Math.abs(out[i]!));
  }
  const gain = peak / highest;
  for (let i = 0; i < out.length; i++) out[i]! *= gain;
  return out;
}
