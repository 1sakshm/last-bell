import './fonts.css';
import { loadAssets, type AssetBundle } from './assets';
import { SoundBank } from './audio/Sound';
import { FightGame } from './game/Game';
import { InputController } from './game/Input';
import { BoxingRenderer } from './game/Renderer';
import type { AttackKind, FighterCommand } from './game/types';
import type { UIControl, UISettings } from './ui/types';

const rootElement = document.querySelector<HTMLElement>('#app');
if (!rootElement) throw new Error('Missing #app root');
const root: HTMLElement = rootElement;
root.innerHTML = `
  <div class="lb-boot">
    <div class="lb-boot-logo"><span>LAST</span><span>BELL</span></div>
    <div class="lb-boot-bar"><i id="load-fill"></i></div>
    <p id="load-progress">WARMING UP…</p>
  </div>`;

async function boot(): Promise<void> {
  const uiModule = import('./ui');
  const fonts = Promise.race([
    Promise.all([document.fonts.load('64px "Anton"'), document.fonts.load('600 16px "Barlow Condensed"')]),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]).catch(() => undefined);
  const assets = await loadAssets((fraction, label) => {
    const fill = document.querySelector<HTMLElement>('#load-fill');
    const text = document.querySelector<HTMLElement>('#load-progress');
    if (fill) fill.style.transform = `scaleX(${fraction})`;
    if (text) text.textContent = `${Math.round(fraction * 100)}% · ${label.replace(/^\w+\./, '').toUpperCase()}`;
  });
  await fonts;
  const { mountUI } = await uiModule;

  const game = new FightGame();
  const sound = new SoundBank(assets.audio);
  let renderer: BoxingRenderer | undefined;
  let settings: UISettings | undefined;
  const held = new Set<UIControl>();
  let touchAttack: { kind: AttackKind; power: boolean } | undefined;
  let touchDodge: -1 | 1 | undefined;
  let touchMash = false;
  let audioUnlocked = false;

  const unlockAudio = () => {
    sound.unlock();
    if (!audioUnlocked) {
      audioUnlocked = true;
      sound.startLoop('crowd');
      sound.startLoop('ambience');
      if (settings?.music !== false) sound.startLoop('music');
    }
  };
  window.addEventListener('pointerdown', unlockAudio, { once: false, passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const applySettings = (next: Readonly<UISettings>) => {
    settings = { ...next };
    sound.setMuted(!next.sound);
    sound.setVolume(next.volume);
    sound.setMusic(next.music);
    if (next.music && audioUnlocked) sound.startLoop('music');
    renderer?.setOptions(next);
  };

  const ui = mountUI(root, {
    onStart: (options) => {
      held.clear();
      input.clear();
      unlockAudio();
      game.start(options);
      renderer?.setOpponent(options.opponent);
    },
    onRematch: () => { held.clear(); input.clear(); game.rematch(); },
    onQuit: () => { held.clear(); game.quit(); },
    onPause: () => { held.clear(); game.togglePause(); },
    onSkipBreak: () => game.skipBreak(),
    onSettings: applySettings,
    onControl: (name, active) => {
      if (['forward', 'back', 'left', 'right', 'body', 'block'].includes(name)) {
        if (active) held.add(name); else held.delete(name);
        if (name === 'block' && active) touchMash = true;
        return;
      }
      if (!active) return;
      if (name === 'dodgeLeft' || name === 'dodgeRight') touchDodge = name === 'dodgeLeft' ? -1 : 1;
      else if (name === 'power') touchAttack = { kind: 'hook', power: true };
      else touchAttack = { kind: name as AttackKind, power: false };
      touchMash = true;
    },
    onPreview: (opponent) => renderer?.setOpponent(opponent),
    onSound: (kind) => sound.ui(kind),
    onActivity: unlockAudio,
  });

  try {
    renderer = new BoxingRenderer(ui.viewport, assets);
    renderer.setOptions(ui.settings);
    game.attachRenderer(renderer);
  } catch (error) {
    console.error('[renderer] WebGL unavailable; continuing without 3D', error);
    ui.viewport.innerHTML = '<p class="lb-nogl">WebGL is unavailable in this browser. The fight still runs, but the 3D ring cannot be drawn.</p>';
  }

  const input = new InputController(renderer?.domElement ?? ui.viewport, {
    onPause: () => { if (game.state.phase !== 'ready' && game.state.phase !== 'over') game.togglePause(); },
    onMenu: (menu) => ui.menuInput(menu),
    onActivity: unlockAudio,
  });
  ui.setReady(true);

  const combinedCommand = (): FighterCommand => {
    const keyboard = input.getCommand();
    const body = held.has('body');
    const attack = keyboard.attack ?? touchAttack?.kind;
    const command: FighterCommand = {
      forward: Math.max(-1, Math.min(1, (keyboard.forward ?? 0) + Number(held.has('forward')) - Number(held.has('back')))),
      lateral: Math.max(-1, Math.min(1, (keyboard.lateral ?? 0) + Number(held.has('right')) - Number(held.has('left')))),
      block: Boolean(keyboard.block || held.has('block')),
      attack,
      zone: keyboard.attack ? keyboard.zone : body ? 'body' : 'head',
      power: keyboard.attack ? keyboard.power : touchAttack?.power,
      dodge: keyboard.dodge ?? touchDodge,
      mash: Boolean(keyboard.mash || touchMash),
    };
    touchAttack = undefined;
    touchDodge = undefined;
    touchMash = false;
    return command;
  };

  let previous = performance.now();
  let frameErrors = 0;
  const frame = (now: number) => {
    try {
      const delta = Math.min(0.05, Math.max(0, (now - previous) / 1000));
      previous = now;
      input.pollGamepad(delta, ui.menuActive());
      const command = combinedCommand();
      if (!ui.menuActive() || game.state.phase === 'knockdown') game.commandPlayer(command);
      else game.commandPlayer({});
      game.update(delta);
      for (const event of game.drainEvents()) {
        renderer?.handleEvent(event);
        ui.handleEvent(event);
        sound.handle(event);
      }
      const phase = game.state.phase;
      const fighting = phase === 'round' || phase === 'knockdown' || phase === 'intro';
      sound.tick(game.state.paused ? 0 : delta, game.state.player.health, fighting && !game.state.paused);
      sound.setMusicDuck(fighting);
      ui.update(game.state, delta);
    } catch (error) {
      // A single bad frame must not end the session: the loop is always re-armed.
      frameErrors += 1;
      if (frameErrors === 1 || frameErrors % 120 === 0) {
        console.error(`[loop] recovered from a frame error (${frameErrors} so far)`, error);
      }
    } finally {
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);

  window.addEventListener('blur', () => {
    held.clear();
    input.clear();
    const phase = game.state.phase;
    if (phase === 'round' || phase === 'intro' || phase === 'knockdown') game.togglePause(true);
  });
  window.addEventListener('beforeunload', () => { input.dispose(); sound.dispose(); renderer?.dispose(); }, { once: true });

  if (import.meta.env.DEV) exposeDiagnostics(game, assets, sound, () => renderer);
}

function exposeDiagnostics(game: FightGame, assets: AssetBundle, sound: SoundBank, renderer: () => BoxingRenderer | undefined): void {
  (window as unknown as Record<string, unknown>).__lastbell = {
    game, assets, sound,
    get renderer() { return renderer(); },
    get animations() { return renderer()?.getAnimationDiagnostics(); },
  };
}

void boot().catch((error: unknown) => {
  console.error('[boot] failed', error);
  const message = document.createElement('div');
  message.className = 'lb-fatal';
  message.innerHTML = '<h1>Unable to enter the ring</h1><p></p><button>Retry</button>';
  message.querySelector('p')!.textContent = error instanceof Error ? error.message : 'Unknown startup error';
  message.querySelector('button')!.addEventListener('click', () => location.reload());
  root.replaceChildren(message);
});
