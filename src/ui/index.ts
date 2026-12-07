import './style.css';
import { LastBellUI } from './LastBellUI';
import type { UIHandle, UIHooks } from './types';

/**
 * Mount the complete game interface. `root` is owned until dispose; hooks are
 * commands into the real FightGame instance, never simulated UI-only actions.
 */
export function mountUI(root: HTMLElement, hooks: UIHooks): UIHandle {
  return new LastBellUI(root, hooks);
}

export type { UIControl, UIHandle, UIHooks, UISettings } from './types';
