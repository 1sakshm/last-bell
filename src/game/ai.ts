import { GAME_CONFIG } from './config';
import { clamp, distance, SeededRandom } from './math';
import type { AIProfile } from './roster';
import type { AttackKind, AttackState, FighterCommand, FighterState, HitZone } from './types';

interface PlannedPunch { kind: AttackKind; zone: HitZone; power?: boolean }

export interface AIContext {
  training: boolean;
  /** In training, the coach only throws when a defensive drill is active. */
  trainingAttacks: boolean;
}

/**
 * Opponent brain. It only reads public fighter state and returns the same
 * command shape the player sends, so it can never cheat the simulation.
 */
export class OpponentAI {
  private thinkTimer = 0;
  private reactTimer = -1;
  private guardTimer = 0;
  private guardDelay = -1;
  private seenAttack: AttackState | null = null;
  private combo: PlannedPunch[] = [];
  private forward = 0;
  private lateral = 1;
  private strafeTimer = 0;
  private history: Record<AttackKind, number> = { jab: 0, cross: 0, hook: 0, uppercut: 0 };
  private historyTotal = 0;
  private punishArmed = true;
  private trainingTimer = 1.2;

  constructor(private profile: AIProfile, private readonly random: SeededRandom) {}

  reset(profile: AIProfile = this.profile): void {
    this.profile = profile;
    this.thinkTimer = 0.4;
    this.reactTimer = -1;
    this.guardTimer = 0;
    this.guardDelay = -1;
    this.seenAttack = null;
    this.combo = [];
    this.forward = 0;
    this.lateral = this.random.next() < 0.5 ? -1 : 1;
    this.strafeTimer = 0;
    this.punishArmed = true;
    this.trainingTimer = 1.2;
  }

  /** Forget in-flight plans (after a knockdown or round break) but keep what it learned. */
  interrupt(): void {
    this.combo = [];
    this.guardTimer = 0;
    this.guardDelay = -1;
    this.reactTimer = -1;
    this.seenAttack = null;
    this.thinkTimer = 0.35;
  }

