import { test, expect, saved, typeAnswer, typeWrong, waitForWord, TODAY_NUMBER } from './fixtures';

test('first visit shows how to play once', async ({ fresh: page }) => {
  await expect(page.getByRole('dialog', { name: 'How to play' })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.reload();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('solving a word on the first try scores full points and moves on', async ({ returning: page }) => {
  await expect(page.getByRole('tab', { name: `Daily #${TODAY_NUMBER}` })).toHaveAttribute('aria-selected', 'true');
  const word = await typeAnswer(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('.feedback')).toContainText(`Perfect! +${word.length - 2}`);
  await waitForWord(page, 1);
  await expect(page.locator('.stats')).toContainText(`Score ${word.length - 2} / 25`);
  await expect(page.locator('.seg').first()).toHaveClass(/seg-perfect/);
});

test('a wrong guess uses a guess, locks letters in place and returns the rest', async ({ returning: page }) => {
  await typeWrong(page);
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.locator('.feedback')).toContainText('3 guesses left');
  await expect(page.locator('.pip.used')).toHaveCount(1);
  const s = await saved(page);
  expect(s.misses).toBe(1);
  for (const slot of s.puzzle.slots) if (slot) expect(slot.locked).toBe(true);
  for (const [i, slot] of s.puzzle.slots.entries()) if (slot) expect(slot.letter).toBe(s.puzzle.target[i]);
});

test('reveal locks a gold letter and costs a point', async ({ returning: page }) => {
  await page.getByRole('button', { name: 'Reveal −1' }).click();
  await expect(page.locator('.slot.revealed')).toHaveCount(1);
  const word = await typeAnswer(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('.feedback')).toContainText(`+${word.length - 3}`);
});

test('progress survives a reload mid-word', async ({ returning: page }) => {
  const s = await saved(page);
  const firstOpen = s.puzzle.slots.findIndex((x) => !x);
  await page.keyboard.press(s.puzzle.target[firstOpen]!.toLowerCase());
  await page.getByRole('button', { name: 'Reveal −1' }).click();
  const before = await saved(page);
  await page.reload();
  await expect(page.locator('.slot.revealed')).toHaveCount(1);
  expect(await saved(page)).toEqual(before);
});

test('tapping an empty slot aims the next letter there', async ({ returning: page }) => {
  const s = await saved(page);
  const open = s.puzzle.slots.flatMap((x, i) => (x ? [] : [i]));
  const aim = open[open.length - 1]!;
  await page.locator(`[data-pos="${aim}"]`).click();
  await expect(page.locator(`[data-pos="${aim}"]`)).toHaveClass(/target/);
  await page.keyboard.press(s.puzzle.target[aim]!.toLowerCase());
  await expect(page.locator(`[data-pos="${aim}"]`)).toHaveText(s.puzzle.target[aim]!);
});

test('drag a tray tile into a slot, then swap two placed tiles', async ({ returning: page }, info) => {
  test.skip(info.project.name === 'phone', 'mouse drag covered on desktop; touch uses the same pointer events');
  const open = (await saved(page)).puzzle.slots.flatMap((x, i) => (x ? [] : [i]));
  const [a, b] = [open[open.length - 1]!, open[0]!];
  await page.locator('.key:not(.used)').first().dragTo(page.locator(`[data-pos="${a}"]`));
  await page.locator('.key:not(.used)').first().dragTo(page.locator(`[data-pos="${b}"]`));
  const before = (await saved(page)).puzzle.slots;
  await page.locator(`[data-pos="${a}"]`).dragTo(page.locator(`[data-pos="${b}"]`));
  const after = (await saved(page)).puzzle.slots;
  expect(after[a]).toEqual(before[b]);
  expect(after[b]).toEqual(before[a]);
});

test('a full daily: summary, share, stats and streak', async ({ returning: page }) => {
  await page.getByRole('button', { name: 'Skip ›' }).click();
  await waitForWord(page, 1);
  for (let i = 1; i < 5; i++) {
    await typeAnswer(page);
    await page.keyboard.press('Enter');
    if (i < 4) await waitForWord(page, i + 1);
  }
  await expect(page.getByRole('heading', { name: `Daily #${TODAY_NUMBER} complete` })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.end-row')).toHaveCount(5);
  await expect(page.locator('.countdown-time')).toHaveText(/\d\d:\d\d:\d\d/);
  await expect(page.locator('.end-def').nth(1)).not.toBeEmpty(); // definitions load lazily

  await page.getByRole('button', { name: 'Share' }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  if (text) {
    expect(text.split('\n').slice(0, 3)).toEqual([`Anagram Verse #${TODAY_NUMBER} · 22/25`, '5  ✕', '6  ◆']);
  }

  await page.getByRole('button', { name: 'Stats', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Statistics' });
  await expect(dialog.locator('.stat-tile').nth(0)).toContainText('1');
  await expect(dialog.locator('.stat-tile').nth(2)).toContainText('1');
});

test('archive replay keeps today’s game untouched', async ({ returning: page }) => {
  await typeAnswer(page);
  await page.keyboard.press('Enter');
  await waitForWord(page, 1);
  const today = await saved(page);

  await page.getByRole('button', { name: 'Statistics and past puzzles' }).click();
  await page.getByRole('button', { name: '#3' }).click();
  await expect(page.getByRole('tab', { name: 'Daily #3 · archive' })).toBeVisible();
  await typeAnswer(page, 'archive');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await saved(page, 'archive')).index).toBe(1);

  expect(await saved(page)).toEqual(today);
  await page.getByRole('tab', { name: 'Daily' }).click();
  await expect(page.getByRole('tab', { name: `Daily #${TODAY_NUMBER}` })).toBeVisible();
});

test('practice is endless and separate from the daily', async ({ returning: page }) => {
  await page.getByRole('tab', { name: 'Practice' }).click();
  await expect(page.locator('.stats')).not.toContainText('/ 5');
  await page.getByRole('button', { name: 'Skip ›' }).click();
  await expect(page.locator('.last-word-head')).toContainText('Answer ·');
  await expect.poll(async () => (await saved(page, 'practice')).index).toBe(1);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Practice' })).toHaveAttribute('aria-selected', 'true');
});

test('settings persist: light theme and high contrast', async ({ returning: page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: /Light theme/ }).check();
  await page.getByRole('switch', { name: /High contrast/ }).check();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
});
