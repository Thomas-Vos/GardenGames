import './style.css';
import { Game } from './game';
import { garden } from './maps/garden';
import { LoadingScreen } from './ui/loading';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

const loading = new LoadingScreen(document.querySelector<HTMLElement>('#loading')!);

try {
  await loading.painted();
  new Game(canvas, ui, garden, loading).start();
} catch (error) {
  console.error(error);
  loading.stop();
  const message = document.createElement('p');
  message.className = 'fatal';
  message.textContent = 'De tuin kan niet laden. Je browser heeft WebGL nodig: werk je browser bij of zet hardwareversnelling aan.';
  ui.replaceChildren(message);
}
