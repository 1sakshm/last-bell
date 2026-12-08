import { GAME_CONFIG, type GameConfig } from './config';
import { clamp, distance, other, SeededRandom } from './math';
import type {
  AttackKind, Difficulty, FightResult, FightState, FighterCommand, FighterId,
  FighterState, GameEvent, GameRenderer, RoundStats,
} from './types';

const emptyStats = (): RoundStats => ({ thrown: 0, landed: 0, blocked: 0, counters: 0, damage: 0, knockdowns: 0 });

/** The opponent is named for the tier being fought, so announcements never lie. */
const OPPONENT_NAMES: Record<Difficulty, string> = { rookie: 'ROOKIE', contender: 'CONTENDER', champion: 'CHAMPION' };

/** Sentence-case subject for result copy: "You could not beat the ten count". */
const subject = (fighter: FighterState): string => (fighter.id === 'player' ? 'You' : fighter.name);

interface BufferedAttack { kind: AttackKind; zone: 'head' | 'body'; remaining: number }

export class FightGame {
  state: FightState;
  private renderer?: GameRenderer;
  private readonly random: SeededRandom;
  private events: GameEvent[] = [];
  private accumulator = 0;
  private impactFreeze = 0;
  private slowMoRemaining = 0;
  private countElapsed = 0;
  private knockedCanRise = false;
  private riseAt = 10;
  private playerCommand: FighterCommand = {};
  private aiThink = 0;
  private aiReaction = -1;
  private aiForward = 0;
  private aiLateral = 0;
  private aiGuard = 0;
  private aiPunish = false;
  private readonly buffered = new Map<FighterId, BufferedAttack>();

  constructor(renderer?: GameRenderer, private readonly config: GameConfig = GAME_CONFIG, seed?: number) {
    this.renderer = renderer;
    this.random = new SeededRandom(seed);
    this.state = this.createState('contender');
  }

  private createState(difficulty: Difficulty): FightState {
    const player = this.createFighter('player', 'YOU', 2.1);
    const opponent = this.createFighter('opponent', OPPONENT_NAMES[difficulty], -2.1);
    return {
      phase: 'ready', paused: false, difficulty, round: 0, totalRounds: this.config.rounds,
      timeRemaining: this.config.roundSeconds, breakRemaining: 0, count: 0, knockedDown: null,
      player, opponent, scorecards: [], result: null, message: 'Choose your opponent',
    };
  }

  private createFighter(id: FighterId, name: string, z: number): FighterState {
    return {
      id, name, position: { x: 0, z }, facing: id === 'player' ? Math.PI : 0,
      health: this.config.fighter.maxHealth, stamina: this.config.fighter.maxStamina,
      headDamage: 0, bodyDamage: 0, attack: null, blocking: false,
      dodgeRemaining: 0, dodgeCooldown: 0, dodgeDirection: 0, stunRemaining: 0,
      combo: 0, comboTimer: 0, knockdowns: 0, score: 0,
      roundStats: emptyStats(), totalStats: emptyStats(),
    };
  }

  attachRenderer(renderer: GameRenderer): void { this.renderer = renderer; }
  get difficulty(): Difficulty { return this.state.difficulty; }

  start(difficulty: Difficulty = this.state.difficulty): void {
    this.state = this.createState(difficulty);
    this.events = [];
    this.buffered.clear();
    this.accumulator = 0;
    this.impactFreeze = 0;
    this.slowMoRemaining = 0;
    this.aiThink = 0;
    this.aiReaction = -1;
    this.startRound(1);
  }

  rematch(): void { this.start(this.state.difficulty); }
  /**
   * A press is buffered here, on the frame it happens, so it survives a frame
   * that runs no fixed steps; applyCommand then fires it as soon as the fighter
   * is free, instead of dropping a punch pressed during a punch cycle.
   */
  commandPlayer(command: FighterCommand): void {
    if (command.attack && this.state.phase === 'round' && !this.state.paused) {
      this.buffered.set('player', {
        kind: command.attack,
        zone: command.zone ?? 'head',
        remaining: this.config.fighter.inputBufferSeconds,
      });
    }
    this.playerCommand = command;
  }
  togglePause(force?: boolean): void {
    if (this.state.phase !== 'ready' && this.state.phase !== 'over') this.state.paused = force ?? !this.state.paused;
  }
  drainEvents(): GameEvent[] { return this.events.splice(0); }

