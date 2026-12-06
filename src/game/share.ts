import type { GameState } from './game';
import { MAX_GUESSES } from './puzzle';

/**
 * Spoiler-free result, one line per word:
 *   ◇ a wrong guess   ◆ solved clean   ✦ solved with a reveal   ✕ not solved
 */
export function shareText(state: GameState, max: number, url?: string): string {
  const lines = state.results.map((r) => {
    const misses = r.solved ? r.guesses - 1 : Math.min(r.guesses, MAX_GUESSES);
    const end = r.solved ? (r.reveals > 0 ? '✦' : '◆') : '✕';
    return `${r.word.length}  ${'◇'.repeat(Math.max(0, misses))}${end}`;
  });
  return [`Anagram Verse #${state.key} · ${state.score}/${max}`, ...lines, ...(url ? [url] : [])].join('\n');
}
