export type FighterId = 'player' | 'opponent';
export type AttackKind = 'jab' | 'cross' | 'hook' | 'uppercut';
export type HitZone = 'head' | 'body';
export type Phase = 'ready' | 'intro' | 'round' | 'break' | 'knockdown' | 'over';
export type FinishReason = 'KO' | 'TKO' | 'decision' | 'draw';
export type GameMode = 'career' | 'quick' | 'training';
export type OpponentId = 'sparring' | 'kid' | 'brick' | 'viper' | 'tank' | 'ghost' | 'king';

export interface Vec2 { x: number; z: number }

export interface AttackState {
  kind: AttackKind;
  zone: HitZone;
  elapsed: number;
  connected: boolean;
  staminaScale: number;
  /** Momentum-powered Haymaker: slower, heavier, guard-breaking. */
  power: boolean;
  /** True when the target's guard was already up as this punch started: no parry. */
  guardedAtLaunch: boolean;
  startup: number;
  active: number;
  recovery: number;
}

export interface RoundStats {
  thrown: number;
  landed: number;
  blocked: number;
  counters: number;
  powerLanded: number;
  damage: number;
  knockdowns: number;
  parries: number;
  slips: number;
}

export interface FighterState {
  id: FighterId;
  name: string;
  position: Vec2;
  facing: number;
  health: number;
  /** Portion of lost health that slowly returns if the fighter avoids punishment. */
  recoverable: number;
  stamina: number;
  /** 0–100. Full meter unlocks a Haymaker. */
  momentum: number;
  headDamage: number;
  bodyDamage: number;
  attack: AttackState | null;
  bufferedAttack: { kind: AttackKind; zone: HitZone; power: boolean; ttl: number } | null;
  blocking: boolean;
  /** Seconds the guard has been held; a fresh guard at impact is a parry. */
  blockHeld: number;
  /**
   * How much of the recent past the guard has been up with nothing incoming: grows
   * while parked, drains guardLoadDecay per second once the guard has been down for
   * guardDropGrace. A one-frame blink can neither avoid the build-up nor wipe it, so
   * a tapped guard keeps leaking like a parked one instead of dodging the penalty.
   */
  guardLoad: number;
  /** Seconds the guard has been down in one stretch, for the leak's drop grace. */
  guardDownFor: number;
  dodgeRemaining: number;
  dodgeElapsed: number;
  dodgeCooldown: number;
  dodgeDirection: number;
  stunRemaining: number;
  /** Heavily hurt: slower, weaker guard. */
  rockedRemaining: number;
  recentDamage: number;
  sinceHit: number;
  /** Window after a perfect slip or parry where any landed punch counts as a counter. */
  counterWindow: number;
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
  round: number;
  time: number;
}

export interface RoundCard {
  player: number;
  opponent: number;
  playerStats: RoundStats;
  opponentStats: RoundStats;
}

export interface TrainingDrill {
  id: string;
  title: string;
  hint: string;
  target: number;
  progress: number;
}

export interface FightState {
  phase: Phase;
  paused: boolean;
  mode: GameMode;
  opponentId: OpponentId;
  round: number;
  totalRounds: number;
  roundSeconds: number;
  timeRemaining: number;
  breakRemaining: number;
  introRemaining: number;
  count: number;
  knockedDown: FighterId | null;
  /** Player's get-up progress during a knockdown, 0–1 (only when the player is down). */
  getUp: number;
  canRise: boolean;
  player: FighterState;
  opponent: FighterState;
  scorecards: RoundCard[];
  result: FightResult | null;
  message: string;
  drills: TrainingDrill[];
  drillIndex: number;
  trainingComplete: boolean;
  elapsed: number;
  /** Simulation speed (slow motion during knockdowns), for presentation. */
  timeScale: number;
}

export type GameEvent =
  | { type: 'intro'; round: number }
  | { type: 'bell'; round: number }
  | { type: 'round-end'; round: number; card: RoundCard }
  | { type: 'punch'; fighter: FighterId; kind: AttackKind; zone: HitZone; power: boolean }
  | { type: 'hit'; fighter: FighterId; target: FighterId; kind: AttackKind; zone: HitZone; damage: number; counter: boolean; combo: number; power: boolean }
  | { type: 'blocked'; fighter: FighterId; target: FighterId; damage: number; kind: AttackKind; guardBreak: boolean }
  | { type: 'parry'; fighter: FighterId; target: FighterId }
  | { type: 'dodged'; fighter: FighterId; target: FighterId; perfect: boolean }
  | { type: 'whiff'; fighter: FighterId; kind: AttackKind }
  | { type: 'rocked'; fighter: FighterId }
  | { type: 'momentum-ready'; fighter: FighterId }
  | { type: 'knockdown'; fighter: FighterId; final: boolean }
  | { type: 'count'; count: number }
  | { type: 'rise'; fighter: FighterId; count: number }
  | { type: 'drill-complete'; index: number; title: string }
  | { type: 'training-complete' }
  | { type: 'fight-end'; result: FightResult };

export interface FighterCommand {
  forward?: number;
  lateral?: number;
  attack?: AttackKind;
  zone?: HitZone;
  power?: boolean;
  block?: boolean;
  dodge?: -1 | 1;
  /** Mash input used to rise from a knockdown. */
  mash?: boolean;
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
  stun: number;
  /** Fraction of damage that still gets through a regular guard. */
  chip: number;
  momentum: number;
}

export interface FightOptions {
  mode: GameMode;
  opponent: OpponentId;
  rounds?: number;
  roundSeconds?: number;
}
