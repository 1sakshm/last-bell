import type { AttackKind, FighterCommand, HitZone } from './types';

export type MenuInput = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

interface InputHooks {
  onPause: () => void;
  onMenu: (input: MenuInput) => void;
  /** Called on any fight input so audio can unlock on the first gesture. */
  onActivity: () => void;
}

const GAMEPAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

/**
 * Keyboard, mouse and gamepad. Punches are edge-triggered one-shots; movement,
 * guard and body modifier are held states.
 */
export class InputController {
  private keys = new Set<string>();
  private queuedAttack?: { kind: AttackKind; zone: HitZone; power: boolean };
  private queuedDodge?: -1 | 1;
  private mash = false;
  private readonly abort = new AbortController();
  private padButtons: boolean[] = [];
  private padMenuRepeat = 0;
  private padAxes = { x: 0, y: 0 };
  private padBlock = false;
  private padBody = false;
  lastDevice: 'keyboard' | 'gamepad' | 'touch' = 'keyboard';

  constructor(mouseTarget: HTMLElement, private readonly hooks: InputHooks) {
    const signal = this.abort.signal;
    window.addEventListener('keydown', (event) => this.keyDown(event), { signal });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
    mouseTarget.addEventListener('mousedown', (event) => this.mouseDown(event), { signal });
    mouseTarget.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  }

  private bodyHeld(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.padBody;
  }

  private queue(kind: AttackKind, power = false): void {
    this.queuedAttack = { kind, zone: this.bodyHeld() ? 'body' : 'head', power };
    this.mash = true;
    this.hooks.onActivity();
  }

  private keyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    this.keys.add(event.code);
    this.lastDevice = 'keyboard';
    if (event.repeat) return;
    switch (event.code) {
      case 'KeyJ': this.queue('jab'); break;
      case 'KeyK': this.queue('cross'); break;
      case 'KeyL': this.queue('hook'); break;
      case 'KeyU': case 'KeyI': this.queue('uppercut'); break;
      case 'KeyF': case 'Semicolon': this.queue('hook', true); break;
      case 'KeyQ': this.queuedDodge = -1; this.hooks.onActivity(); break;
      case 'KeyE': this.queuedDodge = 1; this.hooks.onActivity(); break;
      case 'Space': this.mash = true; this.hooks.onActivity(); break;
      default: break;
    }
  }

  private mouseDown(event: MouseEvent): void {
    if (event.button > 2) return;
    event.preventDefault();
    this.queue(event.button === 0 ? 'jab' : event.button === 2 ? 'cross' : 'hook');
  }

  /** Poll gamepads once per frame. */
  pollGamepad(delta: number, menuActive: boolean): void {
    const pad = navigator.getGamepads?.().find((candidate) => candidate && candidate.connected);
    if (!pad) { this.padAxes = { x: 0, y: 0 }; this.padBlock = false; this.padBody = false; return; }
    const pressed = (index: number) => Boolean(pad.buttons[index]?.pressed || (pad.buttons[index]?.value ?? 0) > 0.5);
    const edge = (index: number) => pressed(index) && !this.padButtons[index];
    const deadzone = (value: number) => (Math.abs(value) < 0.22 ? 0 : value);
    const x = deadzone(pad.axes[0] ?? 0) + (pressed(GAMEPAD.RIGHT) ? 1 : 0) - (pressed(GAMEPAD.LEFT) ? 1 : 0);
    const y = deadzone(pad.axes[1] ?? 0) + (pressed(GAMEPAD.DOWN) ? 1 : 0) - (pressed(GAMEPAD.UP) ? 1 : 0);
    const any = pad.buttons.some((button) => button.pressed) || Math.abs(x) + Math.abs(y) > 0;
    if (any) this.lastDevice = 'gamepad';
    this.padAxes = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
    this.padBlock = pressed(GAMEPAD.RT);
    this.padBody = pressed(GAMEPAD.LT);
    if (edge(GAMEPAD.START)) this.hooks.onPause();
    if (menuActive) {
      this.padMenuRepeat -= delta;
      const direction = Math.abs(y) > 0.5 ? (y < 0 ? 'up' : 'down') : Math.abs(x) > 0.5 ? (x < 0 ? 'left' : 'right') : undefined;
      if (direction && this.padMenuRepeat <= 0) { this.hooks.onMenu(direction); this.padMenuRepeat = 0.22; }
      if (!direction) this.padMenuRepeat = 0;
      if (edge(GAMEPAD.A)) this.hooks.onMenu('confirm');
      if (edge(GAMEPAD.B)) this.hooks.onMenu('back');
    } else {
      if (edge(GAMEPAD.A)) this.queue('jab');
      if (edge(GAMEPAD.X)) this.queue('cross');
      if (edge(GAMEPAD.Y)) this.queue('hook');
      if (edge(GAMEPAD.B)) this.queue('uppercut');
      if (edge(GAMEPAD.R3)) this.queue('hook', true);
      if (edge(GAMEPAD.LB)) { this.queuedDodge = -1; this.hooks.onActivity(); }
      if (edge(GAMEPAD.RB)) { this.queuedDodge = 1; this.hooks.onActivity(); }
      if (edge(GAMEPAD.RT)) this.mash = true;
    }
    this.padButtons = pad.buttons.map((button) => button.pressed);
  }

  getCommand(): FighterCommand {
    const keyForward = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const keyLateral = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
    const command: FighterCommand = {
      forward: Math.max(-1, Math.min(1, keyForward - this.padAxes.y)),
      lateral: Math.max(-1, Math.min(1, keyLateral + this.padAxes.x)),
      block: this.keys.has('Space') || this.padBlock,
      attack: this.queuedAttack?.kind,
      zone: this.queuedAttack?.zone,
      power: this.queuedAttack?.power,
      dodge: this.queuedDodge,
      mash: this.mash,
    };
    this.queuedAttack = undefined;
    this.queuedDodge = undefined;
    this.mash = false;
    return command;
  }

  clear(): void {
    this.keys.clear();
    this.queuedAttack = undefined;
    this.queuedDodge = undefined;
    this.mash = false;
  }

  dispose(): void { this.abort.abort(); this.keys.clear(); }
}
