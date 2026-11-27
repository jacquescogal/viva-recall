# Design: reverse cards on a shared note

## Context

Cards are rows in `cards` with a materialised question and answer, a `kind` of `free` or `mcq` (CHECK constraint
from migration 6), and everything else (check sets, bank, marks, review log, schedule) keyed by card id. Generation,
marking, study, repair and appeals all work on a single card. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- One general note model that reverse notes use now and cloze notes (gap number = ordinal) and sibling burying can
  reuse without schema changes.
- Every existing per-card feature keeps working unchanged on note cards.

**Non-Goals:**
- UI (later tasks), tags on `createReverse` (tags engine lands separately), cloze derivation, sibling burying.
- Recreating a deleted sibling when its note is edited.

## Decisions

### Schema (migration 19 `card_notes`)

```sql
CREATE TABLE notes (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('reverse','cloze')),
  fields_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
ALTER TABLE cards ADD COLUMN note_id TEXT REFERENCES notes(id);
ALTER TABLE cards ADD COLUMN note_ord INTEGER CHECK ((note_id IS NULL) = (note_ord IS NULL));
CREATE UNIQUE INDEX cards_note_ord ON cards(note_id, note_ord) WHERE note_id IS NOT NULL;
```

Cards keep `kind = 'free'`, so the cards table is not rebuilt. The partial unique index also serves sibling lookups
(`WHERE note_id = ?`). No `ON DELETE` on the reference: a note is only deleted once it has no cards.
Alternative considered: a `note_cards` join table. Rejected: a card belongs to at most one note, so two columns
are simpler and keep every card query unchanged.

### Fields and derivation live in `src/shared/cardNotes.ts`

`NoteKind`, `NoteFields` (a string record), `validateNoteFields(kind, fields)` and `deriveNoteCards(kind, fields)`
returning `{ ord, question, answer }[]`. Reverse: fields exactly `front`/`back`, trimmed, non-blank; ord 0 =
front→back, ord 1 = back→front. Cloze derivation is left for the cloze task, which adds its branch here (the
function refuses cloze until then). Shared so a renderer editor can preview derived cards.
(`src/shared/notes.ts` already exists for pasted lecture notes, hence the different name.)

### Card mapping

`Card.note: { id, kind, ord } | null`. The repo strips `note_id`/`note_ord` from rows and looks up the note's kind
with one cached prepared statement per card that has a note (cheap in-process SQLite; avoids editing every card
query). Standalone cards cost nothing extra.

### Repo API (exported for later tasks)

- `createNote(kind, fields): Note`, `getNote(noteId): NoteDetail | undefined` (fields plus `cards: {id, ord}[]`
  in ord order), `updateNoteFields(noteId, fields)`.
- `createCard(..., { note: { id, ord } })` puts a new card in a note; `setCardNote(cardId, noteId, ord)` puts an
  existing card in one.
- `noteSiblingIds(cardId): string[]`: the other cards of the card's note (empty for a standalone card), for sibling
  burying.
- `deleteCard` deletes the note when it removes its last card (same transaction).
- `duplicateCard` copies `CARD_COPY_COLUMNS`, which never include the note columns.

### CardService

- `createReverse(deckId, front, back): Card[]`, `addReverse(cardId): Card[]` (ord order),
  `editNote(noteId, fields, keepSchedule): NoteDetail`.
- Generation is queued with `queue.enqueueMany` as the last step inside the same transaction that writes the note
  and cards, so a failure saves nothing; the queue's own transaction nests as a savepoint, and generation work is
  asynchronous so it only runs after the commit.
- `editNote` applies `editText` semantics per remaining card (update text, reset the schedule unless kept, enqueue).
- `editText` on a reverse card maps the edit back to fields (ord 0: front = question, back = answer; ord 1 the
  other way) and calls `editNote`; on other note kinds it refuses. Repair and appeal answer fixes go through
  `editText`, so they keep the pair consistent.

### Exams

`ExamService.start` keeps its partial Fisher–Yates but skips a drawn card whose note is already in the sample, so
the sample stays uniform over eligible cards and is unchanged for standalone cards (same random draws).

### IPC

`cards:createReverse [deckId, front, back]`, `cards:addReverse [cardId]`, `cards:getNote [noteId]` (null when
unknown), `cards:editNote [noteId, fields, keepSchedule]`. Field rules are checked in main so errors read well.

## Risks / Trade-offs

- [An appeal's "ambiguous question" rewrite edits one card's question directly, not its note] → the card's text
  then differs from its note until the note is next edited; acceptable for now and visible in the card's own text.
- [One kind lookup per note card when listing] → in-process SQLite with a cached statement; revisit with a join if
  large libraries show it.
- [A note left with one card cannot regain its sibling] → the UI task can offer delete-and-recreate; recorded as an
  assumption.

## Migration Plan

Additive migration; existing cards get `note_id`/`note_ord` NULL (standalone). Rollback is restoring the automatic
pre-migration backup.
