import type { NetworkStatus } from '../net/network';
import type { InteractableId } from '../maps/types';
import type { AnimalPortraits } from '../render/portraits';
import { ANIMALS, animalName, type AnimalKind } from '../sim/animals';
import type { FighterInfo, FreeForAllInfo } from '../sim/freeForAll';
import type { HideInfo } from '../sim/hide';
import type { ImpostorInfo } from '../sim/impostor';
import { MAX_NAME_LENGTH, shouldRush, type LobbyState } from '../sim/lobby';
import { MODES, isGameMode, modeName, type GameMode, type RoundInfo } from '../sim/modes';
import type { PetrykInfo } from '../sim/petryk';
import { SENSITIVITY, type Settings } from '../settings';
import { CODE_LENGTH } from '../net/code';
import { isBlind, isControlling } from '../net/room';
import { el, setText } from './dom';
import { FreeForAllHud, fighterName, heartsText } from './freeForAllHud';
import type { FullScreen } from './fullScreen';
import { HideHud } from './hideHud';
import { PetrykHud, ranking, type Directions } from './petrykHud';
import { rules } from './rules';
import { StaminaBar } from './staminaBar';
import type { Stamina } from '../sim/stamina';
import { pageVersion } from '../version';
import { TouchHud, keepAboveKeyboard, resetZoom } from './touchHud';

export type PanelId = 'welcome' | 'menu' | 'sign' | 'mode' | 'rules' | 'animal' | 'settings' | 'home' | 'over';

export interface UiState {
  lobby: LobbyState;
  selfId: number;
  isHost: boolean;
  round: RoundInfo | null;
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
  chooseMode(mode: GameMode): void;
  changeSettings(change: Partial<Settings>): void;
  /** Bewegende plaatjes van alle dieren. */
  animalPortraits(): AnimalPortraits;
  /** Laat horen hoe een dier klinkt. */
  hearAnimal(kind: AnimalKind): void;
  panelChanged(open: boolean): void;
}

/** Zoveel seconden na het einde komt, behalve bij Impostor Finder, de knop terug naar de tuin pas in beeld. */
const BACK_DELAY = 5;

const version = pageVersion();

/** Een tekst die boven iets in de tuin hangt. */
export interface Label {
  x: number;
  y: number;
  text: string;
  look?: 'ready' | 'holder' | 'leaf' | 'bubble' | 'seeker' | 'ai';
  /** Hartjes achter de naam. */
  hearts?: string;
}

interface Panel {
  element: HTMLElement;
  update(state: UiState): void;
  /** Wordt aangeroepen als het paneel weggaat. */
  closed?(): void;
}

const prompts: Record<Exclude<InteractableId, GameMode>, (state: UiState) => string> = {
  sign: () => 'Kamercode bekijken of invullen',
  animal: () => 'Verander in een ander dier',
  settings: () => 'Instellingen openen',
  start: (state) => (selfOf(state)?.ready ? 'Toch niet klaar' : 'Ik ben klaar'),
};
const promptFor = (id: InteractableId, state: UiState) =>
  isGameMode(id) ? `${modeName(id)}: ${state.isHost && state.lobby.mode !== id ? 'kiezen' : 'regels bekijken'}` : prompts[id](state);

const selfOf = (state: UiState) => state.lobby.players.find((p) => p.id === state.selfId);
const hostOf = (state: UiState) => state.lobby.players.find((p) => p.id === state.lobby.hostId);
const nameOf = (state: UiState, id: number) => state.lobby.players.find((p) => p.id === id)?.name ?? 'Vertrokken speler';

