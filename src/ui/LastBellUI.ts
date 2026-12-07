import { formatClock } from '../game/format';
import type { MenuInput } from '../game/Input';
import { getOpponent, ROSTER, type OpponentProfile } from '../game/roster';
import type { FightState, GameEvent, GameMode, OpponentId, RoundCard, RoundStats } from '../game/types';
import { publicPath } from '../paths';
import { UI_MARKUP } from './markup';
import { loadProgress, recordFight, resetProgress, type CareerProgress } from './progress';
import type { UIControl, UIHandle, UIHooks, UISettings } from './types';

const DEFAULTS: UISettings = {
  sound: true, music: true, cameraShake: true, reducedMotion: false,
  touchControls: false, hints: true, volume: 0.7, quality: 'high', roundSeconds: 90,
};
const SETTINGS_KEY = 'lastbell.settings.v1';
type Modal = 'howto' | 'settings' | 'credits' | 'trained';

export class LastBellUI implements UIHandle {
  readonly viewport: HTMLElement;
  private readonly abort = new AbortController();
  private readonly refs = new Map<string, HTMLElement>();
  private currentSettings: UISettings = { ...DEFAULTS };
  private ready = false;
  private state?: Readonly<FightState>;
  private menuScreen: 'title' | 'select' = 'title';
  private selectMode: GameMode = 'career';
  private selected = 0;
  private modals: Modal[] = [];
  private returnFocus: Array<HTMLElement | null> = [];
  private progress: CareerProgress = loadProgress();
  private creditsLoaded = false;
  private chip = { player: 100, opponent: 100 };
  private lastResultSignature = '';
  private lastUnlock: { unlocked?: OpponentId; champion: boolean } = { champion: false };
  private cornerSignature = '';
  private announceTimer?: number;
  private toastTimer?: number;
  private trainedShown = false;
  private hadFight = false;

  constructor(private readonly root: HTMLElement, private readonly hooks: UIHooks) {
    root.classList.add('lb-ui');
    root.innerHTML = UI_MARKUP;
    root.querySelectorAll<HTMLElement>('[data-ref]').forEach((element) => {
      if (element.dataset.ref) this.refs.set(element.dataset.ref, element);
    });
    this.viewport = this.el('viewport');
    this.restoreSettings();
    this.bind();
    this.syncSettingsInputs();
    this.renderTitle();
    this.hooks.onSettings(this.currentSettings);
    this.focusFirst();
  }

  get settings(): Readonly<UISettings> { return this.currentSettings; }

  private el<T extends HTMLElement = HTMLElement>(name: string): T {
    const element = this.refs.get(name);
    if (!element) throw new Error(`Missing UI element: ${name}`);
    return element as T;
  }

  private screen(name: string): HTMLElement {
    const element = this.root.querySelector<HTMLElement>(`[data-screen="${name}"]`);
    if (!element) throw new Error(`Missing screen ${name}`);
    return element;
  }

  // ---------------------------------------------------------------- binding

