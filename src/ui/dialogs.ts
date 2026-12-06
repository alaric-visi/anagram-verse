import { el, button, iconButton } from './dom';
import type { SettingsStore, Settings } from './settings';

/** A <dialog> with a title bar and close button. Click on the backdrop closes it. */
export function makeSheet(title: string): { dialog: HTMLDialogElement; body: HTMLElement } {
  const dialog = el('dialog', 'sheet');
  dialog.setAttribute('aria-label', title);
  const head = el('div', 'sheet-head');
  const h = el('h2', 'sheet-title', title);
  const close = iconButton('close', 'Close');
  close.addEventListener('click', () => dialog.close());
  head.append(h, close);
  const body = el('div', 'sheet-body');
  dialog.append(head, body);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close(); // backdrop
  });
  document.body.append(dialog);
  return { dialog, body };
}

function exampleRow(letters: string, classes: Record<number, string>): HTMLElement {
  const row = el('div', 'example-row');
  [...letters].forEach((ch, i) => {
    const blank = ch === '_';
    const t = el('span', `tile mini ${blank ? 'empty' : 'placed'} ${classes[i] ?? ''}`, blank ? '' : ch);
    row.append(t);
  });
  row.setAttribute('aria-hidden', 'true');
  return row;
}

export function createHelp(): HTMLDialogElement {
  const { dialog, body } = makeSheet('How to play');
  const p = (text: string): HTMLParagraphElement => el('p', '', text);
  body.append(
    p('Unscramble the letters to find the word. One or two letters start locked in place.'),
    exampleRow('T_I_N_LE', { 0: 'locked', 2: 'locked' }),
    p('Tap a letter (or type it) to drop it in the highlighted slot. Tap any empty slot to aim there instead. Drag tiles to swap them.'),
    exampleRow('TRIGNALE', { 0: 'locked', 2: 'locked' }),
    p('Check your guess. Letters in the right place lock in teal; the rest go back to the tray. You get 4 guesses per word.'),
    exampleRow('TRI_N_LE', { 0: 'locked', 1: 'locked', 2: 'locked', 4: 'locked', 6: 'locked', 7: 'locked' }),
    p('Stuck? Reveal locks one more letter in coral, for a point.'),
    exampleRow('TRIANGLE', { 0: 'locked', 1: 'locked', 2: 'locked', 3: 'reveal', 4: 'locked', 5: 'locked', 6: 'locked', 7: 'locked' }),
    el('h3', '', 'Daily and practice'),
    p('The daily puzzle is five words, 5 to 9 letters long, the same for everyone. Practice is endless.'),
    el('h3', '', 'Scoring'),
    p('A word is worth its length minus 2 (3 to 7 points). Each extra guess and each reveal costs a point, but a solve always scores at least 1. Any real word made from all the letters counts.'),
    el('h3', '', 'Keyboard'),
    p('Letters to place · Backspace to remove · ← → to move · Enter to check · Space to shuffle · Esc to clear'),
  );
  const ok = button('btn btn-primary sheet-cta', 'Play');
  ok.addEventListener('click', () => dialog.close());
  body.append(ok);
  return dialog;
}

export function createSettings(store: SettingsStore): HTMLDialogElement {
  const { dialog, body } = makeSheet('Settings');

  const toggle = (key: keyof Settings, label: string, desc: string, get: (s: Settings) => boolean, set: (on: boolean) => Partial<Settings>): HTMLElement => {
    const row = el('label', 'setting');
    const text = el('span', 'setting-text');
    text.append(el('span', 'setting-label', label), el('span', 'setting-desc', desc));
    const input = el('input', 'switch');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.name = key;
    input.addEventListener('change', () => store.update(set(input.checked)));
    store.subscribe((s) => {
      input.checked = get(s);
    });
    row.append(text, input);
    return row;
  };

  body.append(
    toggle('theme', 'Light theme', 'Light background instead of dark', (s) => s.theme === 'light', (on) => ({ theme: on ? 'light' : 'dark' })),
    toggle('highContrast', 'High contrast colours', 'Yellow and blue, easier for colour-blind players', (s) => s.highContrast, (on) => ({ highContrast: on })),
    toggle('sound', 'Sound', 'Soft clicks and chimes', (s) => s.sound, (on) => ({ sound: on })),
    toggle('haptics', 'Vibration', 'On supported phones', (s) => s.haptics, (on) => ({ haptics: on })),
  );
  return dialog;
}
