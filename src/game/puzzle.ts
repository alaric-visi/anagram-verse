import { shuffle, defaultRng, type Rng } from './random';

/** A letter sitting in an answer slot. `srcIdx` points back into `Puzzle.source`. */
/** Why a letter is locked: given at the start, found by a guess, or bought with Reveal. */
export type LockReason = 'given' | 'found' | 'revealed';

export interface PlacedLetter {
  readonly letter: string;
  readonly srcIdx: number;
  /** Locked letters are known correct and cannot be removed. */
  readonly locked: boolean;
  readonly via?: LockReason;
}

export type Slot = PlacedLetter | null;

export interface Puzzle {
  readonly target: string;
  /** The scrambled letters, in display order. */
  readonly source: readonly string[];
  readonly slots: readonly Slot[];
}

/** Letters locked in place at the start: one for short words, two for long ones. */
export function prefillFor(length: number): number {
  return length <= 6 ? 1 : 2;
}

/** Wrong guesses allowed per word; the next wrong one ends the word. */
export const MAX_GUESSES = 4;

/** Scramble a word, guaranteeing the result differs from the word (when that is possible). */
export function scramble(word: string, rng: Rng = defaultRng): string[] {
  const letters = word.split('');
  if (new Set(letters).size < 2) return letters;
  let out = shuffle(letters, rng);
  for (let tries = 0; out.join('') === word && tries < 100; tries++) {
    out = shuffle(letters, rng);
  }
  return out;
}

/** Pick `count` distinct positions in [0, length) with no two adjacent. Sorted ascending. */
export function pickSpacedPositions(length: number, count: number, rng: Rng = defaultRng): number[] {
  for (let tries = 0; tries < 100; tries++) {
    const picks = shuffle([...Array(length).keys()], rng).slice(0, count).sort((a, b) => a - b);
    const spaced = picks.every((p, i) => i === 0 || p - (picks[i - 1] as number) > 1);
    if (spaced) return picks;
  }
  // Deterministic fallback: every other slot.
  return [...Array(count).keys()].map((i) => i * 2);
}

export function createPuzzle(word: string, rng: Rng = defaultRng, prefill = prefillFor(word.length)): Puzzle {
  const target = word.toUpperCase();
  const source = scramble(target, rng);
  const slots: Slot[] = new Array<Slot>(target.length).fill(null);
  const used = new Set<number>();

  for (const pos of pickSpacedPositions(target.length, prefill, rng)) {
    const letter = target[pos] as string;
    const srcIdx = source.findIndex((l, i) => l === letter && !used.has(i));
    if (srcIdx === -1) continue;
    slots[pos] = { letter, srcIdx, locked: true, via: 'given' };
    used.add(srcIdx);
  }
  return { target, source, slots };
}

export function usedSourceIndices(p: Puzzle): Set<number> {
  return new Set(p.slots.filter((s): s is PlacedLetter => s !== null).map((s) => s.srcIdx));
}

export function isFull(p: Puzzle): boolean {
  return p.slots.every((s) => s !== null);
}

export function currentGuess(p: Puzzle): string {
  return p.slots.map((s) => s?.letter ?? '').join('');
}

export function firstEmpty(p: Puzzle): number {
  return p.slots.findIndex((s) => s === null);
}

/** Next empty slot strictly after `pos`, or null. Used to advance the cursor while typing. */
export function nextEmptyAfter(p: Puzzle, pos: number): number | null {
  for (let i = pos + 1; i < p.slots.length; i++) if (p.slots[i] === null) return i;
  return null;
}

/** Put scrambled tile `srcIdx` into slot `pos`. A player-placed letter already there goes back to the tray. */
export function placeAt(p: Puzzle, srcIdx: number, pos: number): Puzzle {
  if (usedSourceIndices(p).has(srcIdx)) return p;
  const letter = p.source[srcIdx];
  if (letter === undefined || pos < 0 || pos >= p.slots.length) return p;
  if (p.slots[pos]?.locked) return p;
  const slots = [...p.slots];
  slots[pos] = { letter, srcIdx, locked: false };
  return { ...p, slots };
}

/** Move a scrambled letter into `pos` if given, otherwise the first empty slot. */
export function placeLetter(p: Puzzle, srcIdx: number, pos: number | null = null): Puzzle {
  const target = pos ?? firstEmpty(p);
  return target === -1 ? p : placeAt(p, srcIdx, target);
}

/** Move a placed tile to another slot: swaps with a placed tile, or moves into an empty one. */
export function moveTile(p: Puzzle, from: number, to: number): Puzzle {
  const a = p.slots[from];
  const b = p.slots[to];
  if (from === to || !a || a.locked || b === undefined || b?.locked) return p;
  const slots = [...p.slots];
  slots[to] = a;
  slots[from] = b;
  return { ...p, slots };
}

/** Reorder the scrambled tray (keeping placed tiles pointing at the right letters). */
export function shuffleSource(p: Puzzle, rng: Rng = defaultRng): Puzzle {
  const n = p.source.length;
  let perm = shuffle([...Array(n).keys()], rng);
  for (let t = 0; t < 20 && perm.every((v, i) => v === i); t++) perm = shuffle(perm, rng);
  const source = perm.map((i) => p.source[i] as string);
  const newIndexOf = new Map(perm.map((oldIdx, newIdx) => [oldIdx, newIdx]));
  const slots = p.slots.map((s) => (s ? { ...s, srcIdx: newIndexOf.get(s.srcIdx) as number } : s));
  return { ...p, source, slots };
}