  update(dt: number, me: FighterState, foe: FighterState, context: AIContext): FighterCommand {
    if (context.training) return this.spar(dt, me, foe, context);
    const p = this.profile;
    const rnd = () => this.random.next();
    const dist = distance(me.position, foe.position);
    this.thinkTimer -= dt;
    this.guardTimer = Math.max(0, this.guardTimer - dt);
    this.strafeTimer -= dt;
    let attack: PlannedPunch | undefined;
    let dodge: -1 | 1 | undefined;

    // 1. Read the incoming punch.
    if (foe.attack && foe.attack !== this.seenAttack) {
      this.seenAttack = foe.attack;
      this.reactTimer = p.reaction * (0.8 + rnd() * 0.45) * (me.rockedRemaining > 0 ? 1.5 : 1);
      this.history[foe.attack.kind] += 1;
      this.historyTotal += 1;
    }
    if (!foe.attack) this.seenAttack = null;
    if (this.reactTimer >= 0) {
      this.reactTimer -= dt;
      if (this.reactTimer < 0 && foe.attack && this.isThreat(foe.attack, dist)) {
        this.reactTimer = -2;
        this.defend(me, foe.attack, dist);
        if (this.pendingDodge !== 0) { dodge = this.pendingDodge; this.pendingDodge = 0; }
      }
    }
    if (this.guardDelay >= 0) {
      this.guardDelay -= dt;
      if (this.guardDelay < 0) this.guardTimer = 0.32;
    }

    // 2. Punish whiffs, parries and openings immediately.
    const foeRecovering = foe.attack && !foe.attack.connected && foe.attack.elapsed > foe.attack.startup + foe.attack.active;
    const foeOpen = foeRecovering || foe.stunRemaining > 0.15 || me.counterWindow > 0;
    if (!foeOpen) this.punishArmed = true;
    if (foeOpen && this.punishArmed && dist < 2.0 && !me.attack && me.stunRemaining <= 0) {
      this.punishArmed = false;
      if (rnd() < p.punish || me.counterWindow > 0) {
        const kind: AttackKind = dist < 1.4 && rnd() < 0.5 ? 'uppercut' : dist < 1.65 && rnd() < 0.55 ? 'hook' : 'cross';
        attack = { kind, zone: rnd() < p.bodyRate * 0.6 ? 'body' : 'head' };
        this.combo = rnd() < p.comboRate ? [this.followUp(kind)] : [];
        this.guardTimer = 0;
      }
    }

    // 3. Continue a combination once the previous punch is recovering.
    if (!attack && this.combo.length > 0 && me.attack) {
      const a = me.attack;
      if (a.elapsed > a.startup + a.active + a.recovery * 0.35) attack = this.combo.shift();
    }
    if (!attack && this.combo.length > 0 && !me.attack && me.stunRemaining <= 0) attack = this.combo.shift();
    if (me.stunRemaining > 0.05) this.combo = [];

    // 4. Tactical decision.
    if (!attack && this.thinkTimer <= 0 && !me.attack && me.stunRemaining <= 0) {
      this.thinkTimer = p.think * (0.7 + rnd() * 0.6);
      const tired = me.stamina < 24;
      const hurt = me.rockedRemaining > 0 || me.health < 25;
      const foeHurt = foe.rockedRemaining > 0 || foe.stamina < 25;
      const range = p.range;
      if (tired || (hurt && rnd() < 0.55)) {
        this.forward = -1;
        this.guardTimer = Math.max(this.guardTimer, 0.5 + rnd() * 0.4);
        if (this.strafeTimer <= 0) { this.lateral = rnd() < 0.5 ? -1 : 1; this.strafeTimer = 1; }
      } else if (dist > range + 0.35) {
        this.forward = 1;
        if (dist < 2.3 && rnd() < p.aggression * 0.55) attack = { kind: 'jab', zone: 'head' };
      } else {
        this.forward = dist < range - 0.35 ? -0.7 : rnd() < 0.25 ? (rnd() < 0.5 ? 0.5 : -0.5) : 0;
        const aggression = p.aggression * (foeHurt ? 1.45 : 1) * (foe.blocking ? 0.8 : 1);
        if (me.momentum >= 100 && dist < 1.75 && (foeHurt || rnd() < 0.3)) {
          attack = { kind: rnd() < 0.5 ? 'hook' : 'uppercut', zone: 'head', power: true };
        } else if (rnd() < aggression) {
          attack = this.openingPunch(dist, foe);
          this.combo = this.buildCombo(attack.kind);
        } else if (rnd() < p.defense * 0.35) {
          this.guardTimer = 0.45 + rnd() * 0.4;
        }
      }
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 0.8 + rnd() * 1.6;
        this.lateral = rnd() < 0.15 ? 0 : rnd() < 0.5 ? -1 : 1;
        // Prefer circling away from the ropes.
        const edge = GAME_CONFIG.ring.halfWidth - 1.1;
        if (Math.abs(me.position.x) > edge || Math.abs(me.position.z) > edge) this.lateral = this.lateral === 0 ? 1 : this.lateral;
      }
    }

