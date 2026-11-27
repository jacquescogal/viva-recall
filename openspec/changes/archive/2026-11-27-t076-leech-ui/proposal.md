# Proposal

## Why

The app already notices leeches (cards whose lapses reach the threshold) and can suspend them automatically, but the learner sees none of it: there is no way to change the threshold, no sign of a leech in the Library or on its card page, and nothing in Study says a rating just made a card a leech. A leech is usually a badly worded card, so each of these places should also lead straight to the repair assistant.

## What Changes

- Settings gets a **Leeches** panel: a threshold field (whole number 2–99, default 8) and a "Suspend leeches automatically" checkbox (default off), saved with Save settings. It explains that a new threshold applies from now on and never suspends cards in bulk. An out-of-range threshold blocks saving with an error, like the daily limits.
- Library: a **Leech** badge on the rows of leech cards and a **Leeches only** filter beside "Suspended only", kept and cleared like the other filters.
- Card page: a leech card shows a notice "This card has lapsed N times — it may be badly worded", saying "Suspended as a leech" when it is, with **Fix with assistant** that opens the repair pane exactly like the flagged-card button. A multiple-choice leech points to its Options tab instead.
- Study: when a rating (submitted answer, manual or self rating, or an appeal that settles the rating) makes the card a leech, the result shows a leech notice, "Suspended automatically" when it was, and a **Fix with assistant** button in the result's action row (← / → and Tab reach it). It ends the session at that card and opens the card page with the repair pane, Back returning to the session summary.
- Study set-aside follow-ups: a result whose rating suspended the card as a leech offers Bury but no Suspend (suspending again would replace the leech reason with the learner's, which an undo or appeal could then not lift); Bury and Suspend also wait for an in-flight submit, rating or dispute; their errors and the undo error are cleared when the next card shows.
- The repair assistant is told how many times the card has lapsed, so it can explain a leech that is not flagged.
- Engine follow-ups: an automatic leech suspension or its lifting announces a card change, so an open Library or card page refreshes; an appeal's result reports a leech crossing and Study does not retry a card the appeal suspended as a leech; the leech settings are read once per rating so the suspension and the reported outcome always agree.
- e2e: one seeded leech card, the Settings Tab walk includes the new controls, and new screenshots (light and dark).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-suspension`: new requirements for the Leeches settings panel, the Library leech badge and filter, the card page leech notice, the Study leech notice, card-change announcements for leech suspensions, and leech crossings reported by appeals.
- `card-suspension` (modified): "Bury and suspend the current study card" offers only Bury on a result whose rating suspended the card as a leech.
- `card-repair`: "Fix with assistant" is also offered for leech cards, and the repair context includes the card's lapses. "Repair context" is modified to list the lapses.

## Impact

- Renderer: new `components/LeechSettings.tsx`; `screens/Setup.tsx` (Leeches panel, shared save validation), `screens/Library.tsx`, `libraryFilter.ts`, `deckPane.ts`, `librarySelection.ts`, `screens/CardDetail.tsx`, `screens/Study.tsx`, `screens/Appeal.tsx` (passes the confirm's leech outcome to its caller), `App.tsx` (threshold and the card route's `repair` flag), `styles.css`.
- Main: `domain/leech.ts` (settings read once per rating, change callback), `services/study.ts`, `services/appeals.ts`, `context.ts`, `prompts/repair.ts`.
- e2e: `src/main/e2e/seed.ts` unchanged in shape; `e2e/fixture.json` gains one leech card; `e2e/run.mjs` Settings walk, leech checks and screenshots.
- No new IPC channels, no migration.

## Assumptions

- Fix with assistant from Study can't keep the session running underneath the card page (the session lives in the Study screen), so it ends the session at that card: the card is counted in the summary, the remaining cards stay due, and Back from the card page shows the summary. The notice says so.
- A multiple-choice card has no checks for the repair chat to work on; its leech notice offers "Edit options" (the Options tab) instead of the repair chat, and Study's button reads "Edit card".
- The leech notice is not shown while a fix is being processed (the card reads "Fixing…"), like the flagged notice.
- The Leech badge and filter use the threshold from the saved settings; a threshold typed but not saved has no effect anywhere.
- The Study notice reports the lapses from the rating's new schedule; after an appeal it uses the appeal's outcome and reads the card for the lapses.
