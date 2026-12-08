import { OpponentAI } from './ai';
import { GAME_CONFIG, type GameConfig } from './config';
import { clamp, distance, other, SeededRandom } from './math';
import { getOpponent, TRAINING_DRILLS, type OpponentProfile } from './roster';
import type {
  AttackKind, FightOptions, FightResult, FightState, FighterCommand, FighterId,
  FighterState, GameEvent, GameRenderer, HitZone, RoundCard, RoundStats,
} from './types';

export const emptyStats = (): RoundStats => ({
  thrown: 0, landed: 0, blocked: 0, counters: 0, powerLanded: 0, damage: 0, knockdowns: 0, parries: 0, slips: 0,
});

const START_Z = 2.2;
const CORNERS: Record<FighterId, { x: number; z: number }> = {
  player: { x: 3.55, z: 3.55 },
  opponent: { x: -3.55, z: -3.55 },
};

export class FightGame {
  state: FightState;
  profile: OpponentProfile;
  private renderer?: GameRenderer;
  private readonly random: SeededRandom;
  private readonly ai: OpponentAI;
  private events: GameEvent[] = [];
  private accumulator = 0;
  private impactFreeze = 0;
  private slowMoRemaining = 0;
  private countElapsed = 0;
  private riseAt = 10;
  private playerCommand: FighterCommand = {};

  constructor(renderer?: GameRenderer, private readonly config: GameConfig = GAME_CONFIG, seed?: number) {
    this.renderer = renderer;
    this.random = new SeededRandom(seed);
    this.profile = getOpponent('kid');
    this.ai = new OpponentAI(this.profile.ai, this.random);
    this.state = this.createState({ mode: 'quick', opponent: 'kid' });
  }

  private createState(options: FightOptions): FightState {
    const profile = getOpponent(options.opponent);
    const training = options.mode === 'training';
    return {
      phase: 'ready', paused: false, mode: options.mode, opponentId: profile.id,
      round: 0,
      totalRounds: training ? 1 : options.rounds ?? profile.rounds ?? this.config.rounds,
      roundSeconds: training ? 0 : options.roundSeconds ?? this.config.roundSeconds,
      timeRemaining: training ? 0 : options.roundSeconds ?? this.config.roundSeconds,
      breakRemaining: 0, introRemaining: 0, count: 0, knockedDown: null, getUp: 0, canRise: false,
      player: this.createFighter('player', 'YOU'),
      opponent: this.createFighter('opponent', profile.nickname.toUpperCase()),
      scorecards: [], result: null, message: '',
      drills: training ? TRAINING_DRILLS.map((drill) => ({ ...drill, progress: 0 })) : [],
      drillIndex: 0, trainingComplete: false, elapsed: 0, timeScale: 1,
    };
  }

  private createFighter(id: FighterId, name: string): FighterState {
    return {
      id, name, position: { x: 0, z: id === 'player' ? START_Z : -START_Z }, facing: id === 'player' ? Math.PI : 0,
      health: this.config.fighter.maxHealth, recoverable: 0, stamina: this.config.fighter.maxStamina, momentum: 0,
      headDamage: 0, bodyDamage: 0, attack: null, bufferedAttack: null, blocking: false, blockHeld: 0, guardLoad: 0, guardDownFor: 0,
      dodgeRemaining: 0, dodgeElapsed: 0, dodgeCooldown: 0, dodgeDirection: 0, stunRemaining: 0,
      rockedRemaining: 0, recentDamage: 0, sinceHit: 10, counterWindow: 0,
      combo: 0, comboTimer: 0, knockdowns: 0, score: 0,
      roundStats: emptyStats(), totalStats: emptyStats(),
    };
  }

  attachRenderer(renderer: GameRenderer): void { this.renderer = renderer; }

  start(options: FightOptions): void {
    this.profile = getOpponent(options.opponent);
    this.state = this.createState(options);
    this.ai.reset(this.profile.ai);
    this.events = [];
    this.accumulator = 0;
    this.impactFreeze = 0;
    this.slowMoRemaining = 0;
    this.playerCommand = {};
    this.startIntro(1);
  }

  rematch(): void {
    this.start({ mode: this.state.mode, opponent: this.state.opponentId, rounds: this.state.totalRounds, roundSeconds: this.state.roundSeconds || undefined });
  }

  /** Return to the title screen with an idle ring. */
  quit(): void {
    this.state = this.createState({ mode: 'quick', opponent: this.state.opponentId });
    this.events = [];
  }

  commandPlayer(command: FighterCommand): void {
    // One-shot inputs survive until the next fixed step consumes them.
    this.playerCommand = {
      ...command,
      attack: command.attack ?? this.playerCommand.attack,
      zone: command.attack ? command.zone : this.playerCommand.zone ?? command.zone,
      power: command.attack ? command.power : this.playerCommand.power ?? command.power,
      dodge: command.dodge ?? this.playerCommand.dodge,
      mash: Boolean(command.mash || this.playerCommand.mash),
    };
  }

