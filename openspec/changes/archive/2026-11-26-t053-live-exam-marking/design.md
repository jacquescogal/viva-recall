# Design

## Context

t052 left `ExamService.finish(examId, onProgress?)` marking saved answers one at a time in position order, with concurrent `finish` calls sharing one run through a `marking` map, but only the first caller's `onProgress` heard the progress. The renderer awaited `exam:finish` behind a static "Marking answers…" panel. See proposal.md for the motivation.

## Goals / Non-Goals

**Goals:** a renderer screen fed by main-process progress events; parallel marking with a small global limit; marking that outlives the screen; deterministic e2e capture mid-way.

**Non-Goals:** persisting "being marked" across an app restart (in-flight state is memory only; unmarked answers are simply marked again on the next open); disputes (T-054).

## Decisions

- **In-flight map instead of one run per exam.** `ExamService` keeps `inflight: Map<examId, Map<position, Promise>>`. `startMarking(examId, positions?)` takes the unmarked answers not already in flight: multiple-choice ones are marked synchronously (so they're in the reply), free-text ones are queued through a FIFO limiter shared by all exams (`MARK_CONCURRENCY = 3`). An answer is removed from the map just before its event is emitted, so a read triggered by the event no longer reports it as marking. This keeps "each answer marked once" for overlapping submits and also allows a per-answer retry while other answers are still in flight. Alternative: one promise per exam (t052), which can't take a retry for one answer mid-run.
- **Listeners, not callbacks.** `onMarkProgress(listener)` returns an unsubscribe; every mark is emitted to all listeners. `finish(examId, onProgress?)` subscribes `onProgress` for that exam for the duration, then waits until the exam has nothing in flight. `registerIpc` subscribes once and forwards to the window as `EVENTS.examMarkProgress`; preload already allows every `EVENTS` value.
- **Non-waiting IPC.** `exam:submit` (finish if running, start marking, return the exam at once) and `exam:retryMark` (one position of a finished exam) replace `exam:finish`. The renderer never waits for the marker over IPC.
- **Profile once per batch.** `startMarking` asks for the marker profile once when the batch has free-text answers; each free-text job awaits it, so a rejection becomes that answer's `mark_error` (carry-over 2).
- **Renderer re-reads on each event.** `ExamMarkingView` subscribes, then reads `exam:get`, and on each event for its exam reads `exam:get` again, keeping only the newest reply (sequence counter). This avoids merging event payloads with a possibly older snapshot and covers events missed before subscribing. `ExamResult.marking` tells the row to show "marking…".
- **Bar and tally.** `SessionProgress` gains an optional `text` (visible and value text). The bar is marks out of the exam size; the tally counts ✓/✗ always and ?/! when non-zero.
- **Reduced motion.** The mark's appear animation and the "marking…" pulse live in `@media (prefers-reduced-motion: no-preference)`; the progress fill transition is turned off under `reduce`.
- **Time-up draft (carry-over 6).** `answer()` accepts answers up to `GRACE_MS = 5000` after the deadline while the exam is still running; past that it finishes the exam at its deadline as before. The renderer's `finish()` saves a changed non-empty draft before calling `exam:submit`. An auto-save a few seconds early was rejected: it loses whatever is typed after it.
- **e2e hold.** `StubMarker.hold()`/`release()` park `noul` calls on a gate; the probe exposes them, so the run shoots the marking screen with free-text rows still "marking…", then releases.

### Corrections to the t052-exam-navigation-r1 design

- The flag toggle is not disabled while a flag is stored: it stays enabled with `aria-busy`, and toggles are ignored until the request ends.
- There is no "where next" override on the save path. `leave(then)` saves a changed draft (staying put on failure) and then runs the caller's continuation with the answered flags as they are after the save; a navigator jump's continuation goes to the chosen question.

## Risks / Trade-offs

- [A slow marker holds up other exams' marking] → limit is global by design; per-exam limits would multiply load on the marker.
- [5-second grace lets an answer in just after time] → small and only while the exam is still running; the finish time stays the deadline.
- [One `exam:get` per event] → local SQLite reads of one exam; negligible next to marker latency.
