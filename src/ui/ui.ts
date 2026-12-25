import type { NetworkStatus } from '../net/network';
import type { InteractableId } from '../maps/types';
import type { AnimalPortraits } from '../render/portraits';
import { ANIMALS, animalName, type AnimalKind } from '../sim/animals';
import type { Emote } from '../sim/emotes';
import type { FighterInfo, FreeForAllInfo } from '../sim/freeForAll';
import type { HideInfo } from '../sim/hide';
import type { ImpostorInfo } from '../sim/impostor';
import { MAX_NAME_LENGTH, needsPlayers, participants, shouldRush, type LobbyState } from '../sim/lobby';
import { isGameMode, modeName, type GameMode, type RoundInfo } from '../sim/modes';
import type { PetrykInfo } from '../sim/petryk';
import type { TagInfo } from '../sim/tag';
import { SENSITIVITY, type Settings } from '../settings';
import { CODE_LENGTH } from '../net/code';
import type { FriendRow } from '../net/friends';
import type { GardensFound } from '../net/gardenWatch';
import { inviteLink } from '../net/invite';
import type { Trip } from '../net/travel';
import { isBlind, isControlling, isSpectator, isWaiting } from '../net/room';
import { confirmButton, copyButton } from './buttons';
import { el, setText } from './dom';
import { EmoteWheel } from './emoteWheel';
import { FreeForAllHud, fighterName, heartsText } from './freeForAllHud';
import type { FullScreen } from './fullScreen';
import { HideHud } from './hideHud';
import { SEARCHING, problems, tripText } from './messages';
import { PetrykHud, ranking, type Directions } from './petrykHud';
import { qualityField } from './qualityField';
import { RowList, gardenText, presenceText, type RowButton } from './rows';
import { rules } from './rules';
import { StaminaBar } from './staminaBar';
import type { Stamina } from '../sim/stamina';
import { TagHud, tagSeconds } from './tagHud';
import { pageVersion } from '../version';
import { TouchHud, keepAboveKeyboard, resetZoom } from './touchHud';

export type PanelId = 'welcome' | 'menu' | 'sign' | 'friends' | 'gardens' | 'guests' | 'rules' | 'animal' | 'settings' | 'home' | 'nearby' | 'over';

export interface UiState {
  lobby: LobbyState;
  selfId: number;
  /** Je bent de baas over deze tuin. Niet zolang je op weg bent naar een andere. */
  isHost: boolean;
  round: RoundInfo | null;
  /** De code van de tuin waar je nu in staat, of null als die er (nog) niet is. */
  code: string | null;
  status: NetworkStatus;
  /** Je hebt nu een code die alleen voor dit tabblad geldt. */
  temporary: boolean;
  /** Je bent onderweg naar een andere tuin en loopt zolang in je eigen tuin. */
  trip: Trip | null;
  friends: FriendRow[];
  gardens: GardensFound;
  /** Of iedereen je tuin kan vinden. */
  open: 'closed' | 'opening' | 'open';
  /** De code van je open tuin, die alleen nu geldt. */
  openCode: string | null;
  /** Snel spelen zoekt nog een tuin. */
  searching: boolean;
  settings: Settings;
}

