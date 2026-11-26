# Design

## Expiry during retests

`apply()`'s `fixing()` helper commits the marker in a transaction. Right after the transaction it calls `armExpiry()`. `armExpiry()` is idempotent: it clears the timer and re-arms it for the oldest marker. So the timer runs while `retest()` awaits `queue.assess`. When the timer fires, `expireFixes()` sets the card to needs attention with "Fix didn't finish" and emits the change event. The final `armExpiry()` after the switch is kept. It re-arms for whatever markers remain.

## Stale generation jobs

`run(jobId, cardId)` reads the card once at the start and keeps `since = card.fixing_since`. `current()` returns true when:

- `repo.getJobStatus(jobId) === 'generating'`, and
- `repo.getCard(cardId)?.fixing_since === since`.

`expireFixing` sets the job to `failed` and clears the marker. Re-applying the fix sets a new `fixing_since`. Either change makes the job stale.

- Success path: once `generateCheckSet` resolves, the transaction that inserts and activates the check set first checks `current()`. If the job is stale, nothing is inserted. `assess()` takes an optional `isCurrent` guard and checks it after the markability test, before writing markability or the card status. A stale result is dropped. The markability test can take long, so this second check is needed.
- Failure path: if the job is stale, the card is left alone. If the job row is still `generating`, it is set to `failed` with the error. If the row was already failed, it isn't touched.
- In both cases the change event still fires from `finally`, which is harmless.

`getJobStatus` is a one-line getter next to `setJobStatus`.

## Stale retests

`retest()` runs synchronously right after the `fixing()` transaction, so it reads the card's `fixing_since` at that point. Its guard is `since !== null && card.fixing_since === since`. The guard goes to `queue.assess` as `isCurrent`, so a stale result writes nothing. On error the card is set to "Fix didn't finish: <error>" only while the guard holds. The error is rethrown either way, so the old `apply()` call still rejects.

## Duplicating mid-fix

`duplicateCard` runs one more update, before the multiple-choice update: `status = 'queued', status_reason = NULL` when the source has `fixing IS NOT NULL`. The existing multiple-choice rule (always `ready`) runs after it and still wins. `fixing`/`fixing_since` aren't in `CARD_COPY_COLUMNS`, so they default to `NULL`. A comment there now says they must never be copied. `CardService.duplicate` already enqueues a non-multiple-choice copy that is `queued`.
