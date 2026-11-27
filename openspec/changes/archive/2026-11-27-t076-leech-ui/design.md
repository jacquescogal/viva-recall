# Design

## Context

The leech engine is in place: `lapses` on every card and search hit, `isLeech(card, threshold)` and `DEFAULT_LEECH` in `src/shared/leech.ts`, an optional `config.leech`, `becameLeech` / `leechSuspended` on rating results, and the scheduler's `onLapsesChanged` hook (`leechHook`) that suspends and lifts leech suspensions inside the rating's transaction. The Library and card page already show `SuspensionBadge` and have a "Suspended only" filter. This change is mostly renderer work plus four small engine follow-ups.

## Goals / Non-Goals

**Goals:** show leeches wherever cards are listed or studied, lead each place to the repair assistant, and make the leech settings editable; close the engine follow-ups from the engine review.

**Non-Goals:** no new IPC channel, no migration, no bulk "suspend all leeches" action, no change to how leeches are detected.

## Decisions

- **Threshold source in the renderer.** `App` already loads `config:get`; it passes `config.leech.threshold` (falling back to `DEFAULT_LEECH`) to the Library and the card page as a prop, and reloads it after Save settings. Alternative: each screen calls `config:get` itself, which adds a fetch and a loading state per screen for one number.
- **Filter.** `LibraryFilters` gains `leechOnly`; `filterCards` takes the threshold as an optional fourth argument (default `DEFAULT_LEECH.threshold`), so existing callers keep working. `searching`, `clearSearch` and `filtersKey` include it like `suspendedOnly`.
- **Settings panel.** `LeechSettings.tsx` mirrors `LimitSettings`: it keeps the typed text, reports the parsed settings or `null` while invalid, and Setup keeps one more "invalid" flag checked in the shared `finish` path, so the error names the panel ("Leeches: …").
- **Card page.** The flagged notice's click handler is pulled out as `openRepair(e)` and shared by the leech notice's button, so both behave identically (opener recorded, stays enabled, a second press focuses the chat). The card route gets an optional `repair: true`; the card page then opens the chat once the card has loaded, with the leech notice's button as the opener so Esc returns focus there.
- **Study.** The screen keeps a `leech` state `{ lapses, suspended }` set from a rating result (lapses from the new log entry's `state_after`) or from an appeal's outcome (lapses from `cards:get`). The notice sits above the action row; its button is inside the row, before Next, so ← from Next and Shift+Tab reach it while Next stays the default. Activating it records the current card's summary entry, ends the session (`setSession`) and navigates to the card route with `back: { name: 'study' }` and `repair: true` (or `tab: 'options'` for multiple choice).
- **Study set-aside follow-ups (from the bury/suspend in Study review).** A result whose rating suspended the card as a leech shows Bury but no Suspend, and `setAside('suspend')` skips the request in that case, so the `leech` reason (which an undo or appeal can lift) is never replaced by the learner's. An `answering` ref is set for the duration of a submit, rating or dispute request and checked by Bury and Suspend, like the `locked` ref for undo. `reset()` (moving to another card) clears the set-aside and undo errors and the leech notice.
- **Appeal outcome to Study.** `AppealScreen`'s `onClose` gets an optional argument: the leech outcome of a confirm made in it. Existing callers ignore it.
- **Change announcements (follow-up 1).** `leechHook` takes an optional `onChange(cardId)` called after it changes a suspension; `AppContext` passes its `onCardChanged`. It fires inside the transaction; the renderer refetches after the IPC reply, when the write has committed.
- **Appeal results (follow-up 2).** `AppealService.confirm` compares the card's lapses before and after applying the verdict and returns the `LeechOutcome` alongside the appeal.
- **Settings read once (follow-up 4).** `pinnedLeech(read)` in `domain/leech.ts` wraps the settings reader with `pin(fn)`: during `fn` every read returns one snapshot. `AppContext` passes the pinned reader to the hook, `StudyService` and `AppealService`; they pin around "apply the rating, then compute the outcome". Plain functions still work (tests pass `() => settings`).
- **Repair context.** `repairContext` adds a "Lapses" line when the card has any, and says a ready card is not flagged, so the assistant can talk about wording instead of claiming nothing is wrong.

## Risks / Trade-offs

- [Fix from Study ends the session] → the notice says so; the remaining cards stay due and a new session picks them up. Keeping a session alive under another screen would mean lifting the whole session state out of Study, which T-074 is also editing.
- [Parallel edits to Setup.tsx, Study.tsx, styles.css, run.mjs] → edits are kept to a new panel line and the shared `finish` check in Setup, a few local additions in Study, a marked section in styles.css and appended e2e steps.
