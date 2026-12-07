import type { AttackKind, FighterCommand, HitZone } from './types';

interface InputHooks {
  onPause: () => void;
  onConfirm: () => void;
}

export class InputController {
  private keys = new Set<string>();
  private queuedAttack?: { kind: AttackKind; zone: HitZone };
  private queuedDodge?: -1 | 1;
  private readonly abort = new AbortController();

  constructor(mouseTarget: HTMLElement, private readonly hooks: InputHooks) {
    const signal = this.abort.signal;
    window.addEventListener('keydown', (event) => this.keyDown(event), { signal });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
    mouseTarget.addEventListener('mousedown', (event) => this.mouseDown(event), { signal });
    mouseTarget.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  }

  private keyDown(event: KeyboardEvent): void {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    this.keys.add(event.code);
    if (event.repeat) return;
    const zone: HitZone = event.shiftKey ? 'body' : 'head';
    if (event.code === 'KeyJ') this.queuedAttack = { kind: 'jab', zone };
    if (event.code === 'KeyK') this.queuedAttack = { kind: 'cross', zone };
    if (event.code === 'KeyL') this.queuedAttack = { kind: 'hook', zone };
    if (event.code === 'KeyQ') this.queuedDodge = -1;
    if (event.code === 'KeyE') this.queuedDodge = 1;
    if (event.code === 'KeyP' || event.code === 'Escape') this.hooks.onPause();
    if (event.code === 'Enter') this.hooks.onConfirm();
  }

  private mouseDown(event: MouseEvent): void {
    if (event.button > 2) return;
    event.preventDefault();
    const kind: AttackKind = event.button === 0 ? 'jab' : event.button === 2 ? 'cross' : 'hook';
    this.queuedAttack = { kind, zone: event.shiftKey ? 'body' : 'head' };
  }

  getCommand(): FighterCommand {
    const command: FighterCommand = {
      forward: Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')),
      lateral: Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')),
      block: this.keys.has('Space'),
      attack: this.queuedAttack?.kind,
      zone: this.queuedAttack?.zone,
      dodge: this.queuedDodge,
    };
    this.queuedAttack = undefined;
    this.queuedDodge = undefined;
    return command;
  }

  dispose(): void { this.abort.abort(); this.keys.clear(); }
}
