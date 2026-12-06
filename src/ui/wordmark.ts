import { el } from './dom';
import { shuffle } from '../game/random';

/**
 * The "Anagram Verse" wordmark. Each word's letters start in a shuffled order and glide
 * into place: the logo solves its own anagram. Tap it to replay.
 */
export function createWordmark(): HTMLElement {
  const h1 = el('h1', 'wordmark');
  h1.setAttribute('aria-label', 'Anagram Verse');
  h1.title = 'Anagram Verse';
  const words = [
    { text: 'Anagram', cls: 'wm-word' },
    { text: 'Verse', cls: 'wm-word wm-verse' },
  ].map(({ text, cls }) => {
    const w = el('span', cls);
    w.setAttribute('aria-hidden', 'true');
    for (const ch of text) w.append(el('span', 'wm-letter', ch));
    h1.append(w);
    return w;
  });

  const play = (): void => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let delay = 0;
    for (const w of words) {
      const letters = [...w.children] as HTMLElement[];
      for (const l of letters) l.getAnimations().forEach((a) => a.cancel());
      const xs = letters.map((l) => l.offsetLeft);
      // Each letter starts where another letter sits, then travels home in a small arc.
      let order = shuffle(letters.map((_, i) => i));
      for (let t = 0; t < 10 && order.every((v, i) => v === i); t++) order = shuffle(order);
      letters.forEach((l, i) => {
        const dx = (xs[order[i] as number] as number) - (xs[i] as number);
        l.animate(
          [
            { transform: `translate(${dx}px, 0)`, opacity: 0.35 },
            { transform: `translate(${dx * 0.45}px, -0.28em)`, opacity: 1, offset: 0.5 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 760, delay: delay + i * 35, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' },
        );
      });
      delay += 180;
    }
  };

  h1.addEventListener('click', play);
  // Wait for the serif so letter positions are measured in the right font.
  void (document.fonts?.ready ?? Promise.resolve()).then(() => requestAnimationFrame(play));
  return h1;
}