export interface UiActions {
  /** Geeft een foutmelding terug, of null als het gelukt is. */
  join(code: string): Promise<string | null>;
  /** Terug naar je eigen tuin, of daar blijven als je onderweg bent. */
  leaveGarden(): void;
  renewCode(): void;
  /** Kijk wie er online is, zolang het lijstje open staat. */
  watchFriends(open: boolean): void;
  /** Of je via een uitnodiging komt en nog moet vertrekken. */
  isInvited(): boolean;
  forgetFriend(code: string): void;
  /** Haal de lijst met open tuinen op, zolang iemand ernaar kijkt. */
  watchGardens(open: boolean): void;
  /** Zoals `join`, maar dan naar een tuin van die lijst. */
  visitOpenGarden(code: string): Promise<string | null>;
  /** Laat de browser vragen of hij je wifi op mag, en probeer het daarna nog eens. Geeft een foutmelding, of null als het lukte. */
  askNearby(): Promise<string | null>;
  /** Probeer nog eens binnen te komen waar het net niet lukte. */
  retryJoin(): Promise<string | null>;
  quickPlay(): void;
  openGarden(): void;
  closeGarden(): void;
  removePlayer(id: number): void;
  backToGarden(): void;
  changeSettings(change: Partial<Settings>): void;
  /** Laadt de pagina opnieuw, met de instellingen van nu. */
  reload(): void;
  /** Bewegende plaatjes van alle dieren. */
  animalPortraits(): AnimalPortraits;
  /** Laat horen hoe een dier klinkt. */
  hearAnimal(kind: AnimalKind): void;
  playEmote(emote: Emote): void;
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
  sign: () => 'Samen spelen',
  animal: () => 'Verander in een ander dier',
  settings: () => 'Instellingen openen',
  start: (state) => (state.trip ? 'Je bent onderweg' : needsPlayers(state.lobby) ? 'Je hebt nog een speler nodig' : selfOf(state)?.ready ? 'Toch niet klaar' : 'Ik ben klaar'),
};
const promptFor = (id: InteractableId, state: UiState) =>
  isGameMode(id) ? `${modeName(id)}: ${state.isHost && state.lobby.mode !== id ? 'kiezen' : 'regels bekijken'}` : prompts[id](state);

const selfOf = (state: UiState) => state.lobby.players.find((p) => p.id === state.selfId);
export const hostName = ({ trip, lobby }: UiState): string =>
  (trip ? trip.host : lobby.players.find((p) => p.id === lobby.hostId)?.name) ?? 'je vriend';
const nameOf = (state: UiState, id: number) => state.lobby.players.find((p) => p.id === id)?.name ?? 'Vertrokken speler';

/** Alles wat als HTML over de tuin heen ligt. */
export class Ui {
  private readonly dialog = el('dialog', { className: 'panel' });
  /** Blijft altijd in beeld zolang onbekenden kunnen binnenkomen. Alleen tekst, want tijdens het spelen heb je geen cursor. Sluiten doe je bij het bord. */
  private readonly openBadge = el('p', { className: 'open-badge', hidden: true }, 'Open voor iedereen');
  private readonly players = el('ul', { className: 'players' });
  private readonly codeLine = el('p', { className: 'code-line' });
  private readonly ownerLine = el('p', { className: 'note' });
  /** Klein onder de spelers: hoe vloeiend het spel loopt en welke versie je hebt. */
  private readonly status = el('p', { className: 'status' }, version.text);
  /** Op een touchscherm kun je hier ook op tikken. */
  readonly prompt = el('div', { className: 'prompt', hidden: true });
  private readonly promptText = el('span');
  private readonly spectatorTip = el('span');
  private readonly spectator = el('p', { className: 'spectator', hidden: true }, el('b', {}, 'Je kijkt mee tot de volgende ronde'), this.spectatorTip);
  private readonly hint = el('p', { className: 'hint' }, 'Klik in de tuin om met de muis te sturen');
  private readonly countdown = el('div', { className: 'countdown', hidden: true });
  /** Voor wie nog niet klaar is, zodra een ander dat wel is. */
  private readonly rush = el('p', { className: 'rush', hidden: true });
  /** Zolang je op weg bent naar een andere tuin. */
  private readonly tripTitle = el('strong');
  private readonly tripNote = el('span');
  private readonly trip = el('section', { className: 'petryk trip', hidden: true }, this.tripTitle, this.tripNote);
  private readonly toasts = el('div', { className: 'toasts' });
  /** Dekt alles af zolang iedereen in de donkere schuur staat, of zolang jij als zoeker niets mag zien. */
  private readonly shed = el('div', { className: 'shed', hidden: true });
  private readonly slow = el('p', { className: 'slow', hidden: true }, 'Au! Je bent even trager');
  private readonly stamina = new StaminaBar();
  private readonly petryk = new PetrykHud();
  private readonly hide = new HideHud();
  private readonly ffa = new FreeForAllHud();
  private readonly tag = new TagHud();
  readonly touch = new TouchHud(() => this.open('menu'));
  readonly emotes: EmoteWheel;
  private usesTouch = false;
  private readonly labels = new Map<string, HTMLElement>();
  private readonly labelLayer = el('div', { className: 'labels' });
  private current: { id: PanelId; panel: Panel } | null = null;
  private state: UiState;