  togglePause(force?: boolean): void {
    if (this.state.phase !== 'ready' && this.state.phase !== 'over') this.state.paused = force ?? !this.state.paused;
  }

  skipBreak(): void {
    if (this.state.phase === 'break' && !this.state.paused) this.state.breakRemaining = Math.min(this.state.breakRemaining, 0.6);
  }

  drainEvents(): GameEvent[] { return this.events.splice(0); }

  update(delta: number): void {
    const rawDelta = clamp(Number.isFinite(delta) ? delta : 0, 0, 0.1);
    this.renderer?.render(this.state, rawDelta);
    if (this.state.paused || this.state.phase === 'ready' || this.state.phase === 'over') return;
    if (this.impactFreeze > 0) {
      this.impactFreeze -= rawDelta;
      this.state.timeScale = 0.05;
      return;
    }
    const slowScale = this.slowMoRemaining > 0 ? this.config.count.slowMoScale : 1;
    this.state.timeScale = slowScale;
    this.slowMoRemaining = Math.max(0, this.slowMoRemaining - rawDelta);
    this.accumulator = Math.min(0.25, this.accumulator + rawDelta * slowScale);
    while (this.accumulator >= this.config.fixedStep) {
      this.accumulator -= this.config.fixedStep;
      this.step(this.config.fixedStep);
      if (this.state.result) break;
    }
  }

  private emit(event: GameEvent): void {
    this.events.push(event);
    if (this.state.mode === 'training') this.trackDrill(event);
  }

  private step(dt: number): void {
    this.state.elapsed += dt;
    switch (this.state.phase) {
      case 'intro':
        this.state.introRemaining -= dt;
        this.idleFighter(this.state.player, dt);
        this.idleFighter(this.state.opponent, dt);
        if (this.state.introRemaining <= 0) this.startRound();
        break;
      case 'break':
        this.state.breakRemaining -= dt;
        this.walkToCorner(this.state.player, dt);
        this.walkToCorner(this.state.opponent, dt);
        if (this.state.breakRemaining <= 0) this.startIntro(this.state.round + 1);
        break;
      case 'knockdown':
        this.stepCount(dt);
        break;
      case 'round':
        this.stepRound(dt);
        break;
      default:
        break;
    }
    if (this.state.phase !== 'round') {
      // Punches pressed while the action is stopped never fire late.
      this.playerCommand = { forward: this.playerCommand.forward, lateral: this.playerCommand.lateral, block: this.playerCommand.block };
      this.state.player.bufferedAttack = null;
    }
  }

  private startIntro(round: number): void {
    const s = this.state;
    s.round = round;
    s.phase = 'intro';
    s.introRemaining = s.mode === 'training' ? 1.6 : round === 1 ? 4.4 : 2.4;
    s.timeRemaining = s.roundSeconds;
    s.count = 0;
    s.knockedDown = null;
    s.message = s.mode === 'training' ? 'Training camp' : round === s.totalRounds && round > 1 ? 'Final round' : `Round ${round}`;
    for (const fighter of [s.player, s.opponent]) {
      fighter.position = { x: 0, z: fighter.id === 'player' ? START_Z : -START_Z };
      fighter.facing = fighter.id === 'player' ? Math.PI : 0;
      fighter.stamina = this.config.fighter.maxStamina;
      this.resetAction(fighter);
      fighter.rockedRemaining = 0;
      fighter.recentDamage = 0;
      fighter.combo = 0;
      fighter.roundStats = emptyStats();
    }
    this.ai.interrupt();
    this.emit({ type: 'intro', round });
  }

  private startRound(): void {
    this.state.phase = 'round';
    this.state.message = this.state.mode === 'training' ? this.state.drills[0]?.hint ?? '' : 'Fight!';
    if (this.state.mode === 'training') this.prepareDrill();
    this.emit({ type: 'bell', round: this.state.round });
  }

  private resetAction(fighter: FighterState): void {
    fighter.attack = null;
    fighter.bufferedAttack = null;
    fighter.blocking = false;
    fighter.blockHeld = 0;
    fighter.guardLoad = 0;
    fighter.guardDownFor = 0;
    fighter.dodgeRemaining = 0;
    fighter.stunRemaining = 0;
    fighter.counterWindow = 0;
  }

  private idleFighter(fighter: FighterState, dt: number): void {
    this.resetAction(fighter);
    this.face(fighter, this.state[other(fighter.id)]);
    fighter.comboTimer = Math.max(0, fighter.comboTimer - dt);
  }

