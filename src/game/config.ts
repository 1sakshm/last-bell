import type { AttackKind, AttackTuning } from './types';

export const GAME_CONFIG = {
  rounds: 3,
  roundSeconds: 90,
  breakSeconds: 14,
  introSeconds: 2.6,
  fixedStep: 1 / 60,
  ring: { halfWidth: 4.6, halfDepth: 4.6, minimumDistance: 1.05, edgeMargin: 0.55 },
  fighter: {
    maxHealth: 100,
    maxStamina: 100,
    moveSpeed: 3.2,
    retreatSpeed: 2.7,
    staminaRegen: 16,
    blockStaminaRegen: 7,
    dodgeCost: 12,
    dodgeDuration: 0.32,
    perfectDodgeWindow: 0.16,
    dodgeCooldown: 0.55,
    comboWindow: 1.1,
    counterMultiplier: 1.4,
    parryWindow: 0.15,
    // A guard that is held up (rather than raised into a punch) leaks damage:
    // parkedGuardSeconds to reach full leak, parkedGuardChipScale the extra share.
    parkedGuardSeconds: 1.2,
    parkedGuardChipScale: 3.5,
    // The leak follows guardLoad - how much of the recent past the guard has been up -
    // rather than the current streak, so blinking the guard off for a single frame
    // cannot wipe it. Drains this much per second while the guard is down: too slow
    // for a blink to matter, fast enough to clear a guard only raised into punches.
    guardLoadDecay: 2.5,
    // The leak only starts draining once the guard has been down this long, so
    // blinking it off for a frame does not recover it the way a real pause does.
    guardDropGrace: 0.25,
    parryStun: 0.55,
    counterWindow: 0.75,
    recoverableShare: 0.45,
    recoverDelay: 2.6,
    recoverRate: 2.2,
    breakRecovery: 0.55,
    rockedThreshold: 12,
    rockedSeconds: 1.7,
    knockdownHealth: 26,
    knockdownChance: 0.1,
    bufferSeconds: 0.28,
    powerMultiplier: 2.4,
    powerStartup: 0.12,
    threeKnockdownTKO: true,
  },
  count: { interval: 0.85, firstCountDelay: 0.9, slowMoSeconds: 1.25, slowMoScale: 0.3 },
  getUp: { decay: 0.24, basePush: 0.1 },
  impactFreezeSeconds: 0.05,
  attacks: {
    jab: { stamina: 6, startup: 0.08, active: 0.1, recovery: 0.18, range: 1.9, damage: 2.56, bodyDamage: 1.84, staminaDamage: 6, stun: 0.1, chip: 0.15, momentum: 5 },
    cross: { stamina: 10, startup: 0.16, active: 0.1, recovery: 0.3, range: 2.0, damage: 4.64, bodyDamage: 3.36, staminaDamage: 10, stun: 0.16, chip: 0.2, momentum: 8 },
    hook: { stamina: 14, startup: 0.23, active: 0.12, recovery: 0.4, range: 1.65, damage: 6.24, bodyDamage: 4.64, staminaDamage: 14, stun: 0.24, chip: 0.24, momentum: 11 },
    uppercut: { stamina: 15, startup: 0.22, active: 0.11, recovery: 0.44, range: 1.4, damage: 6.88, bodyDamage: 4.8, staminaDamage: 13, stun: 0.3, chip: 0.45, momentum: 12 },
  } satisfies Record<AttackKind, AttackTuning>,
} as const;

export type GameConfig = typeof GAME_CONFIG;
export const ATTACK_KINDS: AttackKind[] = ['jab', 'cross', 'hook', 'uppercut'];
