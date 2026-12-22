import type { NetworkStatus } from '../net/network';
import type { InteractableId } from '../maps/types';
import type { AnimalPortraits } from '../render/portraits';
import { ANIMALS, animalName } from '../sim/animals';
import { MAX_NAME_LENGTH, MIN_PLAYERS, type LobbyState } from '../sim/lobby';
import { SENSITIVITY, type Settings } from '../settings';
import { CODE_LENGTH } from '../net/code';
import { el, setText } from './dom';

export type PanelId = 'welcome' | 'menu' | 'sign' | 'mode' | 'animal' | 'settings' | 'started';

export interface UiState {
  lobby: LobbyState;
  selfId: number;
  isHost: boolean;
  /** De code van de tuin waar je nu in staat, of null als die er (nog) niet is. */
  code: string | null;
  status: NetworkStatus;
  settings: Settings;
}

export interface UiActions {
  /** Geeft een foutmelding terug, of null als het gelukt is. */
  join(code: string): Promise<string | null>;
  leaveGarden(): void;
  toggleReady(): void;
  backToGarden(): void;
  changeSettings(change: Partial<Settings>): void;
  /** Bewegende plaatjes van alle dieren. */
  animalPortraits(): AnimalPortraits;
  panelChanged(open: boolean): void;
}

interface Panel {
  element: HTMLElement;
  update(state: UiState): void;
  /** Wordt aangeroepen als het paneel weggaat. */
  closed?(): void;
}

const prompts: Record<InteractableId, (state: UiState) => string> = {
  sign: () => 'Kamercode bekijken of invullen',
  mode: () => 'Gamemode bekijken',
  animal: () => 'Verander in een ander dier',
  settings: () => 'Instellingen openen',
  start: (state) => (selfOf(state)?.ready ? 'Toch niet klaar' : 'Ik ben klaar'),
};

const selfOf = (state: UiState) => state.lobby.players.find((p) => p.id === state.selfId);
const hostOf = (state: UiState) => state.lobby.players.find((p) => p.id === state.lobby.hostId);

/** Alles wat als HTML over de tuin heen ligt. */
export class Ui {
  private readonly dialog = el('dialog', { className: 'panel' });
  private readonly players = el('ul', { className: 'players' });
  private readonly codeLine = el('p', { className: 'code-line' });
  private readonly ownerLine = el('p', { className: 'note' });
  private readonly prompt = el('div', { className: 'prompt', hidden: true });
  private readonly promptText = el('span');
  private readonly hint = el('p', { className: 'hint' }, 'Klik in de tuin om met de muis te sturen');
  private readonly countdown = el('div', { className: 'countdown', hidden: true });
  private readonly toasts = el('div', { className: 'toasts' });
  private readonly labels = new Map<number, HTMLElement>();
  private readonly labelLayer = el('div', { className: 'labels' });
  private current: { id: PanelId; panel: Panel } | null = null;
  private state: UiState;

