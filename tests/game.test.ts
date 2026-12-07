import { describe, expect, it, vi } from 'vitest';
import { FightGame } from '../src/game/Game';
import type { FighterCommand, GameRenderer } from '../src/game/types';

const STEP = 1 / 60;

function harness(seed = 42) {
  const renderer: GameRenderer = { render: vi.fn() };
  const game = new FightGame(renderer, undefined, seed);
  game.start('rookie');
  return { game, renderer };
}

function run(game: FightGame, seconds: number, command?: () => FighterCommand): void {
  const steps = Math.ceil(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    game.commandPlayer(command?.() ?? {});
    game.update(STEP);
    if (game.state.phase === 'over') return;
  }
}

function closeDistance(game: FightGame): void {
  game.state.player.position = { x: 0, z: 0.65 };
  game.state.opponent.position = { x: 0, z: -0.65 };
}

describe('FightGame headless smoke', () => {
  it('runs the real renderer-stubbed loop through round breaks and a scored decision', () => {
    const { game, renderer } = harness(7);
    const roundsSeen = new Set<number>();
    const breaksSeen = new Set<number>();

    // Invincible fixture fighters isolate the full 3 x 90s decision path from KO.
    // All commands, AI, punches, damage statistics and scoring still use the real loop.
    for (let step = 0; step < 22_000 && game.state.phase !== 'over'; step += 1) {
      game.state.player.health = 100;
      game.state.opponent.health = 100;
      roundsSeen.add(game.state.round);
      if (game.state.phase === 'break') breaksSeen.add(game.state.round);
      const player = game.state.player;
      const opponent = game.state.opponent;
      const distance = Math.hypot(player.position.x - opponent.position.x, player.position.z - opponent.position.z);
      const attack = game.state.phase === 'round' && !player.attack && player.stunRemaining <= 0 && player.stamina >= 12
        ? (player.stamina > 42 && distance < 1.6 ? 'hook' : 'jab')
        : undefined;
      game.commandPlayer({
        forward: game.state.phase === 'round' && distance > 1.55 ? 1 : 0,
        block: player.stamina < 15,
        attack,
        zone: player.totalStats.thrown % 4 === 3 ? 'body' : 'head',
      });
      game.update(STEP);
    }

    expect(renderer.render).toHaveBeenCalled();
    expect([...roundsSeen]).toEqual(expect.arrayContaining([1, 2, 3]));
    expect(breaksSeen.size).toBe(2);
    expect(game.state.phase).toBe('over');
    expect(game.state.result?.reason).toBe('decision');
    expect(game.state.scorecards).toHaveLength(3);
    expect(game.state.player.totalStats.landed).toBeGreaterThan(0);
    for (const card of game.state.scorecards) {
      expect(Math.max(card.player, card.opponent)).toBe(10);
      expect(Math.min(card.player, card.opponent)).toBeGreaterThanOrEqual(8);
      expect(Math.min(card.player, card.opponent)).toBeLessThanOrEqual(10);
    }
    expect(game.state.player.score).toBe(game.state.scorecards.reduce((sum, card) => sum + card.player, 0));
    expect(game.state.opponent.score).toBe(game.state.scorecards.reduce((sum, card) => sum + card.opponent, 0));
  }, 20_000);

  it('counts out a zero-health fighter for a KO and supports rematch', () => {
    const { game } = harness(19);
    closeDistance(game);
    game.state.opponent.health = 1;
    run(game, 1, () => ({ attack: 'hook', zone: 'head' }));
    expect(game.state.opponent.health).toBe(0);
    expect(game.state.opponent.knockdowns).toBe(1);
    expect(game.state.phase).toBe('knockdown');
    run(game, 20);
    expect(game.state.phase).toBe('over');
    expect(game.state.result).toMatchObject({ winner: 'player', reason: 'KO' });
    game.rematch();
    expect(game.state.phase).toBe('round');
    expect(game.state.round).toBe(1);
    expect(game.state.player.health).toBe(100);
    expect(game.state.opponent.health).toBe(100);
    expect(game.state.scorecards).toHaveLength(0);
  });

  it('applies the three-knockdown TKO rule', () => {
    const { game } = harness(29);
    closeDistance(game);
    game.state.opponent.knockdowns = 2;
    game.state.opponent.health = 1;
    run(game, 1, () => ({ attack: 'hook', zone: 'head' }));
    expect(game.state.opponent.knockdowns).toBe(3);
    expect(game.state.phase).toBe('over');
    expect(game.state.result).toMatchObject({ winner: 'player', reason: 'TKO' });
  });

  it('advances at the bell, applies body damage and drains stamina on punches and weaves', () => {
    const { game } = harness(23);
    game.state.timeRemaining = 0.02;
    run(game, 0.1);
    expect(game.state.phase).toBe('break');
    run(game, 13);
    expect(game.state.phase).toBe('round');
    expect(game.state.round).toBe(2);

    closeDistance(game);
    const staminaBefore = game.state.player.stamina;
    run(game, 0.8, () => ({ attack: 'hook', zone: 'body' }));
    expect(game.state.player.stamina).toBeLessThan(staminaBefore);
    expect(game.state.opponent.bodyDamage).toBeGreaterThan(0);
    expect(game.state.player.totalStats.landed).toBeGreaterThan(0);

    run(game, 2, () => ({ block: true }));
    const beforeDodge = game.state.player.stamina;
    game.commandPlayer({ dodge: -1 });
    game.update(STEP);
    expect(game.state.player.dodgeRemaining).toBeGreaterThan(0);
    expect(game.state.player.stamina).toBeLessThan(beforeDodge);
  });
});
