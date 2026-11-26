# Proposal

## Why

After applying a fix in the card repair assistant the app returns to the Library, but nothing on the card says it is being fixed: a regenerating card shows a neutral "queued"/"generating…" badge and can come back flagged a moment later, and while a check-based fix is retested the card still reads "needs attention". The learner can't tell a card that is being fixed from one that still needs them, and if the background work dies (crash, app closed) nothing tells them the fix never finished.

## What Changes

- Applying a repair option that triggers background work (`correct_answer`, `rewrite_question`, `regenerate`, `keep_answer`, `edit_checks`) records a processing marker on the card, with its kind (`fixing`, or `regenerating` for `regenerate`) and start time, together with the apply.
- While the marker is set, the card shows "Fixing…" (or "Regenerating…") instead of its status in the Library card rows and the card detail header; it is not counted as needing attention (Library banner, nav count), not listed by "Needs attention only", and the card detail hides the "needs attention" notice.
- The marker clears when processing reaches a result (ready, needs attention with the new reason). If processing fails, the card returns to needs attention with "Fix didn't finish" and the error.
- Expiry: a marker older than 5 minutes is expired by a timer while the app runs and by a sweep at startup; the card returns to needs attention with the reason "Fix didn't finish", and the card's still-pending generation jobs are dropped so the fix can be retried.
- Views update live through the existing cards-changed event.
- Cards queued for check generation (import, From notes, new cards) keep their "queued"/"generating…" status and are never counted as needing attention (already true; now covered by tests).

## Capabilities

### New Capabilities

### Modified Capabilities
- `card-repair`: applying an option marks the card as fixing until processing finishes or expires.
- `library`: fixing cards show the tag and are left out of the attention count and filter.

## Impact

- DB migration 12 (`card_fixing`): adds nullable `fixing` and `fixing_since` columns to `cards`.
- `Card` gains `fixing` and `fixing_since`.
- `RepairService` (marker set, expiry timer, startup sweep), `GenerationQueue` (failed fix → needs attention), `Repo` (marker cleared by any result status), `AppContext.start`.
- Renderer: `StatusBadge`, `libraryFilter.flagged`, App nav count, `CardDetail` notice, Write cards session groups.

## Assumptions

- `keep_answer` and `edit_checks` keep retesting inside the apply call (as today), so the flash still states the final result; the marker covers that retest window, and protects against the retest being interrupted.
- `manual_marking` finishes instantly and sets no marker.
- The marker is not used for user-started regeneration or edits outside the repair assistant; those keep showing "queued"/"generating…", which already don't count as needing attention.
- A generation failure during a fix ends as needs attention with "Fix didn't finish: <error>" rather than `failed`, so the card says the fix didn't finish and offers "Fix with assistant" again.
- The timeout is 5 minutes from apply. A fix queued behind a very large import may expire before its job starts; its pending job is then dropped and the learner can retry.
- The e2e stub agents always fail, so a repair cannot be completed in the e2e run; the Fixing state is covered by service and component tests instead of an e2e screenshot.
