# Design

## Context

See proposal.md for why. This is step 1 of 3: main, shared code and IPC keep serving cloze and reverse notes until
the next step deletes them, so the renderer must keep working against data that still has notes (`card.note` set,
cloze rows in a text import plan, `new_passage` on repair options).

## Goals / Non-Goals

**Goals:**
- No renderer code calls `cards:createCloze`, `cards:createReverse`, `cards:addReverse`, `cards:getNote`,
  `cards:editNote`, `cards:previewCloze` or `cards:editCloze`, so the next step can delete those channels.
- Every screen tolerates note data: a card in a note is drawn as a plain free-text card; nothing crashes.
- typecheck, lint, unit tests and the e2e run stay green.

**Non-Goals:**
- Main-side services, prompts, IPC schemas, shared types and the database (next steps).
- The deck package import's "skipped and counted" messages for cloze notes and reverse cards (they match R-040).

## Decisions

- **Note cards on the card page.** Treated as standalone free-text cards: the answer block is always drawn for
  free-text cards, the Tags field saves on the card only, and the Edit card tab shows a neutral note
  ("This card's type is no longer supported…") instead of an editor. Alternative: offer the plain question/answer
  editor. Rejected because main refuses direct edits of a cloze card's text, and a reverse edit would silently change
  its sibling; a read-only note is simpler and honest until the cards are deleted.
- **No `cards:getNote` at all.** The card page fetched the note only for related cards, sibling tags and the note
  editors; all three go, so the fetch goes too. Tags therefore no longer spread to a note's other cards.
- **RichText keeps its inline-renderer hook.** It was introduced for the cloze passage, but it is a generic, small
  seam; only the comments naming the cloze drawing change. Removing it would be an unrelated refactor.
- **Import preview counts cards only.** `plan.toImport` already includes cloze cards, so the summary shows that total;
  a cloze row in the sample shows its question and answer like any row.
- **Repair options with `new_passage`.** The field is ignored by the pane; the option shows its action's own hint.
- **e2e coverage moves rather than disappears.** The walkthrough's image step inserts into the free-text Answer
  (it last had focus before Insert image…), and the card-page-image-reaches-Study check uses a free-text card made
  ready through the API, edited on its Edit card tab, with a new `study-answer-image` shot. The card-tags shot is kept
  on a standalone card.

## Risks / Trade-offs

- [A reverse or cloze card can't be edited until the next step deletes it] → Acceptable: R-040 deletes them; the card
  can still be studied, moved, suspended or deleted.
- [Tags typed on a note card no longer reach its sibling] → Short-lived; the next step deletes note cards.