  update(delta: number): void {
    const rawDelta = clamp(Number.isFinite(delta) ? delta : 0, 0, 0.1);
    this.renderer?.render(this.state, rawDelta);
    if (this.state.paused || this.state.phase === 'ready' || this.state.phase === 'over') return;
    if (this.impactFreeze > 0) {
      this.impactFreeze -= rawDelta;
      return;
    }
    const slowScale = this.slowMoRemaining > 0 ? this.config.count.slowMoScale : 1;
    this.slowMoRemaining = Math.max(0, this.slowMoRemaining - rawDelta);
    this.accumulator = Math.min(0.25, this.accumulator + rawDelta * slowScale);
    while (this.accumulator >= this.config.fixedStep) {
      this.accumulator -= this.config.fixedStep;
      this.step(this.config.fixedStep);
      if (this.state.result) break;
    }
  }

  private step(dt: number): void {
    if (this.state.phase === 'break') {
      this.state.breakRemaining -= dt;
      this.regenerate(this.state.player, dt, 2.5);
      this.regenerate(this.state.opponent, dt, 2.5);
      if (this.state.breakRemaining <= 0) this.startRound(this.state.round + 1);
    } else if (this.state.phase === 'knockdown') {
      this.stepCount(dt);
    } else if (this.state.phase === 'round') {
      this.stepRound(dt);
    }
  }

  private startRound(round: number): void {
    this.state.round = round;
    this.state.phase = 'round';
    this.buffered.clear();
    this.state.timeRemaining = this.config.roundSeconds;
    this.state.breakRemaining = 0;
    this.state.count = 0;
    this.state.knockedDown = null;
    this.state.message = `Round ${round} — fight!`;
    for (const [fighter, z] of [[this.state.player, 2.1], [this.state.opponent, -2.1]] as const) {
      fighter.position = { x: 0, z };
      fighter.facing = fighter.id === 'player' ? Math.PI : 0;
      fighter.stamina = this.config.fighter.maxStamina;
      fighter.attack = null;
      fighter.blocking = false;
      fighter.dodgeRemaining = 0;
      fighter.stunRemaining = 0;
      fighter.combo = 0;
      fighter.roundStats = emptyStats();
    }
    this.events.push({ type: 'bell', round });
  }

  private stepRound(dt: number): void {
    const { player, opponent } = this.state;
    this.updateCommon(player, dt);
    this.updateCommon(opponent, dt);
    const aiCommand = this.updateAI(dt);
    this.applyCommand(player, this.playerCommand, dt);
    this.applyCommand(opponent, aiCommand, dt);
    this.moveFighter(player, opponent, this.playerCommand, dt);
    this.moveFighter(opponent, player, aiCommand, dt);
    this.separateFighters();
    this.advanceAttack(player, opponent, dt);
    if (this.state.phase === 'round') this.advanceAttack(opponent, player, dt);
    this.playerCommand = {
      forward: this.playerCommand.forward,
      lateral: this.playerCommand.lateral,
      block: this.playerCommand.block,
    };
    if (this.state.phase !== 'round') return;
    this.state.timeRemaining = Math.max(0, this.state.timeRemaining - dt);
    if (this.state.timeRemaining <= 0) this.endRound();
  }

