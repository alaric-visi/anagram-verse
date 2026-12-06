import AxeBuilder from '@axe-core/playwright';
import { test, expect, typeAnswer, waitForWord } from './fixtures';
import type { Page } from '@playwright/test';

async function scan(page: Page, label: string): Promise<void> {
  // Measure colours after entrance animations settle (ignore the infinite caret blink).
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity)
      .every((a) => a.playState === 'finished'),
  );
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target.join(' ')}`),
    label,
  ).toEqual([]);
}

test.describe('accessibility (axe, WCAG 2.2 AA)', () => {
  test('board in every colour scheme', async ({ returning: page }) => {
    // Put every tile state on screen: locked, revealed (gold), placed, empty, used.
    await page.getByRole('button', { name: 'Reveal −1' }).click();
    await page.locator('.key:not(.used)').first().click();
    await scan(page, 'dark');
    for (const [theme, contrast] of [['light', 'normal'], ['dark', 'high'], ['light', 'high']] as const) {
      await page.evaluate(([t, c]) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.dataset.contrast = c;
      }, [theme, contrast]);
      await scan(page, `${theme}/${contrast}`);
    }
  });

  test('dialogs', async ({ fresh: page }) => {
    await scan(page, 'help');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await scan(page, 'settings');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Statistics and past puzzles' }).click();
    await scan(page, 'stats');
  });

  test('summary screen', async ({ returning: page }) => {
    for (let i = 0; i < 5; i++) {
      await typeAnswer(page);
      await page.keyboard.press('Enter');
      if (i < 4) await waitForWord(page, i + 1);
    }
    await expect(page.locator('.end-title')).toBeVisible({ timeout: 5000 });
    await scan(page, 'summary');
  });

  test('Tab + Enter activates buttons; after a click, Enter still checks', async ({ returning: page }) => {
    await page.getByRole('button', { name: 'Reveal −1' }).click();
    await typeAnswer(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('.feedback')).toContainText('Solved');
    await waitForWord(page, 1);
    // Keyboard user: tab to Clear and press Enter.
    await page.keyboard.press('a');
    const clear = page.getByRole('button', { name: 'Clear' });
    for (let i = 0; i < 30 && !(await clear.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('.slot.placed')).toHaveCount(0);
  });

  test('everything works from the keyboard alone', async ({ returning: page }) => {
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'How to play' })).toBeVisible();
    await page.keyboard.press('Escape');
    await typeAnswer(page);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace');
    await expect(page.locator('.slot.placed')).not.toHaveCount(0);
    await typeAnswer(page);
    await page.keyboard.press('Enter');
    await expect(page.locator('.feedback')).toContainText('Perfect');
  });
});
