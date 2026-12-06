import type { Settings } from './settings';

/**
 * Tiny synthesised sound + haptic cues. No audio files: a few oscillator blips keep the
 * bundle small and work offline. The AudioContext is created lazily on first use (which
 * always follows a user gesture, so autoplay rules are satisfied).
 */
export type Cue = 'place' | 'remove' | 'correct' | 'wrong' | 'skip';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

function blip(ac: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number): void {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = ac.currentTime + start;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

const SOUNDS: Record<Cue, (ac: AudioContext) => void> = {
  place: (ac) => blip(ac, 660, 0, 0.05, 'triangle', 0.08),
  remove: (ac) => blip(ac, 440, 0, 0.05, 'triangle', 0.06),
  correct: (ac) => [523, 659, 784, 1047].forEach((f, i) => blip(ac, f, i * 0.07, 0.18, 'triangle', 0.09)),
  wrong: (ac) => {
    blip(ac, 196, 0, 0.12, 'square', 0.04);
    blip(ac, 165, 0.1, 0.16, 'square', 0.04);
  },
  skip: (ac) => blip(ac, 330, 0, 0.12, 'sine', 0.06),
};

const VIBES: Partial<Record<Cue, number | number[]>> = {
  place: 8,
  correct: [12, 40, 12, 40, 30],
  wrong: [40, 30, 40],
};

export function play(cue: Cue, settings: Settings): void {
  if (settings.sound) {
    const ac = audio();
    if (ac) {
      if (ac.state === 'suspended') void ac.resume();
      SOUNDS[cue](ac);
    }
  }
  const v = VIBES[cue];
  if (settings.haptics && v !== undefined && 'vibrate' in navigator) {
    try {
      navigator.vibrate(v);
    } catch {
      /* ignore */
    }
  }
}