  private bind(): void {
    const signal = this.abort.signal;
    this.root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const opponent = target.closest<HTMLElement>('[data-opponent]');
      if (opponent) {
        const index = Number(opponent.dataset.index);
        if (this.selected === index && event.detail >= 2) this.act('fight');
        else this.select(index);
        return;
      }
      const length = target.closest<HTMLElement>('[data-round-length]');
      if (length) {
        this.updateSetting('roundSeconds', Number(length.dataset.roundLength));
        this.renderDossier();
        this.hooks.onSound('move');
        return;
      }
      const button = target.closest<HTMLElement>('[data-action]');
      if (button?.dataset.action) this.act(button.dataset.action);
    }, { signal });
    this.root.addEventListener('pointerover', (event) => {
      const nav = (event.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (nav && !nav.classList.contains('is-focused') && this.menuActive()) this.focus(nav, false);
    }, { signal });
    window.addEventListener('keydown', (event) => this.key(event), { signal });
    this.root.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.setting as keyof UISettings;
        const value = key === 'volume' ? Number(input.value) : key === 'quality' ? (input.checked ? 'high' : 'performance') : input.checked;
        this.updateSetting(key, value as never);
      }, { signal });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-control]').forEach((button) => {
      const control = button.dataset.control as UIControl;
      const release = () => {
        if (!button.classList.contains('active')) return;
        button.classList.remove('active');
        this.hooks.onControl(control, false);
      };
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        button.classList.add('active');
        this.hooks.onActivity();
        this.hooks.onControl(control, true);
      }, { signal });
      button.addEventListener('pointerup', release, { signal });
      button.addEventListener('pointercancel', release, { signal });
      button.addEventListener('lostpointercapture', release, { signal });
      button.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    });
  }

  private key(event: KeyboardEvent): void {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' && event.code !== 'Escape' && event.code !== 'Enter') return;
    if (event.repeat && (event.code === 'Enter' || event.code === 'Escape')) return;
    const map: Record<string, MenuInput> = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
      Enter: 'confirm', NumpadEnter: 'confirm', Escape: 'back', Backspace: 'back',
    };
    if (event.code === 'KeyP' && this.inFight()) { this.hooks.onPause(); return; }
    const input = map[event.code];
    if (!input) return;
    if (input === 'back' || input === 'confirm' || this.menuActive()) {
      if (this.menuActive() || input === 'back') event.preventDefault();
      this.menuInput(input);
    }
  }

  private inFight(): boolean {
    const phase = this.state?.phase;
    return phase !== undefined && phase !== 'ready' && phase !== 'over';
  }

  menuActive(): boolean {
    const s = this.state;
    if (this.modals.length) return true;
    if (!s || s.phase === 'ready' || s.phase === 'over') return true;
    return s.paused || s.phase === 'break';
  }

  menuInput(input: MenuInput): void {
    this.hooks.onActivity();
    const s = this.state;
    if (input === 'back') {
      if (this.modals.length) { this.closeModal(); return; }
      if (!s || s.phase === 'ready') {
        if (this.menuScreen === 'select') { this.showMenu('title'); this.hooks.onSound('back'); }
        return;
      }
      if (s.phase !== 'over') this.hooks.onPause();
      return;
    }
    if (s && s.phase === 'break' && !s.paused && !this.modals.length) {
      if (input === 'confirm') this.act('ready');
      return;
    }
    if (!this.menuActive()) return;
    const items = this.navItems();
    if (!items.length) return;
    const current = items.findIndex((item) => item.classList.contains('is-focused'));
    if (input === 'confirm') {
      const target = items[Math.max(0, current)];
      if (target.dataset.opponent) this.act('fight');
      else target.click();
      return;
    }
    if (this.menuScreen === 'select' && s?.phase === 'ready' && !this.modals.length && (input === 'left' || input === 'right')) {
      const options = [60, 90, 120];
      const index = options.indexOf(this.currentSettings.roundSeconds);
      const next = options[Math.max(0, Math.min(options.length - 1, index + (input === 'left' ? -1 : 1)))];
      if (next !== this.currentSettings.roundSeconds && this.selectMode === 'quick') {
        this.updateSetting('roundSeconds', next);
        this.renderDossier();
        this.hooks.onSound('move');
      }
      return;
    }
    const step = input === 'up' || input === 'left' ? -1 : 1;
    const next = items[(Math.max(0, current) + step + items.length) % items.length];
    this.focus(next, true);
  }

  private navItems(): HTMLElement[] {
    let layer: HTMLElement | null = null;
    if (this.modals.length) layer = this.screen(this.modals[this.modals.length - 1]);
    else if (this.state?.paused) layer = this.screen('pause');
    else if (this.state?.phase === 'over') layer = this.screen('results');
    else if (this.state?.phase === 'break') layer = this.el('corner');
    else if (!this.state || this.state.phase === 'ready') layer = this.screen(this.menuScreen);
    if (!layer) return [];
    return [...layer.querySelectorAll<HTMLElement>('[data-nav]')].filter((element) => !element.hidden && element.offsetParent !== null && !(element as HTMLButtonElement).disabled);
  }

  private focus(element: HTMLElement, sound: boolean): void {
    this.root.querySelectorAll('.is-focused').forEach((item) => item.classList.remove('is-focused'));
    element.classList.add('is-focused');
    element.focus({ preventScroll: false });
    if (element.dataset.opponent) this.select(Number(element.dataset.index), false);
    if (sound) this.hooks.onSound('move');
  }

  private focusFirst(): void {
    window.requestAnimationFrame(() => {
      const items = this.navItems();
      const preferred = items.find((item) => item.classList.contains('is-selected')) ?? items[0];
      if (preferred) this.focus(preferred, false);
    });
  }

  // ---------------------------------------------------------------- actions

  private act(action: string): void {
    this.hooks.onActivity();
    switch (action) {
      case 'career':
      case 'quick':
        this.clearModals();
        this.selectMode = action;
        this.selected = action === 'career' ? Math.min(this.progress.unlocked, ROSTER.length - 1) : Math.min(this.selected, this.progress.unlocked);
        if (this.state && this.state.phase !== 'ready') this.hooks.onQuit();
        this.showMenu('select');
        this.hooks.onSound('select');
        break;
      case 'training':
        if (!this.ready) return;
        this.clearModals();
        this.hooks.onSound('select');
        this.hooks.onStart({ mode: 'training', opponent: 'sparring' });
        break;
      case 'fight': {
        if (!this.ready) return;
        const profile = ROSTER[this.selected];
        if (this.selected > this.progress.unlocked) { this.toast('Beat the fighter above to unlock'); this.hooks.onSound('back'); return; }
        this.hooks.onSound('select');
        this.hooks.onStart({ mode: this.selectMode, opponent: profile.id, roundSeconds: this.selectMode === 'quick' ? this.currentSettings.roundSeconds : 90 });
        break;
      }
      case 'howto': case 'settings': case 'credits':
        this.openModal(action);
        break;
      case 'close':
        this.closeModal();
        break;
      case 'back':
        this.showMenu('title');
        this.hooks.onSound('back');
        break;
      case 'pause': case 'resume':
        this.hooks.onPause();
        break;
      case 'rematch':
        this.hooks.onSound('select');
        this.hooks.onRematch();
        break;
      case 'quit':
        this.clearModals();
        this.hooks.onSound('back');
        this.hooks.onQuit();
        this.showMenu('title');
        break;
      case 'ready':
        this.hooks.onSkipBreak();
        break;
      case 'next': {
        const next = this.lastUnlock.unlocked ?? ROSTER[Math.min(this.progress.unlocked, ROSTER.length - 1)].id;
        const index = ROSTER.findIndex((entry) => entry.id === next);
        this.selected = Math.max(0, index);
        this.selectMode = 'career';
        this.hooks.onQuit();
        this.showMenu('select');
        this.hooks.onSound('select');
        break;
      }
      case 'reset-career':
        if (window.confirm('Reset your career record and locked fighters?')) {
          this.progress = resetProgress();
          this.renderTitle();
          this.toast('Career reset');
        }
        break;
      default:
        break;
    }
  }

  private showMenu(screen: 'title' | 'select'): void {
    this.menuScreen = screen;
    if (screen === 'select') this.renderSelect();
    else this.renderTitle();
    this.focusFirst();
  }

  private openModal(modal: Modal): void {
    if (this.modals.includes(modal)) return;
    this.returnFocus.push(this.root.querySelector<HTMLElement>('.is-focused'));
    this.modals.push(modal);
    this.syncModals();
    if (modal === 'credits' && !this.creditsLoaded) void this.loadCredits();
    this.hooks.onSound('select');
    this.focusFirst();
  }

  private closeModal(): void {
    this.modals.pop();
    this.syncModals();
    this.hooks.onSound('back');
    const previous = this.returnFocus.pop();
    if (previous && previous.isConnected && previous.offsetParent !== null) this.focus(previous, false);
    else this.focusFirst();
  }

  private clearModals(): void {
    this.modals = [];
    this.returnFocus = [];
    this.syncModals();
  }

  private syncModals(): void {
    for (const name of ['howto', 'settings', 'credits', 'trained'] as const) this.screen(name).hidden = !this.modals.includes(name);
  }

  private async loadCredits(): Promise<void> {
    try {
      const response = await fetch(publicPath('CREDITS.md'), { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.el('creditsText').textContent = await response.text();
      this.creditsLoaded = true;
    } catch (error) {
      this.el('creditsText').textContent = `Could not load CREDITS.md: ${error instanceof Error ? error.message : 'unknown error'}`;
    }
  }

  // ---------------------------------------------------------------- settings

  private updateSetting<K extends keyof UISettings>(key: K, value: UISettings[K]): void {
    this.currentSettings = { ...this.currentSettings, [key]: value };
    this.root.classList.toggle('lb-reduced-motion', this.currentSettings.reducedMotion);
    this.hooks.onSettings(this.currentSettings);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.currentSettings)); } catch { /* optional */ }
  }

  private restoreSettings(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<UISettings>;
      this.currentSettings = { ...DEFAULTS, ...stored };
    } catch { this.currentSettings = { ...DEFAULTS }; }
    this.root.classList.toggle('lb-reduced-motion', this.currentSettings.reducedMotion);
  }

  private syncSettingsInputs(): void {
    this.root.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => {
      const key = input.dataset.setting as keyof UISettings;
      if (key === 'volume') input.value = String(this.currentSettings.volume);
      else if (key === 'quality') input.checked = this.currentSettings.quality === 'high';
      else input.checked = Boolean(this.currentSettings[key]);
    });
  }

  setReady(ready: boolean): void {
    this.ready = ready;
    this.root.classList.toggle('lb-loading', !ready);
  }

  // ---------------------------------------------------------------- menus

  private renderTitle(): void {
    const p = this.progress;
    setText(this.el('titleRecord'), `RECORD ${p.wins}-${p.losses}-${p.draws}${p.kos ? ` · ${p.kos} KO` : ''}${p.champion ? ' · ★ CHAMPION' : ''}`);
    const next = ROSTER[Math.min(p.unlocked, ROSTER.length - 1)];
    setText(this.el('careerSub'), p.champion ? 'Champion of the world — defend your belt' : p.unlocked === 0 && p.wins === 0 ? 'Climb six fighters to the title' : `Next: ${next.nickname} (${p.unlocked + 1}/${ROSTER.length})`);
    setText(this.el('trainingSub'), p.trainingDone ? 'Sharpen your skills' : 'New? Start here — 3 minutes');
  }

  private renderSelect(): void {
    setText(this.el('selectMode'), this.selectMode === 'career' ? `CAREER · ${Math.min(this.progress.unlocked + 1, ROSTER.length)} OF ${ROSTER.length}` : 'QUICK FIGHT');
    const ladder = this.el('ladder');
    ladder.innerHTML = ROSTER.map((profile, index) => {
      const locked = index > this.progress.unlocked;
      const record = this.progress.records[profile.id];
      const beaten = Boolean(record?.wins);
      const rank = ROSTER.length - index;
      return `<button data-nav data-opponent="${profile.id}" data-index="${index}" class="lb-rung${locked ? ' locked' : ''}${beaten ? ' beaten' : ''}${index === this.selected ? ' is-selected' : ''}" role="option" aria-selected="${index === this.selected}">
        <b>${index === ROSTER.length - 1 ? '★' : `#${rank}`}</b>
        <span class="lb-rung-name"><strong>${locked ? '? ? ?' : profile.nickname.toUpperCase()}</strong><small>${locked ? 'LOCKED' : `${profile.name} · ${profile.record}`}</small></span>
        <i>${beaten ? `✓ ${record?.best ?? 'WIN'}` : locked ? '🔒' : record?.losses ? `${record.losses}L` : ''}</i>
      </button>`;
    }).reverse().join('');
    this.renderDossier();
  }

  private select(index: number, sound = true): void {
    if (index === this.selected && this.el('ladder').querySelector('.is-selected')) { this.renderDossier(); return; }
    this.selected = index;
    this.el('ladder').querySelectorAll<HTMLElement>('[data-opponent]').forEach((item) => {
      const active = Number(item.dataset.index) === index;
      item.classList.toggle('is-selected', active);
      item.setAttribute('aria-selected', String(active));
    });
    this.renderDossier();
    if (index <= this.progress.unlocked) this.hooks.onPreview(ROSTER[index].id);
    if (sound) this.hooks.onSound('move');
  }

  private renderDossier(): void {
    const profile = ROSTER[this.selected];
    const locked = this.selected > this.progress.unlocked;
    const dossier = this.el('dossier');
    dossier.classList.toggle('locked', locked);
    dossier.style.setProperty('--accent', `#${profile.trunks.toString(16).padStart(6, '0')}`);
    const rank = ROSTER.length - this.selected;
    setText(this.el('dossierRank'), this.selected === ROSTER.length - 1 ? 'WORLD CHAMPION' : `RANKED #${rank} CONTENDER`);
    setText(this.el('dossierNick'), locked ? 'LOCKED' : profile.nickname.toUpperCase());
    setText(this.el('dossierName'), locked ? 'Win your way up the ladder to face this fighter.' : `${profile.name} · ${profile.record} · ${profile.hometown}`);
    setText(this.el('dossierStyle'), locked ? '' : profile.style.toUpperCase());
    setText(this.el('dossierBio'), locked ? '' : profile.bio);
    setText(this.el('dossierTip'), locked ? 'Beat the fighter below first.' : profile.tip);
    const labels: Array<[keyof OpponentProfile['ratings'], string]> = [['power', 'POWER'], ['speed', 'SPEED'], ['defense', 'DEFENCE'], ['chin', 'CHIN'], ['stamina', 'ENGINE']];
    this.el('tape').innerHTML = labels.map(([key, label]) => `<div class="lb-tape-row"><span>${label}</span><div>${Array.from({ length: 5 }, (_, i) => `<i class="${!locked && i < profile.ratings[key] ? 'on' : ''}"></i>`).join('')}</div></div>`).join('');
    const quick = this.selectMode === 'quick';
    this.el('fightOptions').classList.toggle('career', !quick);
    this.root.querySelectorAll<HTMLElement>('[data-round-length]').forEach((button) => {
      button.classList.toggle('on', Number(button.dataset.roundLength) === (quick ? this.currentSettings.roundSeconds : 90));
      (button as HTMLButtonElement).disabled = !quick;
    });
    setText(this.el('dossierRounds'), `${profile.rounds} ROUNDS`);
    const fight = dossier.querySelector<HTMLButtonElement>('[data-action="fight"]');
    if (fight) fight.disabled = locked;
  }

  // ---------------------------------------------------------------- per-frame

  update(state: Readonly<FightState>, delta: number): void {
    const previous = this.state;
    this.state = state;
    const phase = state.phase;
    const menu = phase === 'ready';
    this.root.dataset.phase = phase;
    this.root.classList.toggle('lb-paused', state.paused);
    if (menu && previous && previous.phase !== 'ready') { this.renderTitle(); this.showMenu(this.menuScreen); }
    if (!menu && previous?.phase === 'ready') {
      this.hadFight = true;
      this.chip = { player: 100, opponent: 100 };
      this.lastResultSignature = '';
      this.trainedShown = false;
    }
    this.screen('title').hidden = !(menu && this.menuScreen === 'title');
    this.screen('select').hidden = !(menu && this.menuScreen === 'select');
    this.screen('pause').hidden = !state.paused || phase === 'over' || this.modals.length > 0;
    this.screen('results').hidden = phase !== 'over' || this.modals.length > 0;
    if (state.paused && !previous?.paused) { this.renderPause(state); this.focusFirst(); }
    if (phase === 'over' && previous?.phase !== 'over') this.focusFirst();
    if (phase === 'break' && previous?.phase !== 'break') this.focusFirst();

    const fighting = !menu;
    this.el('hud').hidden = !fighting || phase === 'over' || (phase === 'intro' && state.round === 1 && state.mode !== 'training' && state.introRemaining > 1.5);
    this.el('hints').hidden = !fighting || !this.currentSettings.hints || phase === 'over' || phase === 'intro' || phase === 'knockdown' || phase === 'break' || state.mode === 'training' || state.paused;
    this.el('letterbox').classList.toggle('on', phase === 'intro' || phase === 'knockdown');
    const pauseButton = this.root.querySelector<HTMLElement>('[data-action="pause"]');
    if (pauseButton) pauseButton.hidden = !fighting || phase === 'over' || state.paused;
    const touchWanted = this.currentSettings.touchControls || window.matchMedia('(pointer: coarse)').matches;
    this.el('touch').hidden = !(phase === 'round' || phase === 'knockdown') || state.paused || !touchWanted;
    if (!fighting) return;

    this.updateHud(state, delta);
    this.updateVs(state);
    this.updateCount(state);
    this.updateCorner(state);
    this.updateDrills(state);
    if (phase === 'over') this.renderResults(state);
  }

  private updateHud(state: Readonly<FightState>, delta: number): void {
    for (const id of ['player', 'opponent'] as const) {
      const fighter = state[id];
      const health = clamp01(fighter.health / 100);
      this.chip[id] = Math.max(fighter.health, this.chip[id] - delta * 22);
      if (this.chip[id] < fighter.health) this.chip[id] = fighter.health;
      this.el(`${id}Health`).style.transform = `scaleX(${health})`;
      this.el(`${id}Chip`).style.transform = `scaleX(${clamp01(this.chip[id] / 100)})`;
      this.el(`${id}Recover`).style.transform = `scaleX(${clamp01((fighter.health + fighter.recoverable) / 100)})`;
      this.el(`${id}Stamina`).style.transform = `scaleX(${clamp01(fighter.stamina / 100)})`;
      this.el(`${id}Momentum`).style.transform = `scaleX(${clamp01(fighter.momentum / 100)})`;
      this.el(`${id}MomentumWrap`).classList.toggle('full', fighter.momentum >= 100);
      this.el(`${id}Health`).parentElement?.classList.toggle('low', fighter.health < 30);
      this.el(`${id}Stamina`).parentElement?.classList.toggle('low', fighter.stamina < 25);
      const kd = '●'.repeat(fighter.knockdowns);
      setText(this.el(`${id}Kd`), kd);
    }
    setText(this.el('opponentName'), state.opponent.name);
    const training = state.mode === 'training';
    const clock = state.phase === 'break' ? state.breakRemaining : state.timeRemaining;
    setText(this.el('timer'), training ? '∞' : formatClock(clock));
    this.el('timer').classList.toggle('urgent', !training && state.phase === 'round' && state.timeRemaining <= 10);
    const label = training ? 'SPARRING'
      : state.phase === 'break' ? 'CORNER'
        : state.phase === 'knockdown' ? 'KNOCKDOWN'
          : state.round === state.totalRounds && state.totalRounds > 1 ? 'FINAL ROUND' : `ROUND ${state.round}`;
    setText(this.el('phase'), label);
    const pips = this.el('roundPips');
    const signature = `${state.round}/${state.totalRounds}/${state.scorecards.length}/${training}`;
    if (pips.dataset.sig !== signature) {
      pips.dataset.sig = signature;
      pips.innerHTML = training ? '' : Array.from({ length: state.totalRounds }, (_, index) => {
        const card = state.scorecards[index];
        const cls = card ? (card.player > card.opponent ? 'won' : card.player < card.opponent ? 'lost' : 'even') : index + 1 === state.round ? 'live' : '';
        return `<i class="${cls}"></i>`;
      }).join('');
    }
    const combo = state.player.combo;
    this.el('combo').classList.toggle('on', combo >= 2 && state.phase === 'round');
    setText(this.el('comboCount'), String(combo));
    this.el('danger').style.opacity = String(state.phase === 'round' || state.phase === 'knockdown' ? clamp01((30 - state.player.health) / 30) : 0);
  }

  private updateVs(state: Readonly<FightState>): void {
    const show = state.phase === 'intro' && state.round === 1 && state.mode !== 'training' && state.introRemaining > 1.5;
    const vs = this.el('vs');
    if (show && vs.hidden) {
      const profile = getOpponent(state.opponentId);
      setText(this.el('vsName'), profile.nickname.toUpperCase());
      setText(this.el('vsRecord'), `${profile.name.toUpperCase()} · ${profile.record}`);
      setText(this.el('vsPlayerRecord'), `${this.progress.wins}-${this.progress.losses}-${this.progress.draws}`);
      setText(this.el('vsMeta'), `${state.totalRounds} ROUNDS · ${formatClock(state.roundSeconds)} EACH · ${profile.style.toUpperCase()}`);
    }
    vs.hidden = !show;
  }

  private updateCount(state: Readonly<FightState>): void {
    const show = state.phase === 'knockdown' && state.count > 0;
    this.el('count').hidden = !show;
    const playerDown = state.knockedDown === 'player' && state.phase === 'knockdown';
    this.el('getUp').hidden = !playerDown;
    if (playerDown) this.el('getUpFill').style.transform = `scaleX(${clamp01(state.getUp)})`;
    if (show) {
      const number = this.el('countNumber');
      if (number.textContent !== String(state.count)) {
        number.textContent = String(state.count);
        restartAnimation(number);
      }
    }
  }

  private updateCorner(state: Readonly<FightState>): void {
    const corner = this.el('corner');
    const show = state.phase === 'break' && !state.paused && !this.modals.length;
    corner.hidden = !show;
    if (!show) return;
    setText(this.el('cornerTimer'), formatClock(state.breakRemaining));
    const card = state.scorecards[state.scorecards.length - 1];
    const signature = `${state.round}:${state.scorecards.length}`;
    if (!card || signature === this.cornerSignature) return;
    this.cornerSignature = signature;
    setText(this.el('cornerTitle'), `END OF ROUND ${state.round} · NEXT: ${state.round + 1 === state.totalRounds ? 'FINAL ROUND' : `ROUND ${state.round + 1}`}`);
    setText(this.el('cornerPlayer'), String(card.player));
    setText(this.el('cornerOpponent'), String(card.opponent));
    setText(this.el('cornerOppName'), state.opponent.name);
    this.el('cornerStats').innerHTML = statRows(card.playerStats, card.opponentStats, true);
    const totals = state.scorecards.reduce((sum, item) => ({ p: sum.p + item.player, o: sum.o + item.opponent }), { p: 0, o: 0 });
    this.el('cornerAdvice').innerHTML = cornerAdvice(state, card, totals).map((line) => `<li>${line}</li>`).join('');
  }

  private updateDrills(state: Readonly<FightState>): void {
    const panel = this.el('drills');
    const training = state.mode === 'training' && state.phase !== 'over';
    panel.hidden = !training;
    if (!training) return;
    const drill = state.drills[Math.min(state.drillIndex, state.drills.length - 1)];
    const signature = `${state.drillIndex}:${drill?.progress}:${state.trainingComplete}`;
    if (panel.dataset.sig === signature) return;
    panel.dataset.sig = signature;
    setText(this.el('drillProgress'), state.trainingComplete ? 'COMPLETE' : `${state.drillIndex + 1} / ${state.drills.length}`);
    setText(this.el('drillTitle'), state.trainingComplete ? 'Camp complete!' : drill.title);
    this.el('drillHint').innerHTML = state.trainingComplete ? 'Keep sparring as long as you like.' : formatKeys(drill.hint);
    this.el('drillFill').style.transform = `scaleX(${state.trainingComplete ? 1 : drill.progress / drill.target})`;
    this.el('drillList').innerHTML = state.drills.map((item, index) => `<li class="${index < state.drillIndex ? 'done' : index === state.drillIndex ? 'now' : ''}">${item.title}</li>`).join('');
  }

  private renderPause(state: Readonly<FightState>): void {
    const profile = getOpponent(state.opponentId);
    setText(this.el('pauseInfo'), state.mode === 'training' ? 'Training camp with Coach Mo' : `${profile.nickname} · Round ${state.round} of ${state.totalRounds} · ${formatClock(state.timeRemaining)} left`);
    const rematch = this.screen('pause').querySelector<HTMLElement>('[data-action="rematch"]');
    if (rematch) rematch.hidden = state.mode === 'training';
  }

  private renderResults(state: Readonly<FightState>): void {
    const result = state.result;
    if (!result) return;
    const signature = `${state.elapsed}:${result.reason}:${result.winner}`;
    if (signature === this.lastResultSignature) return;
    this.lastResultSignature = signature;
    const won = result.winner === 'player';
    const drawn = result.winner === null;
    const profile = getOpponent(state.opponentId);
    if (state.mode !== 'training' && this.hadFight) {
      this.lastUnlock = recordFight(this.progress, state.opponentId, result, state.mode === 'career');
      this.renderTitle();
    }
    setText(this.el('resultEyebrow'), result.reason === 'decision' || result.reason === 'draw' ? 'THE JUDGES HAVE SPOKEN' : 'THE REFEREE HAS SEEN ENOUGH');
    const title = this.el('resultTitle');
    setText(title, drawn ? 'DRAW' : won ? (result.reason === 'KO' || result.reason === 'TKO' ? 'KNOCKOUT!' : 'VICTORY') : 'DEFEAT');
    title.dataset.result = drawn ? 'draw' : won ? 'win' : 'loss';
    const method = result.reason === 'decision' ? 'UNANIMOUS DECISION' : result.reason === 'draw' ? 'SCORECARDS EVEN' : result.reason;
    setText(this.el('resultMethod'), result.reason === 'decision' || result.reason === 'draw' ? `${method} · ${state.player.score}–${state.opponent.score}` : `${method} · ROUND ${result.round} · ${formatClock(result.time)}`);
    setText(this.el('resultDetail'), result.detail);
    const grade = performanceGrade(state, won);
    const gradeEl = this.el('resultGrade');
    gradeEl.innerHTML = `<small>PERFORMANCE</small><b>${grade}</b>`;
    gradeEl.dataset.grade = grade;
    this.el('compare').innerHTML = `<h3><span class="blue">YOU</span><span>FIGHT STATS</span><span class="red">${state.opponent.name}</span></h3>${statRows(state.player.totalStats, state.opponent.totalStats, false)}`;
    this.el('scorecards').innerHTML = state.scorecards.length
      ? `<h3>SCORECARDS</h3><table><tr><th></th>${state.scorecards.map((_, i) => `<th>R${i + 1}</th>`).join('')}<th>TOTAL</th></tr>
        <tr><td class="blue">YOU</td>${state.scorecards.map((c) => `<td>${c.player}</td>`).join('')}<td><b>${state.player.score}</b></td></tr>
        <tr><td class="red">${state.opponent.name}</td>${state.scorecards.map((c) => `<td>${c.opponent}</td>`).join('')}<td><b>${state.opponent.score}</b></td></tr></table>`
      : '<h3>SCORECARDS</h3><p class="lb-muted">Stopped before the judges were needed.</p>';
    const unlock = this.el('unlock');
    const next = this.root.querySelector<HTMLElement>('[data-action="next"]');
    if (this.lastUnlock.champion && won) {
      unlock.hidden = false;
      unlock.innerHTML = `<b>★ WORLD CHAMPION ★</b><span>You beat ${profile.name}. The belt is yours.</span>`;
    } else if (this.lastUnlock.unlocked && won) {
      const nextProfile = getOpponent(this.lastUnlock.unlocked);
      unlock.hidden = false;
      unlock.innerHTML = `<b>NEW CHALLENGER UNLOCKED</b><span>${nextProfile.nickname.toUpperCase()} · ${nextProfile.name} · ${nextProfile.record}</span>`;
    } else {
      unlock.hidden = true;
    }
    if (next) next.hidden = !(state.mode === 'career' && won && this.lastUnlock.unlocked);
    this.lastUnlock = { ...this.lastUnlock };
  }

  // ---------------------------------------------------------------- events

  handleEvent(event: GameEvent): void {
    switch (event.type) {
      case 'intro':
        this.announce(this.state?.mode === 'training' ? 'SPAR' : event.round === this.state?.totalRounds && event.round > 1 ? 'FINAL ROUND' : `ROUND ${event.round}`, 'round', event.round === 1 ? 1800 : 0);
        break;
      case 'bell':
        this.announce('FIGHT!', 'fight');
        break;
      case 'hit':
        if (event.fighter === 'player') {
          if (event.power) this.callout('HAYMAKER!', 'gold big');
          else if (event.counter) this.callout('COUNTER!', 'gold');
          if (event.combo >= 3 && event.combo % 1 === 0) this.bump(this.el('combo'));
          this.flash(event.power ? 'gold' : 'hit', event.power ? 0.4 : 0.12);
        } else {
          if (event.power) this.callout('HAYMAKER', 'red big');
          this.flash('hurt', event.power ? 0.6 : 0.18 + event.damage / 30);
        }
        break;
      case 'blocked':
        if (event.guardBreak) this.callout(event.target === 'opponent' ? 'GUARD BROKEN!' : 'GUARD BROKEN', event.target === 'opponent' ? 'gold' : 'red');
        break;
      case 'parry':
        this.callout(event.target === 'player' ? 'PARRY!' : 'PARRIED', event.target === 'player' ? 'cyan' : 'red small');
        if (event.target === 'player') this.flash('cyan', 0.18);
        break;
      case 'dodged':
        if (event.target === 'player' && event.perfect) this.callout('PERFECT SLIP', 'cyan');
        else if (event.target === 'opponent' && event.perfect) this.callout('SLIPPED', 'red small');
        break;
      case 'rocked':
        this.callout(event.fighter === 'opponent' ? 'HE\'S HURT!' : 'YOU\'RE ROCKED — COVER UP!', event.fighter === 'opponent' ? 'gold' : 'red');
        break;
      case 'momentum-ready':
        if (event.fighter === 'player') this.toast('HAYMAKER READY — press F', 'gold');
        else this.toast(`${this.state?.opponent.name ?? 'He'} is loading a Haymaker — watch for the red glow`, 'red');
        break;
      case 'knockdown':
        this.announce(event.final ? 'STOPPAGE!' : event.fighter === 'opponent' ? 'DOWN HE GOES!' : 'YOU\'RE DOWN!', event.fighter === 'opponent' ? 'gold' : 'red');
        this.flash(event.fighter === 'opponent' ? 'gold' : 'hurt', 0.6);
        break;
      case 'rise':
        this.callout(event.fighter === 'player' ? 'BACK ON YOUR FEET!' : `UP AT ${event.count}`, event.fighter === 'player' ? 'gold' : 'red small');
        break;
      case 'round-end':
        this.announce('END OF ROUND', 'round');
        break;
      case 'drill-complete':
        this.callout(`✓ ${event.title.toUpperCase()}`, 'gold');
        break;
      case 'training-complete':
        if (!this.trainedShown) {
          this.trainedShown = true;
          this.progress.trainingDone = true;
          try { localStorage.setItem('lastbell.career.v1', JSON.stringify(this.progress)); } catch { /* optional */ }
          window.setTimeout(() => this.openModal('trained'), 900);
        }
        break;
      case 'fight-end':
        this.announce(event.result.winner === 'player' ? (event.result.reason === 'KO' || event.result.reason === 'TKO' ? 'KNOCKOUT!' : 'VICTORY') : event.result.winner === null ? 'DRAW' : event.result.reason === 'KO' || event.result.reason === 'TKO' ? 'KNOCKED OUT' : 'DEFEAT', event.result.winner === 'player' ? 'gold' : 'red');
        break;
      default:
        break;
    }
  }

  private announce(text: string, kind: string, delay = 0): void {
    const element = this.el('announce');
    if (this.announceTimer) window.clearTimeout(this.announceTimer);
    const show = () => {
      element.textContent = text;
      element.dataset.kind = kind;
      restartAnimation(element);
      this.announceTimer = window.setTimeout(() => { element.textContent = ''; }, 1500);
    };
    if (delay) this.announceTimer = window.setTimeout(show, delay);
    else show();
  }

  private callout(text: string, kind: string): void {
    const container = this.el('callouts');
    const element = document.createElement('div');
    element.className = `lb-callout ${kind}`;
    element.textContent = text;
    container.append(element);
    while (container.children.length > 2) container.firstElementChild?.remove();
    window.setTimeout(() => element.remove(), 1300);
  }

  private toast(text: string, kind = ''): void {
    const toast = this.el('toast');
    toast.textContent = text;
    toast.dataset.kind = kind;
    toast.classList.add('on');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.remove('on'), 2600);
  }

  private flash(kind: string, strength: number): void {
    if (this.currentSettings.reducedMotion) return;
    const element = this.el('flash');
    element.dataset.kind = kind;
    element.animate([{ opacity: Math.min(0.7, strength) }, { opacity: 0 }], { duration: 260 + strength * 300, easing: 'ease-out' });
  }

  private bump(element: HTMLElement): void { restartAnimation(element.querySelector('strong') ?? element); }

  dispose(): void {
    this.abort.abort();
    if (this.announceTimer) window.clearTimeout(this.announceTimer);
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.root.replaceChildren();
    this.root.classList.remove('lb-ui');
  }
}

