import { describe, it, expect } from 'vitest';
import { seededRng } from '../src/game/random';
import { ANSWERS, ALL_ANSWERS, LENGTHS, acceptedFor, isAnswer } from '../src/data/words';
import {
  createPuzzle, scramble, pickSpacedPositions, placeAt, placeLetter, moveTile, shuffleSource,
  removeAt, removeLast, clearPlaced, isCorrect, currentGuess, usedSourceIndices,
  applyGuessFeedback, revealOne, solvedBoard, unlockedPositions, prefillFor, basePoints, pointsFor,
  type Puzzle,
} from '../src/game/puzzle';
import { fillWith } from './helpers';

describe('word data', () => {
  it('has thousands of unique, upper-case answers for every length', () => {
    for (const n of LENGTHS) {
      const list = ANSWERS[n] ?? [];
      expect(list.length).toBeGreaterThan(800);
      for (const a of list) {
        expect(a.word).toMatch(new RegExp(`^[A-Z]{${n}}$`));
        expect([1, 2, 3]).toContain(a.tier);
      }
    }
    expect(new Set(ALL_ANSWERS).size).toBe(ALL_ANSWERS.length);
  });

  it('drops names, obvious inflections and the old list’s problem words', () => {
    for (const w of ['BOSTON', 'BRISTOL', 'COREY', 'ACCEPTED', 'ACHIEVED', 'HOTTER', 'MAXIMISE', 'VICTORIA']) {
      expect(isAnswer(w), w).toBe(false);
    }
  });

  it('accepts same-letter alternatives', () => {
    expect(acceptedFor('TRIANGLE').has('INTEGRAL')).toBe(true);
    expect(acceptedFor('TRIANGLE').has('TRIANGEL')).toBe(false);
  });
});

describe('puzzle generation', () => {
  it('scramble never returns the word itself', () => {
    const rng = seededRng(1);
    for (const w of ALL_ANSWERS.slice(0, 2000)) expect(scramble(w, rng).join('')).not.toBe(w);
  });

  it('locks 1 letter for 5-6 letter words and 2 non-adjacent letters for longer words', () => {
    const rng = seededRng(2);
    for (const w of ALL_ANSWERS.filter((_, i) => i % 7 === 0)) {
      const p = createPuzzle(w, rng);
      const filled = p.slots.flatMap((s, i) => (s ? [i] : []));
      expect(filled).toHaveLength(prefillFor(w.length));
      if (filled.length === 2) expect((filled[1] as number) - (filled[0] as number)).toBeGreaterThan(1);
      for (const i of filled) expect(p.slots[i]).toMatchObject({ letter: w[i], locked: true, via: 'given' });
      expect([...p.source].sort().join('')).toBe([...w].sort().join(''));
    }
  });

  it('pickSpacedPositions always spaces picks', () => {
    const rng = seededRng(3);
    for (let n = 0; n < 500; n++) {
      const [a, b] = pickSpacedPositions(8, 2, rng);
      expect((b as number) - (a as number)).toBeGreaterThan(1);
    }
  });
});

