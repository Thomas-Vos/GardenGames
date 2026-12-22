// Berekent de dierengeluiden naast het spel, zodat het beeld niet hapert.
import type { AnimalKind } from '../../sim/animals';
import { VOICES } from '.';
import { record } from './recording';

onmessage = ({ data: { kind, rate } }: MessageEvent<{ kind: AnimalKind; rate: number }>) => {
  const recording = record(kind, VOICES[kind], rate, Math.random);
  postMessage(recording, { transfer: Object.values(recording.sounds).flat().map(({ buffer }) => buffer) });
};
