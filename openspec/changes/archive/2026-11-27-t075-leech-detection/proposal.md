# Proposal

## Why

A card the learner keeps forgetting costs review after review without sticking. Such cards are usually badly written, so the app should spot them (a *leech*) and, if the learner wants, take them out of study automatically until they are fixed. Suspension already records a `leech` reason (T-072), but nothing sets it yet. This change builds the detection engine, the settings and the data the leech UI (T-076) needs; it adds no UI.

## What Changes

- A card's lapses (times it was forgotten after being learned) are read from its live FSRS state and reported on every card read (card lists, single card, due items, exam candidates) and on card search hits. No migration.
- A card is a **leech** when it is ready and its lapses are at or above the leech threshold. Leech status is derived, never stored.
- New config `leech { threshold: 8 (2–99), autoSuspend: false }`: optional in the saved payload (a save that omits it keeps the stored value), clamped on read.
- When a rating, appeal correction or replay raises a card's lapses from below the threshold to at or above it, the rating result reports `becameLeech: true`; with auto-suspend on, the card is suspended with reason `leech` in the same transaction and the result also reports `leechSuspended: true`.
- When an undo, appeal correction or schedule reset lowers a card's lapses to below the threshold, a `leech` suspension is lifted. A learner's (`user`) suspension is never lifted or replaced by this.
- Changing the threshold or switching auto-suspend on never suspends or unsuspends existing cards; it applies to later crossings. Leech status itself follows the current threshold at once.
- Study screen (minimal): an Again rating that auto-suspended the card does not queue a retry of it in the session.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-suspension`: "Suspended cards can't be rated" now lets a correction lift a leech suspension; new requirements "Lapses and leech status", "Leech settings", "Leech crossing in rating results", "Automatic leech suspension" and "Leech suspension lifted by corrections".

## Impact

- `src/main/domain/scheduler.ts` (optional `onLapsesChanged` hook called by `apply`, `undo`, `replay` and `resetSchedule`), new `src/main/domain/leech.ts`, `src/main/context.ts`, `src/main/config.ts`, `src/main/db/repo.ts`, `src/main/services/study.ts`, `src/shared/types.ts`, `src/shared/ipc.ts`, new `src/shared/leech.ts`, one guard in `src/renderer/src/screens/Study.tsx`.
- No IPC channels added: the renderer reads `lapses` from cards and search hits, the settings from `config:get`, and saves them with `config:save`.

## Assumptions

- Lapses are FSRS lapses: an Again rating of a card in Review state. Again on a new, learning or relearning card is not a lapse.
- Leech status needs a ready card: a card being regenerated or needing attention is not reported as a leech (its lapses are still reported).
- A threshold change is future-only: no mass suspension or unsuspension. An existing `leech` suspension stays until the learner unsuspends the card or a correction lowers its lapses below the then-current threshold.
- Auto-suspend never overrides a learner's suspension, and only suspends a ready card that is not already suspended.
- Lifting needs the correction to lower the card's lapses (an unrelated correction on a leech-suspended card that leaves its lapses unchanged does not lift it, even if the threshold was raised meanwhile).
- The Easy upgrade can't raise lapses, so it never reports a crossing.
