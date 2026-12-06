import { acceptedFor } from '../data/words';
import { defaultRng, seededRng, type Rng } from './random';
import { wordAt, dailyPuzzleSeed, DAILY_LENGTHS, type Mode } from './modes';
import {
  createPuzzle,
  placeLetter,
  placeAt,
  findUnusedSource,
  removeAt,
  lastPlaced,
  moveTile,
  shuffleSource,
  clearPlaced,
  firstEmpty,
  nextEmptyAfter,
  isFull,
  isCorrect,
  applyGuessFeedback,
  revealOne,
  solvedBoard,
  unlockedPositions,
  basePoints,
  pointsFor,
  currentGuess,
  MAX_GUESSES,
  type Puzzle,
} from './puzzle';

export type Phase = 'playing' | 'transition' | 'finished';

export type Feedback =
  | { kind: 'none' }
  | { kind: 'correct'; points: number; perfect: boolean; word: string }
  | { kind: 'incorrect'; found: number; left: number }
  | { kind: 'incomplete' }
  | { kind: 'full' }
  | { kind: 'revealed' }
  | { kind: 'failed'; word: string }
  | { kind: 'skipped'; word: string };

export interface WordResult {
  readonly word: string;
  /** What the player entered (may be an accepted alternative), or null if not solved. */
  readonly answer: string | null;
  readonly solved: boolean;
  /** Checks made on this word, including the winning one. */
  readonly guesses: number;
  readonly reveals: number;
  readonly points: number;
  readonly max: number;
}

export interface GameState {
  readonly mode: Mode;
  /** Daily: the day number. Practice: the shuffle seed. */
  readonly key: number;
  readonly index: number;
  readonly score: number;
  readonly puzzle: Puzzle;
  /** Slot the next letter goes into; null means "first empty slot". */
  readonly cursor: number | null;
  /** Wrong checks on the current word. */
  readonly misses: number;
  readonly reveals: number;
  readonly feedback: Feedback;
  readonly results: readonly WordResult[];
  readonly phase: Phase;
  /** Increments on each wrong check so the UI can replay a shake animation. */
  readonly wrongCount: number;
}

export interface GameOptions {
  mode: Mode;
  /** Daily: day number. Practice: seed. */
  key: number;
  rng?: Rng;
  /** A saved state to resume from (see storage.ts). */
  initial?: GameState | null;
  /** Delay before moving on after a word ends, in ms. */
  correctDelayMs?: number;
  failDelayMs?: number;
  schedule?: (fn: () => void, ms: number) => void;
}

type Listener = (state: GameState) => void;

export class Game {
  readonly mode: Mode;
  private state: GameState;
  private readonly listeners = new Set<Listener>();
  private readonly rng: Rng;
  private readonly correctDelayMs: number;
  private readonly failDelayMs: number;
  private readonly schedule: (fn: () => void, ms: number) => void;