  private stepCount(dt: number): void {
    this.countElapsed += dt;
    const count = Math.min(10, Math.floor(Math.max(0, this.countElapsed - this.config.count.firstCountDelay) / this.config.count.interval) + 1);
    if (count > this.state.count && this.countElapsed >= this.config.count.firstCountDelay) {
      this.state.count = count;
      this.state.message = `${count}`;
      this.events.push({ type: 'count', count });
    }
    const downed = this.state.knockedDown;
    if (!downed) return;
    if (this.knockedCanRise && this.state.count >= this.riseAt) {
      const fighter = this.state[downed];
      this.state.phase = 'round';
      this.state.message = fighter.id === 'player' ? 'You beat the count!' : `${fighter.name} beats the count!`;
      this.state.count = 0;
      this.state.knockedDown = null;
      fighter.stamina = Math.max(fighter.stamina, 35);
      fighter.stunRemaining = 0.45;
      this.events.push({ type: 'rise', fighter: downed, count: this.riseAt });
    } else if (this.state.count >= 10) {
      this.endFight(other(downed), 'KO', `${subject(this.state[downed])} could not beat the ten count`);
    }
  }

  private updateCommon(fighter: FighterState, dt: number): void {
    fighter.dodgeRemaining = Math.max(0, fighter.dodgeRemaining - dt);
    fighter.dodgeCooldown = Math.max(0, fighter.dodgeCooldown - dt);
    fighter.stunRemaining = Math.max(0, fighter.stunRemaining - dt);
    fighter.comboTimer = Math.max(0, fighter.comboTimer - dt);
    if (fighter.comboTimer <= 0) fighter.combo = 0;
    this.tickBuffer(fighter, dt);
    this.regenerate(fighter, dt);
  }

  /** A buffered press waits out the current punch or stun, then expires. */
  private tickBuffer(fighter: FighterState, dt: number): void {
    const pending = this.buffered.get(fighter.id);
    if (!pending || fighter.attack || fighter.stunRemaining > 0) return;
    pending.remaining -= dt;
    if (pending.remaining <= 0) this.buffered.delete(fighter.id);
  }

  private regenerate(fighter: FighterState, dt: number, multiplier = 1): void {
    if (fighter.attack || fighter.dodgeRemaining > 0) return;
    const bodyPenalty = clamp(1 - fighter.bodyDamage / 180, 0.45, 1);
    const base = fighter.blocking ? this.config.fighter.blockStaminaRegen : this.config.fighter.staminaRegen;
    const holdDrain = fighter.blocking ? this.config.fighter.blockHoldDrain : 0;
    fighter.stamina = clamp(fighter.stamina + base * bodyPenalty * multiplier * dt - holdDrain * dt, 0, this.config.fighter.maxStamina);
  }

  private applyCommand(fighter: FighterState, command: FighterCommand, _dt: number): void {
    if (fighter.stunRemaining > 0 || fighter.attack) {
      fighter.blocking = false;
      return;
    }
    fighter.blocking = Boolean(command.block) && fighter.dodgeRemaining <= 0;
    if (command.dodge !== undefined && fighter.dodgeCooldown <= 0 && fighter.stamina >= this.config.fighter.dodgeCost) {
      fighter.dodgeRemaining = this.config.fighter.dodgeDuration;
      fighter.dodgeCooldown = this.config.fighter.dodgeCooldown;
      fighter.dodgeDirection = command.dodge;
      fighter.stamina -= this.config.fighter.dodgeCost;
      fighter.blocking = false;
      this.buffered.delete(fighter.id);
      return;
    }
    const pending = command.attack
      ? { kind: command.attack, zone: command.zone ?? 'head' as const }
      : this.buffered.get(fighter.id);
    if (!pending || fighter.dodgeRemaining > 0) return;
    const tuning = this.config.attacks[pending.kind];
    this.buffered.delete(fighter.id);
    if (fighter.stamina < tuning.stamina * 0.45) return;
    const staminaScale = 0.45 + 0.55 * fighter.stamina / this.config.fighter.maxStamina;
    fighter.stamina = Math.max(0, fighter.stamina - tuning.stamina);
    fighter.attack = { kind: pending.kind, zone: pending.zone, elapsed: 0, connected: false, staminaScale };
    fighter.blocking = false;
    this.addStat(fighter, 'thrown', 1);
    this.events.push({ type: 'punch', fighter: fighter.id, kind: pending.kind, zone: pending.zone });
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
    let speed: number = forward < 0 ? this.config.fighter.retreatSpeed : this.config.fighter.moveSpeed;
    if (fighter.id === 'opponent') speed = this.config.difficulties[this.state.difficulty].moveSpeed;
    if (fighter.attack) speed *= 0.32;
    if (fighter.blocking) speed *= 0.5;
    if (fighter.dodgeRemaining > 0) {
      lateral = fighter.dodgeDirection;
      forward = -0.2;
      speed *= 2;
    }
    let moveX = forwardX * forward + forwardZ * lateral;
    let moveZ = forwardZ * forward - forwardX * lateral;
    const moveLength = Math.hypot(moveX, moveZ);
    if (moveLength > 1) { moveX /= moveLength; moveZ /= moveLength; }
    fighter.position.x = clamp(fighter.position.x + moveX * speed * dt, -this.config.ring.halfWidth + 0.5, this.config.ring.halfWidth - 0.5);
    fighter.position.z = clamp(fighter.position.z + moveZ * speed * dt, -this.config.ring.halfDepth + 0.5, this.config.ring.halfDepth - 0.5);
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
    const nz = dist > 0.001 ? dz / dist : 1;
    const push = (minimum - dist) / 2;
    a.position.x -= nx * push; a.position.z -= nz * push;
    b.position.x += nx * push; b.position.z += nz * push;
  }

