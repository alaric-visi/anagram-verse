import { test as base, expect, type Page } from '@playwright/test';

/** Fixed "today" so daily puzzles are deterministic: 6 Dec 2026 = Daily #6. */
export const TODAY = new Date('2026-12-06T12:00:00');
export const TODAY_NUMBER = 6;

interface SavedSlot {
  letter: string;
  srcIdx: number;
  locked: boolean;
  via?: string;
}
export interface SavedState {
  key: number;
  index: number;
  score: number;
  misses: number;
  reveals: number;
  phase: string;
  puzzle: { target: string; source: string[]; slots: (SavedSlot | null)[] };
  results: { word: string; solved: boolean; points: number; guesses: number }[];
}

export async function saved(page: Page, slot: 'daily' | 'practice' | 'archive' = 'daily'): Promise<SavedState> {
  const raw = await page.evaluate((k) => localStorage.getItem(k), `anagram-verse:${slot}:v2`);
  if (!raw) throw new Error(`no save in ${slot}`);
  return JSON.parse(raw) as SavedState;
}

/** Type the answer into every open slot, left to right, using the keyboard. */
export async function typeAnswer(page: Page, slot: 'daily' | 'practice' | 'archive' = 'daily'): Promise<string> {
  const s = await saved(page, slot);
  await page.keyboard.press('Escape'); // clear any player letters first
  for (let i = 0; i < s.puzzle.target.length; i++) {
    if (s.puzzle.slots[i]?.locked) continue;
    await page.keyboard.press(s.puzzle.target[i]!.toLowerCase());
  }
  return s.puzzle.target;
}

/** Fill open slots in tray order: a plausible wrong guess. */
export async function typeWrong(page: Page): Promise<void> {
  const s = await saved(page);
  await page.keyboard.press('Escape');
  const used = new Set(s.puzzle.slots.filter((x) => x).map((x) => x!.srcIdx));
  const letters = s.puzzle.source.filter((_, i) => !used.has(i));
  let attempt = letters.join('');
  // Make sure it really is wrong: if tray order happens to spell the answer, rotate it.
  const open = s.puzzle.target.split('').filter((_, i) => !s.puzzle.slots[i]?.locked).join('');
  if (attempt === open) attempt = attempt.slice(1) + attempt[0];
  for (const ch of attempt) await page.keyboard.press(ch.toLowerCase());
}

export async function waitForWord(page: Page, index: number): Promise<void> {
  await expect.poll(async () => (await saved(page)).index, { timeout: 5000 }).toBe(index);
  await expect.poll(async () => (await saved(page)).phase).toBe('playing');
}

type Fixtures = { fresh: Page; returning: Page };

export const test = base.extend<Fixtures>({
  /** A first-time visitor on "today". */
  fresh: async ({ page }, use) => {
    await page.clock.setFixedTime(TODAY);
    await page.goto('/');
    await use(page);
  },
  /** A visitor who has already dismissed the how-to-play sheet. */
  returning: async ({ page }, use) => {
    await page.clock.setFixedTime(TODAY);
    await page.addInitScript(() => {
      if (!localStorage.getItem('anagram-verse:settings:v1')) {
        localStorage.setItem('anagram-verse:settings:v1', JSON.stringify({ seenHelp: true, mode: 'daily' }));
      }
    });
    await page.goto('/');
    await expect(page.locator('.answer-row .tile').first()).toBeVisible();
    await use(page);
  },
});

export { expect };
