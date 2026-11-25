# Design

## Context

`toCsv` writes `deck,question,answer` RFC 4180 rows with CRLF line ends and a BOM. `parseDelimited` (papaparse) reads quoted multi-line cells; `buildPlan` maps columns, cleans fields, skips invalid/cloze/duplicate rows and resolves decks; `CardService.import` writes the plan in one transaction. T-006 added `validateMcq` (shared) and `Repo.createMcqCard`, which stores `{ options, correct }` and sets `answer` to the correct option.

## Goals / Non-Goals

**Goals:** lossless CSV round trip of multiple-choice cards; unchanged behaviour for files without an options column.

**Non-Goals:** Anki multiple-choice notetypes; converting existing cards between kinds; a new skip reason.

## Decisions

- **Options column always written.** The header becomes `deck,question,answer,options`; free-text rows end with an empty field. One fixed header keeps exports predictable and lets a file mix both kinds. Older importers ignore unknown columns, so the file still imports elsewhere as question/answer.
- **Newline-joined cell.** Options are joined with `\n` inside the quoted cell (the row terminator stays CRLF). On import the cell is cleaned with `cleanField` (which normalises CRLF to LF) and split on `\n`; blank lines are dropped.
- **Mapping.** `ImportMapping.options?: number | null`. `headerMapping` sets it only when an `options` header exists, so existing guessed mappings are unchanged. The zod schema accepts `options: column.nullable().optional()`.
- **Validation in the plan.** A row with options builds `{ text, correct: text === answer }` inputs and calls `validateMcq`. Any error, including no or several matches, makes the row invalid (counted, line listed). The plan card carries `mcq: { options, correct }`; the sample carries `options` for display.
- **Writing.** `CardService.import` calls `repo.createMcqCard` and `scheduler.ensureScheduled` for MCQ plan cards inside the same transaction, and leaves them out of `enqueueMany`. When generate mode creates only MCQ cards, the renderer is notified with `onChange(null)`.
- **Export** writes `c.mcq.options` for `kind === 'mcq'` cards and the stored `answer` (the correct option) in the answer column.

## Risks / Trade-offs

- An option containing a newline would not round-trip; option inputs are single-line in the editor, so this is accepted.
- Existing exported files from before this change still import (no options column).
