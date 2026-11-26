# Proposal

## Why

The fixing marker added in T-055 has three gaps. The expiry timer is only armed after `apply()` returns, so a `keep_answer`/`edit_checks` retest whose markability test hangs leaves the card marked as fixing with no timer running. A `regenerate` job that was expired keeps running; when it later throws it overwrites "Fix didn't finish" with `failed` and the raw error, and when it later succeeds after the fix was re-applied it activates its stale check set and clears the new fix's marker early. And duplicating a card mid-fix copies its stale "needs attention" status and reason, so the copy is never generated.

## What Changes

- `RepairService.apply()` arms the expiry timer as soon as the fixing marker is committed, before any retest is awaited (the final call after the switch stays).
- `GenerationQueue.run()` captures the card's `fixing_since` when a job starts. Before activating a generated check set, and before acting on a failure, it checks that the job is still `generating` and the card's `fixing_since` is unchanged. A stale job leaves the card alone: it doesn't change its status, reason, marker or active check set. A stale job still marked `generating` is marked `failed`.
- `RepairService.retest` ignores the result or error of a retest whose fix expired or was re-applied.
- `Repo.getJobStatus(jobId)` reads a generation job's status.
- `Repo.duplicateCard` copies a card that is being fixed as `queued` with no status reason, so `CardService.duplicate` queues generation for the copy. The fixing marker is never copied.

## Capabilities

### New Capabilities

### Modified Capabilities
- `card-repair`: the expiry timer also covers retests; stale generation jobs don't touch the card; duplicates of a card being fixed are queued.

## Impact

- `src/main/services/repair.ts`, `src/main/services/generation.ts`, `src/main/db/repo.ts` (`duplicateCard`, new `getJobStatus`). No migration.
- Tests in `repair.test.ts`, `generation.test.ts`.

## Assumptions

- A job is stale when its row is no longer `generating` (expired by `expireFixing`) or the card's `fixing_since` differs from the value seen when the job started (the fix was re-applied, expired, or the card was deleted). For cards that aren't being fixed, `fixing_since` stays `null`, so ordinary generation behaves as before.
- The staleness check runs inside the transaction that would activate the check set, and once more before the markability verdict is written, because a fix can expire during the markability test.
- A stale job whose row was already failed by expiry keeps that error ("Fix didn't finish"). A stale job still `generating` is failed with "Superseded: the card changed while its checks were generated".
- Duplicating a multiple-choice card stays `ready` even if it's being fixed (multiple-choice cards have no generation step).
- `RepairService.retest` (`keep_answer`/`edit_checks`) is stale-aware in the same way, because it's the same bug class. It captures `fixing_since` when the fix is applied and passes an `isCurrent` guard to `queue.assess`. If the marker changed or expired, its catch branch leaves the card alone (the apply call still rejects with the error), so it doesn't overwrite a re-applied fix with "Fix didn't finish: <error>".