/** Place the first unused scrambled tile matching `letter` (keyboard input). */
export function findUnusedSource(p: Puzzle, letter: string): number {
  const used = usedSourceIndices(p);
  return p.source.findIndex((l, i) => l === letter.toUpperCase() && !used.has(i));
}

export function placeByLetter(p: Puzzle, letter: string, pos: number | null = null): Puzzle {
  const srcIdx = findUnusedSource(p, letter);
  return srcIdx === -1 ? p : placeLetter(p, srcIdx, pos);
}

export function removeAt(p: Puzzle, pos: number): Puzzle {
  const slot = p.slots[pos];
  if (!slot || slot.locked) return p;
  const slots = [...p.slots];
  slots[pos] = null;
  return { ...p, slots };
}

/** Index of the right-most player-placed letter at or before `before` (default: end), or -1. */
export function lastPlaced(p: Puzzle, before = p.slots.length - 1): number {
  for (let i = Math.min(before, p.slots.length - 1); i >= 0; i--) {
    const s = p.slots[i];
    if (s && !s.locked) return i;
  }
  return -1;
}

/** Remove the right-most player-placed letter (keyboard Backspace). */
export function removeLast(p: Puzzle): Puzzle {
  const i = lastPlaced(p);
  return i === -1 ? p : removeAt(p, i);
}

/** Clear every player-placed letter, keeping the locked hints and the current scramble. */
export function clearPlaced(p: Puzzle): Puzzle {
  return { ...p, slots: p.slots.map((s) => (s?.locked ? s : null)) };
}

/** A guess is correct if it is any accepted word (the target or a same-letter alternative). */
export function isCorrect(p: Puzzle, accepted: ReadonlySet<string>): boolean {
  if (!isFull(p)) return false;
  const guess = currentGuess(p);
  return guess === p.target || accepted.has(guess);
}

export function unlockedPositions(p: Puzzle): number[] {
  return p.slots.flatMap((s, i) => (s?.locked ? [] : [i]));
}

/**
 * After a wrong guess: letters in the right place lock (teal, "found"); the rest go back
 * to the tray. Returns the new puzzle and the positions that were newly found.
 */
export function applyGuessFeedback(p: Puzzle): { puzzle: Puzzle; found: number[] } {
  const found: number[] = [];
  const slots = p.slots.map((s, i) => {
    if (!s || s.locked) return s;
    if (s.letter === p.target[i]) {
      found.push(i);
      return { ...s, locked: true, via: 'found' as const };
    }
    return null;
  });
  return { puzzle: { ...p, slots }, found };
}

/**
 * Lock one more correct letter. Picks a random unlocked position, takes a matching tile
 * from the tray (or from wherever the player put it), and bumps anything in the way back
 * to the tray. Refuses when only one unlocked slot is left, so Reveal never solves the word.
 */
export function revealOne(p: Puzzle, rng: Rng = defaultRng): { puzzle: Puzzle; pos: number } | null {
  const open = unlockedPositions(p);
  if (open.length < 2) return null;
  const pos = open[Math.floor(rng() * open.length)] as number;
  const letter = p.target[pos] as string;
  const slots = [...p.slots];
  if (slots[pos]) slots[pos] = null; // send the occupant back

  const usedNow = new Set(slots.filter((s): s is PlacedLetter => s !== null).map((s) => s.srcIdx));
  let srcIdx = p.source.findIndex((l, i) => l === letter && !usedNow.has(i));
  if (srcIdx === -1) {
    // Every matching tile sits in some other (unlocked) slot: pull one out.
    const from = slots.findIndex((s) => s !== null && !s.locked && s.letter === letter);
    if (from === -1) return null;
    srcIdx = (slots[from] as PlacedLetter).srcIdx;
    slots[from] = null;
  }
  slots[pos] = { letter, srcIdx, locked: true, via: 'revealed' };
  return { puzzle: { ...p, slots }, pos };
}

/** Fill the board with the answer (after running out of guesses or skipping). */
export function solvedBoard(p: Puzzle): Puzzle {
  const used = new Set<number>();
  const slots = [...p.target].map((_, i) => {
    const keep = p.slots[i];
    if (keep?.locked) {
      used.add(keep.srcIdx);
      return keep;
    }
    return null;
  });
  const filled = slots.map((s, i) => {
    if (s) return s;
    const letter = p.target[i] as string;
    const srcIdx = p.source.findIndex((l, j) => l === letter && !used.has(j));
    used.add(srcIdx);
    return { letter, srcIdx, locked: true, via: 'revealed' as const };
  });
  return { ...p, slots: filled };
}

/** Points available for a word: 3 for 5 letters … 7 for 9 letters. */
export function basePoints(length: number): number {
  return Math.max(1, length - 2);
}

/** Solving scores the base, minus 1 per extra guess and per reveal, never below 1. */
export function pointsFor(length: number, guessesUsed: number, reveals: number): number {
  return Math.max(1, basePoints(length) - Math.max(0, guessesUsed - 1) - reveals);
}
