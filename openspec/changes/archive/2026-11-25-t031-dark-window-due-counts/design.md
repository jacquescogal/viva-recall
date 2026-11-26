# Design

## Context

- The theme choice lives in renderer `localStorage` (`viva-recall.theme`); `public/theme-init.js` applies a Light/Dark
  choice before first paint. The main process cannot read that storage before a window (and its session) exists, so
  `new BrowserWindow()` uses Electron's default white background and a Dark user sees a white flash.
- The main process already has a SQLite `settings` table (`Repo.getSetting/setSetting`), opened by `AppContext`
  before `createWindow()` runs.
- Library pane subdeck rows take card counts from `subtreeCounts(visibleCards)` and due counts from
  `decks:stats` (`Repo.deckStats`). `deckStats` rolls up due cards only from descendants whose effective state rank
  equals the root's, and gives an effectively archived root 0 due.

## Goals / Non-Goals

**Goals:**
- Correct native background from the very first frame of the window, for Dark, Light and System.
- Capitalised System hint.
- A subdeck's pane due count never includes archived descendants' due cards.

**Non-Goals:**
- Moving the source of truth for the theme out of localStorage, or changing `theme-init.js`.
- Changing the native theme (`nativeTheme.themeSource`), menus or title bar.
- Changing due-count semantics for inactive subdecks (deck-management: due counts only cover decks the selection
  would study).

## Decisions

1. **Mirror the choice to the main process over IPC and store it in `settings`.** A new channel
   `appearance:setTheme` (argument `'light' | 'dark' | 'system'`, zod-validated) is called by `ThemeControl` on mount
   (so existing users' saved choice is mirrored on their first run with this version) and on each pick. Main stores it
   as setting `theme` and immediately calls `setBackgroundColor` on the sender's window.
   At startup `createWindow()` reads the stored choice (missing or unrecognised → System) and passes
   `backgroundColor` to `new BrowserWindow()`. For System it uses `nativeTheme.shouldUseDarkColors`, and a
   `nativeTheme` `updated` listener re-applies the colour so an OS switch under System keeps the background right.
   - *Alternative: set `nativeTheme.themeSource`.* Rejected: it would also force the renderer's
     `prefers-color-scheme`, so the System hint (which reads `matchMedia`) could briefly report a forced value
     during a switch, and it changes native chrome beyond this task. We only need the background colour.
   - *Alternative: a separate JSON file in `userData`.* Rejected: the settings table already exists and is open
     before the window is created.
2. **Background colours equal the CSS `--bg` token** (`#f7f7f5` light, `#15171a` dark), kept in a small pure module
   `src/main/windowTheme.ts` (`parseWindowTheme`, `windowBackground`) with unit tests; a test reads `styles.css` to
   keep the two in step.
3. **Hint text from a pure helper** `systemHint(osPrefersDark)` in `theme.ts`, using the `THEME_CHOICES` labels, so
   it is capitalised and unit-tested.
4. **Due counts: keep `deckStats` as the source, pin the contract.** The pane cannot derive due counts from the
   visible cards (cards carry no schedule), and `deckStats` already excludes archived descendants (their rank differs
   from any non-archived root) and gives archived decks 0. So the code change is documentation of that contract in
   `deckPane.ts` plus tests: a repo test for the exact acceptance case (subdeck whose only due cards are in an
   archived child) and a pane-level test that feeds real `deckStats` output and visible-card counts into
   `subdeckRows`, checking the due and card counts agree.

## Risks / Trade-offs

- Two copies of the choice (localStorage and settings) can diverge if IPC fails; the effect is limited to the native
  background on the next start, and the next mount re-syncs.
- First start after upgrading uses the OS-based background until the renderer mirrors the choice once.
