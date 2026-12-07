import type { Difficulty, FightState, GameEvent } from '../game/types';

/** False keeps the launch build free of purchases, ads, and upgrade prompts. */
export const MONETIZATION = false;

export interface UISettings {
  sound: boolean;
  music: boolean;
  cameraShake: boolean;
  reducedMotion: boolean;
  touchControls: boolean;
  volume: number;
  quality: 'high' | 'performance';
}

export type UIControl =
  | 'forward' | 'back' | 'left' | 'right'
  | 'jab' | 'cross' | 'hook' | 'body' | 'block'
  | 'dodgeLeft' | 'dodgeRight';

export interface UIHooks {
  onStart: (difficulty: Difficulty) => void;
  onRematch: () => void;
  onPause: () => void;
  onSettings: (settings: Readonly<UISettings>) => void;
  onControl: (control: UIControl, active: boolean) => void;
}

/** Returned by mountUI. The game pushes authoritative state; UI never mutates it. */
export interface UIHandle {
  readonly viewport: HTMLElement;
  readonly settings: Readonly<UISettings>;
  update: (state: Readonly<FightState>) => void;
  handleEvent: (event: GameEvent) => void;
  setReady: (ready: boolean) => void;
  confirm: () => void;
  dispose: () => void;
}