    const block = (this.guardTimer > 0 && !attack && !me.attack) || false;
    return {
      forward: this.forward,
      lateral: this.lateral * (block ? 0.4 : 0.7),
      block,
      attack: attack?.kind,
      zone: attack?.zone,
      power: attack?.power,
      dodge,
    };
  }

  private pendingDodge: -1 | 1 | 0 = 0;

  private isThreat(attack: AttackState, dist: number): boolean {
    const range = GAME_CONFIG.attacks[attack.kind].range;
    return dist < range + 0.45 && attack.elapsed < attack.startup + attack.active;
  }

  private defend(me: FighterState, attack: AttackState, _dist: number): void {
    const p = this.profile;
    const rnd = () => this.random.next();
    let chance = p.defense;
    if (p.adapts && this.historyTotal > 6) chance += (this.history[attack.kind] / this.historyTotal) * 0.3;
    if (me.rockedRemaining > 0) chance *= 0.6;
    if (attack.power) chance *= 1.1;
    if (rnd() >= clamp(chance, 0, 0.95)) return;
    const timeToImpact = Math.max(0, attack.startup - attack.elapsed);
    const canSlip = me.stamina >= GAME_CONFIG.fighter.dodgeCost && me.dodgeCooldown <= 0;
    // Smart fighters don't slip into hooks.
    const slipChance = attack.kind === 'hook' && p.adapts ? p.slipRate * 0.25 : p.slipRate;
    if (canSlip && rnd() < slipChance) {
      this.pendingDodge = rnd() < 0.5 ? -1 : 1;
      return;
    }
    // Elite defenders time the guard to parry.
    if (p.punish > 0.7 && !attack.power && rnd() < p.defense * 0.45 && timeToImpact > 0.06) {
      this.guardDelay = timeToImpact - 0.05;
      return;
    }
    this.guardTimer = Math.max(this.guardTimer, timeToImpact + attack.active + 0.18);
  }

  private openingPunch(dist: number, foe: FighterState): PlannedPunch {
    const p = this.profile;
    const weights = { ...p.punches };
    if (dist > 1.7) { weights.hook *= 0.2; weights.uppercut = 0; }
    else if (dist > 1.45) weights.uppercut *= 0.2;
    // Uppercuts split a high guard; good fighters notice.
    if (foe.blocking) weights.uppercut *= 2.2;
    const total = weights.jab + weights.cross + weights.hook + weights.uppercut;
    let pick = this.random.next() * total;
    let kind: AttackKind = 'jab';
    for (const key of ['jab', 'cross', 'hook', 'uppercut'] as const) {
      pick -= weights[key];
      if (pick <= 0) { kind = key; break; }
    }
    const zone: HitZone = kind !== 'uppercut' && this.random.next() < p.bodyRate ? 'body' : 'head';
    return { kind, zone };
  }

  private followUp(previous: AttackKind): PlannedPunch {
    const rnd = this.random.next();
    const kind: AttackKind = previous === 'jab' ? (rnd < 0.6 ? 'cross' : 'jab')
      : previous === 'cross' ? (rnd < 0.65 ? 'hook' : 'jab')
        : previous === 'hook' ? (rnd < 0.5 ? 'uppercut' : 'cross')
          : (rnd < 0.5 ? 'hook' : 'cross');
    const zone: HitZone = kind !== 'uppercut' && this.random.next() < this.profile.bodyRate ? 'body' : 'head';
    return { kind, zone };
  }

  private buildCombo(first: AttackKind): PlannedPunch[] {
    const combo: PlannedPunch[] = [];
    let previous = first;
    while (combo.length < 3 && this.random.next() < this.profile.comboRate * (combo.length === 0 ? 1 : 0.7)) {
      const next = this.followUp(previous);
      combo.push(next);
      previous = next.kind;
    }
    return combo;
  }

  /** Coach Mo: walks to mid range and throws slow, readable shots only when drilling defense. */
  private spar(dt: number, me: FighterState, foe: FighterState, context: AIContext): FighterCommand {
    const dist = distance(me.position, foe.position);
    const forward = dist > 2.1 ? 0.6 : dist < 1.35 ? -0.5 : 0;
    let attack: AttackKind | undefined;
    if (context.trainingAttacks) {
      this.trainingTimer -= dt;
      if (this.trainingTimer <= 0 && !me.attack && me.stunRemaining <= 0 && dist < 2.2) {
        this.trainingTimer = 1.5 + this.random.next() * 0.8;
        attack = this.random.next() < 0.6 ? 'jab' : 'cross';
      }
    } else {
      this.trainingTimer = 1.2;
    }
    return { forward: attack ? 0 : forward, lateral: 0, attack, zone: 'head' };
  }
}