// ------------------------------------------------------------------ helpers

function clamp01(value: number): number { return Math.max(0, Math.min(1, value)); }
function setText(element: HTMLElement, text: string): void { if (element.textContent !== text) element.textContent = text; }
function restartAnimation(element: Element): void {
  element.classList.remove('anim');
  void (element as HTMLElement).offsetWidth;
  element.classList.add('anim');
}
function formatKeys(text: string): string {
  return text.replace(/\b(W A S D|SHIFT|SPACE|J|K|L|U|F|Q|E)\b(?=[ ,.)/]|$)/g, '<kbd>$1</kbd>');
}

function statRows(player: RoundStats, opponent: RoundStats, compact: boolean): string {
  const accuracy = (s: RoundStats) => (s.thrown ? Math.round(s.landed / s.thrown * 100) : 0);
  const rows: Array<[string, number, number, string?]> = [
    ['PUNCHES LANDED', player.landed, opponent.landed],
    ['THROWN', player.thrown, opponent.thrown],
    ['ACCURACY', accuracy(player), accuracy(opponent), '%'],
    ['DAMAGE', Math.round(player.damage), Math.round(opponent.damage)],
    ['COUNTERS', player.counters, opponent.counters],
  ];
  if (!compact) rows.push(['POWER SHOTS', player.powerLanded, opponent.powerLanded], ['PARRIES', player.parries, opponent.parries], ['SLIPS', player.slips, opponent.slips], ['KNOCKDOWNS', player.knockdowns, opponent.knockdowns]);
  return rows.map(([label, a, b, suffix = '']) => {
    const total = Math.max(1, a + b);
    return `<div class="lb-stat"><b class="${a > b ? 'lead' : ''}">${a}${suffix}</b><div class="lb-stat-mid"><span>${label}</span><div class="lb-stat-bar"><i class="blue" style="transform:scaleX(${a / total})"></i><i class="red" style="transform:scaleX(${b / total})"></i></div></div><b class="${b > a ? 'lead' : ''}">${b}${suffix}</b></div>`;
  }).join('');
}

