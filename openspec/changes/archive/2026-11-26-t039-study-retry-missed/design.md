# Design

## Context

The Study screen keeps the session in renderer state: `queue: StudyItem[]` from `study:due`, an index `i`, and a per-card `cur` ref holding the final grade (set by submit, manual/self rating, Easy, or the appeal outcome). `next()` pushes a `SessionEntry` and advances; the session ends when `i + 1 >= queue.length`. `SessionProgress` (T-038) gets `done = i + (rated ? 1 : 0)`, `current = i + 1`, `total = queue.length`.

## Goals / Non-Goals

**Goals:** retries in the renderer queue only; every retry uses the existing submit/rate calls so main logs and schedules it.

**Non-Goals:** changing the service, IPC or due-queue query; any lobby change.

## Decisions

- **Pure queue helper.** `studyQueue.ts` exports `QueueItem = StudyItem & { retry?: number }` and `requeue(queue, index, gap = 3)`, which returns a new queue with a copy of `queue[index]` (retry count + 1) inserted at `min(index + 1 + gap, queue.length)`. A multiple-choice copy gets a fresh `shuffleOptions` order of its `choices` (same options, so marking by option text is unaffected), honouring "Shuffled options in study". `shuffleOptions` moves to `@shared/mcq` so main (session start, exam) and the renderer (retries) use the same Fisher–Yates; `requeue` takes an injectable `random` for deterministic tests. Unit-testable without React. Alternative (mutating, or a separate retry list merged on the fly) is harder to reason about with the progress formula.
- **Decide in `next()`.** The final grade is only settled when the user moves on (the appeal outcome and the Easy upgrade both land before `next`), so `next()` re-queues when `cur.grade === 1` and computes "session over" against the new queue length. Unrated entries (grade null) never re-queue, which covers unsure-then-closed appeals.
- **Progress unchanged.** `total = queue.length` already grows with the queue and `done = i + (rated?1:0)` counts finished entries, so `SessionProgress` needs no change.
- **Summary.** `SessionEntry` gains an optional `retry` flag (true for re-shown entries). `summarize` groups entries by card: `reviewed` = distinct cards; a card is missed if any attempt was graded 1, else recalled if any attempt was graded ≥2; `retries` = entries with `retry`; `missedList` holds each missed card once with its retry count. Verdict and dispute counts stay per answer, as they describe marker behaviour.

## Risks / Trade-offs

- [A card the user keeps missing extends the session indefinitely] → Accepted by the human decision ("can come back repeatedly"); the user can always leave the session.
- [Fill steps back when the total grows] → Specified behaviour; the popup text keeps it understandable.
