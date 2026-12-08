import type { AttackKind, AttackTuning, Difficulty } from './types';

export const GAME_CONFIG = {
  rounds: 3,
  roundSeconds: 90,
  breakSeconds: 12,
  fixedStep: 1 / 60,
  ring: { halfWidth: 5.2, halfDepth: 4.2, minimumDistance: 1.05 },
  fighter: {
    maxHealth: 100,
    maxStamina: 100,
    moveSpeed: 3.15,
    retreatSpeed: 2.65,
    staminaRegen: 15,
    // A guard is work: holding it costs stamina faster than it recovers, so a
    // held block drains out in roughly 25 seconds and is punishable.
    blockStaminaRegen: 2,
    blockHoldDrain: 6,
    blockStaminaDamageScale: 0.85,
    guardBreakStun: 0.4,
    // A gassed fighter has to drop his guard to get his wind back: a guard held
    // at zero stamina cannot recover, so the AI must not sit behind one.
    guardStaminaFloor: 12,
    bodyRecoveryPenalty: 0.035,
    dodgeCost: 13,
    dodgeDuration: 0.3,
    dodgeCooldown: 0.7,
    comboWindow: 1.15,
    counterMultiplier: 1.35,
    blockMultiplier: 0.22,
    knockdownHealth: 35,
    knockdownChance: 0.2,
    threeKnockdownTKO: true,
    /** A punch pressed while busy still fires if the fighter frees up within this window. */
    inputBufferSeconds: 0.6,
  },
  count: { interval: 0.82, firstCountDelay: 0.45, slowMoSeconds: 1.15, slowMoScale: 0.35 },
  impactFreezeSeconds: 0.045,
  attacks: {
    jab: { stamina: 7, startup: 0.09, active: 0.11, recovery: 0.2, range: 1.85, damage: 5.5, bodyDamage: 4, staminaDamage: 7 },
    cross: { stamina: 11, startup: 0.17, active: 0.1, recovery: 0.32, range: 1.95, damage: 9.5, bodyDamage: 7, staminaDamage: 11 },
    hook: { stamina: 15, startup: 0.25, active: 0.13, recovery: 0.42, range: 1.65, damage: 13, bodyDamage: 10, staminaDamage: 15 },
  } satisfies Record<AttackKind, AttackTuning>,
  difficulties: {
    rookie: { label: 'Rookie', thinkInterval: 0.5, reaction: 0.42, aggression: 0.38, defense: 0.3, moveSpeed: 2.45, bodyChance: 0.18 },
    contender: { label: 'Contender', thinkInterval: 0.28, reaction: 0.23, aggression: 0.6, defense: 0.57, moveSpeed: 2.85, bodyChance: 0.3 },
    champion: { label: 'Champion', thinkInterval: 0.14, reaction: 0.11, aggression: 0.8, defense: 0.8, moveSpeed: 3.2, bodyChance: 0.4 },
  },
} as const;

export type GameConfig = typeof GAME_CONFIG;
export const DIFFICULTIES: Difficulty[] = ['rookie', 'contender', 'champion'];
