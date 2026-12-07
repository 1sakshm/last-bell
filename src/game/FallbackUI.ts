import './fallback.css';
import { GAME_CONFIG } from './config';
import type { Difficulty, FightState, GameEvent } from './types';

interface FallbackHooks {
  start: (difficulty: Difficulty) => void;
  rematch: () => void;
  pause: () => void;
}

export class FallbackUI {
  readonly viewport: HTMLElement;
  private selected: Difficulty = 'contender';
  private toastTimeout?: ReturnType<typeof setTimeout>;
  private readonly element: <T extends HTMLElement = HTMLElement>(id: string) => T;

  constructor(private readonly root: HTMLElement, private readonly hooks: FallbackHooks) {
    root.innerHTML = `
      <main class="game-shell">
        <div id="viewport" class="viewport"></div>
        <div class="vignette"></div>
        <section class="hud" aria-label="Fight status">
          <div class="fighter-hud player-hud">
            <div class="hud-label"><strong>YOU</strong><span id="player-kd">0 KNOCKDOWNS</span></div>
            <div class="bar health"><i id="player-health"></i></div>
            <div class="bar stamina"><i id="player-stamina"></i></div>
          </div>
          <div class="round-hud">
            <span id="round-label">ROUND 1 / ${GAME_CONFIG.rounds}</span>
            <strong id="timer">1:30</strong>
            <span id="score">0 — 0</span>
          </div>
          <div class="fighter-hud opponent-hud">
            <div class="hud-label"><span id="opponent-kd">0 KNOCKDOWNS</span><strong>THE CHAMP</strong></div>
            <div class="bar health"><i id="opponent-health"></i></div>
            <div class="bar stamina"><i id="opponent-stamina"></i></div>
          </div>
        </section>
        <div id="combo" class="combo"></div>
        <div id="announcement" class="announcement" aria-live="polite"></div>
        <div id="toast" class="toast" aria-live="polite"></div>
        <div class="controls-strip"><span><b>WASD</b> MOVE</span><span><b>J K L</b> PUNCH</span><span><b>SHIFT</b> BODY</span><span><b>SPACE</b> BLOCK</span><span><b>Q / E</b> WEAVE</span><span><b>P</b> PAUSE</span></div>
        <section id="menu" class="overlay menu-overlay">
          <div class="menu-card">
            <p class="eyebrow">THE FIGHT IS YOURS</p>
            <h1>CORNER<span>MAN</span></h1>
            <p class="tagline">Three rounds. One champion. Pick your shots, manage your stamina, and make every counter count.</p>
            <div class="difficulty-picker" role="group" aria-label="Difficulty">
              <button data-difficulty="rookie"><b>ROOKIE</b><small>Slower reactions</small></button>
              <button data-difficulty="contender" class="selected"><b>CONTENDER</b><small>A balanced test</small></button>
              <button data-difficulty="champion"><b>CHAMPION</b><small>Reads & punishes</small></button>
            </div>
            <button id="start" class="primary" disabled>LOADING RING…</button>
            <div class="menu-controls"><span>Jab <b>J / Left click</b></span><span>Cross <b>K / Right click</b></span><span>Hook <b>L / Middle click</b></span><span>Body punch <b>Shift + punch</b></span></div>
          </div>
        </section>
        <section id="pause" class="overlay hidden"><div class="dialog"><p class="eyebrow">CORNER TIME</p><h2>PAUSED</h2><button id="resume" class="primary">BACK TO THE FIGHT</button></div></section>
        <section id="result" class="overlay hidden"><div class="dialog result-card"><p id="result-reason" class="eyebrow"></p><h2 id="result-title"></h2><p id="result-detail"></p><div id="cards" class="cards"></div><button id="rematch" class="primary">REMATCH</button><small>or press Enter</small></div></section>
      </main>`;
    this.viewport = root.querySelector<HTMLElement>('#viewport')!;
    this.element = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
    root.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((button) => button.addEventListener('click', () => {
      this.selected = button.dataset.difficulty as Difficulty;
      root.querySelectorAll('[data-difficulty]').forEach((item) => item.classList.toggle('selected', item === button));
    }));
    this.element('start').addEventListener('click', () => this.hooks.start(this.selected));
    this.element<HTMLButtonElement>('rematch').addEventListener('click', () => this.hooks.rematch());
    this.element('resume').addEventListener('click', () => this.hooks.pause());
  }

  setLoaded(): void {
    const button = this.element<HTMLButtonElement>('start');
    button.disabled = false;
    button.textContent = 'TOUCH GLOVES — ENTER';
  }

  confirm(): void {
    const state = (this.root as HTMLElement & { fightState?: FightState }).fightState;
    if (!state || state.phase === 'ready') this.hooks.start(this.selected);
    else if (state.phase === 'over') this.hooks.rematch();
    else if (state.paused) this.hooks.pause();
  }

  update(state: FightState): void {
    (this.root as HTMLElement & { fightState?: FightState }).fightState = state;
    this.element('menu').classList.toggle('hidden', state.phase !== 'ready');
    this.element('pause').classList.toggle('hidden', !state.paused);
    this.element('result').classList.toggle('hidden', state.phase !== 'over');
    this.setBar('player-health', state.player.health);
    this.setBar('opponent-health', state.opponent.health);
    this.setBar('player-stamina', state.player.stamina);
    this.setBar('opponent-stamina', state.opponent.stamina);
    this.element('player-kd').textContent = `${state.player.knockdowns} KNOCKDOWNS`;
    this.element('opponent-kd').textContent = `${state.opponent.knockdowns} KNOCKDOWNS`;
    this.element('round-label').textContent = `ROUND ${Math.max(1, state.round)} / ${state.totalRounds}`;
    const seconds = Math.max(0, Math.ceil(state.timeRemaining));
    this.element('timer').textContent = state.phase === 'break' ? `0:${Math.ceil(state.breakRemaining).toString().padStart(2, '0')}` : `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
    this.element('score').textContent = `${state.player.score} — ${state.opponent.score}`;
    this.element('combo').textContent = state.player.combo > 1 ? `${state.player.combo} HIT COMBO` : '';
    const announcement = state.phase === 'knockdown' ? (state.count ? `${state.count}` : 'DOWN!') : state.phase === 'break' ? state.message : '';
    this.element('announcement').textContent = announcement;
    if (state.result) {
      const won = state.result.winner === 'player';
      this.element('result-reason').textContent = state.result.reason.toUpperCase();
      this.element('result-title').textContent = state.result.winner === null ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
      this.element('result-title').className = won ? 'victory' : 'defeat';
      this.element('result-detail').textContent = state.result.detail;
      this.element('cards').textContent = state.scorecards.map((card, index) => `R${index + 1}  ${card.player}–${card.opponent}`).join('   ·   ');
    }
  }

  handleEvent(event: GameEvent): void {
    let text = '';
    if (event.type === 'hit' && event.fighter === 'player') text = `${event.counter ? 'COUNTER · ' : ''}${event.kind.toUpperCase()} · ${event.zone.toUpperCase()} ${Math.round(event.damage)}`;
    if (event.type === 'round-end') text = `ROUND ${event.round} COMPLETE`;
    if (event.type === 'rise') text = 'BEATS THE COUNT';
    if (!text) return;
    const toast = this.element('toast');
    toast.textContent = text;
    toast.classList.add('visible');
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => toast.classList.remove('visible'), 650);
  }

  private setBar(id: string, value: number): void { this.element(id).style.width = `${Math.max(0, Math.min(100, value))}%`; }
}
