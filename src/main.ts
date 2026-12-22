import './style.css';
import { Game } from './game';
import { garden } from './maps/garden';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

try {
  new Game(canvas, ui, garden).start();
} catch (error) {
  console.error(error);
  const message = document.createElement('p');
  message.className = 'fatal';
  message.textContent = 'De tuin kan niet laden. Je browser heeft WebGL nodig: werk je browser bij of zet hardwareversnelling aan.';
  ui.replaceChildren(message);
}
