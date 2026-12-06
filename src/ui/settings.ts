import type { KeyValueStore } from '../game/storage';

export interface Settings {
  /** Yellow/blue in place of teal/coral, for colour-blind players. */
  highContrast: boolean;
  theme: 'dark' | 'light';
  sound: boolean;
  haptics: boolean;
  /** Has the player seen the how-to-play sheet? */
  seenHelp: boolean;
  /** Last mode played, restored on the next visit. */
  mode: 'daily' | 'practice';
  /** Seed of the current practice run. */
  practiceSeed: number;
}

const KEY = 'anagram-verse:settings:v1';

export const DEFAULT_SETTINGS: Settings = {
  highContrast: false,
  theme: 'dark',
  sound: false,
  haptics: true,
  seenHelp: false,
  mode: 'daily',
  practiceSeed: 0,
};

type Listener = (s: Settings) => void;

export class SettingsStore {
  private value: Settings;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly store: KeyValueStore | null) {
    this.value = { ...DEFAULT_SETTINGS, ...this.read() };
  }

  get current(): Settings {
    return this.value;
  }

  update(patch: Partial<Settings>): void {
    this.value = { ...this.value, ...patch };
    try {
      this.store?.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* ignore */
    }
    for (const fn of this.listeners) fn(this.value);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.value);
    return () => this.listeners.delete(fn);
  }

  private read(): Partial<Settings> {
    try {
      const raw = this.store?.getItem(KEY);
      if (!raw) return {};
      const o = JSON.parse(raw) as Record<string, unknown>;
      const out: Partial<Settings> = {};
      for (const k of ['highContrast', 'sound', 'haptics', 'seenHelp'] as const) {
        if (typeof o[k] === 'boolean') out[k] = o[k];
      }
      if (o.theme === 'dark' || o.theme === 'light') out.theme = o.theme;
      if (o.mode === 'daily' || o.mode === 'practice') out.mode = o.mode;
      if (Number.isInteger(o.practiceSeed)) out.practiceSeed = o.practiceSeed as number;
      return out;
    } catch {
      return {};
    }
  }
}

/** Reflect visual settings onto <html> so CSS can switch palettes. */
export function applyVisualSettings(s: Settings, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = s.theme;
  root.dataset.contrast = s.highContrast ? 'high' : 'normal';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = s.theme === 'light' ? '#f7f5ff' : '#14122b';
}
