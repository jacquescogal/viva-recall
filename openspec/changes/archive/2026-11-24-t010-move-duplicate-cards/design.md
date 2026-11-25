# Design

## Context

`Repo.deleteDeck` with `mode: 'move'` already moves cards by rewriting `cards.deck_id`; every history table hangs off `card_id`, so nothing else needs to change. FSRS state creation lives in `domain/scheduler.ts` (`Scheduler.ensureScheduled`), which the repo does not import. Multiple-choice cards (T-006) added `cards.kind` and `cards.options_json`.

## Goals / Non-Goals

**Goals:** transactional move and duplicate primitives exposed over IPC.

**Non-Goals:** Library UI for selecting, moving or duplicating cards; copying check-set lineage (older versions); duplicating whole decks.

## Decisions

- **Move = one `UPDATE cards SET deck_id` inside `repo.tx`.** Same mechanism as deck deletion, so history is kept by construction. The target deck and every card id are checked first inside the transaction; ids are de-duplicated. Alternative (per-card updates in a loop) has no benefit.
- **Duplicate card row via `INSERT … SELECT` over an explicit column list** (`CARD_COPY_COLUMNS`: question, answer, status, status_reason, manual_marking, kind, options_json). A new content column is a one-line addition to that list. Ids, deck, active check set and timestamps are set explicitly. `generating` is written as `queued`; an `mcq` copy is forced to `ready` (no reason) and the service never enqueues it.
- **Only the active check set is copied**, as version 1 with `parent_id = NULL`, copying `author`, `fix_type`, `prompt_version`, `json`, `markability_passed`, `markability_json`, `saved_anyway`. The source's other versions are lineage of the source, not of the copy.
- **Repo copies data, the service schedules.** `CardService.duplicate` wraps `repo.duplicateCard` and `scheduler.ensureScheduled(copyId)` in one transaction (fresh empty state due now), then enqueues generation when the copy is `queued`, then fires `onChange`. This keeps FSRS out of the repo, as today.
- **IPC** `cards:move: [id[] (1..50 000), id]`, `cards:duplicate: [id, id]`; handlers call the service, which emits the cards-changed broadcast.

## Risks / Trade-offs

- [T-006 merges with new card columns] → the explicit column list is the single place to extend; a test compares copied content fields.
- [Copying `ready` without re-running markability] → the copied check set and bank are identical to the source's, so the source's verdict still holds.
