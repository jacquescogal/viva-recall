# Design

## Context

Why the card still looked flagged after a fix (observed in the code):
- `correct_answer`, `rewrite_question` and `regenerate` go through `GenerationQueue.enqueue`, which sets the card `queued` at once. That status is not counted as needing attention, but its badge is a neutral "queued"/"generating…" that says nothing about a fix, and the card often comes back as needs attention a moment later. Nothing marks it as being fixed.
- `keep_answer` and `edit_checks` await `queue.assess` inside the apply, so while the markability test runs the card is still `needs_attention` with its old reason. If the test throws, the card stays flagged with the old reason.
- Nothing notices a fix that never finishes. `resetInterruptedJobs` re-queues jobs at startup, but nothing tells the learner.

## Goals / Non-Goals

**Goals:** one small marker that every view reads; it clears with the result; a timer and a startup sweep expire it.

**Non-Goals:** a new card status or state machine; changing the queue order; marking edits or regeneration started outside the repair assistant.

## Decisions

- **Marker columns rather than a new status.** Migration 12 `card_fixing` adds `cards.fixing` (`'fixing' | 'regenerating' | NULL`) and `cards.fixing_since`. Adding a status would mean rebuilding `cards` to change its CHECK constraint and touching every status switch. The underlying status keeps working (queued → generating → result), so study selection and the Author screen groups are unchanged.
- **Cleared by any result status.** `Repo.setCardStatus` clears the marker whenever the status becomes `ready`, `needs_attention` or `failed`. Every way processing ends (assess, generation failure, manual marking, expiry) goes through it, so nothing can forget to clear it. `queued`/`generating` keep it.
- **Set with the apply.** `RepairService.apply` sets the marker in the same transaction as the card update and the enqueue (or the new check-set version for `keep_answer`/`edit_checks`).
- **Failure.** In `GenerationQueue.run`, a failure on a card with a marker sets `needs_attention` with "Fix didn't finish: <error>" instead of `failed`. A thrown retest in `keep_answer`/`edit_checks` does the same, then rethrows so the repair pane shows the error.
- **Expiry.** `RepairService` keeps one timer, armed for the oldest marker's deadline (`fixing_since + 5 min`). When it fires it expires every overdue marker (`needs_attention`, "Fix didn't finish", queued/generating jobs for the card marked failed), notifies the renderer per card, and re-arms for the next marker. `startFixWatch()` runs the same sweep at startup, before the queue resumes interrupted jobs, then arms the timer for the remaining markers. Timer uses `unref` so it never keeps the process alive.
- **Renderer.** `StatusBadge` takes `fixing` and shows "Fixing…"/"Regenerating…" (info style). `flagged()` excludes fixing cards, so the Library banner, the "Needs attention only" filter and row reasons follow; the nav count uses the same rule. `CardDetail` hides the needs-attention notice while fixing. Live updates use the existing `cardsChanged` event (the queue and sweep already emit it; `apply` emits it after setting the marker for retest actions).

## Risks / Trade-offs

- [A fix queued behind a large import can expire before it starts] → its pending job is dropped and the learner sees "Fix didn't finish" and can retry; 5 minutes is far longer than one generation.
- [An in-flight generation can finish after its marker expired] → it overwrites the status with the real result, which is more useful than the expiry reason.
- [Migration id clash with a parallel task] → this change takes id 12; a parallel migration must take the next id.

## Migration Plan

Migration 12 adds two nullable columns; existing cards get NULL (not fixing). Rollback: the columns are ignored by older code.
