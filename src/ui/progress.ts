import { ROSTER } from '../game/roster';
import type { FightResult, OpponentId } from '../game/types';

export interface FighterRecord { wins: number; losses: number; draws: number; best?: string }

export interface CareerProgress {
  /** Index of the highest unlocked career opponent. */
  unlocked: number;
  champion: boolean;
  records: Partial<Record<OpponentId, FighterRecord>>;
  wins: number;
  losses: number;
  draws: number;
  kos: number;
  trainingDone: boolean;
}

const KEY = 'lastbell.career.v1';

export function loadProgress(): CareerProgress {
  const fallback: CareerProgress = { unlocked: 0, champion: false, records: {}, wins: 0, losses: 0, draws: 0, kos: 0, trainingDone: false };
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CareerProgress> | null;
    return stored ? { ...fallback, ...stored, records: { ...stored.records } } : fallback;
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: CareerProgress): void {
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* storage optional */ }
}

/** Record a finished fight. Returns the id of a newly unlocked opponent, if any. */
export function recordFight(progress: CareerProgress, opponent: OpponentId, result: FightResult, career: boolean): { unlocked?: OpponentId; champion: boolean } {
  const record = progress.records[opponent] ?? { wins: 0, losses: 0, draws: 0 };
  const won = result.winner === 'player';
  if (won) {
    record.wins += 1;
    progress.wins += 1;
    if (result.reason === 'KO' || result.reason === 'TKO') progress.kos += 1;
    const method = `${result.reason} R${result.round}`;
    if (!record.best || rank(method) > rank(record.best)) record.best = method;
  } else if (result.winner === null) {
    record.draws += 1;
    progress.draws += 1;
  } else {
    record.losses += 1;
    progress.losses += 1;
  }
  progress.records[opponent] = record;
  let unlocked: OpponentId | undefined;
  let champion = false;
  const index = ROSTER.findIndex((entry) => entry.id === opponent);
  if (won && career && index === progress.unlocked) {
    if (index < ROSTER.length - 1) {
      progress.unlocked = index + 1;
      unlocked = ROSTER[index + 1].id;
    } else if (!progress.champion) {
      progress.champion = true;
      champion = true;
    }
  }
  saveProgress(progress);
  return { unlocked, champion };
}

function rank(method: string): number {
  const [reason, round] = method.split(' R');
  const base = reason === 'KO' ? 300 : reason === 'TKO' ? 200 : 100;
  return base - Number(round);
}

export function resetProgress(): CareerProgress {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  return loadProgress();
}
