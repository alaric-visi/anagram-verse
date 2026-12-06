import { ANSWERS, ALL_ANSWERS, LENGTHS } from '../data/words';
import { seededRng, shuffle } from './random';

export type Mode = 'daily' | 'practice';

/** Daily set: one word of each length, getting longer. */
export const DAILY_LENGTHS: readonly number[] = LENGTHS;

/** Puzzle #1 is 1 December 2026 (local date). */
const EPOCH_UTC = Date.UTC(2026, 11, 1);
const DAY_MS = 86_400_000;

/** Day number for a local calendar date (1-based). Everyone on the same date gets the same set. */
export function dayNumber(d: Date = new Date()): number {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH_UTC) / DAY_MS) + 1;
}

/** Local midnight at the start of the next day. */
export function nextMidnight(d: Date = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
}

// Fixed, build-stable orderings. Changing the answer list changes future dailies, so
// regenerate words.generated.ts deliberately (see README).
const DAILY_POOLS: Record<number, readonly string[]> = Object.fromEntries(
  DAILY_LENGTHS.map((n) => {
    const pool = (ANSWERS[n] ?? []).filter((a) => a.tier <= 2).map((a) => a.word);
    return [n, shuffle(pool, seededRng(0x5eed + n))];
  }),
);

export function dailyWords(day: number): string[] {
  return DAILY_LENGTHS.map((n) => {
    const pool = DAILY_POOLS[n] ?? [];
    const i = (((day - 1) % pool.length) + pool.length) % pool.length;
    return pool[i] as string;
  });
}

const practiceCache = new Map<number, readonly string[]>();

/** Endless practice: every answer, in an order fixed by `seed`. */
export function practiceWord(seed: number, index: number): string {
  let order = practiceCache.get(seed);
  if (!order) {
    order = shuffle(ALL_ANSWERS, seededRng(seed));
    practiceCache.set(seed, order);
  }
  return order[index % order.length] as string;
}

export function wordAt(mode: Mode, key: number, index: number): string | null {
  if (mode === 'daily') return dailyWords(key)[index] ?? null;
  return practiceWord(key, index);
}

/** Seed for the scramble of a daily word, so everyone sees the same starting board. */
export function dailyPuzzleSeed(day: number, index: number): number {
  return day * 31 + index * 7919;
}