  private walkToCorner(fighter: FighterState, dt: number): void {
    this.resetAction(fighter);
    const corner = CORNERS[fighter.id];
    const dx = corner.x - fighter.position.x;
    const dz = corner.z - fighter.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const step = Math.min(dist, 1.9 * dt);
      fighter.position.x += (dx / dist) * step;
      fighter.position.z += (dz / dist) * step;
      fighter.facing = Math.atan2(dx, dz);
    } else {
      fighter.facing = Math.atan2(-corner.x, -corner.z);
    }
    this.regenerate(fighter, dt, 3);
  }

  private stepRound(dt: number): void {
    const { player, opponent } = this.state;
    const training = this.state.mode === 'training';
    this.updateCommon(player, dt);
    this.updateCommon(opponent, dt);
    const drill = training ? this.state.drills[this.state.drillIndex]?.id : undefined;
    const aiCommand = this.ai.update(dt, opponent, player, {
      training,
      trainingAttacks: training && ['block', 'slip', 'parry', 'counter'].includes(drill ?? ''),
    });
    this.applyCommand(player, this.playerCommand, dt);
    this.applyCommand(opponent, aiCommand, dt);
    this.moveFighter(player, opponent, this.playerCommand, dt);
    this.moveFighter(opponent, player, aiCommand, dt);
    this.separateFighters();
    this.advanceAttack(player, opponent, dt);
    if (this.state.phase === 'round') this.advanceAttack(opponent, player, dt);
    this.playerCommand = { forward: this.playerCommand.forward, lateral: this.playerCommand.lateral, block: this.playerCommand.block };
    if (this.state.phase !== 'round') return;
    if (training) {
      for (const fighter of [player, opponent]) {
        if (fighter.health < 45) fighter.health = Math.min(100, fighter.health + 30 * dt);
      }
      if (drill === 'move' && distance(player.position, opponent.position) < 2.0) this.progressDrill('move');
      if (drill === 'haymaker' && player.momentum < 100 && !player.attack) player.momentum = 100;
      return;
    }
    this.state.timeRemaining = Math.max(0, this.state.timeRemaining - dt);
    if (this.state.timeRemaining <= 0) this.endRound();
  }

  private updateCommon(fighter: FighterState, dt: number): void {
    const f = this.config.fighter;
    fighter.dodgeRemaining = Math.max(0, fighter.dodgeRemaining - dt);
    if (fighter.dodgeRemaining > 0) fighter.dodgeElapsed += dt;
    fighter.dodgeCooldown = Math.max(0, fighter.dodgeCooldown - dt);
    fighter.stunRemaining = Math.max(0, fighter.stunRemaining - dt);
    fighter.rockedRemaining = Math.max(0, fighter.rockedRemaining - dt);
    fighter.counterWindow = Math.max(0, fighter.counterWindow - dt);
    fighter.comboTimer = Math.max(0, fighter.comboTimer - dt);
    fighter.recentDamage = Math.max(0, fighter.recentDamage - dt * 9);
    fighter.sinceHit += dt;
    if (fighter.blocking) {
      fighter.blockHeld += dt;
      fighter.guardDownFor = 0;
      // Guarding with nothing coming at you is parking, and parking leaks.
      if (!this.state[other(fighter.id)].attack) fighter.guardLoad += dt;
    } else {
      // The leak only recovers after a real pause with the guard down, so blinking
      // it off for a frame cannot wipe it the way the blockHeld streak resets.
      fighter.guardDownFor += dt;
      if (fighter.guardDownFor >= f.guardDropGrace) {
        fighter.guardLoad = Math.max(0, fighter.guardLoad - dt * f.guardLoadDecay);
      }
    }
    if (fighter.comboTimer <= 0) fighter.combo = 0;
    // A queued punch waits while the fighter is busy, then expires shortly after.
    if (fighter.bufferedAttack && !fighter.attack && fighter.stunRemaining <= 0 && fighter.dodgeRemaining <= 0) {
      fighter.bufferedAttack.ttl -= dt;
      if (fighter.bufferedAttack.ttl <= 0) fighter.bufferedAttack = null;
    }
    // Recoverable damage returns slowly when you stay out of trouble.
    if (fighter.sinceHit > f.recoverDelay && fighter.recoverable > 0) {
      const heal = Math.min(fighter.recoverable, f.recoverRate * dt);
      fighter.recoverable -= heal;
      fighter.health = Math.min(f.maxHealth, fighter.health + heal);
    }
    this.regenerate(fighter, dt);
  }

  private regenerate(fighter: FighterState, dt: number, multiplier = 1): void {
    if (fighter.attack || fighter.dodgeRemaining > 0) return;
    const f = this.config.fighter;
    const base = fighter.blocking ? f.blockStaminaRegen : f.staminaRegen;
    const bodyPenalty = clamp(1 - fighter.bodyDamage / 160, 0.45, 1);
    const engine = fighter.id === 'opponent' ? this.profile.ai.engine : 1;
    const rocked = fighter.rockedRemaining > 0 ? 0.5 : 1;
    fighter.stamina = clamp(fighter.stamina + base * bodyPenalty * engine * rocked * multiplier * dt, 0, f.maxStamina);
  }

  private applyCommand(fighter: FighterState, command: FighterCommand, _dt: number): void {
    const f = this.config.fighter;
    const busy = fighter.stunRemaining > 0 || fighter.attack !== null || fighter.dodgeRemaining > 0;
    if (command.attack && busy) {
      fighter.bufferedAttack = { kind: command.attack, zone: command.zone ?? 'head', power: Boolean(command.power), ttl: f.bufferSeconds };
    }
    if (busy) {
      if (fighter.attack || fighter.stunRemaining > 0) { fighter.blocking = false; fighter.blockHeld = 0; }
      return;
    }
    if (command.dodge !== undefined && fighter.dodgeCooldown <= 0 && fighter.stamina >= f.dodgeCost) {
      fighter.dodgeRemaining = f.dodgeDuration;
      fighter.dodgeElapsed = 0;
      fighter.dodgeCooldown = f.dodgeDuration + f.dodgeCooldown;
      fighter.dodgeDirection = command.dodge;
      fighter.stamina -= f.dodgeCost;
      fighter.blocking = false;
      fighter.blockHeld = 0;
      fighter.bufferedAttack = null;
      return;
    }
    const requested = command.attack
      ? { kind: command.attack, zone: command.zone ?? 'head' as HitZone, power: Boolean(command.power) }
      : fighter.bufferedAttack;
    if (requested) {
      fighter.bufferedAttack = null;
      if (this.launchAttack(fighter, requested.kind, requested.zone, requested.power)) return;
    }
    const wantBlock = Boolean(command.block);
    if (wantBlock && !fighter.blocking) fighter.blockHeld = 0;
    fighter.blocking = wantBlock;
    if (!wantBlock) fighter.blockHeld = 0;
  }

  private launchAttack(fighter: FighterState, kind: AttackKind, zone: HitZone, requestedPower: boolean): boolean {
    const f = this.config.fighter;
    const tuning = this.config.attacks[kind];
    const power = requestedPower && fighter.momentum >= 100;
    if (requestedPower && !power) return false;
    if (!power && fighter.stamina < tuning.stamina * 0.4) return false;
    const staminaScale = power ? 1 : 0.5 + 0.5 * fighter.stamina / f.maxStamina;
    if (power) fighter.momentum = 0;
    else fighter.stamina = Math.max(0, fighter.stamina - tuning.stamina);
    let startup: number = tuning.startup;
    if (power) startup += f.powerStartup;
    if (fighter.id === 'opponent' && (kind === 'hook' || kind === 'uppercut' || power)) startup += this.profile.ai.telegraph;
    const finalZone: HitZone = kind === 'uppercut' ? 'head' : zone;
    const target = this.state[other(fighter.id)];
    fighter.attack = {
      kind, zone: finalZone, elapsed: 0, connected: false, staminaScale, power,
      guardedAtLaunch: target.blocking,
      startup, active: tuning.active + (power ? 0.04 : 0), recovery: tuning.recovery + (power ? 0.15 : 0),
    };
    fighter.blocking = false;
    fighter.blockHeld = 0;
    this.addStat(fighter, 'thrown', 1);
    this.emit({ type: 'punch', fighter: fighter.id, kind, zone: finalZone, power });
    return true;
  }

  private face(fighter: FighterState, target: FighterState): void {
    fighter.facing = Math.atan2(target.position.x - fighter.position.x, target.position.z - fighter.position.z);
  }

  private moveFighter(fighter: FighterState, target: FighterState, command: FighterCommand, dt: number): void {
    const dx = target.position.x - fighter.position.x;
    const dz = target.position.z - fighter.position.z;
    const magnitude = Math.hypot(dx, dz) || 1;
    const forwardX = dx / magnitude;
    const forwardZ = dz / magnitude;
    fighter.facing = Math.atan2(forwardX, forwardZ);
    if (fighter.stunRemaining > 0) return;
    let forward = clamp(command.forward ?? 0, -1, 1);
    let lateral = clamp(command.lateral ?? 0, -1, 1);
    const f = this.config.fighter;
    let speed: number = fighter.id === 'opponent' ? this.profile.ai.moveSpeed : forward < 0 ? f.retreatSpeed : f.moveSpeed;
    if (fighter.attack) speed *= fighter.attack.power ? 0.15 : 0.35;
    if (fighter.blocking) speed *= 0.55;
    if (fighter.rockedRemaining > 0) speed *= 0.62;
    if (fighter.stamina < 15) speed *= 0.8;
    if (fighter.dodgeRemaining > 0) {
      lateral = fighter.dodgeDirection;
      forward = -0.25;
      speed = 5.2;
    }
    let moveX = forwardX * forward + forwardZ * lateral;
    let moveZ = forwardZ * forward - forwardX * lateral;
    const moveLength = Math.hypot(moveX, moveZ);
    if (moveLength > 1) { moveX /= moveLength; moveZ /= moveLength; }
    const limit = this.config.ring.halfWidth - this.config.ring.edgeMargin;
    fighter.position.x = clamp(fighter.position.x + moveX * speed * dt, -limit, limit);
    fighter.position.z = clamp(fighter.position.z + moveZ * speed * dt, -limit, limit);
  }

  private separateFighters(): void {
    const a = this.state.player;
    const b = this.state.opponent;
    const dx = b.position.x - a.position.x;
    const dz = b.position.z - a.position.z;
    const dist = Math.hypot(dx, dz);
    const minimum = this.config.ring.minimumDistance;
    if (dist >= minimum) return;
    const nx = dist > 0.001 ? dx / dist : 0;
    const nz = dist > 0.001 ? dz / dist : -1;
    const push = (minimum - dist) / 2;
    const limit = this.config.ring.halfWidth - this.config.ring.edgeMargin;
    a.position.x = clamp(a.position.x - nx * push, -limit, limit); a.position.z = clamp(a.position.z - nz * push, -limit, limit);
    b.position.x = clamp(b.position.x + nx * push, -limit, limit); b.position.z = clamp(b.position.z + nz * push, -limit, limit);
  }

  private addStat(fighter: FighterState, key: keyof RoundStats, amount: number): void {
    fighter.roundStats[key] += amount;
    fighter.totalStats[key] += amount;
  }

  private advanceAttack(attacker: FighterState, target: FighterState, dt: number): void {
    const attack = attacker.attack;
    if (!attack) return;
    attack.elapsed += dt;
    if (!attack.connected && attack.elapsed >= attack.startup && attack.elapsed <= attack.startup + attack.active) {
      this.tryHit(attacker, target);
    }
    if (attacker.attack && attack.elapsed >= attack.startup + attack.active + attack.recovery) {
      if (!attack.connected) {
        attacker.combo = 0;
        // Missing costs more than landing.
        attacker.stamina = Math.max(0, attacker.stamina - (attack.kind === 'jab' ? 1 : 3));
        this.emit({ type: 'whiff', fighter: attacker.id, kind: attack.kind });
      }
      attacker.attack = null;
    }
  }

  private tryHit(attacker: FighterState, target: FighterState): void {
    const attack = attacker.attack;
    if (!attack || attack.connected) return;
    const tuning = this.config.attacks[attack.kind];
    if (distance(attacker.position, target.position) > tuning.range + (attack.power ? 0.15 : 0)) return;
    const f = this.config.fighter;
    attack.connected = true;

    // Slips. Hooks wrap around anything but a perfectly timed slip.
    if (target.dodgeRemaining > 0) {
      const perfect = target.dodgeElapsed <= f.perfectDodgeWindow + (attack.kind === 'jab' ? 0.04 : 0);
      if (perfect || attack.kind !== 'hook') {
        attacker.combo = 0;
        this.addStat(target, 'slips', 1);
        if (perfect) {
          target.counterWindow = f.counterWindow;
          this.gainMomentum(target, 9);
        }
        this.emit({ type: 'dodged', fighter: attacker.id, target: target.id, perfect });
        return;
      }
    }

    const guardUp = target.blocking && target.stunRemaining <= 0;
    // Parry: the guard must have been down when this punch started and up again
    // within parryWindow of the impact - raised into the punch, not sitting there -
    // and it must not be a guard that has been parked or flickered up at nothing.
    const answeredPunch = !attack.guardedAtLaunch && target.blockHeld <= f.parryWindow
      && target.guardLoad <= f.parryWindow;
    if (guardUp && answeredPunch && !attack.power) {
      attacker.attack = null;
      attacker.bufferedAttack = null;
      attacker.combo = 0;
      attacker.stunRemaining = f.parryStun;
      target.counterWindow = f.counterWindow;
      target.stamina = Math.min(f.maxStamina, target.stamina + 6);
      this.gainMomentum(target, 12);
      this.addStat(target, 'parries', 1);
      this.impactFreeze = this.config.impactFreezeSeconds * 0.8;
      this.emit({ type: 'parry', fighter: attacker.id, target: target.id });
      return;
    }

    const counter = (target.attack !== null && target.attack.elapsed < target.attack.startup + target.attack.active) || attacker.counterWindow > 0;
    attacker.counterWindow = 0;
    const powerMultiplier = attacker.id === 'opponent' ? this.profile.ai.power : 1;
    let damage = (attack.zone === 'head' ? tuning.damage : tuning.bodyDamage) * attack.staminaScale * powerMultiplier;
    if (counter) damage *= f.counterMultiplier;
    if (attack.power) damage *= f.powerMultiplier;
    if (target.rockedRemaining > 0) damage *= 1.12;

    if (guardUp) {
      const guardBreak = attack.power || (attack.kind === 'uppercut' && target.stamina < 30);
      // A guard parked up is a losing trade: the longer it has been up with nothing
      // coming, the more leaks through it. Raising the guard into an incoming punch
      // (or parrying it) is not penalised, so timing defence still beats leaning on it.
      const parked = clamp(target.guardLoad / f.parkedGuardSeconds, 0, 1);
      const chipBase = attack.power ? 0.6 : target.rockedRemaining > 0 ? tuning.chip * 1.8 : tuning.chip;
      const chip = chipBase * (1 + f.parkedGuardChipScale * parked);
      const blockedDamage = Math.min(target.health, damage * chip);
      target.health = Math.max(0, target.health - blockedDamage);
      target.recoverable = Math.min(f.maxHealth - target.health, target.recoverable + blockedDamage * 0.8);
      target.stamina = Math.max(0, target.stamina - tuning.staminaDamage * (attack.power ? 2.2 : 0.75));
      target.stunRemaining = Math.max(target.stunRemaining, guardBreak ? 0.45 : 0.05);
      if (guardBreak) { target.blocking = false; target.blockHeld = 0; }
      this.addStat(attacker, 'blocked', 1);
      this.addStat(attacker, 'damage', blockedDamage);
      this.gainMomentum(attacker, tuning.momentum * 0.25);
      this.impactFreeze = this.config.impactFreezeSeconds * 0.4;
      this.emit({ type: 'blocked', fighter: attacker.id, target: target.id, damage: blockedDamage, kind: attack.kind, guardBreak });
      if (target.health <= 0) this.beginKnockdown(target.id);
      return;
    }

    const actual = Math.min(target.health, damage);
    target.health = Math.max(0, target.health - damage);
    target.recoverable = Math.min(f.maxHealth - target.health, target.recoverable + actual * f.recoverableShare);
    if (attack.zone === 'head') target.headDamage += actual;
    else {
      target.bodyDamage += actual;
      target.stamina = Math.max(0, target.stamina - tuning.staminaDamage);
    }
    target.sinceHit = 0;
    target.recentDamage += actual;
    target.stunRemaining = Math.max(target.stunRemaining, tuning.stun * (attack.power ? 2 : 1) * (counter ? 1.3 : 1));
    target.attack = null;
    target.bufferedAttack = null;
    target.combo = 0;
    this.addStat(attacker, 'landed', 1);
    this.addStat(attacker, 'damage', actual);
    if (counter) this.addStat(attacker, 'counters', 1);
    if (attack.power) this.addStat(attacker, 'powerLanded', 1);
    attacker.combo = attacker.comboTimer > 0 ? attacker.combo + 1 : 1;
    attacker.comboTimer = f.comboWindow;
    this.gainMomentum(attacker, attack.power ? 0 : tuning.momentum * (counter ? 1.7 : 1) * (attacker.combo >= 3 ? 1.3 : 1));
    this.gainMomentum(target, 2);
    this.impactFreeze = this.config.impactFreezeSeconds * (attack.power ? 2.4 : counter ? 1.5 : 1);
    this.emit({ type: 'hit', fighter: attacker.id, target: target.id, kind: attack.kind, zone: attack.zone, damage: actual, counter, combo: attacker.combo, power: attack.power });

    if (target.recentDamage >= f.rockedThreshold && target.rockedRemaining <= 0 && target.health > 0) {
      target.rockedRemaining = f.rockedSeconds;
      target.recentDamage = 0;
      this.emit({ type: 'rocked', fighter: target.id });
    }
    if (this.state.mode === 'training') return;
    const chin = target.id === 'opponent' ? this.profile.ai.chin : 1;
    const heavy = actual >= 4.4 || attack.power;
    const chance = f.knockdownChance * (attack.power ? 2.6 : 1) * (counter ? 1.5 : 1) * (target.rockedRemaining > 0 ? 1.4 : 1) / chin;
    const knockdownBlow = target.health < f.knockdownHealth && heavy && this.random.next() < chance;
    if (target.health <= 0 || knockdownBlow) this.beginKnockdown(target.id);
  }

  private gainMomentum(fighter: FighterState, amount: number): void {
    if (amount <= 0) return;
    const before = fighter.momentum;
    fighter.momentum = Math.min(100, fighter.momentum + amount);
    if (before < 100 && fighter.momentum >= 100) this.emit({ type: 'momentum-ready', fighter: fighter.id });
  }

  private beginKnockdown(id: FighterId): void {
    if (this.state.phase !== 'round') return;
    const s = this.state;
    const downed = s[id];
    const attacker = s[other(id)];
    downed.knockdowns += 1;
    this.addStat(attacker, 'knockdowns', 1);
    this.resetAction(downed);
    this.resetAction(attacker);
    downed.rockedRemaining = 0;
    s.phase = 'knockdown';
    s.knockedDown = id;
    s.count = 0;
    s.getUp = 0;
    this.countElapsed = 0;
    this.ai.interrupt();
    const chin = id === 'opponent' ? this.profile.ai.chin : 1;
    if (id === 'player') s.canRise = true;
    else s.canRise = downed.health > 0 || this.random.next() < 0.3 * chin;
    const hurt = 1 - downed.health / this.config.fighter.maxHealth;
    this.riseAt = clamp(Math.round(4 + downed.knockdowns * 1.2 + hurt * 3 + this.random.next() * 2 - (chin - 1) * 2), 3, 9);
    this.slowMoRemaining = this.config.count.slowMoSeconds;
    s.message = `${downed.name === 'YOU' ? 'You are' : `${downed.name} is`} down!`;
    const tko = this.config.fighter.threeKnockdownTKO && downed.knockdowns >= 3;
    this.emit({ type: 'knockdown', fighter: id, final: tko });
    if (tko) this.endFight(other(id), 'TKO', `Three knockdowns. The referee waves it off.`);
  }

  private stepCount(dt: number): void {
    const s = this.state;
    const downed = s.knockedDown;
    if (!downed) return;
    this.countElapsed += dt;
    const c = this.config.count;
    const count = Math.min(10, Math.floor(Math.max(0, this.countElapsed - c.firstCountDelay) / c.interval) + 1);
    if (this.countElapsed >= c.firstCountDelay && count > s.count) {
      s.count = count;
      s.message = `${count}`;
      this.emit({ type: 'count', count });
    }
    // Attacker drifts to a neutral corner.
    const standing = s[other(downed)];
    this.walkToward(standing, { x: -s[downed].position.x * 0.6, z: -s[downed].position.z * 0.6 }, dt);

    let rise = false;
    if (downed === 'player') {
      const g = this.config.getUp;
      const fighter = s.player;
      if (this.playerCommand.mash) {
        const penalty = 1 - 0.17 * (fighter.knockdowns - 1);
        s.getUp += g.basePush * penalty * (fighter.health > 0 ? 1 : 0.75);
      }
      this.playerCommand.mash = false;
      s.getUp = clamp(s.getUp - g.decay * dt * (0.4 + s.getUp), 0, 1);
      rise = s.getUp >= 1 && s.count >= 3;
      if (s.getUp >= 1) s.getUp = 1;
    } else {
      rise = s.canRise && s.count >= this.riseAt;
    }

    if (rise) {
      const fighter = s[downed];
      const heal = fighter.recoverable * 0.5;
      fighter.health = Math.min(this.config.fighter.maxHealth, Math.max(fighter.health + heal, 28 - fighter.knockdowns * 5));
      fighter.recoverable = Math.max(0, fighter.recoverable - heal);
      fighter.stamina = Math.max(fighter.stamina, 50);
      fighter.stunRemaining = 0.35;
      fighter.recentDamage = 0;
      s.phase = 'round';
      s.message = downed === 'player' ? 'You beat the count!' : `${fighter.name} beats the count!`;
      const beat = s.count;
      s.count = 0;
      s.knockedDown = null;
      s.getUp = 0;
      // The referee separates the fighters before action resumes.
      const dx = s.opponent.position.x - s.player.position.x;
      const dz = s.opponent.position.z - s.player.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist < 2.4) {
        const mid = { x: (s.player.position.x + s.opponent.position.x) / 2, z: (s.player.position.z + s.opponent.position.z) / 2 };
        const limit = this.config.ring.halfWidth - this.config.ring.edgeMargin;
        s.player.position = { x: clamp(mid.x - dx / dist * 1.3, -limit, limit), z: clamp(mid.z - dz / dist * 1.3, -limit, limit) };
        s.opponent.position = { x: clamp(mid.x + dx / dist * 1.3, -limit, limit), z: clamp(mid.z + dz / dist * 1.3, -limit, limit) };
      }
      this.ai.interrupt();
      this.emit({ type: 'rise', fighter: downed, count: beat });
    } else if (s.count >= 10) {
      const name = s[downed].name;
      this.endFight(other(downed), 'KO', downed === 'player' ? 'You could not beat the ten count.' : `${name} could not beat the ten count.`);
    }
  }

  private walkToward(fighter: FighterState, target: { x: number; z: number }, dt: number): void {
    const dx = target.x - fighter.position.x;
    const dz = target.z - fighter.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.2) return;
    const step = Math.min(dist, 1.4 * dt);
    fighter.position.x += dx / dist * step;
    fighter.position.z += dz / dist * step;
  }

  private merit(stats: RoundStats): number {
    const offence = stats.damage + stats.landed * 0.5 + stats.counters * 0.8 + stats.powerLanded * 2;
    const defence = stats.parries * 0.6 + stats.slips * 0.3;
    // Defence counts, but never more than what you earned with your hands: a round
    // cannot be won by blocking alone.
    return offence + Math.min(defence, offence);
  }

  private endRound(): void {
    const s = this.state;
    const { player, opponent } = s;
    const playerMerit = this.merit(player.roundStats);
    const opponentMerit = this.merit(opponent.roundStats);
    let playerPoints = 10;
    let opponentPoints = 10;
    if (Math.abs(playerMerit - opponentMerit) >= 1.5) {
      if (playerMerit > opponentMerit) opponentPoints = 9;
      else playerPoints = 9;
    }
    playerPoints = Math.max(6, playerPoints - opponent.roundStats.knockdowns);
    opponentPoints = Math.max(6, opponentPoints - player.roundStats.knockdowns);
    player.score += playerPoints;
    opponent.score += opponentPoints;
    const card: RoundCard = {
      player: playerPoints, opponent: opponentPoints,
      playerStats: { ...player.roundStats }, opponentStats: { ...opponent.roundStats },
    };
    s.scorecards.push(card);
    this.emit({ type: 'round-end', round: s.round, card });
    if (s.round >= s.totalRounds) {
      const winner = player.score === opponent.score ? null : player.score > opponent.score ? 'player' : 'opponent';
      const detail = winner
        ? `${winner === 'player' ? 'You win' : `${opponent.name} wins`} on the scorecards, ${Math.max(player.score, opponent.score)}–${Math.min(player.score, opponent.score)}`
        : `The judges score it even, ${player.score}–${opponent.score}`;
      this.endFight(winner, winner ? 'decision' : 'draw', detail);
      return;
    }
    s.phase = 'break';
    s.breakRemaining = this.config.breakSeconds;
    for (const fighter of [player, opponent]) {
      this.resetAction(fighter);
      const heal = fighter.recoverable * this.config.fighter.breakRecovery;
      fighter.health = Math.min(this.config.fighter.maxHealth, fighter.health + heal);
      fighter.recoverable -= heal;
      fighter.rockedRemaining = 0;
      fighter.momentum *= 0.6;
    }
    s.message = `End of round ${s.round}`;
  }

  private endFight(winner: FighterId | null, reason: FightResult['reason'], detail: string): void {
    const s = this.state;
    if (s.phase === 'over') return;
    s.phase = 'over';
    s.paused = false;
    s.timeScale = 1;
    s.result = { winner, reason, detail, round: s.round, time: s.roundSeconds - s.timeRemaining };
    s.message = detail;
    for (const fighter of [s.player, s.opponent]) this.resetAction(fighter);
    this.emit({ type: 'fight-end', result: s.result });
  }

  // ---- Training camp -------------------------------------------------------

  private prepareDrill(): void {
    const drill = this.state.drills[this.state.drillIndex];
    if (!drill) return;
    this.state.message = drill.hint;
    if (drill.id === 'haymaker') this.state.player.momentum = 100;
  }

  private progressDrill(id: string, amount = 1): void {
    const s = this.state;
    const drill = s.drills[s.drillIndex];
    if (!drill || drill.id !== id || s.trainingComplete) return;
    drill.progress = Math.min(drill.target, drill.progress + amount);
    if (drill.progress < drill.target) return;
    this.events.push({ type: 'drill-complete', index: s.drillIndex, title: drill.title });
    s.drillIndex += 1;
    if (s.drillIndex >= s.drills.length) {
      s.trainingComplete = true;
      s.message = 'Training complete. You are ready for the ring.';
      this.events.push({ type: 'training-complete' });
    } else {
      this.prepareDrill();
    }
  }

  private trackDrill(event: GameEvent): void {
    if (event.type === 'hit' && event.fighter === 'player') {
      if (event.power) { this.progressDrill('haymaker'); return; }
      if (event.zone === 'body') this.progressDrill('body');
      else if (event.kind === 'jab' || event.kind === 'cross' || event.kind === 'hook' || event.kind === 'uppercut') this.progressDrill(event.kind);
      if (event.combo >= 3) this.progressDrill('combo');
      if (event.counter) this.progressDrill('counter');
    }
    if (event.type === 'blocked' && event.target === 'player') this.progressDrill('block');
    if (event.type === 'dodged' && event.target === 'player') this.progressDrill('slip');
    if (event.type === 'parry' && event.target === 'player') this.progressDrill('parry');
  }
}