/** Alles wat als HTML over de tuin heen ligt. */
export class Ui {
  private readonly dialog = el('dialog', { className: 'panel' });
  private readonly players = el('ul', { className: 'players' });
  private readonly codeLine = el('p', { className: 'code-line' });
  private readonly ownerLine = el('p', { className: 'note' });
  /** Klein onder de spelers: hoe vloeiend het spel loopt en welke versie je hebt. */
  private readonly status = el('p', { className: 'status' }, version.text);
  /** Op een touchscherm kun je hier ook op tikken. */
  readonly prompt = el('div', { className: 'prompt', hidden: true });
  private readonly promptText = el('span');
  private readonly hint = el('p', { className: 'hint' }, 'Klik in de tuin om met de muis te sturen');
  private readonly countdown = el('div', { className: 'countdown', hidden: true });
  /** Voor wie nog niet klaar is, zodra een ander dat wel is. */
  private readonly rush = el('p', { className: 'rush', hidden: true });
  private readonly toasts = el('div', { className: 'toasts' });
  /** Dekt alles af zolang iedereen in de donkere schuur staat, of zolang jij als zoeker niets mag zien. */
  private readonly shed = el('div', { className: 'shed', hidden: true });
  private readonly slow = el('p', { className: 'slow', hidden: true }, 'Au! Je bent even trager');
  private readonly stamina = new StaminaBar();
  private readonly petryk = new PetrykHud();
  private readonly hide = new HideHud();
  private readonly ffa = new FreeForAllHud();
  readonly touch = new TouchHud(() => this.open('menu'));
  private usesTouch = false;
  private readonly labels = new Map<string, HTMLElement>();
  private readonly labelLayer = el('div', { className: 'labels' });
  private current: { id: PanelId; panel: Panel } | null = null;
  private state: UiState;

