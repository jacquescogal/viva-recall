# Proposal

## Why

Cards can now carry tags and belong to notes (reverse pairs and cloze passages), but the card page shows none of
it: the learner can't see or change a card's tags, can't reach a card's related cards, can't add a reverse to a
card, and the edit form doesn't say that editing a reverse card changes its sibling too. One appeal outcome also
lets a reverse card drift away from its note.

## What Changes

- Card page **Tags** field: space-separated text, saved with Enter or on leaving the field, checked by the tag rules
  with the problem shown inline. The tags are set on the card and on every related card of its note.
- Card page **Related cards** line for note cards: one keyboard-reachable link per sibling (a reverse card's other
  direction, or "gap n" of a cloze passage) that opens its page and keeps the page's Back destination.
- **Add reverse card** in the card page actions for standalone free-text cards: makes the reverse sibling,
  announces it, and moves focus to the new related card link. Absent for multiple-choice and note cards.
- The **Edit card** tab of a reverse card edits the note's front and back, says that saving updates and regenerates
  both cards, says the schedule choice applies to both cards, keeps the Write cards keys, and confirms that both
  cards were updated.
- Reverse cards' page copy says a repair fix to the question or answer also updates and regenerates the reverse card.
- An appeal's ambiguous-question fix on a reverse card also updates the note, so the sibling's answer follows the
  clarified question (the sibling regenerates; the appealed card keeps the checks the appeal saved). The appeal's
  proposal says so. On a cloze card the fix is refused, since a gap's question comes from the whole passage.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-notes`: card page related cards, add reverse, reverse edit form and copy; appeal question fixes keep a
  reverse note in step.
- `card-tags`: the card page tags field.

## Impact

- `src/renderer/src/screens/CardDetail.tsx` (+ tests), a small note in `src/renderer/src/screens/Appeal.tsx`,
  `src/renderer/src/styles.css` (own section).
- `src/main/services/appeals.ts`, `src/main/services/cards.ts` (+ tests).
- `e2e/run.mjs`: card page shots and a keyboard "Add reverse card" step.
- No new IPC channels or data changes: uses `cards:setTags`, `cards:getNote`, `cards:editNote`, `cards:addReverse`.

## Assumptions

- Tags typed on a note card replace the tags of every card of the note (the field shows this card's tags), so a
  note's cards share one tag set from the card page; the Library can still tag cards one by one.
- An ambiguous-question fix on a reverse card regenerates the sibling's checks (its answer changed) with its schedule
  kept; only the appealed card's earlier marks are flagged suspect.
- On a cloze card the ambiguous-question outcome is refused (the agent is told to choose another outcome) rather
  than letting the card's question drift from its passage; the passage editor comes with the cloze card page.
- The Related cards link label for a reverse sibling is its question ("Reverse: <question>").
