# Proposal

## Why

Some facts are best tested by recognition (pick the right planet) rather than a written explanation. Today every card is free text and must go through the generator and markability test before it can be studied, which is slow and unnecessary when the user already knows the right option. This change adds the multiple-choice card type at the data and service level (R-002), so later tasks can build the authoring and study screens on top of it.

## What Changes

- Database migration 6 adds a card kind (`free` or `mcq`, default `free`) and a stored option list with the index of the correct option. Existing cards become `free` and behave exactly as before.
- New validation for multiple-choice options: 2 to 8 options, none blank, unique ignoring case and surrounding spaces, and exactly one marked correct. Failures return a readable message and save nothing.
- Creating a multiple-choice card saves it `ready` and schedules it due immediately. It never enters the generation queue.
- Editing a multiple-choice card's question or options keeps its schedule and never queues generation.
- Free-text-only actions (edit question/answer text, regenerate checks) refuse multiple-choice cards with a readable message, and the manual-marking toggle never queues them, so they can't be pushed into the generation queue.
- Due multiple-choice cards are left out of study sessions (due and study-ahead) until MCQ study lands (T-008).
- New IPC channels `cards:createMcq` and `cards:editMcq`.

## Capabilities

### New Capabilities
- `multiple-choice-cards`: the multiple-choice card kind, its option rules, how such cards are created and edited, and how existing cards are carried over.

### Modified Capabilities
<!-- None. answer-marking and grade-appeals are deliberately untouched; study-time behaviour (shuffling, marking a choice) comes in a later task. -->

## Impact

- `src/main/db/migrations.ts` (migration 6), `src/main/db/repo.ts` (card row mapping, MCQ insert/update).
- `src/main/services/cards.ts` (create/edit MCQ, guards on free-text actions).
- `src/shared/types.ts` (card kind and options types), new `src/shared/mcq.ts` (validation shared by main and, later, the renderer).
- `src/shared/ipc.ts`, `src/main/ipc.ts` (two new channels).
- No renderer changes in this task.

## Assumptions

- Option input is a list of `{ text, correct }` items so "two correct options" is expressible and rejected; storage is `{ options: string[], correct: number }` as the task specifies.
- Blank options are rejected rather than silently dropped; the authoring UI (later task) should drop empty slots before submitting.
- Option texts and the question are trimmed before saving; duplicate detection compares trimmed text case-insensitively.
- A multiple-choice card's `answer` column holds the correct option's text, so search, export and the existing NOT NULL column keep working.
- Multiple-choice cards have no check set and are not auto-marked; marking a chosen option is a later study-time task.
- Free-text text-editing and regenerate are refused for multiple-choice cards; converting a card between kinds is out of scope.
- Holding MCQ cards out of study is temporary; T-008 removes the filter. Deck due counts still include them.
