import { describe, expect, it, vi } from 'vitest';
import { FightGame } from '../src/game/Game';
import { ROSTER } from '../src/game/roster';
import type { FighterCommand, GameEvent, GameRenderer, OpponentId } from '../src/game/types';

const STEP = 1 / 60;

function harness(opponent: OpponentId = 'kid', seed = 11) {
  const renderer: GameRenderer = { render: vi.fn() };
  const game = new FightGame(renderer, undefined, seed);
  game.start({ mode: 'quick', opponent, rounds: 3, roundSeconds: 60 });
  return { game, renderer };
}

/** Freeze the opponent's brain so a mechanic can be tested in isolation. */
function pacifyOpponent(game: FightGame, command: FighterCommand = {}): void {
  (game as unknown as { ai: { update: () => FighterCommand } }).ai.update = () => command;
  game.state.opponent.attack = null;
  game.state.opponent.stunRemaining = 0;
  game.state.opponent.dodgeRemaining = 0;
}

function runTo(game: FightGame, seconds: number, command?: () => FighterCommand, onEvent?: (event: GameEvent) => void): void {
  const steps = Math.ceil(seconds / STEP);
  for (let index = 0; index < steps && game.state.phase !== 'over'; index += 1) {
    game.commandPlayer(command?.() ?? {});
    game.update(STEP);
    for (const event of game.drainEvents()) onEvent?.(event);
    if (game.state.phase === 'break') game.skipBreak();
  }
}

/** Chip a single blocked jab does against a guard that has been up for `holdSeconds`. */
function blockedJabChip(holdSeconds: number): number {
  const { game } = harness('kid', 5);
  runTo(game, 5); // clear the intro
  pacifyOpponent(game, { block: true });
  game.state.player.position = { x: 0, z: 0.5 };
  game.state.opponent.position = { x: 0, z: -0.5 };
  game.state.player.stamina = 100;
  game.state.opponent.stamina = 100;
  runTo(game, holdSeconds); // let the guard sit up
  let chip = 0;
  let thrown = false;
  runTo(game, 1, () => {
    if (thrown) return {};
    thrown = true;
    return { attack: 'jab' };
  }, (event) => {
    if (event.type === 'blocked' && event.target === 'opponent') chip += event.damage;
  });
  return +chip.toFixed(3);
}

describe('guard balance', () => {
  it('leaks more through a guard that has been parked up than through a fresh one', () => {
    const fresh = blockedJabChip(0.2);
    const parked = blockedJabChip(3);
    expect(fresh).toBeGreaterThan(0);
    expect(parked).toBeGreaterThan(fresh * 1.8);
  });

  it('stops a fighter who only ever holds block', () => {
    const rows = ROSTER.map((profile) => {
      const { game } = harness(profile.id);
      runTo(game, 60 * 6, () => ({ block: true }));
      return {
        id: profile.id,
        health: game.state.player.health,
        knockdowns: game.state.player.knockdowns,
        thrown: game.state.opponent.totalStats.thrown,
        landed: game.state.opponent.totalStats.landed,
        winner: game.state.result?.winner ?? null,
      };
    });
    // Nobody survives a whole fight parked behind their guard.
    for (const row of rows) {
      expect(row.health, `${row.id} ended the fight at ${row.health}hp behind a parked guard`).toBeLessThan(75);
      expect(row.winner, `${row.id} must not lose to a fighter who never punches`).not.toBe('player');
    }
    // The pressure has to be able to stop him, not just out-score him.
    expect(rows.filter((row) => row.knockdowns > 0).length).toBeGreaterThan(0);
    // Every opponent actually works the guard rather than standing off.
    for (const row of rows) expect(row.thrown).toBeGreaterThan(60);
  });

  it('keeps a timed guard strong enough to be worth using', () => {
    const { game } = harness('king');
    runTo(game, 60 * 6, () => {
      const me = game.state.player;
      const foe = game.state.opponent;
      const dist = Math.hypot(me.position.x - foe.position.x, me.position.z - foe.position.z);
      return { block: Boolean(foe.attack) && dist < 2.2 };
    });
    expect(game.state.player.health).toBeGreaterThan(50);
  });
});

/**
 * A guard held up is punished, but a guard that is flicked up and straight back
 * down used to dodge that penalty: dropping it for a single frame reset
 * blockHeld, and because the parry window was measured from the guard's rise
 * rather than from the incoming punch, a blind rhythm tap parried nearly
 * everything and - with parries feeding the judges' merit - won fights on points
 * without throwing a punch.
 */
