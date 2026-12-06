import type { GameState } from './game';
import type { KeyValueStore } from './storage';

/** One finished daily set, kept forever (it's small) for stats and the archive. */
export interface DailyRecord {
  readonly day: number;
  readonly score: number;
  readonly max: number;
  readonly words: readonly {
    readonly length: number;
    readonly solved: boolean;
    readonly guesses: number;
    readonly reveals: number;
    readonly points: number;
  }[];
  /** Played later from the archive: shown in stats but never counts toward streaks. */
  readonly archive: boolean;
}

export type History = Readonly<Record<number, DailyRecord>>;

const KEY = 'anagram-verse:history:v1';

export function loadHistory(store: KeyValueStore | null): History {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DailyRecord>;
    const out: Record<number, DailyRecord> = {};
    for (const [k, r] of Object.entries(parsed)) {
      if (r && Number.isInteger(r.day) && String(r.day) === k && Array.isArray(r.words)) out[r.day] = r;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveHistory(store: KeyValueStore | null, history: History): void {
  try {
    store?.setItem(KEY, JSON.stringify(history));
  } catch {
    /* ignore */
  }
}

/** Add a finished daily. An on-the-day result is never replaced; an archive replay never overwrites anything. */
export function recordDaily(history: History, state: GameState, max: number, archive: boolean): History {
  if (state.mode !== 'daily' || state.phase !== 'finished') return history;
  const existing = history[state.key];
  if (existing && (archive || !existing.archive)) return history;
  const record: DailyRecord = {
    day: state.key,
    score: state.score,
    max,
    archive,
    words: state.results.map((r) => ({
      length: r.word.length,
      solved: r.solved,
      guesses: r.guesses,
      reveals: r.reveals,
      points: r.points,
    })),
  };
  return { ...history, [state.key]: record };
}
