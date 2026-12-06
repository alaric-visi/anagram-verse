import type { GameState } from './game';
import type { Slot as BoardSlot } from './puzzle';
import { wordAt, type Mode } from './modes';

/** Bump when the saved shape changes; older saves are ignored rather than migrated. */
/** Save slots: today's daily, practice, and a separate one for archive replays. */
export type Slot = Mode | 'archive';
const keyFor = (slot: Slot): string => `anagram-verse:${slot}:v2`;
const LEGACY_KEYS = ['anagram-verse:game:v1'];

/** Minimal Storage surface so tests can pass a Map-backed fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function safeStorage(): KeyValueStore | null {
  try {
    const s = window.localStorage;
    const probe = '__probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null; // private mode, disabled storage, sandboxed iframe...
  }
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => Number.isInteger(v);

function validSlot(s: unknown, source: readonly string[]): s is BoardSlot {
  if (s === null) return true;
  if (typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  return isStr(o.letter) && isInt(o.srcIdx) && source[o.srcIdx as number] === o.letter && typeof o.locked === 'boolean';
}

function validResult(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return (
    isStr(o.word) &&
    (o.answer === null || isStr(o.answer)) &&
    typeof o.solved === 'boolean' &&
    isInt(o.guesses) &&
    isInt(o.reveals) &&
    isInt(o.points) &&
    isInt(o.max)
  );
}

/** Structural check of a parsed save. Anything odd → start fresh instead of crashing. */
export function isValidState(v: unknown, mode: Mode): v is GameState {
  if (!v || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  if (s.mode !== mode || !isInt(s.key)) return false;
  if (!isInt(s.index) || !isInt(s.score) || !isInt(s.misses) || !isInt(s.reveals) || !isInt(s.wrongCount)) return false;
  if ((s.index as number) < 0) return false;
  if (!['playing', 'transition', 'finished'].includes(s.phase as string)) return false;
  if (!Array.isArray(s.results) || !s.results.every(validResult)) return false;
  if (!(s.cursor === null || isInt(s.cursor))) return false;
  if (!s.feedback || typeof s.feedback !== 'object') return false;

  const p = s.puzzle as Record<string, unknown> | undefined;
  if (!p || !isStr(p.target) || !Array.isArray(p.source) || !Array.isArray(p.slots)) return false;
  // The board must hold the word this run says it should (except after the last daily word).
  if (s.phase !== 'finished' && wordAt(mode, s.key as number, s.index as number) !== p.target) return false;
  if (p.source.length !== p.target.length || p.slots.length !== p.target.length) return false;
  if ([...p.source].sort().join('') !== [...p.target].sort().join('')) return false;
  const source = p.source as string[];
  if (!p.slots.every((slot) => validSlot(slot, source))) return false;
  const used = (p.slots as BoardSlot[]).filter((x) => x !== null).map((x) => x.srcIdx);
  return new Set(used).size === used.length;
}

export function loadGame(store: KeyValueStore | null, mode: Mode, slot: Slot = mode): GameState | null {
  if (!store) return null;
  for (const k of LEGACY_KEYS) store.removeItem(k);
  const key = keyFor(slot);
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isValidState(parsed, mode)) return parsed;
  } catch {
    /* fall through */
  }
  store.removeItem(key);
  return null;
}

export function saveGame(store: KeyValueStore | null, state: GameState, slot: Slot = state.mode): void {
  if (!store) return;
  try {
    store.setItem(keyFor(slot), JSON.stringify(state));
  } catch {
    /* quota or disabled storage: playing on without saving is fine */
  }
}

export function clearSavedGame(store: KeyValueStore | null, slot: Slot): void {
  store?.removeItem(keyFor(slot));
}
