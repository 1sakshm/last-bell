import { describe, expect, it, vi } from 'vitest';
import { FightGame } from '../src/game/Game';
import { GAME_CONFIG } from '../src/game/config';
import type { FighterCommand, FighterId, GameEvent, GameRenderer } from '../src/game/types';
import { UI_MARKUP } from '../src/ui/markup';

const STEP = 1 / 60;

function harness(seed = 42, difficulty: 'rookie' | 'contender' | 'champion' = 'rookie') {
  const renderer: GameRenderer = { render: vi.fn() };
  const game = new FightGame(renderer, undefined, seed);
  game.start(difficulty);
  return { game, renderer };
}

function closeDistance(game: FightGame, separation = 1.3): void {
  game.state.player.position = { x: 0, z: separation / 2 };
  game.state.opponent.position = { x: 0, z: -separation / 2 };
}

function pinDistance(game: FightGame, separation = 1.3): void {
  game.state.player.position = { x: 0, z: separation / 2 };
  game.state.opponent.position = { x: 0, z: -separation / 2 };
}

function run(game: FightGame, seconds: number, command?: () => FighterCommand): void {
  const steps = Math.ceil(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    game.commandPlayer(command?.() ?? {});
    game.update(STEP);
    if (game.state.phase === 'over') return;
  }
}

describe('regression: knockdowns land on every damage path', () => {
  it('counts down a blocking fighter whose health is emptied by a blocked punch', () => {
    const { game } = harness(5);
    closeDistance(game);
    game.state.player.health = 1;
    game.commandPlayer({ block: true });
    game.update(STEP);
    expect(game.state.player.blocking).toBe(true);

    // The opponent's cross is blocked, so this hit only reaches zero health
    // through the guard. It must still start the count.
    game.state.opponent.attack = { kind: 'cross', zone: 'head', elapsed: 0, connected: false, staminaScale: 1 };
    let events: GameEvent[] = [];
    for (let index = 0; index < 120 && game.state.phase === 'round'; index += 1) {
      game.commandPlayer({ block: true });
      game.update(STEP);
      pinDistance(game);
      events = game.drainEvents();
      if (events.some((event) => event.type === 'knockdown')) break;
    }

    expect(events.some((event) => event.type === 'blocked' && event.target === 'player')).toBe(true);
    expect(game.state.player.health).toBe(0);
    expect(game.state.phase).toBe('knockdown');
    expect(game.state.knockedDown).toBe('player');
    expect(game.state.player.knockdowns).toBe(1);
  });

  it('counts out a blocked-to-zero fighter through the ten count', () => {
    const { game } = harness(5);
    closeDistance(game);
    game.state.player.health = 0;
    game.state.opponent.attack = { kind: 'cross', zone: 'head', elapsed: 0, connected: false, staminaScale: 1 };
    run(game, 1.5, () => ({ block: true }));
    expect(game.state.phase).toBe('knockdown');
    run(game, 20, () => ({ block: true }));
    expect(game.state.phase).toBe('over');
    expect(game.state.result).toMatchObject({ winner: 'opponent', reason: 'KO' });
    expect(game.state.result?.detail).toBe('You could not beat the ten count');
  });
});

describe('regression: a held guard is punishable', () => {
  it('loses stamina while the guard is held and never recovers it', () => {
    const { game } = harness(11);
    // Out of range, so only the guard model itself moves the stamina bar.
    closeDistance(game, 8);
    const before = game.state.player.stamina;
    for (let index = 0; index < 180; index += 1) {
      game.commandPlayer({ block: true });
      game.update(STEP);
      pinDistance(game, 8);
    }
    expect(game.state.player.blocking).toBe(true);
    expect(game.state.player.stamina).toBeLessThan(before - 8);
  });

  it('breaks a held guard when stamina runs out and leaves the fighter open to a clean hit', () => {
    const { game } = harness(13);
    closeDistance(game);
    game.state.player.stamina = 14;
    let broke = false;
    let openHits = 0;
    let healthLost = 0;
    let injected = false;
    for (let index = 0; index < 900 && game.state.phase === 'round'; index += 1) {
      const health = game.state.player.health;
      game.commandPlayer({ block: true });
      game.update(STEP);
      pinDistance(game);
      for (const event of game.drainEvents()) {
        if (event.type === 'guard-break' && event.fighter === 'player') {
          broke = true;
          expect(game.state.player.blocking).toBe(false);
          expect(game.state.player.stunRemaining).toBeGreaterThan(0);
        }
        if (event.type === 'hit' && event.target === 'player') openHits += 1;
      }
      healthLost += Math.max(0, health - game.state.player.health);
      if (broke && !injected) {
        injected = true;
        // A punch thrown while the guard is down must land unguarded.
        game.state.opponent.attack = { kind: 'cross', zone: 'head', elapsed: 0, connected: false, staminaScale: 1 };
      }
    }
    expect(broke).toBe(true);
    expect(openHits).toBeGreaterThan(0);
    expect(healthLost).toBeGreaterThan(GAME_CONFIG.attacks.cross.damage * GAME_CONFIG.fighter.blockMultiplier + 1);
  });

  it('lets a fighter who only holds block get hit clean instead of absorbing every punch', () => {
    const { game } = harness(31);
    for (let index = 0; index < 12_000 && game.state.phase !== 'over'; index += 1) {
      game.commandPlayer({ block: true });
      game.update(STEP);
    }
    expect(game.state.opponent.totalStats.thrown).toBeGreaterThan(20);
    expect(game.state.opponent.totalStats.landed).toBeGreaterThan(0);
    expect(game.state.player.health).toBeLessThan(100);
  });
});

