import type { Game, GameState, Feedback, WordResult } from '../game/game';
import { nextMidnight } from '../game/modes';
import { usedSourceIndices, MAX_GUESSES } from '../game/puzzle';
import { shareText } from '../game/share';
import type { App } from '../app';
import { el, button, iconButton, icon } from './dom';
import { enableDrag } from './drag';
import { createHelp, createSettings } from './dialogs';
import { createStatsDialog } from './statsDialog';
import { loadDefinitions } from './definitions';
import { shareResult, shareUrl } from './shareAction';
import { play } from './sfx';
import { createWordmark } from './wordmark';



function feedbackText(f: Feedback): { text: string; tone: 'good' | 'bad' | 'neutral' } | null {
  switch (f.kind) {
    case 'none':
      return null;
    case 'correct':
      return {
        text: f.perfect ? `Perfect! +${f.points}` : `Solved — +${f.points}`,
        tone: 'good',
      };
    case 'incorrect': {
      const lead = f.found === 0 ? 'No new letters in place' : `${f.found} more in place`;
      return { text: `${lead} · ${f.left} ${f.left === 1 ? 'guess' : 'guesses'} left`, tone: 'bad' };
    }
    case 'incomplete':
      return { text: 'Fill every slot first', tone: 'neutral' };
    case 'full':
      return { text: 'Answer is full — tap a letter to remove it', tone: 'neutral' };
    case 'revealed':
      return { text: 'Letter revealed · −1', tone: 'neutral' };
    case 'failed':
      return { text: `Out of guesses — it was ${f.word}`, tone: 'bad' };
    case 'skipped':
      return { text: `Skipped — it was ${f.word}`, tone: 'bad' };
    default:
      return null;
  }
}

const filledCount = (s: GameState): number => s.puzzle.slots.filter(Boolean).length;

function resultChip(r: WordResult): HTMLElement {
  const li = el('li', `chip ${r.solved ? 'chip-solved' : 'chip-missed'}`);
  li.append(el('span', '', r.answer ?? r.word), el('span', 'chip-pts', r.solved ? `+${r.points}` : '0'));
  li.title = r.solved
    ? `${r.guesses} ${r.guesses === 1 ? 'guess' : 'guesses'}${r.reveals ? `, ${r.reveals} revealed` : ''}`
    : 'Not solved';
  return li;
}

function formatCountdown(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return [h, m, sec].map((n) => String(n).padStart(2, '0')).join(':');
}

