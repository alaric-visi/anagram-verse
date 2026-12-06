# Anagram Verse

*Five words. One daily shuffle.*

A zero-framework daily anagram puzzle built with strict TypeScript, Vite, and Progressive Web App (PWA) offline support. Features deterministic daily sets, endless practice, an archive of past puzzles, Web Audio API sound cues, pointer-event drag-and-drop, and full WCAG 2.2 AA accessibility across four colour schemes.

---

## Screenshots

| Dark Mode (Midnight Verse) | Light Mode (Reveal State) |
| :---: | :---: |
| ![Anagram Verse — Desktop Dark Mode](docs/screenshots/desktop-dark.png) | ![Anagram Verse — Desktop Light Mode](docs/screenshots/desktop-light.png) |

| Mobile Layout | How to Play Sheet |
| :---: | :---: |
| <img src="docs/screenshots/mobile-dark.png" alt="Anagram Verse — Mobile Dark Mode" width="300" /> | ![Anagram Verse — How to Play Dialog](docs/screenshots/how-to-play.png) |

---

## Game Mechanics

- **Daily Mode:** Five words progressing from **5 to 9 letters**, identical for every player on a given local calendar date (Epoch: Puzzle #1 = 1 December 2026). Daily word selection and initial scrambles are derived from a deterministic seeded PRNG (`src/game/random.ts`, `src/game/modes.ts`).
- **Practice Mode:** Endless queue shuffled over the full curated answer pool using a per-run seed stored in `localStorage`.
- **Archive Mode:** Replay any past daily puzzle in an isolated storage slot so today's active game and daily streak are never disturbed.
- **Pre-filled Locks & Feedback:**
  - Words of 5–6 letters start with **1** locked letter; words of 7–9 letters start with **2** non-adjacent locked letters (`pickSpacedPositions`).
  - Players get **4 guesses** per word (`MAX_GUESSES = 4`). After a wrong guess, letters in the correct position lock in **teal** and remaining letters return to the tray.
  - Any valid dictionary anagram using all of the puzzle's letters is accepted (e.g., `INTEGRAL` for `TRIANGLE`).
- **Reveal:** Locks one additional correct letter in **coral** at the cost of 1 point (disabled when only one open slot remains).
- **Scoring:**
  ```text
  score = max(1, (word.length - 2) - extraGuesses - reveals)   // 0 if skipped/missed
  ```
  A 5-word daily set (lengths 5–9) has a maximum score of **25** (`3 + 4 + 5 + 6 + 7`).
- **Spoiler-free Sharing:** Completed dailies generate a compact summary grid (`◆` clean solve, `◇` wrong guess, `✦` solved with reveal, `✕` missed) via the Web Share API or clipboard.

### Controls

| Input | Action |
| :--- | :--- |
| Tap tray tile / Type `A–Z` | Place letter into the highlighted cursor slot |
| Tap empty slot / `←` `→` | Move cursor to aim the next letter |
| Tap placed tile / `Backspace` | Return letter to the tray |
| Drag & drop (pointer events) | Swap two placed tiles, drop tray tile into any slot, or drag back to tray |
| `Space` / Shuffle button | Reorder remaining tray tiles (free) |
| `Enter` / Check button | Submit current guess |
| `Esc` / Clear button | Remove all unlocked letters (retains locked letters) |

---

## Architecture

The codebase strictly separates pure domain logic (`src/game/`) from DOM rendering and browser APIs (`src/ui/`), enabling fast headless unit testing and framework portability.

```text
anagram-verse/
├── index.html                        # App shell, PWA meta tags, entry script
├── public/
│   ├── manifest.webmanifest          # PWA install metadata
│   ├── sw.js                         # Offline service worker (production only)
│   └── icons/                        # 180px apple-touch, 192px, 512px, maskable 512px
├── scripts/
│   └── build_words.py                # Curated word list & WordNet definitions generator
├── src/
│   ├── main.ts                       # Bootstraps App, SettingsStore, View, SW registration
│   ├── app.ts                        # Owns daily, practice, and archive Game instances + history
│   ├── data/
│   │   ├── words.ts                  # Typed exports for answer pools & accepted alternates
│   │   ├── words.generated.ts        # Generated graded answer lists (5–9 letters)
│   │   └── definitions.generated.json# Generated WordNet 3.1 glosses (lazy-loaded chunk)
│   ├── game/                         # Pure TypeScript domain layer (zero DOM dependencies)
│   │   ├── puzzle.ts                 # Immutable puzzle state: create, place, move, check, reveal, score
│   │   ├── game.ts                   # Stateful Game controller, phase transitions, subscribe()
│   │   ├── modes.ts                  # Daily epoch math, seeded pools, practice & daily word lookup
│   │   ├── random.ts                 # Mulberry32 seeded PRNG + Fisher-Yates shuffle
│   │   ├── storage.ts                # Versioned localStorage serialization & runtime validation
│   │   ├── history.ts                # Completed daily records for streaks & archive
│   │   ├── stats.ts                  # Win %, current/best streaks, guess distribution, averages
│   │   └── share.ts                  # Spoiler-free share text formatter
│   └── ui/                           # Browser rendering, interaction, and presentation layer
│       ├── view.ts                   # Imperative DOM renderer + keyboard/click dispatch
│       ├── drag.ts                   # Unified mouse/touch pointer-event drag-and-drop
│       ├── dialogs.ts                # Native <dialog> sheets for How-to-Play and Settings
│       ├── statsDialog.ts            # Stats visualisations & past-puzzle archive browser
│       ├── settings.ts               # Persistent theme, contrast, sound, haptics store
│       ├── sfx.ts                    # Web Audio API synthesised cues + navigator.vibrate()
│       ├── definitions.ts            # Dynamic import() loader for definitions.generated.json
│       ├── wordmark.ts               # Animated shuffled-letter wordmark
│       ├── shareAction.ts            # Web Share API with clipboard fallback
│       ├── toast.ts                  # Accessible status notifications
│       ├── dom.ts                    # Lightweight DOM creation helpers & inline SVG icons
│       └── styles.css                # Midnight Verse design tokens, layouts, animations
├── tests/                            # Vitest unit tests (puzzle, game, stats/history/share)
├── e2e/                              # Playwright end-to-end & axe-core accessibility specs
└── .github/workflows/
    ├── ci.yml                        # Typecheck, unit tests, build, bundle report, Playwright e2e
    └── deploy.yml                    # Automated GitHub Pages deployment after CI passes
```

### Technical Highlights

- **Zero Runtime UI Frameworks:** The only runtime dependency is `@fontsource-variable/fraunces` for the self-hosted variable serif typeface. All UI state is driven by a lightweight pub/sub pattern (`Game.subscribe`, `SettingsStore.subscribe`, `App.onHistory`).
- **Strict TypeScript Configuration:** Compiled with `strict: true`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters`, and `verbatimModuleSyntax` (`tsconfig.json`).
- **Code Splitting:** Word definitions (`definitions.generated.json`, ~156 kB gzipped) are dynamically imported only after the game starts (`src/ui/definitions.ts`), keeping the initial JS bundle around **65 kB gzipped**.
- **Resilient Persistence:** Game state, settings (`anagram-verse:settings:v1`), and history are validated on read (`src/game/storage.ts`) so corrupt or outdated payloads gracefully fall back to a fresh state.
- **PWA Offline Strategy (`public/sw.js`):**
  - **Navigation requests:** Network-first with cached `index.html` fallback.
  - **Hashed build assets & definitions chunk:** Cache-first, populated on first fetch.
  - Service worker registration is scoped to production builds and relative paths (`base: './'` in `vite.config.ts`) so the app can be hosted from any sub-path.

---

## Design System & Accessibility

**Brand: Midnight Verse**

| Role | Dark (Default) | Light |
| :--- | :--- | :--- |
| Canvas background | `#14122b` (deep indigo) | `#f7f5ff` |
| Locked / correct tile | `#2bb3a3` (teal) | `#2bb3a3` tile / `#1a7d72` text |
| Revealed letter tile | `#f07a5f` (coral) | `#f07a5f` tile / `#b8452c` text |
| Cursor / focus ring | `#b9a8ff` (lavender) | `#6a52d9` |
| High-contrast mode | `#ffd23f` (yellow) / `#6ec6ff` (sky blue) in place of teal / coral | Same high-contrast pair |

- **Typography:** Self-hosted [Fraunces](https://github.com/undercasetype/Fraunces) variable serif for the wordmark, tiles, and headings; system sans-serif stack for UI chrome.
- **WCAG 2.2 AA Verified:** Automated `@axe-core/playwright` scans in `e2e/a11y.spec.ts` validate contrast ratios, ARIA semantics, and keyboard-only play across all four theme combinations (dark, light, dark high-contrast, light high-contrast) and every modal/summary state.
- **Reduced Motion:** Honours `prefers-reduced-motion: reduce` for tile flips and wordmark animations.

---

## Word List & Definitions Pipeline

The curated lexicon (~6,400 graded answers across lengths 5–9 plus accepted dictionary alternates) and offline definitions are generated by `scripts/build_words.py`:

1. Combines shared US/UK vocabularies from **SCOWL** (`wordlist-english`) and `an-array-of-english-words` to avoid regional spelling-variant traps and proper nouns.
2. Filters offensive terms at build time using `naughty-words`.
3. Grades word difficulty into tiers using **wordfreq** Zipf frequencies (daily puzzles draw from tiers 1–2).
4. Extracts concise glosses from **WordNet 3.1** (`wordnet-db`) into `src/data/definitions.generated.json`.

To regenerate the lexicon:

```bash
pip install wordfreq
npm run words
```

> **Note:** Regenerating `src/data/words.generated.ts` alters the seeded daily pool ordering for future dates.

---

## Getting Started

### Prerequisites

- **Node.js** `>= 22.12.0` (recommended)
- **npm** `>= 10`
- **Python 3** + `wordfreq` (only required if regenerating the word list)

### Install & Run

```bash
npm install
npm run dev        # Start Vite dev server at http://localhost:5173
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start development server with HMR |
| `npm run build` | Typecheck (`tsc --noEmit`) and build production bundle to `dist/` |
| `npm run preview` | Serve the production `dist/` build locally (`http://localhost:4173`) |
| `npm run typecheck` | Run strict TypeScript compiler checks |
| `npm test` | Run Vitest unit test suite (38 tests across 3 suites) |
| `npm run test:e2e` | Run Playwright end-to-end and axe-core accessibility tests |
| `npm run check` | Run `typecheck`, `test`, and `build` sequentially |
| `npm run words` | Rebuild `words.generated.ts` and `definitions.generated.json` |

First-time Playwright setup:

```bash
npx playwright install chromium
```

---

## CI/CD & Deployment

Two GitHub Actions workflows are included under `.github/workflows/`:

- **CI (`.github/workflows/ci.yml`):** Runs on pushes to `main` and pull requests. Executes `typecheck`, `vitest`, `vite build` (posting a gzipped bundle-size breakdown to the job summary), and the full Playwright E2E + accessibility suite.
- **Deploy (`.github/workflows/deploy.yml`):** Automatically builds and deploys `dist/` to **GitHub Pages** whenever CI succeeds on `main` (or via manual `workflow_dispatch`). To enable, set **Settings → Pages → Source** to **GitHub Actions**.

See [ROADMAP.md](ROADMAP.md) for the full phase-by-phase development history and future ideas.

---

## Credits & Licences

- **Word lists:** [SCOWL](http://wordlist.aspell.net/) via `wordlist-english` (MIT) and `an-array-of-english-words` (MIT)
- **Word frequency:** [wordfreq](https://github.com/rspeer/wordfreq)
- **Typeface:** [Fraunces](https://github.com/undercasetype/Fraunces) (SIL Open Font License) via `@fontsource-variable/fraunces`
- **Definitions:** [WordNet 3.1](https://wordnet.princeton.edu/), Princeton University (WordNet Licence), via `wordnet-db`
- **Build-time profanity filter:** `naughty-words` (CC-BY-4.0)
