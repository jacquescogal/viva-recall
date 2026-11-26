# Proposal

## Why

A card rated Again disappears from the session until FSRS brings it back later, even though ts-fsrs's short relearning step already makes it due again within minutes. Retrying it a few cards later in the same session (R-019) lets the learner relearn it while it is fresh, and the retry is a real, logged review.

## What Changes

- A card whose outcome is rating 1 (Again) — an auto "wrong" verdict, a manual or self rating of 1, or an appeal resolved to 1 — is re-inserted about 3 cards later in the session queue, or at the end if fewer remain. It keeps coming back until it is rated 2 or higher. Cards rated 2+ and cards left unrated do not come back. An "unsure" card comes back only once its outcome is a 1.
- The retry goes through the normal submit/rate path, so it is marked, logged and scheduled like any review. Study-ahead sessions retry the same way.
- A multiple-choice retry shows its options in a fresh random order, as the existing "Shuffled options in study" requirement asks of every presentation.
- Each re-insertion grows the session total by one; the progress bar and its popup use the grown total ("Card X of N · M left").
- A re-queued card shows a small "Retry" badge.
- The session summary counts each card once for cards studied and recalled/missed, and shows how many retries the session had and which cards were retried.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `review-scheduling`: adds in-session retry of missed cards, its effect on the session total, and the Retry badge.
- `study-stats`: the session summary and its missed list become retry-aware: each card counts once, a card is missed if any attempt was Again, and retries are shown.

## Impact

- Renderer only: new pure helper `src/renderer/src/studyQueue.ts`; `src/renderer/src/screens/Study.tsx` (queue/session part only, the lobby is untouched); `src/renderer/src/screens/StudySummary.tsx`; `src/renderer/src/studyStats.ts` (`summarize` and `SessionEntry`); `shuffleOptions` moves from `src/main/domain/mcq.ts` to `src/shared/mcq.ts` (re-exported from the old module) so the renderer can reshuffle a retry.
- No IPC, service or database changes: the retry uses the existing `study:submit`, `study:manualRate`, `study:selfRate` and appeal calls.

## Assumptions

- "About 3 cards later" means three other entries are shown before the retry (inserted at position current + 4), or the retry goes at the end of the queue if fewer than three remain.
- With retries, a card counts as missed if any of its attempts in the session was rated Again, otherwise as recalled if it was rated; "by final rating" alone would make "missed" always empty, since a retried card always ends the session rated 2+ or unrated. Marker verdict and dispute counts stay per answer.
