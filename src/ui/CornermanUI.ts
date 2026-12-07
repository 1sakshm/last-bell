import type { FightState, GameEvent, RoundStats } from '../game/types';
import type { Difficulty } from '../game/types';
import { UI_MARKUP } from './markup';
import type { UIControl, UIHandle, UIHooks, UISettings } from './types';
import { publicPath } from '../paths';

const DEFAULTS: UISettings = {
  sound: true, music: true, cameraShake: true, reducedMotion: false,
  touchControls: false, volume: 0.55, quality: 'high',
};

export class CornermanUI implements UIHandle {
  readonly viewport: HTMLElement;
  private readonly abort = new AbortController();
  private readonly refs = new Map<string, HTMLElement>();
  private difficulty: Difficulty = 'contender';
  private currentSettings: UISettings = { ...DEFAULTS };
  private ready = true;
  private lastState?: Readonly<FightState>;
  private resultSignature = '';
  private creditsLoaded = false;
  private announcementSignature = '';
  private announcementTimeout?: number;

  constructor(private readonly root: HTMLElement, private readonly hooks: UIHooks) {
    root.classList.add('cm-ui');
    root.innerHTML = UI_MARKUP;
    this.viewport = this.el('viewport');
    root.querySelectorAll<HTMLElement>('[data-ref]').forEach((element) => {
      const key = element.dataset.ref;
      if (key) this.refs.set(key, element);
    });
    this.restoreSettings();
    this.bindActions();
    this.syncSettingsInputs();
    this.hooks.onSettings(this.currentSettings);
  }

  get settings(): Readonly<UISettings> { return this.currentSettings; }
  private el<T extends HTMLElement = HTMLElement>(name: string): T {
    const element = this.refs.get(name) ?? this.root.querySelector<HTMLElement>(`[data-ref="${name}"]`);
    if (!element) throw new Error(`Missing UI element: ${name}`);
    return element as T;
  }

