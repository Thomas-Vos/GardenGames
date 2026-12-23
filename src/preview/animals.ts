// Bekijkpagina voor tijdens het bouwen: alle dieren lopen rond in de tuin.
// Openen via /dieren.html. Deze pagina zit niet in de versie voor spelers.
import { Sounds } from '../audio/sounds';
import { VOICES } from '../audio/voices';
import type { Moment } from '../audio/voices/recording';
import { garden } from '../maps/garden';
import { toPose } from '../net/room';
import { SceneView } from '../render/scene';
import { ANIMALS } from '../sim/animals';
import { EMOTES, NO_EMOTE, type Emote } from '../sim/emotes';
import { NO_INPUT, STEP, stepPigeon, type PigeonInput, type PigeonState } from '../sim/pigeon';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('game');
const view = new SceneView(canvas, garden);
const sounds = new Sounds();
/** Welke knop welk geluid laat horen. Elke klik geeft de volgende opname. */
const SOUND_BUTTONS: Record<string, Moment> = { calls: 'calls', eat: 'eat', startle: 'startle', flutter: 'jump', step: 'step' };

interface Walker {
  state: PigeonState;
  input: PigeonInput;
  /** Seconden tot het dier iets anders gaat doen. */
  wait: number;
}

const walkers = ANIMALS.map((_, i): Walker => {
  const x = -3.2 + (i % 6) * 1.25;
  const z = 1.4 + Math.floor(i / 6) * 1.4;
  return {
    state: { x, z, y: garden.terrain(x, z), yaw: Math.PI / 2, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0, carries: false, life: 0, stamina: null, ...NO_EMOTE },
    input: { ...NO_INPUT, yaw: Math.PI / 2 },
    wait: 1 + Math.random() * 2,
  };
});

let selected = 0;
let paused = false;
let jump = false;
let emote: Emote | undefined;
let yaw = 0.5;
let pitch = 0.22;

function select(index: number): void {
  selected = (index + ANIMALS.length) % ANIMALS.length;
  const { kind, name } = ANIMALS[selected]!;
  element('name').textContent = name;
  for (const [id, moment] of Object.entries(SOUND_BUTTONS)) element<HTMLButtonElement>(id).disabled = VOICES[kind][moment].length === 0;
}

function think(walker: Walker): void {
  walker.wait -= STEP;
  const rest = { ...NO_INPUT, yaw: walker.input.yaw };
  walker.input = paused ? rest : { ...walker.input, peck: false, jump: false };
  if (walker.wait > 0) return;
  walker.wait = 0.6 + Math.random() * 2;
  const choice = Math.random();
  if (choice < 0.1 && !paused) walker.input = { ...walker.input, jump: true };
  else if (choice < 0.4) walker.input = { ...rest, peck: true };
  else if (choice < 0.55 || paused) walker.input = rest;
  else {
    // Ongeveer richting het midden, zodat ze niet allemaal in een hoek eindigen.
    const angle = Math.atan2(-walker.state.x, 1 - walker.state.z) + (Math.random() - 0.5) * 4;
    const pace = 0.35 + Math.random() * 0.65;
    // Meestal vooruit, soms achteruit.
    const yaw = Math.random() < 0.2 ? angle : angle + Math.PI;
    walker.input = { ...NO_INPUT, moveX: Math.sin(angle) * pace, moveZ: Math.cos(angle) * pace, yaw, sprint: Math.random() < 0.3 };
  }
}

element('previous').addEventListener('click', () => select(selected - 1));
element('next').addEventListener('click', () => select(selected + 1));
element('pause').addEventListener('click', () => {
  paused = !paused;
  element('pause').textContent = paused ? 'Laat lopen' : 'Stilstaan';
});
element('jump').addEventListener('click', () => (jump = true));
// Een emote begint alleen bij dieren die stilstaan.
for (const number of EMOTES) element(`emote-${number}`).addEventListener('click', () => (emote = number));
for (const [id, moment] of Object.entries(SOUND_BUTTONS)) {
  element(id).addEventListener('click', () => sounds.animals.sample(ANIMALS[selected]!.kind, moment));
}
canvas.addEventListener('pointermove', (event) => {
  if (!event.buttons) return;
  yaw -= event.movementX * 0.006;
  pitch = Math.min(1.15, Math.max(-0.1, pitch + event.movementY * 0.006));
});

select(0);
let last = performance.now();
let behind = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (behind += dt; behind >= STEP; behind -= STEP) {
    for (const walker of walkers) {
      think(walker);
      const input = { ...walker.input, ...(jump && { jump }), ...(emote && { emote }) };
      walker.state = stepPigeon(walker.state, input, garden);
    }
    jump = false;
    emote = undefined;
  }
  view.updateAnimals(
    walkers.map(({ state }, id) => ({
      ...toPose(id, state),
      kind: ANIMALS[id]!.kind,
      // Tussen twee stapjes doorschuiven, anders schokt het beeld.
      x: state.x + state.vx * behind,
      z: state.z + state.vz * behind,
      y: Math.max(garden.terrain(state.x, state.z), state.y + state.vy * behind),
    })),
    dt,
  );
  const { x, y, z } = walkers[selected]!.state;
  view.updateCamera(x, y, z, yaw, pitch, 0, dt);
  view.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
