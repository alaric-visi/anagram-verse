import { describe, it, expect } from 'vitest';
import { Game } from '../src/game/game';
import { recordDaily, loadHistory, saveHistory, type History, type DailyRecord } from '../src/game/history';
import { computeStats } from '../src/game/stats';
import { shareText } from '../src/game/share';
import { sync, memStore } from './helpers';

const rec = (day: number, score = 20, archive = false): DailyRecord => ({
  day, score, max: 25, archive,
  words: [5, 6, 7, 8, 9].map((length, i) => ({ length, solved: i !== 4, guesses: (i % 3) + 1, reveals: 0, points: 3 })),
});
const hist = (...rs: DailyRecord[]): History => Object.fromEntries(rs.map((r) => [r.day, r]));

function playDaily(key: number, mistakes = false): Game {
  const g = new Game({ mode: 'daily', key, schedule: sync });
  for (let w = 0; w < 5; w++) {
    if (mistakes && w === 0) g.skip();
    else {
      const t = g.snapshot.puzzle.target;
      for (let i = 0; i < t.length; i++) {
        if (g.snapshot.puzzle.slots[i]) continue;
        if (g.snapshot.cursor !== i) g.setCursor(i);
        g.typeLetter(t[i] as string);
      }
      g.check();
    }
  }
  return g;
}

describe('history', () => {
  it('records a finished daily once; archive replays never overwrite', () => {
    const g = playDaily(12);
    const h1 = recordDaily({}, g.snapshot, g.maxScore, false);
    expect(h1[12]).toMatchObject({ day: 12, score: 25, max: 25, archive: false });
    expect(recordDaily(h1, g.snapshot, 25, false)).toBe(h1);
    expect(recordDaily(h1, g.snapshot, 25, true)).toBe(h1);
    const h2 = recordDaily({}, g.snapshot, 25, true);
    expect(h2[12]!.archive).toBe(true);
  });

  it('ignores unfinished games and practice', () => {
    const g = new Game({ mode: 'daily', key: 3, schedule: sync });
    expect(recordDaily({}, g.snapshot, 25, false)).toEqual({});
  });

  it('round-trips through storage and drops junk', () => {
    const store = memStore();
    saveHistory(store, hist(rec(1), rec(2)));
    expect(Object.keys(loadHistory(store))).toEqual(['1', '2']);
    store.setItem('anagram-verse:history:v1', '{"5":{"day":6,"words":[]}}');
    expect(loadHistory(store)).toEqual({});
  });
});

describe('stats', () => {
  it('counts streaks on consecutive on-the-day plays, ignoring archive', () => {
    const h = hist(rec(1), rec(2), rec(3), rec(5, 25, true), rec(6), rec(7), rec(8));
    const s = computeStats(h, 9); // today (9) not played yet: streak still alive
    expect(s.currentStreak).toBe(3);
    expect(s.bestStreak).toBe(3);
    expect(computeStats(h, 10).currentStreak).toBe(0);
    expect(s.played).toBe(7);
  });

  it('builds the guess distribution and solve rate', () => {
    const s = computeStats(hist(rec(1), rec(2)), 2);
    expect(s.distribution).toEqual({ 1: 4, 2: 2, 3: 2, 4: 0, X: 2 });
    expect(s.solveRate).toBe(80);
    expect(s.averageScore).toBe(20);
  });

  it('is all zeros with no history', () => {
    expect(computeStats({}, 5)).toMatchObject({ played: 0, currentStreak: 0, bestStreak: 0, solveRate: 0 });
  });
});

describe('share text', () => {
  it('is spoiler-free and shows guesses per word', () => {
    const g = playDaily(14, true);
    const text = shareText(g.snapshot, g.maxScore, 'https://example.com/');
    const lines = text.split('\n');
    expect(lines[0]).toBe(`Anagram Verse #14 · ${g.snapshot.score}/25`);
    expect(lines[1]).toBe('5  ✕');
    expect(lines.slice(2, 6)).toEqual(['6  ◆', '7  ◆', '8  ◆', '9  ◆']);
    expect(lines[6]).toBe('https://example.com/');
    for (const r of g.snapshot.results) expect(text).not.toContain(r.word);
  });
});
