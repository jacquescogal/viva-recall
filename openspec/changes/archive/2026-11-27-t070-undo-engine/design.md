# Design

## Context

`review_log` is append-only. `superseded_by` links a replaced entry to its replacement; `superseded_by = id` means
"retired by a schedule reset, still counted" (`countedReviews`). `Scheduler.replay()` rebuilds a card from its live
entries but returns early when none remain, so it can't express "back to before the first review".

## Goals / Non-Goals

**Goals:** undo the card's latest live rating exactly; keep the entry; keep stats and appeals consistent.

**Non-Goals:** the Undo control, keyboard shortcut and session undo stack (next task); undoing older entries; redo.

## Decisions

- **New `undone_at` column (migration 14)** instead of supersede: an undone entry must stop counting, while a
  self-superseded one still counts, so the two need different markers. Live = `superseded_by IS NULL AND undone_at IS
  NULL`; counted = `(superseded_by IS NULL OR superseded_by = id) AND undone_at IS NULL`.
- **Latest live entry only.** `Scheduler.undo` restores the entry's stored `state_before` directly (no replay). Since
  the entry is the latest live one, its `state_before` is the state after the previous live entry (kept current by
  `replay`), or the start state when it was the only one — which `replay` can't produce.
- **Refusals in the scheduler** (missing, superseded, reset-retired, undone, not latest) so every caller gets them;
  **policy refusals in `StudyService.undo`** (archived deck, disputed mark — the human decision).
- **Appeals:** `applyVerdict` used to treat "no live entry" as "unsure, apply the first rating now". With undo, a mark
  can have no live entry because its rating was undone; `repo.markRatingUndone(markId)` distinguishes it, and the
  appeal then only records the verdict change (mark `overridden` when correct/wrong flips) without rating.
- **`history:log`** still returns every entry; `ReviewLogRow.undone_at` lets Card detail label undone rows.
- Scheduler change is one self-contained method, so later scheduler work (leeches, per-card parameters) can extend
  `apply`/`step` without touching it.

## Risks / Trade-offs

- A mark whose rating was undone can be self-rated again through `study:selfRate` (no live entry). This is intended:
  the learner may re-rate after an undo.
- Undo while a reset happened after the rating is refused (the entry is retired), which is the safe choice.