  private addStat(fighter: FighterState, key: keyof RoundStats, amount: number): void {
    fighter.roundStats[key] += amount;
    fighter.totalStats[key] += amount;
  }

  private advanceAttack(attacker: FighterState, target: FighterState, dt: number): void {
    const attack = attacker.attack;
    if (!attack) return;
    const tuning = this.config.attacks[attack.kind];
    attack.elapsed += dt;
    if (!attack.connected && attack.elapsed >= tuning.startup && attack.elapsed <= tuning.startup + tuning.active) {
      this.tryHit(attacker, target);
    }
    if (attack.elapsed >= tuning.startup + tuning.active + tuning.recovery) {
      if (!attack.connected) {
        attacker.combo = 0;
        this.events.push({ type: 'whiff', fighter: attacker.id, kind: attack.kind });
      }
      attacker.attack = null;
    }
  }

  private tryHit(attacker: FighterState, target: FighterState): void {
    const attack = attacker.attack;
    if (!attack || attack.connected || distance(attacker.position, target.position) > this.config.attacks[attack.kind].range) return;
    attack.connected = true;
    if (target.dodgeRemaining > 0) {
      attacker.combo = 0;
      this.events.push({ type: 'dodged', fighter: attacker.id, target: target.id });
      return;
    }
    const tuning = this.config.attacks[attack.kind];
    const counter = target.attack !== null;
    const blocked = target.blocking && target.stamina > 0 && target.stunRemaining <= 0;
    let damage = (attack.zone === 'head' ? tuning.damage : tuning.bodyDamage) * attack.staminaScale;
    if (counter) damage *= this.config.fighter.counterMultiplier;
    if (blocked) damage *= this.config.fighter.blockMultiplier;
    damage = Math.max(0.1, damage);
    const actualDamage = Math.min(target.health, damage);
    target.health = Math.max(0, target.health - damage);
    if (attack.zone === 'head') target.headDamage += actualDamage;
    else target.bodyDamage += actualDamage;
    this.addStat(attacker, 'damage', actualDamage);
    let knockdownBlow = false;
    if (blocked) {
      this.addStat(attacker, 'blocked', 1);
      target.stamina = Math.max(0, target.stamina - tuning.staminaDamage * this.config.fighter.blockStaminaDamageScale);
      this.impactFreeze = this.config.impactFreezeSeconds * 0.45;
      this.events.push({ type: 'blocked', fighter: attacker.id, target: target.id, damage: actualDamage });
      if (target.stamina <= 0) this.breakGuard(target);
      else target.stunRemaining = Math.max(target.stunRemaining, 0.04);
    } else {
      this.addStat(attacker, 'landed', 1);
      if (counter) this.addStat(attacker, 'counters', 1);
      if (attack.zone === 'body') target.stamina = Math.max(0, target.stamina - tuning.staminaDamage);
      target.stunRemaining = Math.max(target.stunRemaining, attack.kind === 'hook' ? 0.22 : 0.12);
      attacker.combo = attacker.comboTimer > 0 ? attacker.combo + 1 : 1;
      attacker.comboTimer = this.config.fighter.comboWindow;
      target.combo = 0;
      this.impactFreeze = this.config.impactFreezeSeconds;
      this.events.push({ type: 'hit', fighter: attacker.id, target: target.id, kind: attack.kind, zone: attack.zone, damage: actualDamage, counter, combo: attacker.combo });
      knockdownBlow = target.health < this.config.fighter.knockdownHealth && damage >= 9 && this.random.next() < this.config.fighter.knockdownChance;
    }
    // Every damage path — blocked blows included — can end the fight.
    if (target.health <= 0 || knockdownBlow) this.beginKnockdown(target.id);
  }

