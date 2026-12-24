// Bekijkpagina voor tijdens het bouwen: zelf als dier door de schuurtjestuin lopen, of er van boven op kijken.
// Openen via /tuin.html. Deze pagina zit niet in de versie voor spelers.
import * as THREE from 'three';
import { Controls } from '../input/controls';
import { petrykYard, yard } from '../maps/yard';
import { yardLayout } from '../maps/yardLayout';
import { toPose } from '../net/room';
import { setRooms } from '../render/rooms';
import { SceneView } from '../render/scene';
import { buildYard } from '../render/yard';
import { ANIMALS, type AnimalKind } from '../sim/animals';
import { Bot } from '../sim/bot';
import { NO_INPUT, STEP, stepPigeon, type PigeonState } from '../sim/pigeon';
import { NO_EMOTE } from '../sim/emotes';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('game');
const { bounds } = yardLayout;

const view = new SceneView(canvas, petrykYard);
const garden = buildYard();
// De bekijkpagina leent het beeld van het spel, en zet deze tuin op de plek van de lobbytuin.
const scene = view.garden.root.parent as THREE.Scene;
view.garden.root.visible = false;
scene.add(garden.root);
setRooms(garden.indoors);
scene.traverse((object) => {
  if (!(object instanceof THREE.DirectionalLight)) return;
  Object.assign(object.shadow.camera, { left: -15, right: 15, top: 13, bottom: -12, near: -6, far: 34 });
  object.shadow.camera.updateProjectionMatrix();
});

interface Walker { state: PigeonState; bot: Bot }

const standing = (x: number, z: number, yaw = 0): PigeonState => ({
  x, z, y: yard.terrain(x, z), yaw, head: 0, vx: 0, vz: 0, vy: 0, peckLeft: 0, pecks: 0, slowLeft: 0, carries: false, life: 0, stamina: null, ...NO_EMOTE,
});

/** Plekken om naartoe te springen. */
const PLACES = {
  Gazon: [-0.2, 1.4, 0.4],
  Schuurtjes: [-3.2, -0.3, 0.3],
  Overkapping: [-6, -0.3, 1.6],
  'Achter de schuur': [2.4, -5.6, -1.6],
  Gangetje: [8.6, 0.3, 0],
  Terras: [8, 1.6, 2.4],
  Vijver: [2.8, 5.9, 1.3],
  Brik: [0.6, 3.6, -3],
  'Doorgang in de heg': [-2.8, 1.2, Math.PI],
  'In de schuur': [5.4, -3.4, Math.PI],
} as const;

let doorOpen = false;
let above = false;
let rotated = false;
let side: -1 | 0 | 1 = 1;
let kind = 0;
let jump = false;
let peck = false;
let player = standing(...PLACES.Gazon);
const others: Walker[] = [[-1.5, -3.8], [1.5, -3.2], [-3.3, 0.6], [2.2, 2.5], [4.6, 1.6], [7.4, 2], [-7.4, -1.4]].map(([x, z]) => ({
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
toggle('door', () => garden.setDoor((doorOpen = !doorOpen)));
toggle('above', () => (above = !above));
toggle('rotate', () => (rotated = !rotated));

const top = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 80);
/** De hele tuin met wat eromheen, recht van boven. Gedraaid ligt hij zoals op een luchtfoto met het huis rechtsonder. */
function renderAbove(): void {
  const { innerWidth: w, innerHeight: h } = window;
  const half = Math.max((bounds.maxZ - bounds.minZ) / 2 + 3, ((bounds.maxX - bounds.minX) / 2 + 5) * (h / w));
  Object.assign(top, { left: (-half * w) / h, right: (half * w) / h, top: half, bottom: -half });
  const turn = rotated ? THREE.MathUtils.degToRad(20) : 0;
  top.position.set(2, 40, 0.5);
  top.up.set(Math.sin(turn), 0, -Math.cos(turn));
  top.lookAt(2, 0, 0.5);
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
  const walked = doorOpen ? petrykYard.start.open : petrykYard;
  for (behind += dt; behind >= STEP; behind -= STEP) {
    player = stepPigeon(player, { ...NO_INPUT, ...controls.movement(), yaw: controls.look.heading, jump, peck }, walked);
    jump = peck = false;
    for (const walker of others) walker.state = stepPigeon(walker.state, walker.bot.wander(walker.state, petrykYard), petrykYard);
  }
  const pose = (id: number, state: PigeonState, animal: AnimalKind) => ({
    ...toPose(id, state), kind: animal,
    // Tussen twee stapjes doorschuiven, anders schokt het beeld.
    x: state.x + state.vx * behind, z: state.z + state.vz * behind, y: Math.max(yard.terrain(state.x, state.z), state.y + state.vy * behind),
  });
  view.updateAnimals([
    pose(0, player, ANIMALS[kind]!.kind),
    ...others.map(({ state }, i) => pose(i + 1, state, ANIMALS[(i * 2 + 1) % ANIMALS.length]!.kind)),
  ], dt);
  garden.update(dt);
  view.updateFieldOfView(Math.hypot(player.vx, player.vz), dt);
  view.updateCamera(player.x, player.y, player.z, controls.look.heading, controls.look.pitch, side, dt);
  if (above) renderAbove();
  else view.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