type Policy = (game: FightGame, elapsed: number) => FighterCommand;

const PARKED: Policy = () => ({ block: true });
/** Guard up for n-1 frames, dropped for one frame, repeated. */
const FLICK = (frames: number): Policy => (_game, elapsed) => ({ block: Math.floor(elapsed / STEP) % frames !== frames - 1 });
/** Honest timing: guard up only while a punch is live. */
const TIMED: Policy = (game) => ({ block: Boolean(game.state.opponent.attack) });

function runFight(opponent: OpponentId, policy: Policy) {
  const { game } = harness(opponent, 7);
  let elapsed = 0;
  let parries = 0;
  let chip = 0;
  let cleanHits = 0;
  for (let step = 0; step < Math.ceil((60 * 6) / STEP) && game.state.phase !== 'over'; step += 1) {
    game.commandPlayer(policy(game, elapsed));
    game.update(STEP);
    elapsed += STEP;
    for (const event of game.drainEvents()) {
      if (event.type === 'parry' && event.target === 'player') parries += 1;
      if (event.type === 'blocked' && event.target === 'player') chip += event.damage;
      if (event.type === 'hit' && event.target === 'player') cleanHits += 1;
    }
    if (game.state.phase === 'break') game.skipBreak();
    if (game.state.phase === 'knockdown' && game.state.knockedDown === 'player') game.commandPlayer({ mash: true });
  }
  return {
    id: opponent,
    taken: 100 - game.state.player.health,
    parries,
    chip,
    cleanHits,
    thrown: game.state.player.totalStats.thrown,
    winner: game.state.result?.winner ?? null,
  };
}

