# Anagram Verse: improvement roadmap

Phase 0 is done (the TypeScript port in this folder).

> **Rebrand (6 Dec 2026):** the borrowed tile logo and word-game palette were replaced with an original identity, *Midnight Verse* (see README → Brand). Colour names in the phase notes below (green, gold, orange) describe the old palette; read them as teal, coral and yellow. Each later phase can ship on its own, and each one sets up the next.

## Where the game stands after the port

What works: an 8-letter word, two locked hint letters, tap or type to fill, 3/2/1 scoring by hints used.

What holds it back:

| Area | Problem |
|---|---|
| Session shape | One run is all 439 words. There is no natural end point, no reason to come back tomorrow, and nothing to share. |
| Feedback | A wrong answer only says "not quite". The player learns nothing from a guess, so stuck players guess at random or skip. |
| Hints | Text hints ("starts with M") repeat what the locked tiles already show, and the third hint adds one letter for no extra cost. |
| Word list | It is a business-English frequency list: many inflected forms (ACCEPTED, ACHIEVED, ADJUSTED) that are easy once you see the suffix, mixed with hard ones (EFFICACY, PURSUANT). Difficulty is random from word to word. |
| Editing | Letters only fill left to right. Fixing one mistake in the middle means removing everything after it. |
| Persistence | A refresh loses everything. |

---

## Phase 0: TypeScript port and restyle ✅

- Vite + strict TypeScript, no framework. Pure game logic (`src/game/puzzle.ts`), a state controller (`src/game/game.ts`), and a view (`src/ui/view.ts`) are kept separate, so the mechanics changes below don't touch the UI and the reverse.
- Restyled to the style guide: near-black canvas, flat square tiles, bold white capitals, green for locked/correct, gold accent, italic grey tagline.
- Fixes carried in:
  - **Hint exploit:** Clear used to reset the hint penalty, so you could take hints, clear, and still score 3. Hints now count for the whole word.
  - **Locked hints:** pre-filled letters can no longer be removed.
  - **End-screen maximum:** the final score was shown "out of 439" when the maximum is 1,317.
  - **Valid alternative anagrams:** any dictionary word made of the same letters is accepted (INTEGRAL / TRIANGLE).
  - **Clear** keeps the current scramble instead of reshuffling everything.
- Added: keyboard play (letters, Backspace, Enter, Esc), real buttons with labels for screen readers, reduced-motion support, unit tests (14).

---

## Phase 1: Feel and editing quick wins ✅

Goal: stop the interface getting in the player's way. No rule changes.

1. **Insert anywhere.** Tapping an empty slot sets a cursor, and the next letter goes there. Show the cursor as a gold outline.
2. **Swap and reorder.** Drag a placed tile onto another to swap them, or onto the scrambled row to return it. Pointer events, so it works for both touch and mouse.
3. **Shuffle button** for the scrambled row. It's free to use and helps people see new letter combinations; every good anagram game has one.
4. **Save progress** to `localStorage`: current word, board, score, hints used, solved list. Resume after a refresh.
5. **How-to-play sheet** on first visit (three illustrated tiles, three lines of text), and a `?` button to reopen it.
6. **Juice pass:** stagger the flip on solve (already started), a soft tick when a tile lands, success haptics (`navigator.vibrate`) on mobile, all behind a sound/haptics toggle.
7. **Settings panel:** high-contrast colour mode (orange/blue in place of green/gold, for colour-blind players), light theme, sound, haptics.

Done when: a player can fix a mid-word mistake in one action, and a refresh loses nothing.

---

## Phase 2: Mechanics rework ✅

Goal: turn "guess until right" into a puzzle with information, tension and a finish line. This is the phase that changes the game most.

### 2.1 Daily puzzle as the main mode
The style guide's tagline is "a daily anagram puzzle", so the game should work that way.
- One puzzle per day, the same for everyone: the date picks the word and the seed (`seededRng` already exists in `random.ts`).
- A daily set of **5 words that get harder** (for example 5 → 6 → 7 → 8 → 9 letters, or 8 letters graded by difficulty). Five minutes, then done.
- Practice mode keeps the current endless queue for people who want more.

### 2.2 Feedback on every guess
- Limit guesses (for example 4 per word). After each check, tiles in the right position turn **green and lock**; the rest go back to the tray.
- Gold doesn't mean "wrong place" here, because in an anagram every letter is always in the word. Use gold for something else: tiles the player placed correctly **without** help, to show off on the share card.
- This replaces random guessing with steady narrowing, and makes the guess count meaningful for scoring.

