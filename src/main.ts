import './style.css';
import { Controls } from './input/controls';
import { garden } from './maps/garden';
import { SceneView } from './render/scene';
import { STEP, spawnPigeon, stepPigeon } from './sim/pigeon';
import { startTicker } from './ticker';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const view = new SceneView(canvas, garden);
const controls = new Controls(canvas);

let previous = spawnPigeon(garden, 0);
let current = previous;
let peck = false;
controls.onPeck = () => (peck = true);

let simulated = performance.now();
startTicker(STEP * 1000, () => {
  const now = performance.now();
  if (now - simulated > 500) simulated = now - 500;
  while (now - simulated >= STEP * 1000) {
    simulated += STEP * 1000;
    previous = current;
    current = stepPigeon(current, { ...controls.movement(), peck }, garden);
    peck = false;
  }
});

let lastFrame = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, now - lastFrame) / 1000);
  lastFrame = now;
  const alpha = Math.min(1, Math.max(0, (performance.now() - simulated) / (STEP * 1000)));
  const x = previous.x + (current.x - previous.x) * alpha;
  const z = previous.z + (current.z - previous.z) * alpha;
  const speed = Math.hypot(current.vx, current.vz);
  view.updatePigeons([{ id: 0, x, z, yaw: current.yaw, speed, pecks: current.pecks }], dt);
  view.updateCamera(x, z, controls.yaw, controls.pitch, dt);
  view.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