export function mountView(root: HTMLElement, app: App): () => void {
  const settings = app.settings;
  let game = app.game(settings.current.mode);
  let countdownTimer: number | undefined;

  // ----- masthead -----
  const header = el('header', 'masthead');
  const helpBtn = iconButton('help', 'How to play');
  const settingsBtn = iconButton('settings', 'Settings');
  const statsBtn = iconButton('stats', 'Statistics and past puzzles');
  const title = createWordmark();
  const topbar = el('div', 'topbar');
  const rightIcons = el('div', 'topbar-right');
  rightIcons.append(statsBtn, settingsBtn);
  topbar.append(helpBtn, title, rightIcons);
  const tagline = el('p', 'tagline', 'five words. one daily shuffle.');

  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const dailyTab = button('tab', 'Daily');
  const practiceTab = button('tab', 'Practice');
  for (const t of [dailyTab, practiceTab]) t.setAttribute('role', 'tab');
  tabs.append(dailyTab, practiceTab);
  header.append(topbar, tagline, tabs);

  // ----- board -----
  const stats = el('div', 'stats');
  const scoreEl = el('span', 'stat');
  const wordEl = el('span', 'stat');
  const skipBtn = button('link-btn', 'Skip ›');
  stats.append(wordEl, scoreEl, skipBtn);

  const progress = el('div', 'progress');

  const answerRow = el('div', 'row answer-row');
  answerRow.setAttribute('role', 'group');
  answerRow.setAttribute('aria-label', 'Your answer');

  const pips = el('div', 'pips');

  const tray = el('div', 'tray');
  const sourceRow = el('div', 'row source-row');
  sourceRow.setAttribute('role', 'group');
  sourceRow.setAttribute('aria-label', 'Scrambled letters');
  const shuffleBtn = button('link-btn shuffle-btn', '', 'Shuffle letters');
  shuffleBtn.innerHTML = `${icon('shuffle')}<span>Shuffle</span>`;
  tray.append(sourceRow, shuffleBtn);

  const feedback = el('p', 'feedback');
  feedback.setAttribute('aria-live', 'polite');

  const actions = el('div', 'actions');
  const clearBtn = button('btn', 'Clear');
  const revealBtn = button('btn', 'Reveal −1');
  const checkBtn = button('btn btn-primary', 'Check');
  actions.append(clearBtn, revealBtn, checkBtn);

  const lastWord = el('div', 'last-word');
  lastWord.setAttribute('aria-live', 'polite');

  const resultsLabel = el('p', 'section-label', 'This run');
  const resultsList = el('ul', 'solved');

  const board = el('section', 'board');
  board.append(stats, progress, answerRow, pips, tray, feedback, actions, lastWord, resultsLabel, resultsList);

  const endScreen = el('section', 'end');
  endScreen.hidden = true;

  root.replaceChildren(header, board, endScreen);

  const helpDialog = createHelp();
  const settingsDialog = createSettings(settings);
  const statsDialog = createStatsDialog(app, (day) => show(app.archive(day)));
  const anyDialogOpen = (): boolean => !!document.querySelector('dialog[open]');

  // ----- events -----
  helpBtn.addEventListener('click', () => helpDialog.showModal());
  settingsBtn.addEventListener('click', () => settingsDialog.showModal());
  statsBtn.addEventListener('click', () => statsDialog.open());
  skipBtn.addEventListener('click', () => game.skip());
  clearBtn.addEventListener('click', () => game.clear());
  revealBtn.addEventListener('click', () => game.reveal());
  checkBtn.addEventListener('click', () => game.check());
  shuffleBtn.addEventListener('click', () => game.shuffleTray());
  dailyTab.addEventListener('click', () => {
    settings.update({ mode: 'daily' });
    show(app.daily());
  });
  practiceTab.addEventListener('click', () => {
    settings.update({ mode: 'practice' });
    show(app.practice());
  });

  answerRow.addEventListener('click', (e) => {
    const slot = (e.target as HTMLElement).closest<HTMLElement>('[data-pos]');
    if (!slot) return;
    const pos = Number(slot.dataset.pos);
    if (slot.classList.contains('placed')) game.remove(pos);
    else if (slot.classList.contains('empty')) game.setCursor(pos);
  });
  sourceRow.addEventListener('click', (e) => {
    const idx = (e.target as HTMLElement).closest<HTMLElement>('[data-src]')?.dataset.src;
    if (idx !== undefined) game.pick(Number(idx));
  });

  const stopDrag = enableDrag(answerRow, tray, {
    dropSourceOnSlot: (src, pos) => game.dropOnSlot(src, pos),
    moveTile: (from, to) => game.moveTile(from, to),
    returnTile: (pos) => game.remove(pos),
    canDrag: () => game.snapshot.phase === 'playing',
  });

  let keyboardNav = false;
  const onPointer = (): void => {
    keyboardNav = false;
  };
  window.addEventListener('pointerdown', onPointer, { capture: true });

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Tab') keyboardNav = true;
    if (e.metaKey || e.ctrlKey || e.altKey || anyDialogOpen()) return;
    // Enter/Space activate a button the player tabbed to. After a click, or when a dialog
    // hands focus back to its opener, Enter should still mean "check".
    if (keyboardNav && e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
    if (/^[a-z]$/i.test(e.key)) game.typeLetter(e.key);
    else if (e.key === 'Backspace') game.backspace();
    else if (e.key === 'Enter') game.check();
    else if (e.key === 'Escape') game.clear();
    else if (e.key === ' ') game.shuffleTray();
    else if (e.key === 'ArrowLeft') game.moveCursor(-1);
    else if (e.key === 'ArrowRight') game.moveCursor(1);
    else if (e.key === '?') helpDialog.showModal();
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  // ----- render -----
  let prev: GameState | null = null;

  const cues = (s: GameState): void => {
    if (!prev || prev.mode !== s.mode) return;
    const cfg = settings.current;
    if (s.feedback.kind !== prev.feedback.kind || s.wrongCount !== prev.wrongCount) {
      if (s.feedback.kind === 'correct') return play('correct', cfg);
      if (s.feedback.kind === 'skipped' || s.feedback.kind === 'failed') return play('skip', cfg);
      if (s.wrongCount > prev.wrongCount) return play('wrong', cfg);
    }
    if (s.index === prev.index) {
      const d = filledCount(s) - filledCount(prev);
      if (d > 0) play('place', cfg);
      else if (d < 0) play('remove', cfg);
    }
  };

  const renderProgress = (s: GameState): void => {
    const total = game.total;
    if (total === null) {
      progress.className = 'progress';
      progress.replaceChildren();
      return;
    }
    // Daily: one segment per word, coloured by its result.
    progress.className = 'progress segmented';
    progress.replaceChildren(
      ...Array.from({ length: total }, (_, i) => {
        const r = s.results[i];
        const seg = el('span', 'seg');
        if (r) seg.classList.add(r.solved ? (r.points === r.max ? 'seg-perfect' : 'seg-solved') : 'seg-missed');
        else if (i === s.index) seg.classList.add('seg-current');
        return seg;
      }),
    );
  };

  const render = (s: GameState): void => {
    cues(s);
    dailyTab.setAttribute('aria-selected', String(s.mode === 'daily'));
    practiceTab.setAttribute('aria-selected', String(s.mode === 'practice'));
    const archive = app.isArchive(game);
    dailyTab.textContent = s.mode === 'daily' ? `Daily #${s.key}${archive ? ' · archive' : ''}` : 'Daily';

    const finished = s.phase === 'finished';
    board.hidden = finished;
    endScreen.hidden = !finished;
    if (finished) {
      if (prev?.phase !== 'finished' || prev.mode !== s.mode) renderEnd(s);
      prev = s;
      return;
    }

    const total = game.total;
    const fresh = !prev || prev.mode !== s.mode;
    wordEl.innerHTML =
      total === null
        ? `Word <strong>${s.index + 1}</strong>`
        : `Word <strong>${s.index + 1}</strong> / ${total}`;
    scoreEl.innerHTML =
      total === null
        ? `Score <strong>${s.score}</strong>`
        : `Score <strong>${s.score}</strong> / ${game.maxScore}`;
    renderProgress(s);

    const newWord = fresh || prev!.index !== s.index || prev!.phase === 'finished';
    const ended = s.phase === 'transition';
    const target = s.phase === 'playing' ? game.target : null;

    answerRow.style.setProperty('--n', String(s.puzzle.slots.length));
    answerRow.replaceChildren(
      ...s.puzzle.slots.map((slot, i) => {
        const b = button('tile slot', '');
        b.dataset.pos = String(i);
        const prevSlot = newWord ? null : prev?.puzzle.slots[i];
        if (slot) {
          b.textContent = slot.letter;
          b.classList.add(slot.locked ? 'locked' : 'placed');
          if (slot.via === 'revealed') b.classList.add('revealed');
          if (!slot.locked && (!prevSlot || prevSlot.srcIdx !== slot.srcIdx)) b.classList.add('pop');
          // Freshly locked by a guess or a reveal: flip it over.
          if (slot.locked && !newWord && !prevSlot?.locked) {
            b.classList.add('flip');
            b.style.animationDelay = `${i * 70}ms`;
          }
          b.disabled = slot.locked;
          b.setAttribute('aria-label', slot.locked ? `${slot.letter}, locked` : `${slot.letter}, tap to remove`);
        } else {
          b.classList.add('empty');
          b.setAttribute('aria-label', `Empty slot ${i + 1}${i === target ? ', next letter goes here' : ''}`);
        }
        if (i === target) b.classList.add('target');
        if (ended && s.feedback.kind !== 'correct') b.classList.add('missed');
        return b;
      }),
    );

    if (prev && !fresh && s.wrongCount > prev.wrongCount) {
      answerRow.classList.remove('shake');
      void answerRow.offsetWidth; // restart animation
      answerRow.classList.add('shake');
    }

    pips.replaceChildren(
      ...Array.from({ length: MAX_GUESSES }, (_, i) => {
        const d = el('span', `pip${i < s.misses ? ' used' : ''}`);
        return d;
      }),
    );
    pips.setAttribute('aria-label', `${game.guessesLeft} of ${MAX_GUESSES} guesses left`);
    pips.setAttribute('role', 'img');

    const used = usedSourceIndices(s.puzzle);
    const reshuffled = !newWord && prev!.puzzle.source !== s.puzzle.source;
    sourceRow.style.setProperty('--n', String(s.puzzle.source.length));
    sourceRow.replaceChildren(
      ...s.puzzle.source.map((letter, i) => {
        const b = button('tile key', letter);
        b.dataset.src = String(i);
        if (used.has(i)) {
          b.classList.add('used');
          b.disabled = true;
        }
        if (reshuffled) {
          b.classList.add('reshuffle');
          b.style.animationDelay = `${i * 25}ms`;
        }
        return b;
      }),
    );

    const fb = feedbackText(s.feedback);
    feedback.textContent = fb?.text ?? '';
    feedback.dataset.tone = fb?.tone ?? 'neutral';

    const locked = s.phase !== 'playing';
    for (const b of [clearBtn, checkBtn, skipBtn, shuffleBtn]) b.disabled = locked;
    revealBtn.disabled = !game.canReveal;

    if (fresh || prev!.results.length !== s.results.length) {
      resultsList.replaceChildren(...s.results.slice(-30).reverse().map(resultChip));
      resultsLabel.hidden = s.results.length === 0;
      renderLastWord(s.results[s.results.length - 1]);
    }

    prev = s;
  };

  const renderLastWord = (r: WordResult | undefined): void => {
    lastWord.replaceChildren();
    if (!r) return;
    const word = r.answer ?? r.word;
    const head = el('span', 'last-word-head', `${r.solved ? 'Last word' : 'Answer'} · ${word}`);
    const def = el('span', 'last-word-def');
    lastWord.append(head, def);
    void loadDefinitions().then((d) => {
      if (lastWord.contains(def)) def.textContent = d[word] ?? d[r.word] ?? '';
    });
  };

  const renderEnd = (s: GameState): void => {
    const archive = app.isArchive(game);
    const h = el('h2', 'end-title', `Daily #${s.key} complete`);
    const p = el('p', 'end-score');
    p.innerHTML = `<strong>${s.score}</strong> / ${game.maxScore} points`;

    const table = el('ol', 'end-results');
    const defEls: [HTMLElement, WordResult][] = [];
    for (const r of s.results) {
      const row = el('li', `end-row ${r.solved ? 'ok' : 'miss'}`);
      const word = el('span', 'end-word');
      [...(r.answer ?? r.word)].forEach((ch) => word.append(el('span', 'tile mini locked' + (r.solved ? '' : ' missed'), ch)));
      const detail = el(
        'span',
        'end-detail',
        r.solved
          ? `${r.points}/${r.max} · ${r.guesses} ${r.guesses === 1 ? 'guess' : 'guesses'}${r.reveals ? ` · ${r.reveals} revealed` : ''}`
          : `0/${r.max} · ${r.guesses >= MAX_GUESSES ? 'out of guesses' : 'skipped'}`,
      );
      const def = el('span', 'end-def');
      defEls.push([def, r]);
      row.append(word, detail, def);
      table.append(row);
    }
    void loadDefinitions().then((d) => {
      for (const [elDef, r] of defEls) elDef.textContent = d[r.answer ?? r.word] ?? d[r.word] ?? '';
    });

    const buttons = el('div', 'end-buttons');
    const shareBtn = button('btn btn-primary', '');
    shareBtn.innerHTML = `${icon('share')}<span>Share</span>`;
    shareBtn.addEventListener('click', () => void shareResult(shareText(s, game.maxScore, shareUrl())));
    const statsOpen = button('btn', 'Stats');
    statsOpen.addEventListener('click', () => statsDialog.open());
    buttons.append(shareBtn, statsOpen);

    const next = el('div', 'countdown');
    clearInterval(countdownTimer);
    if (archive) {
      const back = button('btn', 'Back to today’s puzzle');
      back.addEventListener('click', () => show(app.daily()));
      next.append(back);
    } else {
      const label = el('span', 'countdown-label', 'Next puzzle in');
      const time = el('span', 'countdown-time');
      next.append(label, time);
      const target = nextMidnight(app.now()).getTime();
      const tick = (): void => {
        const left = target - app.now().getTime();
        if (left <= 0) {
          clearInterval(countdownTimer);
          next.replaceChildren();
          const go = button('btn btn-primary', 'Play today’s puzzle');
          go.addEventListener('click', () => show(app.daily()));
          next.append(go);
          return;
        }
        time.textContent = formatCountdown(left);
      };
      tick();
      countdownTimer = window.setInterval(tick, 1000);
    }

    const practice = button('link-btn', 'Play practice ›');
    practice.addEventListener('click', () => {
      settings.update({ mode: 'practice' });
      show(app.practice());
    });
    endScreen.replaceChildren(h, p, buttons, next, table, practice);
  };

  let unsubscribe = game.subscribe(render);

  function show(next: Game): void {
    if (next === game) return;
    unsubscribe();
    clearInterval(countdownTimer);
    game = next;
    prev = null;
    unsubscribe = game.subscribe(render);
    window.scrollTo({ top: 0 });
  }

  // Coming back to the tab after midnight: move on to the new daily.
  const onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (game.mode === 'daily' && !app.isArchive(game) && game.snapshot.key !== app.today()) show(app.daily());
  };
  document.addEventListener('visibilitychange', onVisible);

  if (!settings.current.seenHelp) {
    helpDialog.showModal();
    helpDialog.addEventListener('close', () => settings.update({ seenHelp: true }), { once: true });
  }

  return () => {
    unsubscribe();
    stopDrag();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerdown', onPointer, { capture: true });
    document.removeEventListener('visibilitychange', onVisible);
    clearInterval(countdownTimer);
    helpDialog.remove();
    settingsDialog.remove();
  };
}
