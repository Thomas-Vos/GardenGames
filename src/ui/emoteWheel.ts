import type { WheelMenu } from '../input/controls';
import { SLICES, WheelPointer } from '../input/wheelPointer';
import type { AnimalKind } from '../sim/animals';
import { isEmote, trickOf, type Emote, type Trick } from '../sim/emotes';
import { el, setText } from './dom';

const SVG = 'http://www.w3.org/2000/svg';
/** De maten van het menu, vanuit het midden. */
const OUTER = 100;
const INNER = 27;
/** Hier staat het cijfer, en hier het midden van het icoon met de naam eronder. */
const NUMBER_AT = 36;
const NAME_AT = 65;
const ICON_SIZE = 18;
const LINE = 11;

const TRICKS: Record<Trick, { name: string; icon: string }> = {
  wings: { name: 'Fladderen', icon: 'M12 18C8 18 3 14 2 6c4 0 8 2 10 7 2-5 6-7 10-7-1 8-6 12-10 12z' },
  ears: { name: 'Oren wiebelen', icon: 'M9 21C5 16 4 8 6 3c4 3 5 9 5 14M15 21c4-5 5-13 3-18-4 3-5 9-5 14' },
  tongue: { name: 'Tong uitsteken', icon: 'M3 8c5 4 13 4 18 0M9 11v6a3 3 0 0 0 6 0v-6M12 11v5' },
  nose: { name: 'Snuffelen', icon: 'M3 19c1-7 6-11 13-12M16 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M19 13c2 0 3 1 3 2M15 14c2 1 3 2 3 4' },
};
const CLOSE = 'M6 6l12 12M18 6L6 18';

const nameOf = (slice: number, kind: AnimalKind): { name: string; icon: string } =>
  slice === 1 ? { name: 'Kop schudden', icon: 'M2 12h20M6 7l-4 5 4 5M18 7l4 5-4 5' }
    : slice === 2 ? { name: 'Dansen', icon: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' }
    : slice === 3 ? TRICKS[trickOf(kind)]
    : slice === 4 ? { name: 'Rondje draaien', icon: 'M20 12a8 8 0 1 1-3-6M20 2v5h-5' }
    : { name: 'Sluiten', icon: CLOSE };

/** Een punt op de cirkel. `turn` is in rondjes, vanaf boven met de klok mee. */
function at(radius: number, turn: number): { x: number; y: number } {
  const angle = turn * Math.PI * 2;
  return { x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius };
}
const point = (radius: number, turn: number) => {
  const { x, y } = at(radius, turn);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
};

interface Slice {
  root: SVGGElement;
  icon: SVGPathElement;
  name: SVGTextElement;
}

/**
 * Het ronde menu om een emote te kiezen. Het is geen venster, want dan zou de browser de muis loslaten. Je kiest door de
 * muis te bewegen, met de cijfers, of door een taartpunt aan te klikken of aan te tikken.
 */
export class EmoteWheel implements WheelMenu {
  readonly root = el('div', { className: 'emotes', hidden: true });
  private readonly pointer = new WheelPointer();
  private readonly slices: Slice[] = [];
  private readonly spoken = el('p', { className: 'spoken' });
  private chosen: number | null = null;
  private kind: AnimalKind = 'pigeon';

  constructor(private readonly choose: (emote: Emote) => void, private readonly closed: () => void) {
    const picture = svg('svg', { viewBox: '-104 -104 208 208' });
    for (let i = 1; i <= SLICES; i++) this.slices.push(this.slice(i));
    picture.append(...this.slices.map(({ root }) => root));
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Emotes');
    this.spoken.setAttribute('role', 'status');
    this.root.append(picture, this.spoken);
    // Enter en spatie kiezen hier. Zonder dit springt je dier ook.
    this.root.addEventListener('keydown', (event) => {
      if (event.code !== 'Enter' && event.code !== 'Space') return;
      const index = this.slices.findIndex(({ root }) => root === event.target);
      if (index < 0) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this.pick(index + 1);
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(kind: AnimalKind): void {
    this.kind = kind;
    this.slices.forEach(({ root, icon, name }, i) => {
      const slice = nameOf(i + 1, kind);
      root.setAttribute('aria-label', `${i + 1}: ${slice.name}`);
      icon.setAttribute('d', slice.icon);
      const words = slice.name.split(' ');
      const { x, y } = at(NAME_AT, i / SLICES);
      const top = y - ((words.length - 1) * LINE) / 2;
      icon.setAttribute('transform', `translate(${(x - ICON_SIZE / 2).toFixed(1)} ${(top - 19).toFixed(1)}) scale(${ICON_SIZE / 24})`);
      name.replaceChildren(...words.map((word, line) => {
        const text = svg('tspan', { x: x.toFixed(1), y: (top + 11 + line * LINE).toFixed(1) });
        text.textContent = word;
        return text;
      }));
    });
    this.pointer.reset();
    this.show(null);
    this.root.hidden = false;
    setText(this.spoken, 'Emotes: kies met 1 tot en met 5');
  }

  move(dx: number, dy: number): void {
    this.show(this.pointer.move(dx, dy));
  }

  /** Kiest de verlichte punt. Is er geen, dan gaat het menu gewoon dicht. */
  confirm(): void {
    this.pick(this.chosen ?? SLICES);
  }

  pick(slice: number): void {
    if (!this.isOpen) return;
    this.close();
    if (isEmote(slice)) this.choose(slice);
  }

  close(): void {
    if (!this.isOpen) return;
    if (this.root.contains(document.activeElement)) (document.activeElement as SVGElement).blur();
    this.root.hidden = true;
    this.closed();
  }

  private show(slice: number | null): void {
    if (slice === this.chosen) return;
    this.chosen = slice;
    this.slices.forEach(({ root }, i) => root.classList.toggle('chosen', i + 1 === slice));
    if (slice) setText(this.spoken, nameOf(slice, this.kind).name);
  }

  private slice(number: number): Slice {
    const middle = (number - 1) / SLICES;
    const [from, to] = [middle - 0.5 / SLICES, middle + 0.5 / SLICES];
    const icon = svg('path', { class: 'emote-icon' });
    const { x, y } = at(NUMBER_AT, middle);
    const digit = svg('text', { x: x.toFixed(1), y: (y + 3.5).toFixed(1), class: 'emote-number' });
    digit.textContent = String(number);
    const name = svg('text', { class: 'emote-name' });
    const root = svg('g', { role: 'button', tabindex: '0', class: 'emote-part' });
    root.append(
      svg('path', {
        class: 'emote-slice',
        d: `M${point(INNER, from)}L${point(OUTER, from)}A${OUTER} ${OUTER} 0 0 1 ${point(OUTER, to)}L${point(INNER, to)}A${INNER} ${INNER} 0 0 0 ${point(INNER, from)}Z`,
      }),
      icon, digit, name,
    );
    root.addEventListener('pointerenter', () => this.show(number));
    // Een vinger zit vast aan waar hij begon. Los ervan kun je nog naar een andere punt schuiven.
    root.addEventListener('pointerdown', (event) => {
      if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
      this.show(number);
    });
    root.addEventListener('pointerup', (event) => {
      if (event.button === 0) this.pick(number);
    });
    // Alleen van een schermlezer: een echte klik was hierboven al klaar.
    root.addEventListener('click', (event) => event.detail === 0 && this.pick(number));
    return { root, icon, name };
  }
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}
