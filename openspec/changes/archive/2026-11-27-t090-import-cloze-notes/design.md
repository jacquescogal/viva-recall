# Design: import cloze notes

## Context

`buildPlan` (`src/main/import/plan.ts`) skips any row `isCloze` accepts into `skipped.cloze`. Cloze notes now exist
(`CardService.createCloze`, `src/shared/cloze.ts`, note kind `cloze` with fields `{text, extra}`). `cleanField`
strips HTML tags and decodes entities but leaves `{{` and `}}` alone, so a passage keeps its gap markup through
cleaning (a `<b>` inside a gap is stripped, which is what we want).

## Decisions

### A cloze row is a planned card with `cloze` set

`PlannedCard` gains `cloze?: { cards: number }`; its `question` is the passage and its `answer` the extra. This
reuses deck resolution, new-deck creation and tags unchanged. The row is validated with
`validateNoteFields('cloze', { text, extra })`, the same check `createCloze` makes, so a row the preview accepts is
a row the import can save; a failure counts as invalid with the row's line. Options are ignored for cloze rows.

### Counts

`ImportPlan.skipped` is `{ invalid, duplicate }`; `ImportPlan.clozeNotes` and `ImportPlan.clozeCards` count the
planned cloze notes and the cards they make. `toImport` counts every card to create (basic + MCQ + cloze), so it
matches `ImportResult.imported` and keeps the import buttons' "nothing to import" rule. The panel shows
`toImport - clozeCards` cards and the cloze notes separately: "1 card and 2 cloze notes making 3 cards to import"
(or just "2 cloze notes making 3 cards to import"). Sample rows for cloze notes carry `clozeCards` (additive on
`ImportCard`) and show the passage as written with "Cloze note, N cards" above the extra.

The short-answer warning counts only free-text, non-cloze cards: a cloze card's answer is its hidden text, which is
short by design.

### Duplicates

Cloze rows use their own key space: `cloze:<deck key>\0<questionKey(passage)>`. Existing passages come from a new
`repo.listClozePassages()` (each cloze note's `text`, once per deck its cards are in). A basic row never collides
with a cloze passage and vice versa, since the card questions of cloze cards are rendered text, not passages.

### Writing

A private `CardService.insertClozeNote(deckId, fields, cardOpts)` creates the note and its cards and returns the
card ids, with no tags and no enqueue. `createCloze` uses it (then tags and enqueues as before), and so does
`import`, which passes `{ status: 'ready', manualMarking: true }` and schedules each card in manual mode, or
collects the ids into `toGenerate` (enqueued after the commit) in generate mode. The fields were validated at plan
time, and `import` re-plans inside its transaction, so the fields it saves are the validated ones.

Tags: each created card id is kept with its row's tag list; after the loop the ids are grouped by identical tag
list and each group is written with one `repo.insertTagsOn` call (one prepared statement per call), replacing the
per-card `insertCardTags` wrapper and `created[created.length - 1]`.

## Risks / Trade-offs

- Changing `skipped` to drop `cloze` is a shape change in `ImportPlan`; only the import panel and its tests read it.