### 2.3 Hints that cost what they give
Replace text hints with one consistent action: **Reveal**, which locks one more correct letter. Each reveal costs a point and shows as a different-coloured tile in the share grid. The two starting locked letters become the free baseline.

### 2.4 Scoring
`score = base by word length − guesses beyond the first − reveals`, minimum 1 for a solve, 0 for a skip. The daily total is out of a fixed, visible maximum.

### 2.5 Curated, graded word list
- Remove inflected forms (-ED, -ING, -LY where the base word is obvious), proper nouns (VICTORIA, CATHOLIC) and spelling-variant traps (MAXIMISE/MAXIMIZE).
- Score each word's difficulty from letter frequency, repeated letters, how common the word is, and how many words its letters could make. Build daily sets from difficulty bands.
- Use a full dictionary (for example a 5 to 9 letter subset of a public-domain word list) for **accepting** answers, separate from the curated list for **choosing** them.

Done when: a daily set takes 3 to 7 minutes, under 10% of words are skipped, and the guess distribution has a clear middle rather than piling up at "1 guess" or "skipped".

**As built:** daily #1 is 1 Dec 2026 and uses tiers 1–2 only; 4 guesses per word; 1 locked letter for 5–6 letter words and 2 for longer ones; Reveal can't fill the last open slot; the answer list is about 6,400 words drawn from SCOWL's shared US/UK lists (so no names or spelling-variant traps), graded with wordfreq; same-letter alternatives (e.g. INTEGRAL for TRIANGLE) are accepted. These numbers need tuning against real play.

---

## Phase 3: Retention and sharing ✅

1. **Stats sheet:** played, win %, current and best streak, distribution of guesses per word.
2. **Share card:** a spoiler-free grid of emoji tiles (🟩 solved clean, 🟨 solved with reveals, ⬛ skipped) plus the day number, copied to the clipboard or sent via the Web Share API.
3. **Countdown** to the next daily puzzle on the end screen, with a "keep practising" link.
4. **Word definitions** on the end screen (a short gloss bundled with the curated list, so it works offline).
5. **PWA:** manifest, icons, offline service worker, "add to home screen".
6. **Archive:** play past dailies (marked separately so they don't count toward streaks).

Done when: players have streaks worth protecting, and a result can be shared in one tap without spoiling the answer.

**As built:** the share text is one line per word (◇ wrong guess, ◆ clean solve, ✦ solved with a reveal, ✕ missed). Definitions come from WordNet and load as a separate chunk after the game starts. Archive replays use their own save slot, so they never disturb today's puzzle.

---

## Phase 4: Platform and quality (partly done)

Done:
- **End-to-end tests** (Playwright, desktop and phone): first visit, first-try solve, wrong guess, reveal, resume after reload, cursor aiming, drag and swap, a full daily with share and stats, archive isolation, practice, settings persistence.
- **Accessibility:** axe scans (WCAG 2.2 AA) of the board in all four colour schemes, every dialog and the summary screen, plus keyboard-only play. The scans caught and fixed:
  - white text on green and gold below 4.5:1 (buttons now use a deeper green; the gold is slightly darker)
  - white letters on orange in high-contrast mode (now dark letters)
  - grey-on-grey tab labels
  - muted text a shade too dim
- **Enter-key fix:** after clicking a button, Enter re-clicked that button instead of checking the answer. Enter now checks unless you've tabbed to a button.
- **CI** (`github-workflows/ci.yml`; move it into `.github/workflows/`): typecheck, unit tests, build with a bundle-size summary, then end-to-end and accessibility tests.
- **Deploy** (`github-workflows/deploy.yml`): GitHub Pages after CI passes on `main`.

Still to do (each needs a decision from you):
- **Analytics:** choose a privacy-friendly service (Plausible, Umami or similar) to measure skip rate and guesses per word, then re-grade word difficulty from real play.
- **Backend:** only if you want spoiler-proof daily words, accounts or leaderboards.
- **Localisation:** the word pipeline is ready for other languages; it needs word lists and a UI string table.
- **Visual snapshot tests:** best added once the look is final, and run in CI only (screenshots differ between operating systems).
- **Bundle:** the main script is about 65 kB gzipped, mostly the answer list and alternates. Fine for now; it could be split by word length if it grows.

## Suggested order and dependencies

```
Phase 0 ✅ ──► Phase 1 (UX) ──► Phase 2 (mechanics) ──► Phase 3 (retention)
                   │                                         ▲
                   └── 1.4 persistence ──────────────────────┘ (needed for streaks)
Phase 4 runs alongside from Phase 1 onward (CI and e2e tests first).
```

If you only do one thing next, do **2.1 + 2.2**: the daily set plus guess feedback. Those change the game far more than any visual polish.