  private bindActions(): void {
    const signal = this.abort.signal;
    this.root.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button) return;
      const difficulty = button.dataset.difficulty as Difficulty | undefined;
      if (difficulty) {
        this.difficulty = difficulty;
        this.root.querySelectorAll('[data-difficulty]').forEach((item) => item.classList.toggle('selected', item === button));
        return;
      }
      const action = button.dataset.action;
      if (action === 'start' && this.ready) this.hooks.onStart(this.difficulty);
      if (action === 'rematch') this.hooks.onRematch();
      if (action === 'pause' || action === 'resume') this.hooks.onPause();
      if (action === 'settings' || action === 'credits') this.openModal(action);
      if (action === 'close-modal') this.closeModals();
    }, { signal });
    this.root.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => {
      input.addEventListener('input', () => this.changeSetting(input), { signal });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-control]').forEach((button) => {
      const control = button.dataset.control as UIControl;
      const release = (event: PointerEvent) => {
        if (!button.classList.contains('active')) return;
        event.preventDefault();
        button.classList.remove('active');
        this.hooks.onControl(control, false);
      };
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        button.classList.add('active');
        this.hooks.onControl(control, true);
      }, { signal });
      button.addEventListener('pointerup', release, { signal });
      button.addEventListener('pointercancel', release, { signal });
      button.addEventListener('lostpointercapture', release, { signal });
      button.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    });
  }

  private changeSetting(input: HTMLInputElement): void {
    const key = input.dataset.setting as keyof UISettings;
    const value = key === 'volume' ? Number(input.value)
      : key === 'quality' ? (input.checked ? 'high' : 'performance') : input.checked;
    this.currentSettings = { ...this.currentSettings, [key]: value };
    this.root.classList.toggle('cm-reduced-motion', this.currentSettings.reducedMotion);
    this.hooks.onSettings(this.currentSettings);
    try { localStorage.setItem('cornerman.settings.v1', JSON.stringify(this.currentSettings)); } catch { /* storage optional */ }
  }

  private restoreSettings(): void {
    try {
      const stored = JSON.parse(localStorage.getItem('cornerman.settings.v1') ?? '{}') as Partial<UISettings>;
      this.currentSettings = { ...DEFAULTS, ...stored };
    } catch { this.currentSettings = { ...DEFAULTS }; }
    this.root.classList.toggle('cm-reduced-motion', this.currentSettings.reducedMotion);
  }

  private syncSettingsInputs(): void {
    this.root.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => {
      const key = input.dataset.setting as keyof UISettings;
      if (key === 'volume') input.value = String(this.currentSettings.volume);
      else if (key === 'quality') input.checked = this.currentSettings.quality === 'high';
      else input.checked = Boolean(this.currentSettings[key]);
    });
  }

  private openModal(name: 'settings' | 'credits'): void {
    this.screen(name).hidden = false;
    if (name === 'credits' && !this.creditsLoaded) void this.loadCredits();
  }

  private closeModals(): void {
    this.screen('settings').hidden = true;
    this.screen('credits').hidden = true;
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

  private screen(name: string): HTMLElement {
    const screen = this.root.querySelector<HTMLElement>(`[data-screen="${name}"]`);
    if (!screen) throw new Error(`Missing UI screen: ${name}`);
    return screen;
  }

  setReady(ready: boolean): void {
    this.ready = ready;
    const start = this.root.querySelector<HTMLButtonElement>('[data-action="start"]');
    if (start) start.disabled = !ready;
  }

  confirm(): void {
    if (!this.screen('settings').hidden || !this.screen('credits').hidden) { this.closeModals(); return; }
    if (!this.lastState || this.lastState.phase === 'ready') { if (this.ready) this.hooks.onStart(this.difficulty); }
    else if (this.lastState.phase === 'over') this.hooks.onRematch();
    else if (this.lastState.paused) this.hooks.onPause();
  }

  update(state: Readonly<FightState>): void {
    this.lastState = state;
    const isMenu = state.phase === 'ready';
    const isOver = state.phase === 'over';
    this.root.dataset.phase = state.phase;
    this.root.classList.toggle('cm-is-paused', state.paused);
    this.screen('menu').hidden = !isMenu;
    this.screen('pause').hidden = !state.paused || isOver;
    this.screen('results').hidden = !isOver;
    this.el('hud').hidden = isMenu;
    const pauseButton = this.root.querySelector<HTMLButtonElement>('[data-action="pause"]');
    if (pauseButton) pauseButton.hidden = isMenu || isOver || state.paused;
    const touchWanted = this.currentSettings.touchControls || window.matchMedia('(pointer: coarse)').matches;
    this.el('touch').hidden = isMenu || isOver || state.paused || !touchWanted;

    this.el('playerHealth').style.width = percent(state.player.health);
    this.el('opponentHealth').style.width = percent(state.opponent.health);
    this.el('playerStamina').style.width = percent(state.player.stamina);
    this.el('opponentStamina').style.width = percent(state.opponent.stamina);
    this.el('vignette').style.opacity = String(Math.max(0, (35 - state.player.health) / 65));
    setText(this.el('round'), `ROUND ${state.round} / ${state.totalRounds}`);
    setText(this.el('timer'), state.phase === 'break' ? clock(state.breakRemaining) : clock(state.timeRemaining));
    setText(this.el('phase'), state.phase === 'break' ? 'BREAK' : state.phase === 'knockdown' ? `COUNT ${state.count}` : state.paused ? 'PAUSED' : state.difficulty.toUpperCase());
    setText(this.el('opponentName'), state.difficulty.toUpperCase());
    setText(this.el('combo'), state.player.combo > 1 ? `${state.player.combo} HIT COMBO` : '');

    const announcement = state.paused || isMenu || isOver ? '' : state.message;
    const signature = `${state.round}:${state.count}:${announcement}`;
    if (signature !== this.announcementSignature) {
      this.announcementSignature = signature;
      const element = this.el('announcement');
      setText(element, announcement);
      element.classList.toggle('visible', Boolean(announcement));
      if (this.announcementTimeout) window.clearTimeout(this.announcementTimeout);
      if (announcement) this.announcementTimeout = window.setTimeout(() => element.classList.remove('visible'), state.phase === 'knockdown' ? 950 : 1700);
    }
    if (isOver) this.renderResults(state);
  }

  handleEvent(event: GameEvent): void {
    if (event.type === 'hit' || event.type === 'blocked') {
      const targetIsPlayer = event.target === 'player';
      this.flashImpact(targetIsPlayer ? 'damage' : 'success');
      this.addFloater(event.type === 'blocked' ? 'BLOCKED' : `-${Math.round(event.damage)}`, targetIsPlayer ? 'damage' : 'success');
    }
    if (event.type === 'dodged') this.addFloater('SLIPPED', 'success');
    if (event.type === 'knockdown') {
      this.flashImpact('knockdown');
      this.addFloater('KNOCKDOWN', 'knockdown');
    }
  }

  private flashImpact(kind: string): void {
    if (this.currentSettings.reducedMotion) return;
    this.el('impact').animate([
      { opacity: kind === 'damage' ? 0.5 : 0.32 }, { opacity: 0 },
    ], { duration: kind === 'knockdown' ? 420 : 150, easing: 'ease-out' });
    this.el('impact').dataset.kind = kind;
  }

  private addFloater(text: string, kind: string): void {
    const floater = document.createElement('span');
    floater.textContent = text;
    floater.dataset.kind = kind;
    this.el('floaters').append(floater);
    window.setTimeout(() => floater.remove(), this.currentSettings.reducedMotion ? 350 : 850);
  }

  private renderResults(state: Readonly<FightState>): void {
    if (!state.result) return;
    const signature = JSON.stringify([state.result, state.player.totalStats, state.opponent.totalStats, state.scorecards]);
    if (signature === this.resultSignature) return;
    this.resultSignature = signature;
    const won = state.result.winner === 'player';
    const drawn = state.result.winner === null;
    setText(this.el('resultEyebrow'), state.result.reason === 'decision' || state.result.reason === 'draw' ? 'OFFICIAL DECISION' : 'FIGHT STOPPED');
    setText(this.el('resultTitle'), drawn ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT');
    this.el('resultTitle').dataset.result = drawn ? 'draw' : won ? 'win' : 'loss';
    setText(this.el('resultDetail'), state.result.detail);
    setText(this.el('resultRound'), `${state.result.reason} · ROUND ${state.round} OF ${state.totalRounds}`);
    const rows: Array<[string, (stats: RoundStats) => string]> = [
      ['PUNCHES THROWN', (s) => String(s.thrown)], ['PUNCHES LANDED', (s) => String(s.landed)],
      ['ACCURACY', (s) => `${s.thrown ? Math.round(s.landed / s.thrown * 100) : 0}%`],
      ['BLOCKED', (s) => String(s.blocked)], ['COUNTER SHOTS', (s) => String(s.counters)],
      ['DAMAGE DEALT', (s) => s.damage.toFixed(1)], ['KNOCKDOWNS', (s) => String(s.knockdowns)],
    ];
    this.el('stats').innerHTML = rows.map(([label, value]) => `<div class="cm-stat-row"><span>${label}</span><strong>${value(state.player.totalStats)}</strong><strong>${value(state.opponent.totalStats)}</strong></div>`).join('');
    this.el('scorecards').innerHTML = state.scorecards.length
      ? state.scorecards.map((score, index) => `<span>R${index + 1}<strong>${score.player}–${score.opponent}</strong></span>`).join('')
      : '<small>Stopped before the judges were needed.</small>';
  }

  dispose(): void {
    this.abort.abort();
    if (this.announcementTimeout) window.clearTimeout(this.announcementTimeout);
    this.root.replaceChildren();
    this.root.classList.remove('cm-ui');
  }
}

function percent(value: number): string { return `${Math.max(0, Math.min(100, value))}%`; }
function clock(seconds: number): string { return `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.ceil(Math.max(0, seconds)) % 60).padStart(2, '0')}`; }
function setText(element: HTMLElement, text: string): void { if (element.textContent !== text) element.textContent = text; }
