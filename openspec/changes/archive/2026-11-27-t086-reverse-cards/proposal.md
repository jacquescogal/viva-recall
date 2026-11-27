# Proposal: reverse cards on a shared note

## Why

Learners often want to recall a fact in both directions (term to definition and definition to term). Today they
must write two unrelated cards and keep them in step by hand. A note that owns the shared text and derives its
cards keeps both directions consistent, and gives later work (sibling burying, cloze notes) one model to build on.

## What Changes

- New `notes` table (migration 19, `card_notes`): a note has a kind (`reverse` or `cloze`), its fields as JSON and
  timestamps. Cards gain a nullable note id and an ordinal within the note, unique per note. Cards keep their
  materialised question and answer and stay free-text cards; standalone cards have no note.
- A card reports the note it belongs to (`{ id, kind, ord }`, or none).
- Creating a reverse card: one note `{ front, back }` and two queued free-text cards (ord 0 asks the front, ord 1
  asks the back), both queued for generation, saved together.
- Adding a reverse to an existing standalone free-text card: the card joins a new note as ord 0 with its schedule,
  checks and history untouched, and a new ord-1 sibling is queued. Refused for multiple-choice cards and cards
  already in a note.
- Editing a note: both cards' text is re-derived and both regenerate their checks, keeping or resetting their
  schedules as with editing a card's text. Editing a reverse card's text edits its note.
- Deleting a card of a note keeps its sibling; deleting the last card removes the note.
- Duplicating a card of a note makes a standalone copy.
- Exams sample at most one card per note.
- IPC channels `cards:createReverse`, `cards:addReverse`, `cards:getNote`, `cards:editNote`. No UI yet.

## Capabilities

### New Capabilities

- `card-notes`: notes that own shared text and derive sibling cards; reverse notes (front/back in both directions),
  their creation, editing, deletion and duplication rules.

### Modified Capabilities

- `exam-mode`: "Which cards an exam can use" gains the one-card-per-note rule.

## Impact

- `src/main/db/migrations.ts` (migration 19), `src/main/db/repo.ts` (note rows, card mapping, delete cleanup).
- `src/main/services/cards.ts` (createReverse, addReverse, editNote, editText redirect), `src/main/services/exam.ts`.
- `src/shared/types.ts` (`Card.note`, note types), `src/shared/cardNotes.ts` (new: field rules and card
  derivation per note kind), `src/shared/ipc.ts`, `src/main/ipc.ts`.
- Renderer test fixtures gain `note: null`. No renderer screens change (UI is a later task).

## Assumptions

- **Tags are not taken by `createReverse` yet.** The tags engine is built in parallel and is not on this branch, so
  `createReverse(deckId, front, back)` has no tags argument; the UI task can tag both cards once both land.
- **A note with one card left stays a note.** Deleting one card of a reverse pair keeps the other in its note
  (still a normal, studiable card). Editing the note updates only the cards that remain; nothing is recreated.
  `addReverse` refuses it because it is already in a note.
- **The new sibling of `addReverse` is a fresh card**: automatic marking, queued for generation, in the source
  card's deck, with its own schedule once ready. It does not copy the source's manual-marking setting, checks,
  bank or history.
- **Editing a reverse card's text redirects to its note** (rather than being refused), so repair and appeal fixes
  that change a card's answer keep the pair consistent. Editing the text of a card in any other note kind is
  refused with a message to edit the note.
- **Note field values are trimmed and must not be blank**; a reverse note has exactly the fields `front` and `back`.
- **Return values**: `createReverse` and `addReverse` return the note's cards in ord order; `editNote` and
  `getNote` return the note with its fields and cards (`getNote` returns null for an unknown id).