  constructor(private readonly root: HTMLElement, state: UiState, private readonly actions: UiActions, private readonly screen: FullScreen) {
    this.state = state;
    this.emotes = new EmoteWheel((emote) => actions.playEmote(emote), () => root.classList.remove('choosing'));
    this.countdown.setAttribute('role', 'timer');
    this.toasts.setAttribute('role', 'status');
    this.rush.setAttribute('role', 'status');
    this.spectator.setAttribute('role', 'status');
    this.trip.setAttribute('role', 'status');
    this.players.setAttribute('aria-label', 'Spelers in deze tuin');
    this.prompt.append(el('kbd', { className: 'for-mouse' }, 'E'), el('kbd', { className: 'for-touch' }, 'Pik'), this.promptText);
    root.append(
      this.labelLayer,
      el('section', { className: 'corner' }, this.codeLine, this.ownerLine, this.openBadge, this.players, this.status),
      this.prompt, this.hint, this.stamina.root, this.spectator, this.slow, this.petryk.root, this.hide.root, this.ffa.root, this.tag.root, this.tag.shout, this.trip, this.rush, this.countdown, this.shed, this.touch.root, this.emotes.root, this.toasts, this.dialog,
    );
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      // Achter het laadscherm zie je het menu nog niet, dus dan sluit je het ook niet.
      const isHidden = document.documentElement.classList.contains('loading');
      if (this.current?.id !== 'over' && !isHidden) this.close();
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

  /** Het ronde menu met emotes, met de naam die bij je dier past. */
  openEmotes(kind: AnimalKind): void {
    this.root.classList.add('choosing');
    this.emotes.open(kind);
  }

  private show(id: PanelId, panel: Panel): void {
    this.emotes.close();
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
    this.focusPanel();
    this.actions.panelChanged(true);
  }

  /** Zet het toetsenbord klaar in het menu dat open staat. Achter het laadscherm kan dat nog niet, dus daarna nog een keer. */
  focusPanel(): void {
    if (this.usesTouch) this.dialog.focus();
    else this.current?.panel.element.querySelector<HTMLElement>('[data-focus]')?.focus();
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
        : state.status === 'occupied' ? 'Kamercode nog even bezet…'
        : 'Offline: geen kamercode',
    );
    this.ownerLine.hidden = state.isHost;
    setText(this.ownerLine, `${state.trip ? 'Op weg naar de tuin' : 'Tuin'} van ${hostName(state)}`);
    this.openBadge.hidden = state.open === 'closed';
    this.trip.hidden = state.trip === null && !state.searching;
    if (state.trip || state.searching) {
      const { title, note } = state.trip ? tripText(state.trip) : SEARCHING;
      setText(this.tripTitle, title);
      setText(this.tripNote, `${note} Toch niet? Kies dan ${this.usesTouch ? 'Menu' : 'Esc'}.`);
    }
    this.players.replaceChildren(...playerRows(state));
    this.petryk.update(round?.mode === 'petryk' ? round : null, state.selfId, (id) => nameOf(state, id));
    this.hide.update(round?.mode === 'hide' ? round : null, state.selfId);
    this.ffa.update(round?.mode === 'ffa' ? round : null);
    this.tag.update(round?.mode === 'tag' ? round : null, state.selfId, (id) => nameOf(state, id));
    this.countdown.hidden = lobby.phase !== 'countdown';
    setText(this.countdown, String(lobby.countdown));
    const waiting = shouldRush(lobby, state.selfId);
    if (waiting && this.rush.hidden) this.rush.replaceChildren(el('strong', {}, 'Ren naar Start!'), el('span', {}, 'Pik daar in de voerbak als je klaar bent'));
    this.rush.hidden = !waiting;
    const spectates = isSpectator(round);
    setText(this.spectatorTip, `${this.usesTouch ? 'Tik rechts' : 'Klik'} om een ander dier te volgen`);
    this.spectator.hidden = !spectates || round?.phase === 'over';
    const inShed = round?.phase === 'shed' && !spectates;
    if (inShed && this.shed.hidden) {
      const kind = round.animals.find(({ id }) => id === round.bodyId)?.kind;
      this.shed.replaceChildren(
        el('p', {}, round.mode === 'impostor' ? 'De schuur is dicht. In deze ronde ben jij:' : 'De schuur is dicht. Je speelt met je eigen dier:'),
        el('strong', {}, kind ? animalName(kind) : ''),
        el('p', {}, round.mode === 'impostor'
          ? 'Niemand anders weet dit. Straks lopen jullie vanzelf naar buiten.'
          : `Straks lopen jullie vanzelf naar buiten. ${round.mode === 'ffa' ? 'Daarna is het ieder voor zich!' : round.mode === 'tag' ? 'Daar hoor je wie de tikker is.' : 'Midden in de tuin ligt het slablaadje!'}`),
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
    this.touch.update(round === null || steers || spectates || round.phase === 'playing', spectates || (round?.phase === 'playing' && !steers && !isWaiting(round, state.selfId)));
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
      case 'friends': return this.friendsPanel();
      case 'gardens': return this.gardensPanel();
      case 'guests': return this.guestsPanel();
      case 'animal': return this.animalPanel();
      case 'settings': return this.settingsPanel();
      case 'home': return this.homePanel();
      case 'nearby': return this.nearbyPanel();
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
    const isInvited = this.actions.isInvited();
    const start = (next: () => void) => {
      this.actions.changeSettings({ name: name.value });
      next();
    };
    const form = el('form', {
      onsubmit: (event) => {
        event.preventDefault();
        start(() => this.close());
      },
    },
      el('h2', {}, 'Garden Games'),
      el('p', {}, isInvited ? 'Je bent uitgenodigd! Vul je naam in, dan vlieg je meteen naar de tuin van je vriend.'
        : 'Je bent een duif in je eigen tuin. Vrienden kunnen met jouw kamercode binnenvliegen.'),
      el('label', { htmlFor: 'name' }, 'Hoe heet je?'),
      name,
      el('button', { type: 'submit' }, isInvited ? 'Vlieg erheen' : 'Naar mijn tuin'),
      !isInvited && el('div', { className: 'pair' },
        el('button', { type: 'button', onclick: () => start(() => { this.close(); this.actions.quickPlay(); }) }, 'Snel spelen'),
        el('button', { type: 'button', onclick: () => start(() => this.open('sign')) }, 'Met vrienden'),
      ),
      !isInvited && el('p', { className: 'note' }, 'Bij Snel spelen speel je met iedereen die er nu is, ook onbekenden. Zij zien je naam.'),
      controlsList(),
    );
    return { element: form, update: () => {} };
  }

  private menuPanel(): Panel {
    const leave = el('button', { type: 'button', onclick: () => this.actions.leaveGarden() }, 'Terug naar mijn eigen tuin');
    const stop = el('button', { type: 'button', onclick: () => { this.close(); this.actions.backToGarden(); } }, 'Stop de ronde voor iedereen');
    // In de tuin staat hier een voerbak voor, maar tijdens een ronde kun je daar niet bij.
    const settings = el('button', { type: 'button', onclick: () => this.open('settings') }, 'Instellingen');
    const guests = el('button', { type: 'button', onclick: () => this.open('guests') }, 'Spelers in je tuin');
    const shut = el('button', { type: 'button', onclick: () => this.actions.closeGarden() }, 'Sluit mijn tuin voor onbekenden');
    const where = el('p', { className: 'note' }, 'Samen spelen, gamemode, dier, instellingen en Start vind je bij het bord en de voerbakken in de tuin.');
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
      resume, settings, guests, shut, stop, leave, fullScreen, where, controlsList(),
      el('p', { className: 'note' }, `Garden Games ${version.text}${version.commit && `, commit ${version.commit}`}`),
    );
    return {
      element,
      update: (state) => {
        leave.hidden = state.isHost && !state.searching;
        shut.hidden = state.open === 'closed';
        guests.hidden = !state.isHost || !state.round || state.lobby.players.length === 1;
        setText(leave, state.trip || state.searching ? 'Blijf in mijn eigen tuin' : 'Terug naar mijn eigen tuin');
        stop.hidden = !state.isHost || !state.round;
        setText(stop, state.lobby.players.length === 1 ? 'Terug naar de tuin' : 'Stop de ronde voor iedereen');
        settings.hidden = !state.round;
        where.hidden = state.round !== null;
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

  /** Android houdt de browser waarschijnlijk tegen op je eigen wifi. Alleen de speler kan dat aanzetten. */
  private nearbyPanel(): Panel {
    const b = (text: string) => el('b', {}, text);
    const problem = el('p', { className: 'problem' });
    problem.setAttribute('role', 'alert');
    const byHand = el('p', { hidden: true }, 'Zet het zelf aan: open de ', b('Instellingen'), ' van je telefoon en kies ', b('Apps'), ', je browser, ', b('Rechten'), ', ', b('Apparaten in de buurt'), ' en ', b('Toestaan'), '. Kom dan terug.');
    const why = el('p', {}, 'Je telefoon houdt je browser waarschijnlijk tegen op je eigen wifi. Tik op de knop en kies daarna ', b('Toestaan'), '.');
    let asked = false;
    const go = el('button', { type: 'button', className: 'main', onclick: async () => {
      go.disabled = true;
      setText(problem, '');
      setText(go, asked ? 'Onderweg…' : 'Wachten op je antwoord…');
      const message = await (asked ? this.actions.retryJoin() : this.actions.askNearby());
      if (message === null) return;
      asked = true;
      go.disabled = false;
      setText(go, 'Probeer opnieuw');
      const isBlocked = message === problems.failed;
      setText(problem, isBlocked ? 'Het is nog niet gelukt.' : message);
      why.hidden = true;
      byHand.hidden = !isBlocked;
    } }, 'Vraag toestemming');
    return {
      element: el('div', {},
        el('h2', {}, 'De tuin is niet te bereiken'), why, problem, byHand, go,
        el('p', { className: 'note' }, 'Android noemt dit ‘Apparaten in de buurt’. Het spel gebruikt het alleen om met andere spelers te verbinden. Zit je niet op dezelfde wifi als je vriend, dan ligt het aan iets anders.'),
        this.closeButton('Sluiten'),
      ),
      update: () => {},
    };
  }

  /** Het bord met je kamercode: hier regel je alles om samen te spelen. */
  private signPanel(): Panel {
    const code = el('output', { className: 'code' });
    const status = el('p', { className: 'note' });
    const link = () => inviteLink(location.href, this.state.code ?? '');
    const copyCode = copyButton('Kopieer code', () => this.state.code ?? '', () => getSelection()?.selectAllChildren(code));
    const copyLink = copyButton('Kopieer link', link, () => {});
    // Een telefoon stuurt de link zo meteen door naar een chat.
    const share = el('button', { type: 'button', className: 'main for-touch', onclick: () => void shareLink() }, 'Stuur een uitnodiging');
    const title = el('h3');
    const invite = el('section', {}, title, code, share, el('div', { className: 'pair' }, copyLink, copyCode), status);

    const shareLink = async () => {
      try {
        await navigator.share({ text: 'Kom in mijn tuin in Garden Games!', url: link() });
      } catch {
        // Toch niet gestuurd: de code staat er nog en kopiëren kan ook.
      }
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
    }, el('label', { htmlFor: 'code' }, 'Heb je een code van een vriend?'), input, submit, problem);

    const go = (text: string, id: Exclude<PanelId, 'rules'>) => el('button', { type: 'button', onclick: () => this.open(id) }, text);
    const together = el('section', {}, this.quickButton(), el('div', { className: 'pair' }, go('Vrienden', 'friends'), go('Open tuinen', 'gardens')));
    const guests = go('Spelers in je tuin', 'guests');
    const open = confirmButton('Zet mijn tuin open', 'Iedereen kan dan binnenkomen, ook onbekenden, en ziet je naam. Je tuin gaat weer dicht als je hem sluit of de pagina ververst.', 'Ja, zet open', () => this.actions.openGarden());
    const shut = el('button', { type: 'button', onclick: () => this.actions.closeGarden() }, 'Sluit mijn tuin');
    const visiting = el('section', {},
      el('p', {}, 'Wil je naar een andere tuin? Ga dan eerst terug naar je eigen tuin.'),
      el('button', { type: 'button', onclick: () => this.actions.leaveGarden() }, 'Terug naar mijn eigen tuin'),
    );
    const renew = confirmButton('Nieuwe code', 'Je oude code en links werken dan niet meer. Wie nu in je tuin is, moet eruit.', 'Ja, nieuwe code', () => this.actions.renewCode());
    const statusText: Record<NetworkStatus, string> = {
      connecting: 'Je code wordt aangevraagd…',
      online: 'Dit is jouw vaste code. Hij werkt zolang jij het spel open hebt.',
      offline: 'Geen verbinding met de PeerJS-server. Het spel probeert het vanzelf opnieuw.',
      occupied: 'Je code is nog bezet door je vorige bezoek. Het spel probeert het vanzelf opnieuw. Dit kan een minuut duren.',
    };
    return {
      element: el('div', {}, el('h2', {}, 'Samen spelen'), together, form, visiting, invite, guests, open.root, shut, renew.root, this.closeButton('Sluiten')),
      update: (state) => {
        form.hidden = together.hidden = renew.root.hidden = !state.isHost;
        open.root.hidden = !state.isHost || state.open !== 'closed';
        shut.hidden = !state.isHost || state.open === 'closed';
        guests.hidden = !state.isHost || state.lobby.players.length === 1;
        visiting.hidden = state.isHost;
        setText(title, state.isHost ? 'Jouw kamercode' : `Tuin van ${hostName(state)}`);
        setText(code, state.code ?? '·····');
        copyCode.disabled = copyLink.disabled = share.disabled = state.code === null;
        renew.button.disabled = state.status === 'connecting';
        share.hidden = !('share' in navigator);
        setText(status, !state.isHost ? `Vrienden met deze code landen ook in de tuin van ${hostName(state)}.`
          : state.temporary && state.status === 'online' ? 'Dit is een tijdelijke code. Je vaste code is bezet, bijvoorbeeld door een ander tabblad.'
          : statusText[state.status]);
      },
    };
  }

  /** De knop om ergens heen te vliegen, in een lijst met tuinen. Een fout staat onder de lijst. */
  private goButton(problem: HTMLElement, join: (code: string) => Promise<string | null>, busyChanged: (busy: boolean) => void): RowButton {
    return {
      text: 'Ga erheen', className: 'main',
      onClick: async ({ key }, button) => {
        busyChanged(true);
        setText(button, 'Onderweg…');
        setText(problem, '');
        const message = await join(key);
        setText(button, 'Ga erheen');
        setText(problem, message ?? '');
        busyChanged(false);
      },
    };
  }

  private friendsPanel(): Panel {
    const problem = el('p', { className: 'problem' });
    problem.setAttribute('role', 'alert');
    let busy = false;
    const update = ({ friends }: UiState) => {
      empty.hidden = friends.length > 0;
      list.update(friends.map(({ code, name, presence }) => {
        const { text, canJoin } = presenceText(presence);
        return { key: code, name, note: text, isGood: canJoin, isDisabled: !canJoin || busy };
      }));
    };
    const list = new RowList([
      this.goButton(problem, (code) => this.actions.join(code), (now) => { busy = now; update(this.state); }),
      { text: '✕', label: ({ name }) => `Haal ${name} uit de lijst`, className: 'quiet', always: true, onClick: ({ key }) => this.actions.forgetFriend(key) },
    ]);
    const empty = el('p', {}, 'Nog niemand. Bezoek de tuin van een vriend met een code of een link, dan staat die vriend hier de volgende keer.');
    this.actions.watchFriends(true);
    return {
      element: el('div', {}, el('h2', {}, 'Vrienden'), empty, list.root, problem,
        el('p', { className: 'note' }, 'Hier staan tuinen waar je geweest bent. Dit lijstje staat alleen in deze browser.'), this.backButton('sign')),
      closed: () => this.actions.watchFriends(false),
      update,
    };
  }

  /** Tuinen van iedereen die hem heeft opengezet. */
  private gardensPanel(): Panel {
    const problem = el('p', { className: 'problem' });
    problem.setAttribute('role', 'alert');
    const note = el('p');
    note.setAttribute('role', 'status');
    let busy = false;
    const update = ({ gardens, openCode }: UiState) => {
      const others = typeof gardens === 'object' ? gardens.filter(({ code }) => code !== openCode) : [];
      note.hidden = others.length > 0;
      setText(note, gardens === 'checking' ? 'Even kijken…' : gardens === 'failed' ? 'De lijst antwoordt nu niet. Het spel probeert het zo opnieuw.'
        : 'Er staat nu geen andere tuin open. Met Snel spelen zet je die van jou open, dan kan een ander bij jou komen.');
      list.update(others.map((garden) => {
        const { text, canJoin } = gardenText(garden);
        return { key: garden.code, name: garden.name, note: text, isGood: canJoin, isDisabled: !canJoin || busy };
      }));
    };
    const list = new RowList([this.goButton(problem, (code) => this.actions.visitOpenGarden(code), (now) => { busy = now; update(this.state); })]);
    this.actions.watchGardens(true);
    return {
      element: el('div', {}, el('h2', {}, 'Open tuinen'), note, list.root, problem, this.quickButton(),
        el('p', { className: 'note' }, 'Hier kun je onbekenden tegenkomen. Zij zien de naam die jij hebt ingevuld.'), this.backButton('sign')),
      closed: () => this.actions.watchGardens(false),
      update,
    };
  }

  /** Wie er bij jou is, met een knop om iemand weg te sturen. */
  private guestsPanel(): Panel {
    const nobody = el('p', {}, 'Er is nu niemand anders in je tuin.');
    const close = this.closeButton('Sluiten');
    close.dataset.focus = '';
    const list = new RowList([{
      text: 'Zet eruit', label: ({ name }) => `Zet ${name} uit de tuin`, className: 'quiet',
      onClick: ({ key }, button) => {
        if (button.className === 'danger') return this.actions.removePlayer(Number(key));
        button.className = 'danger';
        setText(button, 'Zeker weten?');
        setTimeout(() => {
          button.className = 'quiet';
          setText(button, 'Zet eruit');
        }, 4000);
      },
    }]);
    return {
      element: el('div', {}, el('h2', {}, 'Spelers in je tuin'), nobody, list.root,
        el('p', { className: 'note' }, 'Wie je eruit zet, kan met hetzelfde tabblad niet terugkomen. Wil je helemaal geen onbekenden, sluit dan je tuin bij het bord.'), close),
      update: ({ lobby }) => {
        const guests = lobby.players.filter(({ id }) => id !== lobby.hostId);
        nobody.hidden = guests.length > 0;
        list.update(guests.map(({ id, name }) => ({ key: String(id), name, note: '' })));
      },
    };
  }

  private quickButton(): HTMLButtonElement {
    return el('button', { type: 'button', className: 'main', onclick: () => { this.close(); this.actions.quickPlay(); } }, 'Snel spelen');
  }

  private backButton(id: Exclude<PanelId, 'rules'>): HTMLButtonElement {
    const back = el('button', { type: 'button', className: 'quiet', onclick: () => this.open(id) }, 'Terug');
    back.dataset.focus = '';
    return back;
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
    const picture = qualityField(this.actions, settings.quality);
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
      ...picture.elements,
      el('button', { type: 'submit', className: 'main' }, 'Klaar'),
    );
    return { element: form, update: (state) => picture.update(state, hostName(state)) };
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
          : round.mode === 'ffa' ? freeForAllResult(state, round) : round.mode === 'tag' ? tagResult(state, round) : impostorResult(state, round);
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
  if (!state.round) return activeRows(state);
  return [...activeRows(state), ...state.lobby.players.filter(({ watching }) => watching).map(({ id }) => playerRow(state, id, 'kijkt mee', 'watching'))];
}

/** Iedereen die nu meespeelt. */
function activeRows(state: UiState): HTMLElement[] {
  const { lobby, round } = state;
  if (round?.mode === 'petryk') {
    return ranking(round).map(({ player, points: count }) => playerRow(state, player, points(count), player === round.holder ? 'holder' : ''));
  }
  if (round?.mode === 'hide') {
    return participants(lobby).map(({ id }) => (id === round.seeker ? playerRow(state, id, 'zoekt', 'seeker')
      : round.found.includes(id) ? playerRow(state, id, 'gevonden', 'out') : playerRow(state, id, 'verstopt')));
  }
  if (round?.mode === 'ffa') {
    return round.fighters.map((fighter) => (fighter.hearts ? fighterRow(state, round, fighter, heartsText(fighter.hearts), fighter.player === null ? 'fighter ai' : 'fighter')
      : fighterRow(state, round, fighter, 'ligt eruit', fighter.player === null ? 'out ai' : 'out')));
  }
  if (round?.mode === 'tag') {
    return round.scores.map((score) => playerRow(state, score.player, `${score.seconds} s tikker`, score.player === round.tagger ? 'seeker' : ''));
  }
  if (state.trip) return lobby.players.map(({ id }) => playerRow(state, id, ''));
  return (round ? participants(lobby) : lobby.players).map(({ id, ready }) => {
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

function tagResult(state: UiState, { winners, scores, timeLeft }: TagInfo): Result {
  const names = winners.map((id) => (id === state.selfId ? 'jij' : nameOf(state, id)));
  return {
    title: timeLeft > 0 ? 'De ronde stopt'
      : winners.length > 1 ? `Gelijkspel: ${together(names)} winnen!`
      : winners[0] === state.selfId ? 'Jij wint!' : `${names[0] ?? 'Niemand'} wint!`,
    intro: timeLeft > 0 ? 'Er is niemand meer om te tikken. Zo lang was je tikker:' : 'De tijd is op. Wie het kortst tikker was, wint:',
    rows: scores.map((score) => playerRow(state, score.player, tagSeconds(score), winners.includes(score.player) ? 'ready' : '')),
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
  const { selfId } = state;
  const players = participants(state.lobby);
  const isSeeker = seeker === selfId;
  const practice = players.length === 1 && isSeeker && found.length === 0 && caught + hidden > 0;
  const survivors = players.filter(({ id }) => id !== seeker && !found.includes(id));
  const seekerWins = result === 'found';
  const hidersWin = result === 'time';
  const intro = result === 'left' ? (players.some(({ id }) => id === seeker) ? 'Er zit niemand meer verstopt.' : 'De zoeker is vertrokken.')
    : practice ? `Je vond ${caught} van de ${caught + hidden} dieren.`
    : seekerWins ? 'Iedereen is gevonden.' : `De tijd is op. Niet gevonden: ${hidden} van de ${caught + hidden}.`;
  return {
    title: result === 'left' ? 'De ronde stopt'
      : practice ? (seekerWins ? 'Alles gevonden!' : 'De tijd is op')
      : seekerWins ? (isSeeker ? 'Jij wint!' : `${nameOf(state, seeker)} wint!`)
      : survivors.some(({ id }) => id === selfId) ? 'Jij wint!' : 'De verstoppers winnen!',
    intro,
    rows: players.map(({ id }) => {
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
      row(['Muis'], 'kijken en sturen'),
      row(['Spatie'], 'springen'),
      row(['Klik', 'E'], 'pikken en gebruiken'),
      row(['Q'], 'andere schouder'),
      row(['F'], 'emote kiezen'),
      row(['Esc'], 'menu'),
    ),
    el('ul', { className: 'controls for-touch' },
      row(['Linkerduim'], 'lopen'),
      row(['Verder duwen'], 'rennen'),
      row(['Rechts vegen'], 'kijken en sturen'),
      row(['Pik'], 'of tik rechts: pikken en gebruiken'),
      row(['Spring'], 'springen'),
      row(['Emote'], 'emote kiezen'),
    ),
  );
}

/** Tekst op de startbak in de tuin. */
export function startBowlText(lobby: LobbyState): string {
  if (lobby.phase === 'countdown') return `Start over ${lobby.countdown}`;
  if (needsPlayers(lobby)) return 'vanaf 2 spelers';
  if (lobby.players.length === 1) return 'alleen oefenen';
  return `${lobby.players.filter((p) => p.ready).length} van ${lobby.players.length} klaar`;
}