describe('regression: a gassed fighter is not frozen behind his own guard', () => {
  it.each(['rookie', 'contender', 'champion'] as const)('knocks out a fighter who only holds block (%s)', (difficulty) => {
    const { game } = harness(31, difficulty);
    for (let index = 0; index < 21_000 && game.state.phase !== 'over'; index += 1) {
      game.commandPlayer({ block: true });
      game.update(STEP);
    }
    // A guard held at zero stamina cannot recover, so the opponent must drop it
    // rather than stand behind it: he keeps throwing and the turtle goes down.
    expect(game.state.opponent.totalStats.thrown).toBeGreaterThan(25);
    expect(game.state.player.knockdowns).toBeGreaterThan(0);
    expect(game.state.phase).toBe('over');
  });
});

describe('regression: punches pressed during a punch cycle still fire', () => {
  it('buffers a punch pressed during the recovery of the previous punch', () => {
    const { game } = harness(17);
    closeDistance(game);
    const before = game.state.player.totalStats.thrown;
    game.commandPlayer({ attack: 'hook' });
    game.update(STEP);
    expect(game.state.player.attack?.kind).toBe('hook');

    const recovery = GAME_CONFIG.attacks.hook.startup + GAME_CONFIG.attacks.hook.active;
    for (let index = 0; index < 120 && (game.state.player.attack?.elapsed ?? 1) < recovery + 0.02; index += 1) {
      game.commandPlayer({});
      game.update(STEP);
      pinDistance(game);
    }
    expect(game.state.player.attack?.kind).toBe('hook');
    game.commandPlayer({ attack: 'jab' });
    game.update(STEP);
    const kinds: string[] = [];
    for (let index = 0; index < 120; index += 1) {
      game.commandPlayer({});
      game.update(STEP);
      pinDistance(game);
      game.state.player.health = 100;
      if (game.state.player.attack) kinds.push(game.state.player.attack.kind);
    }
    expect(kinds).toContain('jab');
    expect(game.state.player.totalStats.thrown).toBe(before + 2);
  });

  it('never turns a single press into a run of punches', () => {
    const { game } = harness(23);
    closeDistance(game);
    game.commandPlayer({ attack: 'jab' });
    for (let index = 0; index < 120; index += 1) {
      game.commandPlayer({});
      game.update(STEP);
      pinDistance(game);
    }
    expect(game.state.player.totalStats.thrown).toBe(1);
  });

  it('does not drop a press that lands in a frame running no fixed step', () => {
    const { game } = harness(29);
    closeDistance(game);
    game.commandPlayer({ attack: 'cross' });
    game.update(1 / 600); // shorter than one fixed step: nothing is simulated yet
    for (let index = 0; index < 60; index += 1) {
      game.commandPlayer({});
      game.update(STEP);
      pinDistance(game);
    }
    expect(game.state.player.totalStats.thrown).toBe(1);
  });
});

describe('regression: interface copy', () => {
  it('labels both meter rows in the same order as the bars above them', () => {
    const panels = UI_MARKUP.split('class="cm-fighter ').slice(1);
    expect(panels).toHaveLength(2);
    for (const panel of panels) {
      const healthBar = panel.indexOf('cm-meter cm-health');
      const staminaBar = panel.indexOf('cm-meter cm-stamina');
      const healthLabel = panel.indexOf('<span>HEALTH</span>');
      const staminaLabel = panel.indexOf('<span>STAMINA</span>');
      expect(healthBar).toBeGreaterThan(-1);
      expect(healthBar).toBeLessThan(staminaBar);
      expect(healthLabel).toBeGreaterThan(-1);
      expect(healthLabel).toBeLessThan(staminaLabel);
    }
  });

  it('names the opponent for the tier being fought and speaks about the player in the player voice', () => {
    for (const difficulty of ['rookie', 'contender', 'champion'] as const) {
      const { game } = harness(3, difficulty);
      expect(game.state.opponent.name).toBe(difficulty.toUpperCase());
    }

    const { game } = harness(23);
    closeDistance(game);
    game.state.player.health = 0;
    game.state.opponent.attack = { kind: 'hook', zone: 'head', elapsed: 0, connected: false, staminaScale: 1 };
    run(game, 1.5, () => ({ block: true }));
    expect(game.state.phase).toBe('knockdown');
    expect(game.state.knockedDown).toBe('player');
    expect(game.state.message).toBe('YOU ARE DOWN!');

    const downed: FighterId = 'opponent';
    const other = harness(23);
    closeDistance(other.game);
    other.game.state.opponent.health = 0;
    other.game.state.player.attack = { kind: 'hook', zone: 'head', elapsed: 0, connected: false, staminaScale: 1 };
    for (let index = 0; index < 120 && other.game.state.phase === 'round'; index += 1) {
      other.game.commandPlayer({});
      other.game.update(STEP);
      pinDistance(other.game);
    }
    expect(other.game.state.knockedDown).toBe(downed);
    expect(other.game.state.message).toBe('ROOKIE IS DOWN!');
  });
});