function cornerAdvice(state: Readonly<FightState>, card: RoundCard, totals: { p: number; o: number }): string[] {
  const advice: string[] = [];
  const me = card.playerStats;
  const them = card.opponentStats;
  const profile = getOpponent(state.opponentId);
  const accuracy = me.thrown ? me.landed / me.thrown : 0;
  if (state.player.knockdowns > 0 && state.player.health < 40) advice.push('You\'re hurt. Clinch up behind the guard, breathe, and let the damage heal back.');
  if (them.landed > me.landed * 1.5 && them.landed > 4) advice.push('He\'s beating you to the punch. Hold <kbd>SPACE</kbd> as he steps in, then fire back.');
  if (me.thrown > 6 && accuracy < 0.3) advice.push('You\'re swinging at air and it\'s costing stamina. Jab to find range first.');
  if (me.thrown < 6) advice.push('Too passive! The judges score punches that land. Let your hands go.');
  if (them.counters >= 3) advice.push('He\'s countering you. Don\'t throw big shots from too far — finish combos and move.');
  if (me.parries === 0 && them.thrown > 8) advice.push('Tap <kbd>SPACE</kbd> right as his glove lands to PARRY — it stuns him and loads a counter.');
  if (state.player.bodyDamage > 18) advice.push('He\'s working the body and draining your gas. Keep the elbows in and move off the line.');
  if (state.player.momentum >= 100) advice.push('Your Haymaker is loaded. Wait until he\'s hurt or tired, then press <kbd>F</kbd>.');
  if (state.opponent.health < 45 && state.opponent.health < state.player.health) advice.push('He\'s fading! Push the pace — body shots now, head shots later.');
  if (totals.p < totals.o) advice.push('You\'re down on the cards. You need a big round — or a knockdown.');
  else if (totals.p > totals.o) advice.push('You\'re ahead. Stay smart, don\'t walk into anything stupid.');
  advice.push(profile.tip);
  return advice.slice(0, 3);
}

function performanceGrade(state: Readonly<FightState>, won: boolean): string {
  const me = state.player.totalStats;
  const them = state.opponent.totalStats;
  const accuracy = me.thrown ? me.landed / me.thrown : 0;
  let score = accuracy * 35 + (me.damage - them.damage) * 0.35 + me.counters * 1.5 + me.parries * 2 + me.slips * 0.5 + me.knockdowns * 8 + me.powerLanded * 3;
  if (won) score += 25;
  if (state.result?.reason === 'KO' || state.result?.reason === 'TKO') score += won ? 10 : -10;
  return score >= 75 ? 'S' : score >= 55 ? 'A' : score >= 38 ? 'B' : score >= 22 ? 'C' : 'D';
}
