import { describe, expect, it, vi } from 'vitest';
import { FightGame } from '../src/game/Game';
import { ROSTER } from '../src/game/roster';
import type { FighterCommand, GameEvent, GameRenderer, OpponentId } from '../src/game/types';

const STEP = 1 / 60;

function harness(opponent: OpponentId = 'kid', seed = 42, mode: 'quick' | 'career' | 'training' = 'quick') {
  const renderer: GameRenderer = { render: vi.fn() };
  const game = new FightGame(renderer, undefined, seed);
  game.start({ mode, opponent });
  return { game, renderer };
}

function run(game: FightGame, seconds: number, command?: () => FighterCommand, events: GameEvent[] = []): GameEvent[] {
  const steps = Math.ceil(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    game.commandPlayer(command?.() ?? {});
    game.update(STEP);
    events.push(...game.drainEvents());
    if (game.state.phase === 'over') break;
  }
  return events;
}

function skipIntro(game: FightGame): void {
  run(game, 5);
  expect(game.state.phase).toBe('round');
}

function closeDistance(game: FightGame, gap = 1.3): void {
  game.state.player.position = { x: 0, z: gap / 2 };
  game.state.opponent.position = { x: 0, z: -gap / 2 };
}

/** Freeze the opponent's brain so a mechanic can be tested in isolation. */
function pacifyOpponent(game: FightGame): void {
  (game as unknown as { ai: { update: () => FighterCommand } }).ai.update = () => ({});
  game.state.opponent.attack = null;
  game.state.player.stunRemaining = 0;
}