  constructor(root: HTMLElement, state: UiState, private readonly actions: UiActions, private readonly screen: FullScreen) {
    this.state = state;
    this.countdown.setAttribute('role', 'timer');
    this.toasts.setAttribute('role', 'status');
    this.rush.setAttribute('role', 'status');
    this.players.setAttribute('aria-label', 'Spelers in deze tuin');
    this.prompt.append(el('kbd', { className: 'for-mouse' }, 'E'), el('kbd', { className: 'for-touch' }, 'Pik'), this.promptText);
    root.append(
      this.labelLayer,
      el('section', { className: 'corner' }, this.codeLine, this.ownerLine, this.players, this.status),
      this.prompt, this.hint, this.stamina.root, this.slow, this.petryk.root, this.hide.root, this.ffa.root, this.rush, this.countdown, this.shed, this.touch.root, this.toasts, this.dialog,
    );
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (this.current?.id !== 'over') this.close();
    });
    // Met de terugknop van een telefoon gaat een menu ook dicht als dat nog niet mag.
    this.dialog.addEventListener('close', () => {
      if (this.current && !this.dialog.open) this.dialog.showModal();
    });
    // Volledig scherm legt de pagina over een venster heen dat al open was.
    document.addEventListener('fullscreenchange', () => {
      if (!this.dialog.open) return;
      this.dialog.close();
      this.dialog.showModal();
    });
    // Toetsen in een menu mogen de duif niet besturen.
    keepAboveKeyboard(this.dialog);
    this.dialog.addEventListener('keydown', (event) => event.stopPropagation());
    this.update(state);
  }

  get openPanel(): PanelId | null {
    return this.current?.id ?? null;
  }

  /** Laat de knoppen op het scherm zien, en in alle teksten wat je daarmee doet. */
  setTouch(usesTouch: boolean): void {
    this.usesTouch = usesTouch;
    document.documentElement.classList.toggle('touch', usesTouch);
  }

  open(id: Exclude<PanelId, 'rules'>): void {
    this.show(id, this.build(id));
  }

  /** De regels van één gamemode, ook als die niet gekozen is. */
  showRules(mode: GameMode): void {
    this.show('rules', this.rulesPanel(mode));
  }

  private show(id: PanelId, panel: Panel): void {
    this.current?.panel.closed?.();
    this.current = { id, panel };
    this.dialog.replaceChildren(panel.element);
    this.dialog.setAttribute('aria-label', panel.element.querySelector('h2')?.textContent ?? 'Menu');
    panel.update(this.state);
    // Op een touchscherm zou een tekstvak meteen het toetsenbord openen, over het menu heen.
    this.dialog.autofocus = this.usesTouch;
    this.dialog.tabIndex = -1;
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
    if (this.usesTouch) this.dialog.focus();
    else panel.element.querySelector<HTMLElement>('[data-focus]')?.focus();
    this.actions.panelChanged(true);
  }

  close(): void {
    if (!this.current) return;
    this.current.panel.closed?.();
    this.current = null;
    this.dialog.close();
    resetZoom();
    this.actions.panelChanged(false);
  }

  update(state: UiState): void {
    this.state = state;
    const { lobby, round } = state;
    setText(
      this.codeLine,
      state.code ? `Kamercode ${state.code}`
        : state.status === 'connecting' ? 'Kamercode aanvragen…'
        : 'Offline: geen kamercode',
    );
    this.ownerLine.hidden = state.isHost;
    setText(this.ownerLine, `Tuin van ${hostOf(state)?.name ?? 'de host'}`);
    this.players.replaceChildren(...playerRows(state));
    this.petryk.update(round?.mode === 'petryk' ? round : null, state.selfId, (id) => nameOf(state, id));
    this.hide.update(round?.mode === 'hide' ? round : null, state.selfId);
    this.ffa.update(round?.mode === 'ffa' ? round : null);
    this.countdown.hidden = lobby.phase !== 'countdown';
    setText(this.countdown, String(lobby.countdown));
    const waiting = shouldRush(lobby, state.selfId);
    if (waiting && this.rush.hidden) this.rush.replaceChildren(el('strong', {}, 'Ren naar Start!'), el('span', {}, 'Pik daar in de voerbak als je klaar bent'));
    this.rush.hidden = !waiting;
    const inShed = round?.phase === 'shed';
    if (inShed && this.shed.hidden) {
      const kind = round.animals.find(({ id }) => id === round.bodyId)?.kind;
      this.shed.replaceChildren(
        el('p', {}, round.mode === 'impostor' ? 'De schuur is dicht. In deze ronde ben jij:' : 'De schuur is dicht. Je speelt met je eigen dier:'),
        el('strong', {}, kind ? animalName(kind) : ''),
        el('p', {}, round.mode === 'impostor'
          ? 'Niemand anders weet dit. Straks lopen jullie vanzelf naar buiten.'
          : `Straks lopen jullie vanzelf naar buiten. ${round.mode === 'ffa' ? 'Daarna is het ieder voor zich!' : 'Midden in de tuin ligt het slablaadje!'}`),
      );
    }
    const blind = isBlind(round, state.selfId);
    if (blind && round?.mode === 'hide') {
      this.shed.replaceChildren(
        el('p', {}, 'Jij bent de zoeker. Ogen dicht!'),
        el('strong', {}, String(round.timeLeft)),
        el('p', {}, 'De anderen verstoppen zich nu in het huis. Vind ze door vlak bij ze te pikken.'),
      );
    }
    this.shed.hidden = !inShed && !blind;
    const steers = isControlling(round, state.selfId);
    this.touch.update(round === null || steers || round.phase === 'playing', round?.phase === 'playing' && !steers);
    this.current?.panel.update(state);
  }

  setPrompt(id: InteractableId | null): void {
    this.prompt.hidden = id === null || this.current !== null;
    if (id) setText(this.promptText, promptFor(id, this.state));
  }

  setHint(visible: boolean): void {
    this.hint.hidden = !visible;
  }

  setStamina(stamina: Stamina | null): void {
    this.stamina.update(stamina);
  }

  setFrameRate(fps: number): void {
    setText(this.status, `${fps} fps · ${version.text}`);
  }

  setSlow(slow: boolean): void {
    this.slow.hidden = !slow;
  }

  toast(text: string, isProblem = false): void {
    const toast = el('p', { className: isProblem ? 'toast problem' : 'toast' }, text);
    this.toasts.append(toast);
    while (this.toasts.childElementCount > 4) this.toasts.firstElementChild!.remove();
    setTimeout(() => toast.remove(), isProblem ? 9000 : 4500);
  }

  /** Pijlen naar het slablaadje en het kindje. */
  pointPetryk(directions: Directions): void {
    this.petryk.point(directions);
  }

  /** Pijl naar de dichtstbijzijnde tegenstander. */
  pointEnemy(enemy: { name: string; angle: number } | null): void {
    this.ffa.point(enemy);
  }

  /** Teksten boven dieren en andere dingen. Dezelfde sleutel is steeds hetzelfde label. */
  updateLabels(wanted: Map<string, Label>): void {
    for (const [key, label] of this.labels) {
      if (wanted.has(key)) continue;
      label.remove();
      this.labels.delete(key);
    }
    for (const [key, { x, y, text, look, hearts = '' }] of wanted) {
      let label = this.labels.get(key);
      if (!label) {
        label = el('span');
        this.labels.set(key, label);
        this.labelLayer.append(label);
      }
      setText(label, text);
      const className = look ? `label ${look}` : 'label';
      if (label.className !== className) label.className = className;
      if (label.dataset.hearts !== hearts) label.dataset.hearts = hearts;
      const down = `${y.toFixed(1)}px`;
      label.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${look === 'bubble' ? `max(var(--bubble-top), ${down})` : down})`;
    }
  }

  private build(id: Exclude<PanelId, 'rules'>): Panel {
    switch (id) {
      case 'welcome': return this.welcomePanel();
      case 'menu': return this.menuPanel();
      case 'sign': return this.signPanel();
      case 'mode': return this.modePanel();
      case 'animal': return this.animalPanel();
      case 'settings': return this.settingsPanel();
      case 'home': return this.homePanel();
      case 'over': return this.overPanel();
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
    const stop = el('button', { type: 'button', onclick: () => { this.close(); this.actions.backToGarden(); } }, 'Stop de ronde voor iedereen');
    const lobbyOnly = [['Kamercode', 'sign'], ['Gamemode', 'mode'], ['Dier', 'animal']] as const;
    const go = (text: string, id: Exclude<PanelId, 'rules'>) => el('button', { type: 'button', onclick: () => this.open(id) }, text);
    const lobbyButtons = lobbyOnly.map(([text, id]) => go(text, id));
    const { screen } = this;
    const fullScreen = el('button', {
      type: 'button', className: 'for-touch', hidden: !screen.isPossible && !screen.needsHomeScreen,
      onclick: () => {
        if (screen.needsHomeScreen) return this.open('home');
        // Eerst de keuze, want bij het sluiten zou het spel anders zelf het scherm vullen.
        void screen.toggle();
        this.close();
      },
    }, screen.isOn ? 'Volledig scherm uit' : 'Volledig scherm');
    const resume = el('button', { type: 'button', className: 'main', onclick: () => this.close() }, 'Verder spelen');
    resume.dataset.focus = '';
    const element = el('div', { className: 'menu' },
      el('h2', {}, 'Menu'),
      resume, ready,
      ...lobbyButtons, go('Instellingen', 'settings'),
      stop, leave, fullScreen, controlsList(),
      el('p', { className: 'note' }, `Garden Games ${version.text}${version.commit && `, commit ${version.commit}`}`),
    );
    return {
      element,
      update: (state) => {
        setText(ready, selfOf(state)?.ready ? 'Toch niet klaar' : 'Ik ben klaar');
        leave.hidden = state.isHost;
        stop.hidden = !state.isHost || !state.round;
        setText(stop, state.lobby.players.length === 1 ? 'Terug naar de tuin' : 'Stop de ronde voor iedereen');
        for (const button of [ready, ...lobbyButtons]) button.hidden = state.round !== null;
      },
    };
  }

  /** Een iPhone of iPad laat de balken van de browser alleen weg als je het spel vanaf je beginscherm opent. */
  private homePanel(): Panel {
    const b = (text: string) => el('b', {}, text);
    return {
      element: el('div', { className: 'home' },
        el('h2', {}, 'Speel op het hele scherm'),
        el('p', {}, 'Op een iPhone of iPad kan dat vanaf je beginscherm:'),
        el('ol', { className: 'steps' },
          el('li', {}, 'Tik op de drie streepjes ', icon('lines'), ' naast het adres en kies ', b('Deel'), '. Of tik op ', icon('share'), ' als die er al staat.'),
          el('li', {}, 'Tik op het pijltje omlaag ', icon('down'), ' en kies ', b('Zet op beginscherm'), '.'),
          el('li', {}, 'Tik op ', b('Voeg toe'), ' en open het spel voortaan vanaf je beginscherm.'),
        ),
        el('p', { className: 'note' }, 'Je vindt deze uitleg terug in het menu, bij Volledig scherm.'),
        el('button', { type: 'button', className: 'main', onclick: () => this.close() }, 'Nu eerst spelen'),
      ),
      update: () => {},
    };
  }

  private signPanel(): Panel {
    const code = el('output', { className: 'code' });
    const status = el('p', { className: 'note' });
    const copy = el('button', { type: 'button', onclick: () => void copyCode() }, 'Kopieer code');
    // Een telefoon stuurt de code zo meteen door naar een chat.
    const share = el('button', { type: 'button', className: 'main for-touch', onclick: () => void shareCode() }, 'Stuur naar een vriend');
    const title = el('h2');
    const invite = el('section', {}, title, code, share, copy, status);

    const shareCode = async () => {
      const link = location.origin + location.pathname;
      try {
        await navigator.share({ text: `Kom in mijn tuin in Garden Games! Mijn kamercode is ${this.state.code}.`, url: link });
      } catch {
        // Toch niet gestuurd: de code staat er nog en kopiëren kan ook.
      }
    };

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
        copy.disabled = share.disabled = state.code === null;
        share.hidden = !('share' in navigator);
        setText(status, state.isHost
          ? statusText[state.status]
          : `Geef deze code aan je vrienden. Zij landen dan ook in de tuin van ${host}.`);
      },
    };
  }

  private modePanel(): Panel {
    const close = this.closeButton('Sluiten');
    const inputs = new Map(MODES.map(({ mode }) => [mode, el('input', {
      type: 'radio', name: 'mode', value: mode, onchange: () => this.actions.chooseMode(mode),
    })]));
    const choices = el('div', { className: 'choices' }, ...MODES.map(({ mode, name }) => el('label', {}, inputs.get(mode)!, name)));
    choices.setAttribute('role', 'radiogroup');
    choices.setAttribute('aria-label', 'Gamemode');
    (this.state.isHost ? inputs.get(this.state.lobby.mode)! : close).dataset.focus = '';
    const who = el('p', { className: 'note' });
    const title = el('h3');
    const list = el('ul', { className: 'rules' });
    let shown: GameMode | null = null;
    return {
      element: el('div', {},
        el('h2', {}, 'Gamemode'), who, choices, title, list,
        el('p', { className: 'note' }, 'Deathmatch komt later.'),
        close,
      ),
      update: (state) => {
        const { mode } = state.lobby;
        for (const [option, input] of inputs) {
          input.checked = option === mode;
          input.disabled = !state.isHost || state.round !== null;
        }
        setText(who, state.isHost ? 'Jij kiest voor iedereen. Na een wijziging moet iedereen opnieuw klaar zijn.' : `${hostOf(state)?.name ?? 'De host'} kiest de gamemode.`);
        if (mode === shown) return;
        shown = mode;
        setText(title, modeName(mode));
        list.replaceChildren(...rules[mode].map((rule) => el('li', {}, rule)));
      },
    };
  }

  private rulesPanel(mode: GameMode): Panel {
    const close = this.closeButton('Sluiten');
    close.dataset.focus = '';
    const status = el('p', { className: 'note' });
    return {
      element: el('div', {}, el('h2', {}, modeName(mode)), status, el('ul', { className: 'rules' }, ...rules[mode].map((rule) => el('li', {}, rule))), close),
      update: ({ lobby }) => setText(status, lobby.mode === mode
        ? 'Deze gamemode is gekozen. Beginnen doe je bij de voerbak Start.'
        : `Nu is ${modeName(lobby.mode)} gekozen. Alleen de host kan een andere gamemode kiezen.`),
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
        onchange: () => { chosen = kind; showChoice(); portraits.hop(kind); this.actions.hearAnimal(kind); },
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
      el('button', { type: 'button', className: 'quiet for-touch', onclick: () => this.close() }, 'Toch niet'),
    );
    // Onder de muis draait een dier rond, en het gekozen dier blijft lopen.
    portraits.start((kind) =>
      !this.usesTouch && tiles.get(kind)!.matches(':hover') ? 'turn' : kind === chosen ? 'walk' : 'rest',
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
      el('label', { htmlFor: 'sensitivity' }, el('span', { className: 'for-mouse' }, 'Muisgevoeligheid'), el('span', { className: 'for-touch' }, 'Hoe snel je draait')),
      slider('sensitivity', SENSITIVITY.min, SENSITIVITY.max, settings.sensitivity,
        (sensitivity) => this.actions.changeSettings({ sensitivity })),
      el('p', { id: 'shoulder', className: 'field' }, 'Camera over schouder'),
      shoulder,
      el('button', { type: 'submit', className: 'main' }, 'Klaar'),
    );
    return { element: form, update: () => {} };
  }

  private overPanel(): Panel {
    const title = el('h2');
    const list = el('ul', { className: 'players' });
    const back = el('button', { type: 'button', className: 'main', onclick: () => this.actions.backToGarden() }, 'Iedereen terug naar de tuin');
    const leave = el('button', { type: 'button', onclick: () => this.actions.leaveGarden() }, 'Terug naar mijn eigen tuin');
    const wait = el('p', { className: 'note' }, 'De host brengt jullie zo terug naar de tuin.');
    const intro = el('p');
    // Behalve bij Impostor Finder even wachten, zodat iedereen de eindstand ziet en niemand per ongeluk doorklikt.
    let mayLeave = this.state.round?.mode === 'impostor';
    const timer = mayLeave ? undefined : setTimeout(() => {
      mayLeave = true;
      showButtons(this.state);
    }, BACK_DELAY * 1000);
    const showButtons = ({ isHost }: UiState) => {
      back.hidden = !isHost || !mayLeave;
      leave.hidden = isHost || !mayLeave;
      wait.hidden = isHost;
    };
    return {
      closed: () => clearTimeout(timer),
      element: el('div', {}, title, intro, list, back, wait, leave),
      update: (state) => {
        showButtons(state);
        const { round } = state;
        if (!round) return;
        const result = round.mode === 'petryk' ? petrykResult(state, round) : round.mode === 'hide' ? hideResult(state, round)
          : round.mode === 'ffa' ? freeForAllResult(state, round) : impostorResult(state, round);
        setText(title, result.title);
        setText(intro, result.intro);
        list.replaceChildren(...result.rows);
      },
    };
  }
}

const row = (name: string, note: string, className = '') => el('li', { className }, el('span', {}, name), el('small', {}, note));

const playerRow = (state: UiState, id: number, note: string, className = '') =>
  row(nameOf(state, id) + (id === state.selfId ? ' (jij)' : ''), note, className);

const points = (count: number) => (count === 1 ? '1 punt' : `${count} punten`);

/** De spelers linksboven. Bij Petryk is dat meteen de stand. */
function playerRows(state: UiState): HTMLElement[] {
  const { lobby, round } = state;
  if (round?.mode === 'petryk') {
    return ranking(round).map(({ player, points: count }) => playerRow(state, player, points(count), player === round.holder ? 'holder' : ''));
  }
  if (round?.mode === 'hide') {
    return lobby.players.map(({ id }) => (id === round.seeker ? playerRow(state, id, 'zoekt', 'seeker')
      : round.found.includes(id) ? playerRow(state, id, 'gevonden', 'out') : playerRow(state, id, 'verstopt')));
  }
  if (round?.mode === 'ffa') {
    return round.fighters.map((fighter) => (fighter.hearts ? fighterRow(state, round, fighter, heartsText(fighter.hearts), fighter.player === null ? 'fighter ai' : 'fighter')
      : fighterRow(state, round, fighter, 'ligt eruit', fighter.player === null ? 'out ai' : 'out')));
  }
  return lobby.players.map(({ id, ready }) => {
    if (round) return round.out.includes(id) ? playerRow(state, id, 'ligt eruit', 'out') : playerRow(state, id, 'doet mee');
    return playerRow(state, id, ready ? 'klaar' : id === lobby.hostId ? 'host' : '', ready ? 'ready' : '');
  });
}

const nameOfFighter = (state: UiState, round: FreeForAllInfo, fighter: FighterInfo) =>
  fighterName(fighter, round, (id) => nameOf(state, id));

const fighterRow = (state: UiState, round: FreeForAllInfo, fighter: FighterInfo, note: string, className: string) =>
  row(nameOfFighter(state, round, fighter) + (fighter.body === round.bodyId ? ' (jij)' : ''), note, className);

interface Result {
  title: string;
  intro: string;
  rows: HTMLElement[];
}

function impostorResult(state: UiState, { winner, reveal, animals }: ImpostorInfo): Result {
  return {
    title: winner === null ? 'Niemand wint' : winner === state.selfId ? 'Jij wint!' : `${nameOf(state, winner)} wint!`,
    intro: 'Dit waren de spelers:',
    rows: reveal.map(({ player, body }) => {
      const kind = animals.find(({ id }) => id === body)?.kind;
      return playerRow(state, player, kind ? animalName(kind) : '', player === winner ? 'ready' : '');
    }),
  };
}

/** "jij, Sander en Thomas" */
const together = (names: string[]) => `${names.slice(0, -1).join(', ')} en ${names.at(-1)}`;

function freeForAllResult(state: UiState, round: FreeForAllInfo): Result {
  const { winners, fighters, bodyId, timeLeft } = round;
  const names = fighters.filter(({ body }) => winners.includes(body)).map((fighter) => (fighter.body === bodyId ? 'jij' : nameOfFighter(state, round, fighter)));
  return {
    title: winners.length === 0 ? 'De AI-dieren winnen!'
      : winners.length > 1 ? `Gelijkspel: ${together(names)} winnen!`
      : winners[0] === bodyId ? 'Jij wint!' : `${names[0]} wint!`,
    intro: winners.length === 0 ? 'Alle spelers liggen eruit. De eindstand:'
      : timeLeft === 0 ? 'De tijd is op. De meeste harten wint, en daarna de meeste treffers:' : 'De eindstand:',
    rows: fighters.map((fighter) => fighterRow(state, round, fighter,
      `${fighter.hearts ? `${heartsText(fighter.hearts)}, ` : ''}${fighter.hits} keer raak`, winners.includes(fighter.body) ? 'ready' : '')),
  };
}

function petrykResult(state: UiState, round: PetrykInfo): Result {
  const { winners, scores } = round;
  const names = winners.map((id) => (id === state.selfId ? 'jij' : nameOf(state, id)));
  return {
    title: scores.length === 1 ? 'De oefenronde is voorbij'
      : winners.length === 0 ? 'Niemand wint'
      : winners.length > 1 ? `Gelijkspel: ${together(names)} winnen!`
      : winners[0] === state.selfId ? 'Jij wint!' : `${names[0]} wint!`,
    intro: 'De eindstand:',
    rows: ranking(round).map(({ player, points: count, visits }) =>
      playerRow(state, player, points(count) + (visits ? `, ${visits}x bij het kindje` : ''), winners.includes(player) ? 'ready' : '')),
  };
}

function hideResult(state: UiState, { seeker, found, caught, hidden, result }: HideInfo): Result {
  const { lobby, selfId } = state;
  const isSeeker = seeker === selfId;
  const practice = lobby.players.length === 1 && isSeeker && found.length === 0 && caught + hidden > 0;
  const survivors = lobby.players.filter(({ id }) => id !== seeker && !found.includes(id));
  const seekerWins = result === 'found';
  const hidersWin = result === 'time';
  const intro = result === 'left' ? (lobby.players.some(({ id }) => id === seeker) ? 'Er zit niemand meer verstopt.' : 'De zoeker is vertrokken.')
    : practice ? `Je vond ${caught} van de ${caught + hidden} dieren.`
    : seekerWins ? 'Iedereen is gevonden.' : `De tijd is op. Niet gevonden: ${hidden} van de ${caught + hidden}.`;
  return {
    title: result === 'left' ? 'De ronde stopt'
      : practice ? (seekerWins ? 'Alles gevonden!' : 'De tijd is op')
      : seekerWins ? (isSeeker ? 'Jij wint!' : `${nameOf(state, seeker)} wint!`)
      : survivors.some(({ id }) => id === selfId) ? 'Jij wint!' : 'De verstoppers winnen!',
    intro,
    rows: lobby.players.map(({ id }) => {
      const survives = survivors.some((other) => other.id === id);
      const note = id === seeker ? 'zoeker' : survives ? 'niet gevonden' : `als ${found.indexOf(id) + 1}e gevonden`;
      return playerRow(state, id, note, (id === seeker ? seekerWins : survives && hidersWin) ? 'ready' : '');
    }),
  };
}

/** De knoppen van Safari, zodat je ze herkent. */
const ICONS = {
  lines: 'M3 6h18M3 12h18M3 18h12',
  share: 'M12 15V2M7 7l5-5 5 5M8 10H5v12h14V10h-3',
  down: 'M4 8l8 8 8-8',
};

function icon(name: keyof typeof ICONS): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

function controlsList(): HTMLElement {
  const row = (keys: string[], text: string) =>
    el('li', {}, el('span', {}, ...keys.map((key) => el('kbd', {}, key))), text);
  return el('div', {},
    el('ul', { className: 'controls for-mouse' },
      row(['W', 'A', 'S', 'D'], 'lopen'),
      row(['Shift'], 'rennen'),
      row(['Muis'], 'sturen'),
      row(['Rechtermuisknop'], 'rondkijken'),
      row(['Spatie'], 'springen'),
      row(['Klik', 'E'], 'pikken en gebruiken'),
      row(['Q'], 'andere schouder'),
      row(['Esc'], 'menu'),
    ),
    el('ul', { className: 'controls for-touch' },
      row(['Linkerduim'], 'lopen'),
      row(['Verder duwen'], 'rennen'),
      row(['Rechts vegen'], 'sturen'),
      row(['Pik'], 'of tik rechts: pikken en gebruiken'),
      row(['Spring'], 'springen'),
      row(['Kijk rond'], 'vasthouden en vegen'),
    ),
  );
}

/** Tekst op de startbak in de tuin. */
export function startBowlText(lobby: LobbyState): string {
  if (lobby.phase === 'countdown') return `Start over ${lobby.countdown}`;
  if (lobby.players.length === 1) return 'alleen oefenen';
  return `${lobby.players.filter((p) => p.ready).length} van ${lobby.players.length} klaar`;
}
