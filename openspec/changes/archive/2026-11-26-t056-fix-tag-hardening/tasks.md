# Tasks

## 1. Expiry during retests

- [x] 1.1 Arm the expiry timer in `RepairService.apply`'s `fixing()` helper right after the marker commits
- [x] 1.2 Test: a `keep_answer` and an `edit_checks` retest that never resolves expire after `FIX_TIMEOUT_MS` with the change event

## 2. Stale generation jobs

- [x] 2.1 Add `Repo.getJobStatus`
- [x] 2.2 In `GenerationQueue.run`, capture `fixing_since`. Skip activation, markability and status writes for a stale job (both the success and failure paths). Add an `isCurrent` guard to `assess`
- [x] 2.3 Tests: an expired job that later throws keeps "Fix didn't finish". An expired job that succeeds after a re-apply leaves the marker and active check set alone
- [x] 2.4 Make `RepairService.retest` stale-aware (guard passed to `assess`, card left alone on a stale error)
- [x] 2.5 Tests: an expired retest that passes or fails after a re-apply leaves the new marker alone

## 3. Duplicates mid-fix

- [x] 3.1 `duplicateCard` copies a card being fixed as `queued` with no reason and never copies the marker
- [x] 3.2 Test: duplicating a card being fixed queues the copy for generation, and the source is unchanged
