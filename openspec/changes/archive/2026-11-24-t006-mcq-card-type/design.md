# Design

## Context

Cards are rows in `cards` with a free-text `answer` (NOT NULL). `CardService.create` inserts a `queued` card and enqueues a generation job; the queue later activates checks, runs the markability test and schedules the card when it turns `ready`. Migrations are numbered and append-only; id 6 is reserved for this change (5 is used by a parallel task, applied in id order).

## Goals / Non-Goals

**Goals:**
- Store the card kind and the multiple-choice options without touching existing rows' behaviour.
- One validation function, shared between main and the renderer, that returns readable messages.
- Create/edit service methods and IPC channels.

**Non-Goals:**
- Study-time presentation, shuffling and marking of a chosen option (later task).
- CSV import/export of options (later task).
- Renderer authoring UI.
- Converting a card between kinds.

## Decisions

- **Columns, not a separate table.** Migration 6: `ALTER TABLE cards ADD COLUMN kind TEXT NOT NULL DEFAULT 'free' CHECK (kind IN ('free','mcq'))` and `ADD COLUMN options_json TEXT` (NULL for free cards). The default backfills existing rows to `free` with no data step. A side table was considered but would need a join on every card read for little benefit.
- **Stored shape** `{ "options": string[], "correct": number }`, exposed on `Card` as `kind` and `mcq: { options, correct } | null`, decoded in `Repo.card()` like other JSON columns.
- **Input shape** `{ text: string; correct: boolean }[]`. With only an index, "two correct options" cannot be expressed, so it could not be validated; the boolean form matches how an editor with per-option toggles will submit. `validateMcq` in `src/shared/mcq.ts` normalises (trims) and returns either `{ ok: true, value }` or `{ ok: false, errors }`, mirroring `validateCheckSet`.
- **Answer column holds the correct option's text.** Keeps the NOT NULL constraint, library search and CSV export meaningful without changes.
- **Create = one transaction** inserting the card as `ready` and calling `Scheduler.ensureScheduled` (due now). Validation runs before any write, so failures save nothing. No `queue.enqueue`; the renderer is notified through the existing `onChange` callback.
- **Edit** updates question, answer and options in place; FSRS state and review log are not touched.
- **Keeping MCQ cards out of the generation queue.** Every service path that enqueues for an existing card is guarded: `editText` and `regenerate` throw for `mcq` cards, and `setManual` only records the flag for `mcq` cards (it never changes status or enqueues, in either direction).
- **Held out of study until T-008.** `Repo.dueCards` (used by study due and study-ahead) filters to `kind = 'free'`, so a due MCQ card is never sent to the LLM marker without a check set. T-008 (MCQ study) lifts this filter. Deck due counts and the forecast still include MCQ cards; they are display-only.
- **IPC zod schemas are permissive** (array of up to 50 `{text, correct}` objects) so the rule violations reach the service and produce the readable messages, rather than zod's generic errors.

## Risks / Trade-offs

- [Repair or appeal flows assume a check set] → MCQ cards never get marks (they are held out of study), so appeals cannot open; repair UI for MCQ cards belongs to the later study-time task.
- [Due counts include MCQ cards that the study queue skips] → acceptable until T-008 makes them studyable.
- [Parallel tasks edit the same files] → edits are additive and localised (new migration entry, new methods, new channels).

## Migration Plan

Migration 6 runs automatically on launch. It only adds columns with defaults, so it is safe on existing data; rollback is not supported (append-only migrations), but older builds ignore the extra columns.
