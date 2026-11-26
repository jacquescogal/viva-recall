# Proposal

## Why

Two small follow-ups from earlier reviews. Users who picked Dark still see a white native window for a moment at
startup, because the Electron window is created with the default (white) background before the page paints, and the
System hint reads "Following OS: dark" in lower case. In the Library pane, a subdeck's due count must agree with the
cards the pane lists for it: due cards in an archived descendant must never be counted when those cards are hidden.

## What Changes

- The main process creates the window with a background colour matching the theme the user saved (Dark, Light, or the
  OS scheme under System), and updates it when the user changes theme or the OS scheme changes under System.
- The renderer mirrors the theme choice to the main process (on start and on every change), which stores it in the
  app's settings so it is available before the next window is created.
- The System hint is capitalised: "Following OS: Dark" / "Following OS: Light".
- The Library pane's Subdecks (and All decks' Decks) rows never count due cards in effectively archived decks, so a
  subdeck whose only due cards are in an archived child shows 0 due; this is pinned by tests at the data and pane level.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `appearance`: the native window background follows the saved theme before first paint; the System hint names the
  resolved theme capitalised.
- `library`: subdeck due counts in the pane exclude cards in effectively archived decks.

## Impact

- `src/main/index.ts`, new `src/main/windowTheme.ts`, `src/main/ipc.ts`, `src/shared/ipc.ts` (new
  `appearance:setTheme` channel), `src/renderer/src/components/ThemeControl.tsx`, `src/renderer/src/theme.ts`.
- `src/renderer/src/deckPane.ts` (documentation of the due-count contract) and tests in `deckPane.test.ts` and
  `src/main/db/deckStates.test.ts`.
- No schema migration: the choice is stored in the existing `settings` table under a new key.

## Assumptions

- The renderer's localStorage stays the source of truth for the theme (it is read synchronously before first paint by
  `theme-init.js`); the main-process copy is a mirror used only for the native window background. A user upgrading
  from an earlier version gets the OS-based background on the first start, and the mirrored choice from then on.
- `deckStats` already excludes due cards in descendants whose effective state differs from the deck's (so archived
  descendants never count). The fix therefore locks that contract with tests and documents it in the pane code rather
  than changing the query; with "Show archived" on, an archived subdeck still shows 0 due, consistent with the
  deck-management rule that archived decks have no due cards.
