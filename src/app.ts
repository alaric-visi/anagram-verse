import { Game, type GameState } from './game/game';
import { dayNumber, type Mode } from './game/modes';
import { loadGame, saveGame, type KeyValueStore } from './game/storage';
import { loadHistory, saveHistory, recordDaily, type History } from './game/history';
import type { SettingsStore } from './ui/settings';

/** Owns the Game instances (today's daily, practice, an archive replay) and the history. */
export class App {
  private dailyGame: Game | null = null;
  private practiceGame: Game | null = null;
  private archiveGame: Game | null = null;
  private hist: History;
  private readonly historyListeners = new Set<(h: History) => void>();

  constructor(
    private readonly store: KeyValueStore | null,
    readonly settings: SettingsStore,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.hist = loadHistory(store);
    if (settings.current.practiceSeed === 0) settings.update({ practiceSeed: randomSeed() });
  }

  today(): number {
    return dayNumber(this.clock());
  }

  now(): Date {
    return this.clock();
  }

  /** Today's daily; replaced automatically once the date changes. */
  daily(): Game {
    const today = this.today();
    if (!this.dailyGame || this.dailyGame.snapshot.key !== today) {
      this.dailyGame = this.wire(new Game({ mode: 'daily', key: today, initial: loadGame(this.store, 'daily') }), 'daily', false);
    }
    return this.dailyGame;
  }

  practice(): Game {
    this.practiceGame ??= this.wire(
      new Game({ mode: 'practice', key: this.settings.current.practiceSeed, initial: loadGame(this.store, 'practice') }),
      'practice',
      false,
    );
    return this.practiceGame;
  }

  newPractice(): Game {
    this.settings.update({ practiceSeed: randomSeed() });
    this.practiceGame = null;
    return this.practice();
  }

  /** Replay a past daily. Its save slot is separate, so today's progress is untouched. */
  archive(day: number): Game {
    if (day >= this.today() || day < 1) return this.daily();
    if (!this.archiveGame || this.archiveGame.snapshot.key !== day) {
      this.archiveGame = this.wire(
        new Game({ mode: 'daily', key: day, initial: loadGame(this.store, 'daily', 'archive') }),
        'archive',
        true,
      );
    }
    return this.archiveGame;
  }

  isArchive(game: Game): boolean {
    return game === this.archiveGame;
  }

  game(mode: Mode): Game {
    return mode === 'daily' ? this.daily() : this.practice();
  }

  get history(): History {
    return this.hist;
  }

  onHistory(fn: (h: History) => void): () => void {
    this.historyListeners.add(fn);
    return () => this.historyListeners.delete(fn);
  }

  private wire(game: Game, slot: 'daily' | 'practice' | 'archive', archive: boolean): Game {
    game.subscribe((s: GameState) => {
      saveGame(this.store, s, slot);
      if (s.mode === 'daily' && s.phase === 'finished') {
        const next = recordDaily(this.hist, s, game.maxScore, archive);
        if (next !== this.hist) {
          this.hist = next;
          saveHistory(this.store, next);
          for (const fn of this.historyListeners) fn(next);
        }
      }
    });
    return game;
  }
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31) || 1;
}
