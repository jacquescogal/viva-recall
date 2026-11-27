# Design

## Context

The notes engine (cards:getNote, cards:editNote, cards:addReverse) and the tags engine (cards:setTags, parseTags,
tagProblem) exist in main; `Card.note` and `Card.tags` reach the renderer. The card page (CardDetail.tsx) uses none of
them. The cloze card page (passage editing and display) follows in a later task that edits CardDetail.tsx after this.

## Goals / Non-Goals

**Goals:** card page tags, related cards, add reverse and reverse editing; appeal question fixes that keep a reverse
note consistent.

**Non-Goals:** cloze editing or display beyond "gap n" related links; new IPC channels; card page shortcuts.

## Decisions

- **One note fetch for the page.** CardDetail loads `cards:getNote(card.note.id)` when the card has a note, keyed on the
  card id, note id and `cardsVersion`. The note feeds Related cards, the tags target list and the reverse edit form.
- **`RelatedCards` component** (exported from CardDetail.tsx) takes the note, the current card id and an `open(id)`
  callback, and labels siblings by kind (`relatedLabel`): reverse shows "Reverse: <question>" derived from the note's
  fields with `deriveNoteCards`; cloze shows "gap n". The cloze card page can reuse it as is.
- **`CardTags` component**: an input whose value is the joined tags; an effect on the card id and its saved tags
  resets the text (and the last-saved marker) when either changes, so a reload refreshes it without re-mounting the
  input (which would drop focus after Enter). Enter or blur with a change parses with `tagProblem`/`parseTags`; a problem
  shows inline (aria-describedby) and saves nothing; otherwise `cards:setTags([card, ...siblings], tags)`.
- **Add reverse**: `CardService.addReverse` copies the card's tags onto the new reverse in its own transaction, so
  the note's cards start with one tag set. On the page it is a direct action like Suspend (the button disappears once the card is in a note, so focus goes to
  the new related link via a pending-focus ref once the note has loaded). Status text "Reverse card added".
- **Reverse edit form**: `EditCard` branches on a reverse note: fields Front/Back from the note, saved with
  `cards:editNote(note.id, {front, back}, keep)`; the schedule options read "Keep both schedules"/"Reset both
  schedules"; a status line "Both cards were updated" after save. Other cards keep `cards:editText`.
- **Appeal fix**: a new `CardService.clarifyQuestion(cardId, question)` runs after the appeal's check set is saved.
  For a standalone card it just updates the text (as before). Before anything is saved, `confirm` checks a note card's
  new fields with `clarifiedNoteFields` (the same derivation `clarifyQuestion` uses), so a question the note can't
  take is refused up front rather than after the checks are saved. For a reverse card, in one transaction it writes the
  note fields from `fieldsFromCardText`, updates both cards' text, and queues only the siblings. Before the gate run
  the appealed card's text is still updated alone (the regression gate and saveChecks read it), and reverted if
  blocked, as today. For a cloze card, `send` turns the proposal into an invalid one with a readable reason (so the
  agent revises), and `confirm` refuses it.
  - Alternative considered: letting editNote regenerate both cards — rejected, it would discard the check set the
    appeal just saved and tested.

## Risks / Trade-offs

- [Typing tags on a note card overwrites differing sibling tags] → the field's hint says the tags apply to the
  related cards too.
- [Sibling regeneration after an appeal costs a generation run] → the answer changed, so its old checks are stale.
