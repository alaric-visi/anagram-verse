import { usedSourceIndices, type Puzzle } from '../src/game/puzzle';
import type { KeyValueStore } from '../src/game/storage';

export const sync = (fn: () => void): void => fn();

/** Fill all unlocked slots so the board spells `word` (locked letters must already agree). */
export function fillWith(p: Puzzle, word = p.target): Puzzle {
  let out: Puzzle = { ...p, slots: p.slots.map((s) => (s?.locked ? s : null)) };
  for (let i = 0; i < word.length; i++) {
    if (out.slots[i]) continue;
    const used = usedSourceIndices(out);
    const srcIdx = out.source.findIndex((l, j) => l === word[i] && !used.has(j));
    if (srcIdx === -1) throw new Error(`no tile for ${word[i]}`);
    const slots = [...out.slots];
    slots[i] = { letter: word[i] as string, srcIdx, locked: false };
    out = { ...out, slots };
  }
  return out;
}

export function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}