  constructor(opts: GameOptions) {
    this.mode = opts.mode;
    this.rng = opts.rng ?? defaultRng;
    this.correctDelayMs = opts.correctDelayMs ?? 1100;
    this.failDelayMs = opts.failDelayMs ?? 1800;
    this.schedule = opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms));

    const initial = opts.initial;
    if (initial && initial.mode === opts.mode && initial.key === opts.key) {
      this.state = initial;
      // A save taken mid-transition resumes on the next word.
      if (initial.phase === 'transition') this.advance();
    } else {
      this.state = this.freshState(opts.key);
    }
  }

  get snapshot(): GameState {
    return this.state;
  }

  /** Words in a run, or null for endless practice. */
  get total(): number | null {
    return this.mode === 'daily' ? DAILY_LENGTHS.length : null;
  }

  /** Best possible score for the run so far (daily: the whole set). */
  get maxScore(): number {
    if (this.mode === 'daily') return DAILY_LENGTHS.reduce((a, n) => a + basePoints(n), 0);
    return this.state.results.reduce((a, r) => a + r.max, 0);
  }

  get guessesLeft(): number {
    return MAX_GUESSES - this.state.misses;
  }

  get canReveal(): boolean {
    return this.state.phase === 'playing' && unlockedPositions(this.state.puzzle).length >= 2;
  }

  /** Where the next letter will land, for highlighting. */
  get target(): number | null {
    const { cursor, puzzle } = this.state;
    if (cursor !== null) return cursor;
    const i = firstEmpty(puzzle);
    return i === -1 ? null : i;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  // ---------- editing ----------

  /** Place a tray tile at the cursor (or first empty slot). */
  pick(srcIdx: number): void {
    if (this.state.phase !== 'playing') return;
    const { puzzle, cursor } = this.state;
    if (cursor === null && isFull(puzzle)) {
      this.set({ feedback: { kind: 'full' } });
      return;
    }
    const pos = cursor ?? firstEmpty(puzzle);
    const next = placeLetter(puzzle, srcIdx, pos);
    if (next === puzzle) return;
    this.commit(next, nextEmptyAfter(next, pos));
  }

  typeLetter(letter: string): void {
    const srcIdx = findUnusedSource(this.state.puzzle, letter);
    if (srcIdx !== -1) this.pick(srcIdx);
  }

  /** Remove a placed letter; the cursor moves into the gap so the next letter fills it. */
  remove(pos: number): void {
    const next = removeAt(this.state.puzzle, pos);
    if (next !== this.state.puzzle) this.commit(next, pos);
  }

  backspace(): void {
    const { puzzle, cursor } = this.state;
    // Delete the letter just before the cursor (like a text field), else the last one.
    const pos = cursor === null ? -1 : lastPlaced(puzzle, cursor - 1);
    const at = pos === -1 ? lastPlaced(puzzle) : pos;
    if (at !== -1) this.remove(at);
  }

  /** Tap an empty or player-filled slot to aim the next letter there. Tap again to release. */
  setCursor(pos: number | null): void {
    if (this.state.phase !== 'playing') return;
    if (pos !== null && (pos < 0 || pos >= this.state.puzzle.slots.length)) return;
    if (pos !== null && this.state.puzzle.slots[pos]?.locked) return;
    this.set({ cursor: pos === this.state.cursor ? null : pos });
  }

  /** Arrow keys: step the cursor over locked slots. */
  moveCursor(dir: -1 | 1): void {
    if (this.state.phase !== 'playing') return;
    const { slots } = this.state.puzzle;
    let i = this.target ?? (dir === 1 ? -1 : slots.length);
    do i += dir;
    while (i >= 0 && i < slots.length && slots[i]?.locked);
    if (i >= 0 && i < slots.length) this.set({ cursor: i });
  }

  dropOnSlot(srcIdx: number, pos: number): void {
    const next = placeAt(this.state.puzzle, srcIdx, pos);
    if (next !== this.state.puzzle) this.commit(next, null);
  }

  moveTile(from: number, to: number): void {
    const next = moveTile(this.state.puzzle, from, to);
    if (next !== this.state.puzzle) this.commit(next, null);
  }

  shuffleTray(): void {
    if (this.state.phase !== 'playing') return;
    this.set({ puzzle: shuffleSource(this.state.puzzle, this.rng) });
  }

  clear(): void {
    const next = clearPlaced(this.state.puzzle);
    if (next !== this.state.puzzle) this.commit(next, null);
  }

  // ---------- turns ----------

  check(): void {
    if (this.state.phase !== 'playing') return;
    const { puzzle, misses, reveals } = this.state;
    if (!isFull(puzzle)) {
      this.set({ feedback: { kind: 'incomplete' } });
      return;
    }
    const len = puzzle.target.length;
    const guesses = misses + 1;

    if (isCorrect(puzzle, acceptedFor(puzzle.target))) {
      const points = pointsFor(len, guesses, reveals);
      const word = currentGuess(puzzle);
      // Paint the board solid: every slot locks (accepted alternatives keep their own letters).
      const slots = puzzle.slots.map((s) => (s && !s.locked ? { ...s, locked: true, via: 'found' as const } : s));
      this.finishWord(
        { word: puzzle.target, answer: word, solved: true, guesses, reveals, points, max: basePoints(len) },
        { kind: 'correct', points, perfect: points === basePoints(len), word },
        { ...puzzle, slots },
        this.correctDelayMs,
      );
      return;
    }

    if (guesses >= MAX_GUESSES) {
      this.finishWord(
        { word: puzzle.target, answer: null, solved: false, guesses, reveals, points: 0, max: basePoints(len) },
        { kind: 'failed', word: puzzle.target },
        solvedBoard(puzzle),
        this.failDelayMs,
        { wrongCount: this.state.wrongCount + 1 },
      );
      return;
    }

    const { puzzle: next, found } = applyGuessFeedback(puzzle);
    this.set({
      puzzle: next,
      cursor: null,
      misses: guesses,
      feedback: { kind: 'incorrect', found: found.length, left: MAX_GUESSES - guesses },
      wrongCount: this.state.wrongCount + 1,
    });
  }

  /** Lock one more correct letter, for one point. */
  reveal(): void {
    if (!this.canReveal) return;
    const r = revealOne(this.state.puzzle, this.rng);
    if (!r) return;
    this.set({ puzzle: r.puzzle, cursor: null, reveals: this.state.reveals + 1, feedback: { kind: 'revealed' } });
  }

  skip(): void {
    if (this.state.phase !== 'playing') return;
    const { puzzle, misses, reveals } = this.state;
    this.finishWord(
      { word: puzzle.target, answer: null, solved: false, guesses: misses, reveals, points: 0, max: basePoints(puzzle.target.length) },
      { kind: 'skipped', word: puzzle.target },
      solvedBoard(puzzle),
      this.failDelayMs,
    );
  }

  // ---------- internals ----------

  private finishWord(result: WordResult, feedback: Feedback, puzzle: Puzzle, delay: number, extra: Partial<GameState> = {}): void {
    this.set({
      ...extra,
      puzzle,
      cursor: null,
      score: this.state.score + result.points,
      results: [...this.state.results, result],
      feedback,
      phase: 'transition',
    });
    this.schedule(() => this.advance(), delay);
  }

  private advance(): void {
    if (this.state.phase !== 'transition') return;
    const index = this.state.index + 1;
    const word = wordAt(this.mode, this.state.key, index);
    if (word === null) {
      this.set({ index, phase: 'finished', feedback: { kind: 'none' } });
      return;
    }
    this.set({
      index,
      puzzle: this.makePuzzle(this.state.key, index, word),
      cursor: null,
      misses: 0,
      reveals: 0,
      feedback: { kind: 'none' },
      phase: 'playing',
    });
  }

  private makePuzzle(key: number, index: number, word: string): Puzzle {
    // Daily boards are seeded so everyone starts from the same scramble and locked letters.
    const rng = this.mode === 'daily' ? seededRng(dailyPuzzleSeed(key, index)) : this.rng;
    return createPuzzle(word, rng);
  }

  private commit(puzzle: Puzzle, cursor: number | null): void {
    if (this.state.phase !== 'playing') return;
    this.set({ puzzle, cursor, feedback: { kind: 'none' } });
  }

  private freshState(key: number): GameState {
    const word = wordAt(this.mode, key, 0);
    if (word === null) throw new Error('No words for this run');
    return {
      mode: this.mode,
      key,
      index: 0,
      score: 0,
      puzzle: this.makePuzzle(key, 0, word),
      cursor: null,
      misses: 0,
      reveals: 0,
      feedback: { kind: 'none' },
      results: [],
      phase: 'playing',
      wrongCount: 0,
    };
  }

  private set(patch: Partial<GameState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.state);
  }
}
