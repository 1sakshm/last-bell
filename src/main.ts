import { loadAssets, SoundBank, type AssetBundle } from './assets';
import { FightGame } from './game/Game';
import { InputController } from './game/Input';
import { BoxingRenderer } from './game/Renderer';
import { FallbackUI } from './game/FallbackUI';
import type { AttackKind, Difficulty, FightState, GameEvent } from './game/types';
import type { UIControl, UIHandle, UISettings } from './ui/types';

interface ActiveUI {
  readonly viewport: HTMLElement;
  update(state: Readonly<FightState>): void;
  handleEvent(event: GameEvent): void;
  setReady(ready: boolean): void;
  confirm(): void;
}

const rootElement = document.querySelector<HTMLElement>('#app');
if (!rootElement) throw new Error('Missing #app root');
const root: HTMLElement = rootElement;
root.innerHTML = '<div style="height:100%;display:grid;place-items:center;background:#090d13;color:#f1be4b;font:700 12px system-ui;letter-spacing:.16em"><div><strong style="font:64px Impact,sans-serif">CORNERMAN</strong><p id="load-progress">PREPARING THE RING…</p></div></div>';

async function boot(): Promise<void> {
  const uiModule = import('./ui').catch((error: unknown) => {
    console.warn('[ui] Full interface unavailable; using FallbackUI', error);
    return null;
  });
  const assets = await loadAssets((fraction, label) => {
    const progress = document.querySelector<HTMLElement>('#load-progress');
    if (progress) progress.textContent = `${Math.round(fraction * 100)}% · ${label}`;
  });
  const game = new FightGame();
  const sound = new SoundBank(assets);
  let renderer: BoxingRenderer | undefined;
  let input: InputController;
  let currentSettings: UISettings = {
    sound: true, music: true, cameraShake: true, reducedMotion: false,
    touchControls: false, volume: 0.55, quality: 'high',
  };
  const held = new Set<UIControl>();
  let touchAttack: { kind: AttackKind; zone: 'head' | 'body' } | undefined;
  let touchDodge: -1 | 1 | undefined;

  const applySettings = (settings: Readonly<UISettings>) => {
    currentSettings = { ...settings };
    sound.setMuted(!settings.sound);
    sound.setVolume(settings.volume);
    renderer?.setOptions(settings);
    if (!settings.music) sound.stopLoop('music');
    else if (game.state.phase !== 'ready') sound.startLoop('music');
  };
  const start = (difficulty: Difficulty) => {
    held.clear();
    touchAttack = undefined;
    touchDodge = undefined;
    game.start(difficulty);
    sound.startLoop('crowd');
    sound.startLoop('ambience');
    if (currentSettings.music) sound.startLoop('music');
  };
  const control = (name: UIControl, active: boolean) => {
    if (['forward', 'back', 'left', 'right', 'body', 'block'].includes(name)) {
      if (active) held.add(name); else held.delete(name);
      return;
    }
    if (!active) return;
    if (name === 'dodgeLeft' || name === 'dodgeRight') touchDodge = name === 'dodgeLeft' ? -1 : 1;
    else if (name === 'jab' || name === 'cross' || name === 'hook') touchAttack = { kind: name, zone: held.has('body') ? 'body' : 'head' };
  };
  const hooks = {
    onStart: start,
    onRematch: () => start(game.state.difficulty),
    onPause: () => { held.clear(); game.togglePause(); },
    onSettings: applySettings,
    onControl: control,
  };

  let ui: ActiveUI;
  const module = await uiModule;
  if (module) {
    const fullUI: UIHandle = module.mountUI(root, hooks);
    ui = fullUI;
  } else {
    const fallback = new FallbackUI(root, { start, rematch: () => game.rematch(), pause: () => game.togglePause() });
    ui = {
      viewport: fallback.viewport,
      update: (state) => fallback.update(state),
      handleEvent: (event) => fallback.handleEvent(event),
      setReady: () => fallback.setLoaded(),
      confirm: () => fallback.confirm(),
    };
  }
  ui.setReady(true);
  try {
    renderer = new BoxingRenderer(ui.viewport, assets);
    renderer.setOptions(currentSettings);
    game.attachRenderer(renderer);
  } catch (error) {
    console.error('[renderer] WebGL unavailable; continuing with UI and game loop', error);
    ui.viewport.innerHTML = '<p style="padding:2rem;color:white">WebGL is unavailable. The fight simulation and menus still work, but this browser cannot draw the 3D ring.</p>';
  }
  input = new InputController(renderer?.domElement ?? ui.viewport, {
    onPause: () => game.togglePause(),
    onConfirm: () => ui.confirm(),
  });

  const combinedCommand = () => {
    const keyboard = input.getCommand();
    const attack = touchAttack;
    const command = {
      forward: Math.max(-1, Math.min(1, (keyboard.forward ?? 0) + Number(held.has('forward')) - Number(held.has('back')))),
      lateral: Math.max(-1, Math.min(1, (keyboard.lateral ?? 0) + Number(held.has('right')) - Number(held.has('left')))),
      block: Boolean(keyboard.block || held.has('block')),
      attack: keyboard.attack ?? attack?.kind,
      zone: keyboard.attack ? keyboard.zone : attack?.zone ?? (held.has('body') ? 'body' : keyboard.zone),
      dodge: keyboard.dodge ?? touchDodge,
    };
    touchAttack = undefined;
    touchDodge = undefined;
    return command;
  };
  const processEvents = () => {
    for (const event of game.drainEvents()) {
      renderer?.handleEvent(event);
      ui.handleEvent(event);
      sound.handle(event);
    }
  };
  let previous = performance.now();
  const frame = (now: number) => {
    const delta = Math.min(0.05, Math.max(0, (now - previous) / 1000));
    previous = now;
    game.commandPlayer(combinedCommand());
    game.update(delta);
    processEvents();
    ui.update(game.state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.addEventListener('blur', () => {
    held.clear();
    if (game.state.phase !== 'ready' && game.state.phase !== 'over') game.togglePause(true);
  });
  window.addEventListener('beforeunload', () => { input.dispose(); sound.dispose(); renderer?.dispose(); }, { once: true });

  if (import.meta.env.DEV) exposeDiagnostics(game, assets, sound, () => renderer);
}

function exposeDiagnostics(game: FightGame, assets: AssetBundle, sound: SoundBank, renderer: () => BoxingRenderer | undefined): void {
  (window as unknown as Record<string, unknown>).__cornerman = {
    game, assets, sound,
    get renderer() { return renderer(); },
    get animations() { return renderer()?.getAnimationDiagnostics(); },
  };
}

void boot().catch((error: unknown) => {
  console.error('[boot] failed', error);
  root.innerHTML = `<div style="padding:3rem;color:white"><h1>Unable to enter the ring</h1><p>${error instanceof Error ? error.message : 'Unknown startup error'}</p><button onclick="location.reload()">Retry</button></div>`;
});