  /** A guard that runs out of stamina drops, leaving the fighter briefly open. */
  private breakGuard(fighter: FighterState): void {
    fighter.blocking = false;
    fighter.stunRemaining = Math.max(fighter.stunRemaining, this.config.fighter.guardBreakStun);
    this.events.push({ type: 'guard-break', fighter: fighter.id });
  }

  private beginKnockdown(id: FighterId): void {
    if (this.state.phase !== 'round') return;
    const downed = this.state[id];
    const attacker = this.state[other(id)];
    downed.knockdowns += 1;
    this.addStat(attacker, 'knockdowns', 1);
    downed.attack = null;
    downed.blocking = false;
    attacker.attack = null;
    this.buffered.clear();
    this.state.phase = 'knockdown';
    this.state.knockedDown = id;
    this.state.count = 0;
    this.countElapsed = 0;
    this.knockedCanRise = downed.health > 0;
    this.riseAt = 6 + Math.floor(this.random.next() * 3);
    this.slowMoRemaining = this.config.count.slowMoSeconds;
    this.state.message = id === 'player' ? 'YOU ARE DOWN!' : `${downed.name} IS DOWN!`;
    this.events.push({ type: 'knockdown', fighter: id });
    if (this.config.fighter.threeKnockdownTKO && downed.knockdowns >= 3) {
      this.endFight(other(id), 'TKO', `Three-knockdown stoppage in round ${this.state.round}`);
    }
  }