describe('editing', () => {
  const p = createPuzzle('TRIANGLE', seededRng(4));
  const freeSlots = (q: Puzzle) => q.slots.flatMap((s, i) => (s ? [] : [i]));
  const freeTiles = (q: Puzzle) => { const u = usedSourceIndices(q); return q.source.flatMap((_, i) => (u.has(i) ? [] : [i])); };

  it('places at a given slot or the first empty one, never reusing a tile', () => {
    const [t0, t1] = freeTiles(p);
    const q = placeLetter(p, t0 as number);
    expect(q.slots[freeSlots(p)[0] as number]?.srcIdx).toBe(t0);
    expect(placeLetter(q, t0 as number)).toBe(q);
    const r = placeLetter(q, t1 as number, freeSlots(q)[3] as number);
    expect(r.slots[freeSlots(q)[3] as number]?.srcIdx).toBe(t1);
  });

  it('dropping onto a filled slot sends the old letter back', () => {
    const slot = freeSlots(p)[0] as number;
    const [a, b] = freeTiles(p);
    const q = placeAt(placeAt(p, a as number, slot), b as number, slot);
    expect(q.slots[slot]?.srcIdx).toBe(b);
    expect(usedSourceIndices(q).has(a as number)).toBe(false);
  });

  it('swaps placed tiles but never moves locked ones', () => {
    const [s0, s1, s2] = freeSlots(p);
    const [a, b] = freeTiles(p);
    const q = placeAt(placeAt(p, a as number, s0 as number), b as number, s1 as number);
    const sw = moveTile(q, s0 as number, s1 as number);
    expect(sw.slots[s0 as number]).toEqual(q.slots[s1 as number]);
    expect(sw.slots[s1 as number]).toEqual(q.slots[s0 as number]);
    const locked = p.slots.findIndex((s) => s?.locked);
    expect(moveTile(q, locked, s2 as number)).toBe(q);
    expect(moveTile(q, s0 as number, locked)).toBe(q);
    expect(removeAt(q, locked)).toBe(q);
  });

  it('clear and backspace keep locked letters', () => {
    const full = fillWith(p);
    expect(clearPlaced(full).slots.filter(Boolean)).toHaveLength(2);
    let q = full;
    for (let i = 0; i < 10; i++) q = removeLast(q);
    expect(q.slots.filter(Boolean)).toHaveLength(2);
  });

  it('shuffling the tray keeps placed letters attached to their tiles', () => {
    const q = fillWith(p);
    const s = shuffleSource(q, seededRng(7));
    expect(s.source).not.toEqual(q.source);
    for (const slot of s.slots) if (slot) expect(s.source[slot.srcIdx]).toBe(slot.letter);
    expect(currentGuess(s)).toBe(currentGuess(q));
  });
});

describe('guess feedback and reveal', () => {
  it('locks letters in the right place and returns the rest to the tray', () => {
    const p = createPuzzle('TRIANGLE', seededRng(8));
    // A wrong arrangement that keeps the locked letters and gets some others right.
    const guess = fillWith(p);
    const open = unlockedPositions(guess);
    const [x, y] = open as [number, number];
    const wrong = moveTile(guess, x, y); // swap two letters → those two are wrong
    const { puzzle, found } = applyGuessFeedback(wrong);
    const expectedFound = open.filter((i) => i !== x && i !== y && wrong.slots[i]?.letter === 'TRIANGLE'[i]);
    expect(found.sort()).toEqual(expectedFound.sort());
    for (const i of found) expect(puzzle.slots[i]).toMatchObject({ locked: true, via: 'found' });
    expect(puzzle.slots[x]).toBeNull();
    expect(puzzle.slots[y]).toBeNull();
  });

  it('reveal locks a correct letter, even if its tile is in use, and never finishes the word', () => {
    for (let seed = 0; seed < 200; seed++) {
      let p = fillWith(createPuzzle('ABSOLUTE', seededRng(seed)), 'ABSOLUTE');
      p = moveTile(p, unlockedPositions(p)[0] as number, unlockedPositions(p)[1] as number); // scramble a bit
      const rng = seededRng(seed + 1);
      while (true) {
        const r = revealOne(p, rng);
        if (!r) break;
        expect(r.puzzle.slots[r.pos]).toMatchObject({ letter: 'ABSOLUTE'[r.pos], locked: true, via: 'revealed' });
        const used = r.puzzle.slots.filter((s) => s !== null).map((s) => s!.srcIdx);
        expect(new Set(used).size).toBe(used.length);
        p = r.puzzle;
      }
      expect(unlockedPositions(p)).toHaveLength(1);
    }
  });

  it('solvedBoard shows the answer', () => {
    const p = createPuzzle('TRIANGLE', seededRng(9));
    expect(currentGuess(solvedBoard(p))).toBe('TRIANGLE');
  });

  it('accepts alternatives that fit the board', () => {
    const p: Puzzle = { target: 'TRIANGLE', source: [...'TRIANGLE'], slots: Array(8).fill(null) };
    expect(isCorrect(fillWith(p, 'INTEGRAL'), acceptedFor('TRIANGLE'))).toBe(true);
    expect(isCorrect(fillWith(p, 'TRIANGEL'), acceptedFor('TRIANGLE'))).toBe(false);
  });
});

describe('scoring', () => {
  it('base is length − 2; extra guesses and reveals cost 1; floor of 1', () => {
    expect([5, 6, 7, 8, 9].map(basePoints)).toEqual([3, 4, 5, 6, 7]);
    expect(pointsFor(8, 1, 0)).toBe(6);
    expect(pointsFor(8, 2, 1)).toBe(4);
    expect(pointsFor(5, 4, 3)).toBe(1);
  });
});
