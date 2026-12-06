import { el, button } from './dom';
import { makeSheet } from './dialogs';
import { computeStats, type DistributionKey } from '../game/stats';
import type { App } from '../app';

/** Stats + archive sheet. Re-rendered every time it opens. */
export function createStatsDialog(app: App, onPlayArchive: (day: number) => void): { open(): void } {
  const { dialog, body } = makeSheet('Statistics');

  const render = (): void => {
    const today = app.today();
    const history = app.history;
    const s = computeStats(history, today);

    const tiles = el('div', 'stat-tiles');
    const tile = (value: string, label: string): HTMLElement => {
      const t = el('div', 'stat-tile');
      t.append(el('span', 'stat-value', value), el('span', 'stat-label', label));
      return t;
    };
    tiles.append(
      tile(String(s.played), 'Played'),
      tile(`${s.solveRate}%`, 'Words solved'),
      tile(String(s.currentStreak), 'Streak'),
      tile(String(s.bestStreak), 'Best streak'),
    );

    const distTitle = el('h3', '', 'Guesses per word');
    const dist = el('div', 'dist');
    const keys: DistributionKey[] = ['1', '2', '3', '4', 'X'];
    const most = Math.max(1, ...keys.map((k) => s.distribution[k]));
    for (const k of keys) {
      const row = el('div', 'dist-row');
      const bar = el('span', `dist-bar${k === 'X' ? ' miss' : ''}`, String(s.distribution[k]));
      bar.style.width = `${Math.max(8, (s.distribution[k] / most) * 100)}%`;
      row.append(el('span', 'dist-key', k), bar);
      dist.append(row);
    }

    const scoreLine = el(
      'p',
      'stat-scores',
      s.played ? `Average ${s.averageScore} / 25 · best ${s.bestScore}` : 'Finish a daily puzzle to start your stats.',
    );

    // Archive: every past daily, newest first.
    const archTitle = el('h3', '', 'Past puzzles');
    const arch = el('div', 'archive');
    for (let day = today - 1; day >= 1; day--) {
      const r = history[day];
      const b = button('archive-day', `#${day}`);
      if (r) {
        b.classList.add(r.score === r.max ? 'perfect' : 'played');
        b.title = `${r.score}/${r.max}${r.archive ? ' (archive)' : ''}`;
      } else b.title = 'Not played';
      b.addEventListener('click', () => {
        dialog.close();
        onPlayArchive(day);
      });
      arch.append(b);
    }
    const archNote = el('p', 'stat-note', 'Archive games show in your stats but don’t count toward streaks.');

    body.replaceChildren(tiles, distTitle, dist, scoreLine, archTitle, today > 1 ? arch : el('p', 'stat-note', 'No past puzzles yet.'), archNote);
  };

  app.onHistory(() => {
    if (dialog.open) render();
  });

  return {
    open(): void {
      render();
      dialog.showModal();
    },
  };
}
