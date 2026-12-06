import { PACKED, ALTERNATES, type Tier } from './words.generated';

export type { Tier };

export const LENGTHS = [5, 6, 7, 8, 9] as const;
export type WordLength = (typeof LENGTHS)[number];

export interface Answer {
  readonly word: string;
  readonly tier: Tier;
}

function unpack(n: number): Answer[] {
  const packed = PACKED[n] ?? '';
  return packed
    .split(' ')
    .filter(Boolean)
    .map((entry) => {
      const [word = '', tier = '2'] = entry.split(':');
      return { word, tier: Number(tier) as Tier };
    });
}

/** Graded answers by word length (see scripts/build_words.py). */
export const ANSWERS: Readonly<Record<number, readonly Answer[]>> = Object.fromEntries(
  LENGTHS.map((n) => [n, unpack(n)]),
);

export const ALL_ANSWERS: readonly string[] = LENGTHS.flatMap((n) => (ANSWERS[n] ?? []).map((a) => a.word));

const ANSWER_SET: ReadonlySet<string> = new Set(ALL_ANSWERS);

export function isAnswer(word: string): boolean {
  return ANSWER_SET.has(word);
}

/** Every word accepted as a solution when `answer` is the target: itself plus same-letter alternatives. */
export function acceptedFor(answer: string): ReadonlySet<string> {
  return new Set([answer, ...(ALTERNATES[answer] ?? [])]);
}

/** Back-compat for Phase 0/1 tests: the playable answers as a flat list. */
export const WORDS = ALL_ANSWERS;
