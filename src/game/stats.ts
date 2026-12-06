import type { History } from './history';
import { MAX_GUESSES } from './puzzle';

export type DistributionKey = '1' | '2' | '3' | '4' | 'X';

export interface Stats {
  played: number;
  /** % of words solved across all played dailies. */
  solveRate: number;
  currentStreak: number;
  bestStreak: number;
  averageScore: number;
  bestScore: number;
  /** Words solved in 1..4 guesses, and X = not solved. */
  distribution: Record<DistributionKey, number>;
}

/**
 * Streaks count consecutive days on which the daily was finished on the day (archive replays
 * don't count). The current streak survives until the end of today, so it isn't "broken" just
 * because today's puzzle hasn't been played yet.
 */
export function computeStats(history: History, today: number): Stats {
  const records = Object.values(history);
  const distribution: Record<DistributionKey, number> = { 1: 0, 2: 0, 3: 0, 4: 0, X: 0 };
  let words = 0;
  let solved = 0;
  for (const r of records) {
    for (const w of r.words) {
      words++;
      if (w.solved) {
        solved++;
        const k = String(Math.min(MAX_GUESSES, Math.max(1, w.guesses))) as DistributionKey;
        distribution[k]++;
      } else distribution.X++;
    }
  }

  const onTheDay = new Set(records.filter((r) => !r.archive).map((r) => r.day));
  let bestStreak = 0;
  let run = 0;
  const days = [...onTheDay].sort((a, b) => a - b);
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] === (days[i - 1] as number) + 1 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
  }
  let currentStreak = 0;
  let d = onTheDay.has(today) ? today : today - 1;
  while (onTheDay.has(d)) {
    currentStreak++;
    d--;
  }

  const scores = records.map((r) => r.score);
  return {
    played: records.length,
    solveRate: words ? Math.round((solved / words) * 100) : 0,
    currentStreak,
    bestStreak,
    averageScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0,
    bestScore: scores.length ? Math.max(...scores) : 0,
    distribution,
  };
}
