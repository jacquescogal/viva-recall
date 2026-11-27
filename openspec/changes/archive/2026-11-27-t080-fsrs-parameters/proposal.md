# Proposal

## Why

Every card is scheduled with one fixed set of FSRS parameters, so the learner can't trade more reviews for better recall (or the reverse), can't cap how far out a card is pushed, and gets every card rated on the same day due on the same later day. The scheduler needs per-card parameters taken from settings and deck overrides. The Settings and deck UI follow in later tasks; this change builds the engine, the stored settings and the IPC.

## What Changes

- New scheduling settings in the app config (`fsrs`): desired retention (default 0.9, 0.70–0.97), maximum interval in days (default 36500, 1–36500) and fuzz on/off (default on). Optional in the saved payload; a save that omits them keeps the stored values, and stored values out of range are clamped on read.
- Migration 17 `deck_desired_retention`: `decks.desired_retention REAL` (NULL = inherit). A deck's override applies to its subdecks unless a subdeck sets its own; the nearest deck up the tree with an override wins, else the global setting.
- The scheduler resolves a card's parameters at each rating, override and replay (retention from its deck chain, maximum interval and fuzz global). Intervals never exceed the maximum interval.
- Changing a setting or an override affects only future ratings: stored due dates are left as they are until the card's next review.
- `Repo.setDeckRetention(deckId, value | null)`, `Deck.desired_retention`, IPC `decks:setRetention [id, number(0.70–0.97) | null]`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `review-scheduling`: "FSRS scheduling" no longer uses fixed default parameters; "Schedule replay after overturned mark" replays with the card's current parameters; new "Scheduling settings" and "Deck desired retention" requirements.

## Impact

- `src/main/domain/scheduler.ts` (parameter-aware `step`, cached FSRS instances, `Scheduler(repo, paramsFor)`), `src/main/context.ts`, `src/main/config.ts`, `src/main/db/migrations.ts`, `src/main/db/repo.ts`, `src/main/ipc.ts`, `src/shared/ipc.ts`, `src/shared/types.ts`.
- Existing data: decks get a NULL override (inherit); existing configs get the defaults. Existing due dates are unchanged.
- With fuzz on, intervals of 3 days or more spread by a small amount. The spread is seeded from the card's state and the review time, so replaying the same history gives the same result.

## Assumptions

- The board task's names are used for the config: `fsrs: { desiredRetention, maximumInterval, enableFuzz }` with retention 0.70–0.97 (the sprint note's `scheduling { … fuzz }` and 0.99 upper bound differ; the board task and the follow-up UI task T-081 both use `fsrs` and 0.70–0.97). The human decision overrides the board's `enableFuzz: false`: fuzz defaults to on.
- Retention changes are future-only; no reschedule of existing due dates is offered (not trivially safe, and not asked for).
- Appeal overrides replay the card's history with the parameters in force at replay time (current settings and the card's current deck), not the ones in force at each original rating, since parameters aren't stored per review. Undo restores the stored state before, so it needs no parameters.
- Moving a card to another deck changes the retention used from its next rating.
- The maximum interval is a hard cap: when the library's ordering rule (Easy at least one day longer than Good) would go past it, the interval is cut to the cap.
