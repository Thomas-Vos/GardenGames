// Bekijkpagina voor tijdens het bouwen: zelf als dier door de Valkentuin lopen, of er van boven op kijken.
// Openen via /valkentuin.html. Deze pagina zit niet in de versie voor spelers.
import * as THREE from 'three';
import { Controls } from '../input/controls';
import { petrykFalcon } from '../maps/falcon';
import { falconLayout } from '../maps/falconLayout';
import { garden as lobby } from '../maps/garden';
import { toPose } from '../net/room';
import { SceneView } from '../render/scene';
import { ANIMALS, type AnimalKind } from '../sim/animals';
import { Bot } from '../sim/bot';
import { NO_EMOTE } from '../sim/emotes';
import { NO_INPUT, STEP, stepPigeon, type PigeonState } from '../sim/pigeon';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('game');
const { bounds } = falconLayout;

const view = new SceneView(canvas, lobby);
view.setMap(petrykFalcon);
const scene = view.garden.root.parent as THREE.Scene;

interface Walker { state: PigeonState; bot: Bot }

const standing = (x: number, z: number, yaw = 0): PigeonState => ({
  x, z, y: petrykFalcon.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0, carries: false, life: 0, stamina: null, ...NO_EMOTE,
});

/** Plekken om naartoe te springen. */
const PLACES = {
  Patio: [0.75, 0.9, 0.35],
  Terras: [1, -1.3, -0.6],
  Border: [3.3, 1.5, 0],
  Doorgang: [-1.2, -3.3, Math.PI / 2],
  Strook: [-7.6, 3.4, 0],
  'Achter in de strook': [-7, -6.3, Math.PI],
  Grasveld: [2.6, 4.4, 0.6],
  'Holle boomstam': [2.4, 5.85, 1.35],
  'Stenen valk': [0.25, 0.35, 0.445],
  'Houten valk': [-3.65, 5.6, 1.5],
  'In de garage': [6.6, -1.4, Math.PI],
} as const;

let doorOpen = false;
let above = false;
let rotated = false;
let side: -1 | 0 | 1 = 1;
let kind = 0;
let jump = false;
let peck = false;
let player = standing(...PLACES.Grasveld);
const others: Walker[] = [[0.9, 2.6], [1.2, -0.6], [-2.4, 5.6], [5.8, 3.4], [7.4, 5.2], [-7.4, 0.6], [-7, -3.4]].map(([x, z]) => ({
  state: standing(x!, z!), bot: new Bot(Math.random),
}));

const controls = new Controls(canvas);
controls.look.face(player.yaw);
controls.onJump = () => (jump = true);
controls.onPeck = () => (peck = true);
controls.onSwitchShoulder = () => (side = side === 1 ? -1 : 1);

for (const [name, [x, z, yaw]] of Object.entries(PLACES)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.addEventListener('click', () => {
    player = standing(x, z, yaw);
    controls.look.face(yaw);
    view.jumpCamera(player.y);
    button.blur();
  });
  element('places').append(button);
}
const toggle = (id: string, action: () => void) => element(id).addEventListener('click', () => {
  action();
  element(id).blur();
});
toggle('animal', () => (kind = (kind + 1) % ANIMALS.length));
toggle('door', () => view.setShedDoor((doorOpen = !doorOpen)));
toggle('above', () => (above = !above));
toggle('rotate', () => (rotated = !rotated));

const top = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 80);
/** De hele tuin met wat eromheen, recht van boven. Gedraaid wijst de open kant van de U naar linksonder. */
function renderAbove(): void {
  const { innerWidth: w, innerHeight: h } = window;
  const half = Math.max((bounds.maxZ - bounds.minZ) / 2 + 3, ((bounds.maxX - bounds.minX) / 2 + 5) * (h / w));
  Object.assign(top, { left: (-half * w) / h, right: (half * w) / h, top: half, bottom: -half });
  const turn = rotated ? THREE.MathUtils.degToRad(-32) : 0;
  top.position.set(0, 40, 0);
  top.up.set(Math.sin(turn), 0, -Math.cos(turn));
  top.lookAt(0, 0, 0);
  top.updateProjectionMatrix();
  const { fog } = scene;
  scene.fog = null;
  view['renderer'].render(scene, top);
  scene.fog = fog;
}

let last = performance.now();
let behind = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const walked = doorOpen ? petrykFalcon.start.open : petrykFalcon;
  for (behind += dt; behind >= STEP; behind -= STEP) {
    player = stepPigeon(player, { ...NO_INPUT, ...controls.movement(), yaw: controls.look.heading, jump, peck }, walked);
    jump = peck = false;
    for (const walker of others) walker.state = stepPigeon(walker.state, walker.bot.wander(walker.state, petrykFalcon), petrykFalcon);
  }
  const pose = (id: number, state: PigeonState, animal: AnimalKind) => ({
    ...toPose(id, state), kind: animal,
    // Tussen twee stapjes doorschuiven, anders schokt het beeld.
    x: state.x + state.vx * behind, z: state.z + state.vz * behind, y: Math.max(petrykFalcon.terrain(state.x, state.z), state.y + state.vy * behind),
  });
  view.updateAnimals([
    pose(0, player, ANIMALS[kind]!.kind),
    ...others.map(({ state }, i) => pose(i + 1, state, ANIMALS[(i * 2 + 1) % ANIMALS.length]!.kind)),
  ], dt);
  view.updateFieldOfView(Math.hypot(player.vx, player.vz), dt);
  view.updateCamera(player.x, player.y, player.z, controls.look.heading, controls.look.pitch, side, dt);
  if (above) renderAbove();
  else view.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
