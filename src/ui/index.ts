import './style.css';
import { CornermanUI } from './CornermanUI';
import type { UIHandle, UIHooks } from './types';

/**
 * Mount the complete game interface. `root` is owned until dispose; hooks are
 * commands into the real FightGame instance, never simulated UI-only actions.
 */
export function mountUI(root: HTMLElement, hooks: UIHooks): UIHandle {
  return new CornermanUI(root, hooks);
}

export { MONETIZATION } from './types';
export type { UIControl, UIHandle, UIHooks, UISettings } from './types';
