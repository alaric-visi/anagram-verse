import { describe, it, expect } from 'vitest';
import { seededRng } from '../src/game/random';
import { Game } from '../src/game/game';
import { dailyWords, dayNumber, wordAt, practiceWord, DAILY_LENGTHS } from '../src/game/modes';
import { ANSWERS } from '../src/data/words';
import { MAX_GUESSES, unlockedPositions, usedSourceIndices } from '../src/game/puzzle';
import { loadGame, saveGame, isValidState } from '../src/game/storage';
import { sync, memStore } from './helpers';

const solveCurrent = (g: Game, word = g.snapshot.puzzle.target) => {
  g.clear();
  for (let i = 0; i < word.length; i++) {
    if (g.snapshot.puzzle.slots[i]) continue;
    if (g.snapshot.cursor !== i) g.setCursor(i);
    g.typeLetter(word[i] as string);
  }
};
const wrongGuess = (g: Game) => {
  // Fill unlocked slots in tray order (almost always wrong), then check.
  g.clear();
  const used = usedSourceIndices(g.snapshot.puzzle);
  g.snapshot.puzzle.source.forEach((_, i) => { if (!used.has(i)) g.pick(i); });
  g.check();
};

describe('modes', () => {
  it('daily: five words of 5..9 letters, the same for a given day, varying across days', () => {
    const d = dailyWords(10);
    expect(d.map((w) => w.length)).toEqual([...DAILY_LENGTHS]);
    expect(dailyWords(10)).toEqual(d);
    expect(dailyWords(11)).not.toEqual(d);
    // Daily words come from the easier two tiers.
    for (const w of d) expect((ANSWERS[w.length] ?? []).find((a) => a.word === w)!.tier).toBeLessThanOrEqual(2);
  });

  it('daily words do not repeat for a long stretch', () => {
    const seen = new Set<string>();
    for (let day = 1; day <= 300; day++) for (const w of dailyWords(day)) {
      expect(seen.has(w)).toBe(false);
      seen.add(w);
    }
  });

  it('day numbers count local calendar days from 1 Dec 2026', () => {
    expect(dayNumber(new Date(2026, 11, 1, 0, 1))).toBe(1);
    expect(dayNumber(new Date(2026, 11, 1, 23, 59))).toBe(1);
    expect(dayNumber(new Date(2026, 11, 6, 12))).toBe(6);
    expect(dayNumber(new Date(2027, 2, 28, 12))).toBe(dayNumber(new Date(2027, 2, 27, 12)) + 1); // DST change
  });

  it('practice is endless and seed-stable', () => {
    expect(practiceWord(42, 5)).toBe(practiceWord(42, 5));
    expect(wordAt('practice', 42, 100000)).toBeTypeOf('string');
    expect(wordAt('daily', 3, 5)).toBeNull();
  });

  it('everyone gets the same daily board', () => {
    const a = new Game({ mode: 'daily', key: 7, rng: seededRng(1), schedule: sync });
    const b = new Game({ mode: 'daily', key: 7, rng: seededRng(99), schedule: sync });
    expect(a.snapshot.puzzle).toEqual(b.snapshot.puzzle);
  });
});

