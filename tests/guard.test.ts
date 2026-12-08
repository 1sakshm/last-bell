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
