import type { MenuInput } from '../game/Input';
import type { FightOptions, FightState, GameEvent, OpponentId } from '../game/types';

export interface UISettings {
  sound: boolean;
  music: boolean;
  cameraShake: boolean;
  reducedMotion: boolean;
  touchControls: boolean;
  hints: boolean;
  volume: number;
  quality: 'high' | 'performance';
  roundSeconds: number;
}

export type UIControl =
  | 'forward' | 'back' | 'left' | 'right'
  | 'jab' | 'cross' | 'hook' | 'uppercut' | 'power' | 'body' | 'block'
  | 'dodgeLeft' | 'dodgeRight';

export interface UIHooks {
  onStart: (options: FightOptions) => void;
  onRematch: () => void;
  onQuit: () => void;
  onPause: () => void;
  onSkipBreak: () => void;
  onSettings: (settings: Readonly<UISettings>) => void;
  onControl: (control: UIControl, active: boolean) => void;
  onPreview: (opponent: OpponentId) => void;
  onSound: (kind: 'move' | 'select' | 'back') => void;
  onActivity: () => void;
}

/** Returned by mountUI. The game pushes authoritative state; the UI never mutates it. */
export interface UIHandle {
  readonly viewport: HTMLElement;
  readonly settings: Readonly<UISettings>;
  update: (state: Readonly<FightState>, delta: number) => void;
  handleEvent: (event: GameEvent) => void;
  /** True when a menu (not the fight) should receive navigation input. */
  menuActive: () => boolean;
  menuInput: (input: MenuInput) => void;
  setReady: (ready: boolean) => void;
  dispose: () => void;
}