  constructor(root: HTMLElement, state: UiState, private readonly actions: UiActions) {
    this.state = state;
    this.countdown.setAttribute('role', 'timer');
    this.toasts.setAttribute('role', 'status');
    this.players.setAttribute('aria-label', 'Spelers in deze tuin');
    this.prompt.append(el('kbd', {}, 'E'), this.promptText);
    root.append(
      this.labelLayer,
      el('section', { className: 'corner' }, this.codeLine, this.ownerLine, this.players),
      this.prompt, this.hint, this.countdown, this.toasts, this.dialog,
    );
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (this.current?.id !== 'started') this.close();
    });
    // Toetsen in een menu mogen de duif niet besturen.
    this.dialog.addEventListener('keydown', (event) => event.stopPropagation());
    this.update(state);
  }

  get openPanel(): PanelId | null {
    return this.current?.id ?? null;
  }

  open(id: PanelId): void {
    this.current?.panel.closed?.();
    const panel = this.build(id);
    this.current = { id, panel };
    this.dialog.replaceChildren(panel.element);
    this.dialog.setAttribute('aria-label', panel.element.querySelector('h2')?.textContent ?? 'Menu');
    panel.update(this.state);
    if (!this.dialog.open) this.dialog.showModal();
    panel.element.querySelector<HTMLElement>('[data-focus]')?.focus();
    this.actions.panelChanged(true);
  }

  close(): void {
    if (!this.current) return;
    this.current.panel.closed?.();
    this.current = null;
    this.dialog.close();
    this.actions.panelChanged(false);
  }

  update(state: UiState): void {
    this.state = state;
    const { lobby } = state;
    setText(
      this.codeLine,
      state.code ? `Kamercode ${state.code}`
        : state.status === 'connecting' ? 'Kamercode aanvragen…'
        : 'Offline: geen kamercode',
    );
    this.ownerLine.hidden = state.isHost;
    setText(this.ownerLine, `Tuin van ${hostOf(state)?.name ?? 'de host'}`);
    this.players.replaceChildren(
      ...lobby.players.map((player) =>
        el('li', { className: player.ready ? 'ready' : '' },
          el('span', {}, player.name + (player.id === state.selfId ? ' (jij)' : '')),
          el('small', {}, player.ready ? 'klaar' : player.id === lobby.hostId ? 'host' : ''),
        ),
      ),
    );
    this.countdown.hidden = lobby.phase !== 'countdown';
    setText(this.countdown, String(lobby.countdown));
    this.current?.panel.update(state);
  }

  setPrompt(id: InteractableId | null): void {
    this.prompt.hidden = id === null || this.current !== null;
    if (id) setText(this.promptText, prompts[id](this.state));
  }

  setHint(visible: boolean): void {
    this.hint.hidden = !visible;
  }

  toast(text: string, isProblem = false): void {
    const toast = el('p', { className: isProblem ? 'toast problem' : 'toast' }, text);
    this.toasts.append(toast);
    while (this.toasts.childElementCount > 4) this.toasts.firstElementChild!.remove();
    setTimeout(() => toast.remove(), isProblem ? 9000 : 4500);
  }

  /** Namen boven de andere duiven. */
  updateLabels(points: Map<number, { x: number; y: number }>): void {
    for (const [id, label] of this.labels) {
      if (points.has(id)) continue;
      label.remove();
      this.labels.delete(id);
    }
    for (const [id, { x, y }] of points) {
      const player = this.state.lobby.players.find((p) => p.id === id);
      if (!player) continue;
      let label = this.labels.get(id);
      if (!label) {
        label = el('span', { className: 'label' });
        this.labels.set(id, label);
        this.labelLayer.append(label);
      }
      setText(label, player.name);
      label.classList.toggle('ready', player.ready);
      label.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  private build(id: PanelId): Panel {
    switch (id) {
      case 'welcome': return this.welcomePanel();
      case 'menu': return this.menuPanel();
      case 'sign': return this.signPanel();
      case 'mode': return this.modePanel();
      case 'animal': return this.animalPanel();
      case 'settings': return this.settingsPanel();
      case 'started': return this.startedPanel();
    }
  }

  private closeButton(text = 'Terug naar de tuin'): HTMLButtonElement {
    return el('button', { type: 'button', className: 'quiet', onclick: () => this.close() }, text);
  }

  private nameField(): HTMLInputElement {
    return el('input', {
      id: 'name', type: 'text', maxLength: MAX_NAME_LENGTH, autocomplete: 'off', spellcheck: false,
      value: this.state.settings.name,
    });
  }

  private welcomePanel(): Panel {
    const name = this.nameField();
    name.value = '';
    name.placeholder = 'Player';
    name.dataset.focus = '';
    const form = el('form', {
      onsubmit: (event) => {
        event.preventDefault();
        this.actions.changeSettings({ name: name.value });
        this.close();
      },
    },
      el('h2', {}, 'Garden Games'),
      el('p', {}, 'Je bent een duif in je eigen tuin. Vrienden kunnen met jouw kamercode binnenvliegen.'),
      el('label', { htmlFor: 'name' }, 'Hoe heet je?'),
      name,
      controlsList(),
      el('button', { type: 'submit' }, 'Naar de tuin'),
    );
    return { element: form, update: () => {} };
  }

  private menuPanel(): Panel {
    const ready = el('button', { type: 'button', onclick: () => this.actions.toggleReady() });
    const leave = el('button', { type: 'button', onclick: () => this.actions.leaveGarden() }, 'Terug naar mijn eigen tuin');
    const go = (text: string, id: PanelId) => el('button', { type: 'button', onclick: () => this.open(id) }, text);
    const resume = el('button', { type: 'button', className: 'main', onclick: () => this.close() }, 'Verder spelen');
    resume.dataset.focus = '';
    const element = el('div', { className: 'menu' },
      el('h2', {}, 'Menu'),
      resume, ready,
      go('Kamercode', 'sign'), go('Gamemode', 'mode'), go('Dier', 'animal'), go('Instellingen', 'settings'),
      leave, controlsList(),
    );
    return {
      element,
      update: (state) => {
        setText(ready, selfOf(state)?.ready ? 'Toch niet klaar' : 'Ik ben klaar');
        leave.hidden = state.isHost;
      },
    };
  }

  private signPanel(): Panel {
    const code = el('output', { className: 'code' });
    const status = el('p', { className: 'note' });
    const copy = el('button', { type: 'button', onclick: () => void copyCode() }, 'Kopieer code');
    const title = el('h2');
    const invite = el('section', {}, title, code, copy, status);

    const copyCode = async () => {
      try {
        await navigator.clipboard.writeText(this.state.code ?? '');
        setText(copy, 'Gekopieerd');
      } catch {
        getSelection()?.selectAllChildren(code);
        setText(copy, 'Kopiëren mocht niet. De code is geselecteerd');
      }
      setTimeout(() => setText(copy, 'Kopieer code'), 2500);
    };

    const input = el('input', {
      id: 'code', type: 'text', autocomplete: 'off', spellcheck: false, maxLength: CODE_LENGTH + 4,
      className: 'code-input', placeholder: 'ABCDE',
    });
    input.dataset.focus = '';
    const submit = el('button', { type: 'submit', className: 'main' }, 'Vlieg erheen');
    const problem = el('p', { className: 'problem' });
    problem.setAttribute('role', 'alert');
    const form = el('form', {
      onsubmit: async (event) => {
        event.preventDefault();
        submit.disabled = input.disabled = true;
        setText(submit, 'Onderweg…');
        setText(problem, '');
        const message = await this.actions.join(input.value);
        submit.disabled = input.disabled = false;
        setText(submit, 'Vlieg erheen');
        if (message === null) return;
        setText(problem, message);
        input.select();
      },
    }, el('label', { htmlFor: 'code' }, 'Naar de tuin van een vriend'), input, submit, problem);

    const visiting = el('section', {},
      el('p', {}, 'Wil je naar een andere tuin? Ga dan eerst terug naar je eigen tuin.'),
      el('button', { type: 'button', onclick: () => this.actions.leaveGarden() }, 'Terug naar mijn eigen tuin'),
    );
    const statusText: Record<NetworkStatus, string> = {
      connecting: 'Je code wordt aangevraagd…',
      online: 'Geef deze code aan je vrienden. Hij werkt zolang jij het spel open hebt.',
      offline: 'Geen verbinding met de PeerJS-server. Het spel probeert het vanzelf opnieuw.',
    };
    return {
      element: el('div', {}, invite, form, visiting, this.closeButton('Sluiten')),
      update: (state) => {
        const host = hostOf(state)?.name ?? 'de host';
        form.hidden = !state.isHost;
        visiting.hidden = state.isHost;
        setText(title, state.isHost ? 'Jouw kamercode' : `Tuin van ${host}`);
        setText(code, state.code ?? '·····');
        copy.disabled = state.code === null;
        setText(status, state.isHost
          ? statusText[state.status]
          : `Geef deze code aan je vrienden. Zij landen dan ook in de tuin van ${host}.`);
      },
    };
  }

  private modePanel(): Panel {
    const close = this.closeButton('Sluiten');
    close.dataset.focus = '';
    return {
      element: el('div', {},
        el('h2', {}, 'Gamemode'),
        el('p', {}, 'Er zijn nog geen gamemodes. Straks kiest de host hier wat jullie gaan spelen.'),
        close,
      ),
      update: () => {},
    };
  }

  private animalPanel(): Panel {
    let chosen = this.state.settings.animal;
    const portraits = this.actions.animalPortraits();
    const choice = el('p', { className: 'note' });
    choice.setAttribute('role', 'status');
    const showChoice = () => setText(choice, `Jouw keuze: ${animalName(chosen)}`);
    const tiles = new Map(ANIMALS.map(({ kind, name }) => {
      const input = el('input', {
        type: 'radio', name: 'animal', value: kind, checked: kind === chosen,
        onchange: () => { chosen = kind; showChoice(); portraits.hop(kind); },
      });
      if (input.checked) input.dataset.focus = '';
      const picture = portraits.canvas(kind);
      picture.setAttribute('aria-hidden', 'true');
      return [kind, el('label', {}, input, picture, name)] as const;
    }));
    const group = el('div', { className: 'animals' }, ...tiles.values());
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'Dieren');
    const form = el('form', {
      onsubmit: (event) => {
        event.preventDefault();
        // Eerst het menu weg, anders mis je het veranderen.
        this.close();
        this.actions.changeSettings({ animal: chosen });
      },
    },
      el('h2', {}, 'Kies je dier'),
      el('p', {}, 'Je verandert meteen, en iedereen in de tuin ziet dat. Dit dier ben je straks ook in het spel.'),
      group, choice,
      el('button', { type: 'submit', className: 'main' }, 'Verander'),
    );
    // Onder de muis draait een dier rond, en het gekozen dier blijft lopen.
    portraits.start((kind) =>
      tiles.get(kind)!.matches(':hover') ? 'turn' : kind === chosen ? 'walk' : 'rest',
    );
    return {
      element: form,
      closed: () => portraits.stop(),
      update: showChoice,
    };
  }

  private settingsPanel(): Panel {
    const { settings } = this.state;
    const name = this.nameField();
    name.addEventListener('change', () => this.actions.changeSettings({ name: name.value }));
    const slider = (id: string, min: number, max: number, value: number, change: (value: number) => void) =>
      el('input', {
        id, type: 'range', min: String(min), max: String(max), step: '0.05', valueAsNumber: value,
        oninput: (event) => change((event.target as HTMLInputElement).valueAsNumber),
      });
    const shoulder = el('div', { className: 'choices' },
      ...([['left', 'Links'], ['right', 'Rechts']] as const).map(([side, text]) =>
        el('label', {},
          el('input', {
            type: 'radio', name: 'shoulder', value: side, checked: side === settings.shoulder,
            onchange: () => this.actions.changeSettings({ shoulder: side }),
          }),
          text,
        ),
      ),
    );
    shoulder.setAttribute('role', 'radiogroup');
    shoulder.setAttribute('aria-labelledby', 'shoulder');
    const form = el('form', { onsubmit: (event) => { event.preventDefault(); name.blur(); this.close(); } },
      el('h2', {}, 'Instellingen'),
      el('label', { htmlFor: 'name' }, 'Naam'), name,
      el('label', { htmlFor: 'volume' }, 'Geluid'),
      slider('volume', 0, 1, settings.volume, (volume) => this.actions.changeSettings({ volume })),
      el('label', { htmlFor: 'sensitivity' }, 'Muisgevoeligheid'),
      slider('sensitivity', SENSITIVITY.min, SENSITIVITY.max, settings.sensitivity,
        (sensitivity) => this.actions.changeSettings({ sensitivity })),
      el('p', { id: 'shoulder', className: 'field' }, 'Camera over schouder'),
      shoulder,
      el('button', { type: 'submit', className: 'main' }, 'Klaar'),
    );
    return { element: form, update: () => {} };
  }

  private startedPanel(): Panel {
    const list = el('ul', { className: 'players' });
    const back = el('button', { type: 'button', className: 'main', onclick: () => this.actions.backToGarden() }, 'Iedereen terug naar de tuin');
    const leave = el('button', { type: 'button', onclick: () => this.actions.leaveGarden() }, 'Terug naar mijn eigen tuin');
    const wait = el('p', { className: 'note' }, 'De host brengt jullie terug naar de tuin.');
    return {
      element: el('div', {},
        el('h2', {}, 'De lobby werkt!'),
        el('p', {}, 'Hier begint straks het spel. Deze spelers doen mee:'),
        list, back, wait, leave,
      ),
      update: (state) => {
        list.replaceChildren(...state.lobby.players.map((p) => el('li', {}, el('span', {}, p.name))));
        back.hidden = !state.isHost;
        wait.hidden = leave.hidden = state.isHost;
      },
    };
  }
}

function controlsList(): HTMLElement {
  const row = (keys: string[], text: string) =>
    el('li', {}, el('span', {}, ...keys.map((key) => el('kbd', {}, key))), text);
  return el('ul', { className: 'controls' },
    row(['W', 'A', 'S', 'D'], 'lopen'),
    row(['Shift'], 'rennen'),
    row(['Muis'], 'sturen'),
    row(['Rechtermuisknop'], 'rondkijken'),
    row(['Spatie'], 'springen'),
    row(['E'], 'pikken en gebruiken'),
    row(['Q'], 'andere schouder'),
    row(['Esc'], 'menu'),
  );
}

/** Tekst op de startbak in de tuin. */
export function startBowlText(lobby: LobbyState): string {
  if (lobby.phase === 'countdown') return `Start over ${lobby.countdown}`;
  if (lobby.players.length < MIN_PLAYERS) return 'wacht op een vriend';
  return `${lobby.players.filter((p) => p.ready).length} van ${lobby.players.length} klaar`;
}