describe('turns', () => {
  it('a first-try solve scores the full base and moves on', () => {
    const g = new Game({ mode: 'daily', key: 3, schedule: sync });
    const word = g.snapshot.puzzle.target;
    solveCurrent(g);
    g.check();
    expect(g.snapshot.results[0]).toMatchObject({ word, solved: true, guesses: 1, points: word.length - 2 });
    expect(g.snapshot.index).toBe(1);
  });

  it('wrong guesses lock found letters, count down, and the 4th miss ends the word with 0', () => {
    const g = new Game({ mode: 'practice', key: 5, schedule: sync });
    const first = g.snapshot.puzzle.target;
    for (let i = 1; i < MAX_GUESSES; i++) {
      const before = unlockedPositions(g.snapshot.puzzle).length;
      wrongGuess(g);
      if (g.snapshot.index !== 0) return; // tray order happened to be right; fine
      expect(g.snapshot.misses).toBe(i);
      expect(g.guessesLeft).toBe(MAX_GUESSES - i);
      expect(unlockedPositions(g.snapshot.puzzle).length).toBeLessThanOrEqual(before);
      for (const s of g.snapshot.puzzle.slots) if (s) expect(s.locked).toBe(true);
    }
    // If feedback has filled in all but one slot, the final "wrong" fill is actually right.
    wrongGuess(g);
    const r = g.snapshot.results[0]!;
    expect(r.word).toBe(first);
    if (!r.solved) expect(r.points).toBe(0);
    expect(g.snapshot.index).toBe(1);
  });

  it('reveals cost a point each', () => {
    const g = new Game({ mode: 'daily', key: 4, rng: seededRng(4), schedule: sync });
    const len = g.snapshot.puzzle.target.length;
    g.reveal();
    g.reveal();
    expect(g.snapshot.reveals).toBe(2);
    solveCurrent(g);
    g.check();
    expect(g.snapshot.results[0]!.points).toBe(len - 2 - 2);
  });

  it('the daily run finishes after five words; max score is 25', () => {
    const g = new Game({ mode: 'daily', key: 9, schedule: sync });
    expect(g.maxScore).toBe(25);
    for (let i = 0; i < 5; i++) {
      solveCurrent(g);
      g.check();
    }
    expect(g.snapshot.phase).toBe('finished');
    expect(g.snapshot.score).toBe(25);
  });

  it('skip records a 0 and shows the answer', () => {
    const g = new Game({ mode: 'practice', key: 1, schedule: () => {} });
    const w = g.snapshot.puzzle.target;
    g.skip();
    expect(g.snapshot.feedback).toEqual({ kind: 'skipped', word: w });
    expect(g.snapshot.puzzle.slots.map((s) => s?.letter).join('')).toBe(w);
    expect(g.snapshot.results[0]).toMatchObject({ solved: false, points: 0 });
  });

  it('cursor editing: aim, fill, and refill a gap', () => {
    const g = new Game({ mode: 'practice', key: 11, schedule: sync });
    const open = unlockedPositions(g.snapshot.puzzle);
    g.setCursor(open[1] as number);
    const t = g.snapshot.puzzle.target;
    g.typeLetter(t[open[1] as number] as string);
    expect(g.snapshot.puzzle.slots[open[1] as number]?.letter).toBe(t[open[1] as number]);
    expect(g.snapshot.cursor).toBe(open[2] ?? null);
    g.remove(open[1] as number);
    expect(g.snapshot.cursor).toBe(open[1]);
    const locked = g.snapshot.puzzle.slots.findIndex((s) => s?.locked);
    g.setCursor(locked);
    expect(g.snapshot.cursor).toBe(open[1]);
  });
});

describe('persistence', () => {
  it('round-trips mid-word and resumes', () => {
    const store = memStore();
    const g = new Game({ mode: 'practice', key: 21, rng: seededRng(8), schedule: sync });
    g.subscribe((s) => saveGame(store, s));
    wrongGuess(g);
    g.reveal();
    const restored = loadGame(store, 'practice');
    expect(restored).toEqual(g.snapshot);
    const g2 = new Game({ mode: 'practice', key: 21, initial: restored, schedule: sync });
    expect(g2.snapshot).toEqual(g.snapshot);
  });

  it("ignores yesterday's daily and a save from the other mode", () => {
    const old = new Game({ mode: 'daily', key: 4, schedule: sync });
    const g = new Game({ mode: 'daily', key: 5, initial: old.snapshot, schedule: sync });
    expect(g.snapshot.key).toBe(5);
    expect(isValidState(old.snapshot, 'practice')).toBe(false);
  });

  it('a save taken mid-transition resumes on the next word', () => {
    const g = new Game({ mode: 'daily', key: 2, schedule: () => {} });
    g.skip();
    const g2 = new Game({ mode: 'daily', key: 2, initial: JSON.parse(JSON.stringify(g.snapshot)), schedule: sync });
    expect(g2.snapshot.phase).toBe('playing');
    expect(g2.snapshot.index).toBe(1);
  });

  it('rejects corrupt or tampered saves', () => {
    const store = memStore();
    store.setItem('anagram-verse:daily:v2', '{nope');
    expect(loadGame(store, 'daily')).toBeNull();
    const g = new Game({ mode: 'daily', key: 6, schedule: sync });
    const swapped = JSON.parse(JSON.stringify(g.snapshot));
    swapped.puzzle.target = 'ZZZZZ';
    expect(isValidState(swapped, 'daily')).toBe(false);
    const wrongWord = JSON.parse(JSON.stringify(g.snapshot));
    wrongWord.index = 1;
    expect(isValidState(wrongWord, 'daily')).toBe(false);
  });
});
