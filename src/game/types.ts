export type Difficulty = 'rookie' | 'contender' | 'champion';
export type FighterId = 'player' | 'opponent';
export type AttackKind = 'jab' | 'cross' | 'hook';
export type HitZone = 'head' | 'body';
export type Phase = 'ready' | 'round' | 'break' | 'knockdown' | 'over';
export type FinishReason = 'KO' | 'TKO' | 'decision' | 'draw';

export interface Vec2 { x: number; z: number }
export interface AttackState {
  kind: AttackKind;
  zone: HitZone;
  elapsed: number;
  connected: boolean;
  staminaScale: number;
}
export interface RoundStats {
  thrown: number;
  landed: number;
  blocked: number;
  counters: number;
  damage: number;
  knockdowns: number;
}
export interface FighterState {
  id: FighterId;
  name: string;
  position: Vec2;
  facing: number;
  health: number;
  stamina: number;
  headDamage: number;
  bodyDamage: number;
  attack: AttackState | null;
  blocking: boolean;
  dodgeRemaining: number;
  dodgeCooldown: number;
  dodgeDirection: number;
  stunRemaining: number;
  combo: number;
  comboTimer: number;
  knockdowns: number;
  score: number;
  roundStats: RoundStats;
  totalStats: RoundStats;
}
export interface FightResult {
  winner: FighterId | null;
  reason: FinishReason;
  detail: string;
}
export interface FightState {
  phase: Phase;
  paused: boolean;
  difficulty: Difficulty;
  round: number;
  totalRounds: number;
  timeRemaining: number;
  breakRemaining: number;
  count: number;
  knockedDown: FighterId | null;
  player: FighterState;
  opponent: FighterState;
  scorecards: Array<{ player: number; opponent: number }>;
  result: FightResult | null;
  message: string;
}
export type GameEvent =
  | { type: 'bell'; round: number }
  | { type: 'round-end'; round: number }
  | { type: 'punch'; fighter: FighterId; kind: AttackKind; zone: HitZone }
  | { type: 'hit'; fighter: FighterId; target: FighterId; kind: AttackKind; zone: HitZone; damage: number; counter: boolean; combo: number }
  | { type: 'blocked'; fighter: FighterId; target: FighterId; damage: number }
  | { type: 'guard-break'; fighter: FighterId }
  | { type: 'dodged'; fighter: FighterId; target: FighterId }
  | { type: 'whiff'; fighter: FighterId; kind: AttackKind }
  | { type: 'knockdown'; fighter: FighterId }
  | { type: 'count'; count: number }
  | { type: 'rise'; fighter: FighterId; count: number }
  | { type: 'fight-end'; result: FightResult };
export interface FighterCommand {
  forward?: number;
  lateral?: number;
  attack?: AttackKind;
  zone?: HitZone;
  block?: boolean;
  dodge?: -1 | 1;
}
export interface GameRenderer {
  render(state: Readonly<FightState>, delta: number): void;
  resize?(width: number, height: number): void;
  dispose?(): void;
}
export interface AttackTuning {
  stamina: number;
  startup: number;
  active: number;
  recovery: number;
  range: number;
  damage: number;
  bodyDamage: number;
  staminaDamage: number;
}