describe('flicked guard', () => {
  /**
   * Damage one jab does to an opponent who has had the guard up for `holdSeconds`,
   * flicking it off for a single frame every `frames` frames (0 = never, i.e. a
   * genuinely parked guard). A flick that is down at the impact takes the clean
   * hit instead, which is worse for it, so total damage is the fair measure.
   */
  function flickedGuardDamage(holdSeconds: number, frames = 0): number {
    const { game } = harness('kid', 5);
    runTo(game, 5);
    pacifyOpponent(game, {});
    game.state.player.position = { x: 0, z: 0.5 };
    game.state.opponent.position = { x: 0, z: -0.5 };
    game.state.player.stamina = 100;
    game.state.opponent.stamina = 100;
    game.state.opponent.guardLoad = 0;
    game.state.opponent.guardDownFor = 0;
    let frame = 0;
    (game as unknown as { ai: { update: () => FighterCommand } }).ai.update = () => {
      frame += 1;
      return { block: frames === 0 || frame % frames !== 0 };
    };
    game.state.opponent.attack = null;
    game.state.opponent.stunRemaining = 0;
    game.state.opponent.dodgeRemaining = 0;
    runTo(game, holdSeconds); // let the guard sit up (or flick)
    let leaked = 0;
    let thrown = false;
    runTo(game, 1, () => {
      if (thrown) return {};
      thrown = true;
      return { attack: 'jab' };
    }, (event) => {
      if ((event.type === 'blocked' || event.type === 'hit') && event.target === 'opponent') leaked += event.damage;
    });
    return +leaked.toFixed(3);
  }

  const PARKED: Policy = () => ({ block: true });
  const FLICK = (frames: number): Policy => (_g, t) => ({ block: Math.floor(t / STEP) % frames !== frames - 1 });
  const TIMED: Policy = (g) => ({ block: Boolean(g.state.opponent.attack) });

  interface Result { taken: number; thrown: number; parries: number; foeThrown: number; winner: string | null }

  function runFight(opponent: OpponentId, policy: Policy): Result {
    const renderer: GameRenderer = { render: vi.fn() };
    const game = new FightGame(renderer, undefined, 7);
    game.start({ mode: 'quick', opponent, rounds: 3, roundSeconds: 60 });
    let elapsed = 0;
    for (let i = 0; i < Math.ceil(300 / STEP) && game.state.phase !== 'over'; i += 1) {
      game.commandPlayer(policy(game, elapsed));
      game.update(STEP);
      elapsed += STEP;
      game.drainEvents();
      if (game.state.phase === 'break') game.skipBreak();
      if (game.state.phase === 'knockdown' && game.state.knockedDown === 'player') game.commandPlayer({ mash: true });
    }
    return {
      taken: +(100 - game.state.player.health).toFixed(1),
      thrown: game.state.player.totalStats.thrown,
      parries: game.state.player.totalStats.parries,
      foeThrown: game.state.opponent.totalStats.thrown,
      winner: game.state.result?.winner ?? null,
    };
  }

  it('does not wipe the leak off a parked guard', () => {
    // A guard that is parked up leaks badly; blinking it off for one frame must not
    // launder that away, or the metronome tap is a free reset button.
    const parked = flickedGuardDamage(3);
    for (const frames of [7, 13, 33, 60]) {
      const flicked = flickedGuardDamage(3, frames);
      expect(flicked, `a ${frames}-frame flick took ${flicked} damage vs ${parked} for a parked guard`).toBeGreaterThanOrEqual(parked * 0.9);
    }
    const fresh = flickedGuardDamage(0.2);
    expect(parked, `a parked guard should leak more than a fresh one (${parked} vs ${fresh})`).toBeGreaterThan(fresh * 1.8);
  });

  it('does not out-defend a guard that is actually held', () => {
    for (const profile of ROSTER) {
      const parked = runFight(profile.id, PARKED);
      const timed = runFight(profile.id, TIMED);
      for (const frames of [7, 13, 33, 60]) {
        const flick = runFight(profile.id, FLICK(frames));
        expect(
          flick.taken,
          `a ${frames}-frame flick took ${flick.taken.toFixed(1)}hp vs ${parked.taken.toFixed(1)}hp parked against ${profile.id}`,
        ).toBeGreaterThanOrEqual(parked.taken * 0.6);
        expect(
          timed.taken,
          `timing the guard took ${timed.taken.toFixed(1)}hp vs ${flick.taken.toFixed(1)}hp for a blind flick against ${profile.id}`,
        ).toBeLessThan(flick.taken);
      }
    }
  });

  it('does not win a fight without throwing a punch', () => {
    for (const profile of ROSTER) {
      for (const frames of [7, 13, 33, 60]) {
        const flick = runFight(profile.id, FLICK(frames));
        expect(flick.thrown).toBe(0);
        expect(flick.winner, `a ${frames}-frame flick ${flick.winner === 'player' ? 'beat' : 'lost to'} ${profile.id}`).not.toBe('player');
      }
    }
  });

  it('does not farm parries by flicking the guard at nothing', () => {
    for (const profile of ROSTER) {
      const timed = runFight(profile.id, TIMED);
      expect(timed.parries, `an honest reactive guard should parry ${profile.id}`).toBeGreaterThan(0);
      for (const frames of [7, 13, 33, 60]) {
        const flick = runFight(profile.id, FLICK(frames));
        expect(
          flick.parries,
          `a ${frames}-frame flick parried ${flick.parries} of ${flick.foeThrown} punches from ${profile.id}`,
        ).toBeLessThanOrEqual(flick.foeThrown * 0.2);
      }
    }
  });

  it('blocks, but never parries, a punch that started against a raised guard', () => {
    const { game } = harness('kid', 5);
    runTo(game, 5);
    pacifyOpponent(game, {});
    game.state.player.position = { x: 0, z: 0.5 };
    game.state.opponent.position = { x: 0, z: -0.5 };
    game.state.player.stamina = 100;
    runTo(game, 0.2, () => ({ block: true })); // guard is already up when the jab starts
    pacifyOpponent(game, { attack: 'jab' });
    let frame = 0;
    const seen: string[] = [];
    runTo(game, 0.3, () => {
      frame += 1;
      // Blink it off and straight back on, then hold: the guard was up at the launch,
      // so this is a block however fresh the streak looks.
      return { block: frame !== 3 };
    }, (event) => {
      if (event.type === 'parry' || event.type === 'blocked' || event.type === 'hit') seen.push(`${event.type}:${event.target}`);
    });
    expect(seen).toContain('blocked:player');
    expect(seen, 'a guard that was already up when the punch started cannot parry it').not.toContain('parry:player');
  });

  it('does not let blocking alone win the scorecards', () => {
    for (const profile of ROSTER) {
      const timed = runFight(profile.id, TIMED);
      expect(timed.thrown).toBe(0);
      expect(timed.winner, `a fighter who never threw a punch beat ${profile.id} on the cards`).not.toBe('player');
    }
  });
});