describe('Last Bell fight engine', () => {
  it('runs intro, three timed rounds, two corner breaks and a scored decision', () => {
    const { game, renderer } = harness('kid', 7);
    expect(game.state.phase).toBe('intro');
    const rounds = new Set<number>();
    const breaks = new Set<number>();
    for (let step = 0; step < 40_000 && game.state.phase !== 'over'; step += 1) {
      game.state.player.health = 100;
      game.state.opponent.health = 100;
      rounds.add(game.state.round);
      if (game.state.phase === 'break') breaks.add(game.state.round);
      const { player, opponent } = game.state;
      const dist = Math.hypot(player.position.x - opponent.position.x, player.position.z - opponent.position.z);
      game.commandPlayer({
        forward: dist > 1.6 ? 1 : 0,
        attack: !player.attack && player.stamina > 20 ? (step % 3 === 0 ? 'cross' : 'jab') : undefined,
        zone: step % 5 === 0 ? 'body' : 'head',
      });
      game.update(STEP);
      game.drainEvents();
    }
    expect(renderer.render).toHaveBeenCalled();
    expect([...rounds]).toEqual(expect.arrayContaining([1, 2, 3]));
    expect(breaks.size).toBe(2);
    expect(game.state.result?.reason).toMatch(/decision|draw/);
    expect(game.state.scorecards).toHaveLength(3);
    const total = game.state.scorecards.reduce((sum, card) => sum + card.player, 0);
    expect(total).toBe(game.state.player.score);
    expect(game.state.player.totalStats.landed).toBeGreaterThan(0);
  });

  it('uses each opponent profile for rounds and naming', () => {
    for (const profile of ROSTER) {
      const { game } = harness(profile.id);
      expect(game.state.totalRounds).toBe(profile.rounds);
      expect(game.state.opponent.name).toBe(profile.nickname.toUpperCase());
    }
  });

  it('counts out a downed player who does not mash, and rematches cleanly', () => {
    const { game } = harness('brick', 3);
    skipIntro(game);
    pacifyOpponent(game);
    closeDistance(game);
    game.state.opponent.health = 1;
    const events = run(game, 1, () => ({ attack: 'cross' }));
    expect(events.some((event) => event.type === 'knockdown' && event.fighter === 'opponent')).toBe(true);
    // Force the player down and let the count run.
    const { game: second } = harness('brick', 5);
    skipIntro(second);
    closeDistance(second);
    second.state.player.health = 0.5;
    (second as unknown as { beginKnockdown: (id: string) => void }).beginKnockdown('player');
    const countEvents = run(second, 14);
    expect(countEvents.filter((event) => event.type === 'count').length).toBe(10);
    expect(second.state.result?.reason).toBe('KO');
    expect(second.state.result?.winner).toBe('opponent');
    second.rematch();
    expect(second.state.phase).toBe('intro');
    expect(second.state.player.health).toBe(100);
    expect(second.state.scorecards).toHaveLength(0);
  });

  it('lets the player mash back to their feet', () => {
    const { game } = harness('kid', 11);
    skipIntro(game);
    game.state.player.health = 20;
    (game as unknown as { beginKnockdown: (id: string) => void }).beginKnockdown('player');
    let frame = 0;
    const events = run(game, 12, () => ({ mash: frame++ % 6 === 0 }));
    expect(events.some((event) => event.type === 'rise' && event.fighter === 'player')).toBe(true);
    const rise = events.find((event) => event.type === 'rise');
    expect(rise && rise.type === 'rise' ? rise.count : 0).toBeGreaterThanOrEqual(3);
    expect(game.state.player.knockdowns).toBe(1);
  });

  it('stops the fight after three knockdowns', () => {
    const { game } = harness('kid', 5);
    skipIntro(game);
    const knock = (game as unknown as { beginKnockdown: (id: string) => void }).beginKnockdown.bind(game);
    for (let index = 0; index < 3; index += 1) {
      if (game.state.phase === 'over') break;
      game.state.phase = 'round';
      game.state.knockedDown = null;
      knock('opponent');
    }
    expect(game.state.result?.reason).toBe('TKO');
    expect(game.state.result?.winner).toBe('player');
  });

  it('parries a punch when the guard rises just before impact', () => {
    const { game } = harness('kid', 9);
    skipIntro(game);
    pacifyOpponent(game);
    closeDistance(game);
    game.state.opponent.attack = { kind: 'cross', zone: 'head', elapsed: 0.14, connected: false, staminaScale: 1, power: false, guardedAtLaunch: false, startup: 0.16, active: 0.1, recovery: 0.3 };
    const events = run(game, 0.2, () => ({ block: true }));
    expect(events.some((event) => event.type === 'parry' && event.target === 'player')).toBe(true);
    expect(game.state.player.health).toBe(100);
    expect(game.state.player.totalStats.parries).toBe(1);
  });

  it('blocks with a held guard but uppercuts chip through harder than jabs', () => {
    const chipFor = (kind: 'jab' | 'uppercut') => {
      const { game } = harness('kid', 9);
      skipIntro(game);
      pacifyOpponent(game);
      closeDistance(game, 1.2);
      game.state.opponent.blocking = true;
      game.state.opponent.blockHeld = 1;
      (game as unknown as { ai: { update: () => FighterCommand } }).ai.update = () => ({ block: true });
      const events = run(game, 0.6, () => ({ attack: kind }));
      const blocked = events.find((event) => event.type === 'blocked');
      expect(blocked).toBeDefined();
      return 100 - game.state.opponent.health;
    };
    expect(chipFor('uppercut')).toBeGreaterThan(chipFor('jab') * 2);
  });

  it('rewards perfect slips with a counter window, and hooks catch lazy slips', () => {
    const { game } = harness('kid', 9);
    skipIntro(game);
    pacifyOpponent(game);
    closeDistance(game);
    game.state.opponent.attack = { kind: 'cross', zone: 'head', elapsed: 0.1, connected: false, staminaScale: 1, power: false, guardedAtLaunch: false, startup: 0.16, active: 0.1, recovery: 0.3 };
    const events = run(game, 0.15, () => ({ dodge: 1 }));
    const slip = events.find((event) => event.type === 'dodged');
    expect(slip && slip.type === 'dodged' && slip.perfect).toBe(true);
    expect(game.state.player.counterWindow).toBeGreaterThan(0);

    const { game: hookGame } = harness('kid', 9);
    skipIntro(hookGame);
    pacifyOpponent(hookGame);
    closeDistance(hookGame);
    hookGame.state.player.dodgeRemaining = 0.1;
    hookGame.state.player.dodgeElapsed = 0.25;
    hookGame.state.opponent.attack = { kind: 'hook', zone: 'head', elapsed: 0.22, connected: false, staminaScale: 1, power: false, guardedAtLaunch: false, startup: 0.23, active: 0.12, recovery: 0.4 };
    const hookEvents = run(hookGame, 0.1);
    expect(hookEvents.some((event) => event.type === 'hit' && event.target === 'player')).toBe(true);
  });

  it('builds momentum into a Haymaker that consumes the meter', () => {
    const { game } = harness('kid', 9);
    skipIntro(game);
    pacifyOpponent(game);
    closeDistance(game);
    const before = run(game, 0.1, () => ({ attack: 'hook', power: true }));
    expect(before.some((event) => event.type === 'punch')).toBe(false);
    game.state.player.momentum = 100;
    const events = run(game, 0.8, () => ({ attack: 'hook', power: true }));
    const hit = events.find((event) => event.type === 'hit' && event.power);
    expect(hit).toBeDefined();
    expect(game.state.player.momentum).toBeLessThan(10);
    expect(hit && hit.type === 'hit' ? hit.damage : 0).toBeGreaterThan(12);
  });

  it('buffers a punch pressed during recovery', () => {
    const { game } = harness('kid', 9);
    skipIntro(game);
    pacifyOpponent(game);
    closeDistance(game);
    let first = true;
    run(game, 0.15, () => { const command: FighterCommand = first ? { attack: 'jab' } : {}; first = false; return command; });
    expect(game.state.player.attack?.kind).toBe('jab');
    game.commandPlayer({ attack: 'cross' });
    game.update(STEP);
    const events = run(game, 0.6);
    expect(events.filter((event) => event.type === 'punch' && event.fighter === 'player' && event.kind === 'cross')).toHaveLength(1);
  });

  it('heals recoverable damage over time and between rounds', () => {
    const { game } = harness('kid', 9);
    skipIntro(game);
    pacifyOpponent(game);
    game.state.player.position = { x: 0, z: 3.5 };
    game.state.player.health = 60;
    game.state.player.recoverable = 20;
    game.state.player.sinceHit = 0;
    run(game, 6);
    expect(game.state.player.health).toBeGreaterThan(60);
    expect(game.state.player.health + game.state.player.recoverable).toBeCloseTo(80, 0);
  });

  it('walks the training camp drills in order', () => {
    const { game } = harness('sparring', 9, 'training');
    expect(game.state.drills.length).toBeGreaterThan(5);
    run(game, 2);
    expect(game.state.phase).toBe('round');
    closeDistance(game);
    run(game, 0.2);
    expect(game.state.drills[0].progress).toBe(1);
    expect(game.state.drillIndex).toBe(1);
    let frame = 0;
    run(game, 3, () => ({ attack: frame++ % 30 === 0 ? 'jab' : undefined }));
    expect(game.state.drillIndex).toBeGreaterThanOrEqual(2);
    expect(game.state.phase).toBe('round');
  });

  it('keeps AI fights competitive and finishes every roster fight', () => {
    for (const profile of ROSTER) {
      const { game } = harness(profile.id, 21);
      for (let step = 0; step < 200_000 && game.state.phase !== 'over'; step += 1) {
        const { player, opponent } = game.state;
        const dist = Math.hypot(player.position.x - opponent.position.x, player.position.z - opponent.position.z);
        game.commandPlayer({
          forward: dist > 1.7 ? 1 : 0,
          block: Boolean(opponent.attack) && step % 2 === 0,
          attack: !player.attack && player.stamina > 30 && dist < 2 && step % 20 === 0 ? (['jab', 'cross', 'hook'] as const)[step % 3] : undefined,
          mash: game.state.knockedDown === 'player' && step % 7 === 0,
        });
        game.update(STEP);
        game.drainEvents();
      }
      expect(game.state.phase).toBe('over');
      expect(game.state.opponent.totalStats.thrown).toBeGreaterThan(5);
    }
  });
});