  private updateAI(dt: number): FighterCommand {
    const ai = this.state.opponent;
    const player = this.state.player;
    const tuning = this.config.difficulties[this.state.difficulty];
    this.aiThink -= dt;
    this.aiGuard = Math.max(0, this.aiGuard - dt);
    if (!player.attack && this.aiReaction === -2) this.aiReaction = -1;
    if (player.attack && this.aiReaction === -1) this.aiReaction = tuning.reaction;
    let dodge: -1 | 1 | undefined;
    if (this.aiReaction >= 0) {
      this.aiReaction -= dt;
      if (this.aiReaction < 0 && player.attack) {
        this.aiReaction = -2;
        if (distance(ai.position, player.position) < 2.5 && this.random.next() < tuning.defense) {
          if (this.random.next() < 0.25 && ai.stamina >= this.config.fighter.dodgeCost) dodge = this.random.next() < 0.5 ? -1 : 1;
          else if (ai.stamina >= this.config.fighter.guardStaminaFloor) this.aiGuard = 0.32 + tuning.defense * 0.25;
        }
      }
    }
    let attack: AttackKind | undefined;
    let zone: 'head' | 'body' = 'head';
    const dist = distance(ai.position, player.position);
    const playerRecovering = Boolean(player.attack && !player.attack.connected && player.attack.elapsed > this.config.attacks[player.attack.kind].startup + this.config.attacks[player.attack.kind].active);
    if (playerRecovering && dist < 2.05 && !this.aiPunish) {
      this.aiPunish = true;
      this.aiThink = 0;
    }
    if (!player.attack) this.aiPunish = false;
    if (this.aiThink <= 0 && ai.stunRemaining <= 0 && !ai.attack) {
      this.aiThink = tuning.thinkInterval * (0.8 + this.random.next() * 0.5);
      this.aiForward = 0;
      this.aiLateral = this.random.next() < 0.5 ? -1 : 1;
      if (ai.stamina < 24) {
        this.aiForward = -1;
        // Gassed: back off with the hands down. A guard held here would drain
        // the last of the wind and the fighter would never throw again.
        this.aiGuard = 0;
      } else if (player.stamina < 25 && dist < 2.05) {
        // A gassed or guard-broken opponent is worth attacking.
        attack = this.random.next() < 0.5 ? 'jab' : 'cross';
        zone = this.random.next() < tuning.bodyChance ? 'body' : 'head';
      } else if (this.aiPunish && dist < 2.05) {
        attack = this.random.next() < 0.55 ? 'cross' : 'hook';
        this.aiPunish = false;
      } else if (dist > 1.8) {
        this.aiForward = 1;
        if (dist < 2.2 && this.random.next() < tuning.aggression) attack = 'jab';
      } else if (this.random.next() < tuning.aggression) {
        const pick = this.random.next();
        attack = pick < 0.47 ? 'jab' : pick < 0.8 ? 'cross' : 'hook';
        zone = this.random.next() < tuning.bodyChance ? 'body' : 'head';
      } else {
        this.aiForward = this.random.next() < 0.35 ? -1 : 0;
        if (this.random.next() < tuning.defense * 0.35) this.aiGuard = tuning.thinkInterval * 1.8;
      }
    }
    return { forward: this.aiForward, lateral: this.aiLateral, block: this.aiGuard > 0, attack, zone, dodge };
  }

  private endRound(): void {
    const { player, opponent } = this.state;
    const playerMerit = player.roundStats.damage + player.roundStats.landed * 0.4 + player.roundStats.counters * 0.6;
    const opponentMerit = opponent.roundStats.damage + opponent.roundStats.landed * 0.4 + opponent.roundStats.counters * 0.6;
    let playerPoints = 10;
    let opponentPoints = 10;
    if (Math.abs(playerMerit - opponentMerit) >= 0.75) {
      if (playerMerit > opponentMerit) opponentPoints = 9;
      else playerPoints = 9;
    }
    playerPoints -= opponent.roundStats.knockdowns;
    opponentPoints -= player.roundStats.knockdowns;
    player.score += playerPoints;
    opponent.score += opponentPoints;
    this.state.scorecards.push({ player: playerPoints, opponent: opponentPoints });
    this.events.push({ type: 'round-end', round: this.state.round });
    if (this.state.round >= this.state.totalRounds) {
      const winner = player.score === opponent.score ? null : player.score > opponent.score ? 'player' : 'opponent';
      const detail = winner
        ? `${winner === 'player' ? 'You win' : `${this.state[winner].name} wins`} on points, ${player.score}–${opponent.score}`
        : `Draw on points, ${player.score}–${opponent.score}`;
      this.endFight(winner, winner ? 'decision' : 'draw', detail);
      return;
    }
    this.state.phase = 'break';
    this.state.breakRemaining = this.config.breakSeconds;
    player.attack = null;
    opponent.attack = null;
    player.blocking = false;
    opponent.blocking = false;
    this.state.message = `End of round ${this.state.round} — ${playerPoints}:${opponentPoints}`;
  }

  private endFight(winner: FighterId | null, reason: FightResult['reason'], detail: string): void {
    if (this.state.phase === 'over') return;
    this.state.phase = 'over';
    this.buffered.clear();
    this.state.paused = false;
    this.state.result = { winner, reason, detail };
    this.state.message = detail;
    this.state.player.attack = null;
    this.state.opponent.attack = null;
    this.state.player.blocking = false;
    this.state.opponent.blocking = false;
    this.events.push({ type: 'fight-end', result: this.state.result });
  }
}
