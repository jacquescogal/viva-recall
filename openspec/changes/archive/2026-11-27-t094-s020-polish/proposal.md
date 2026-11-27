# Proposal

## Why

Three leftovers from the S-020 reviews. The card page's cloze editor can save a passage other than the one its
deletion dialog described, because Confirm sends whatever the form holds when it is pressed. The card page's edit
forms make `CardDetail.tsx` about 1,630 lines long, and the next editor work (formatted text, image insertion) needs
them in a module of their own. The Library's bulk tag panel reads tag text its own way instead of the shared reader
the other tag fields use.

## What Changes

- Cloze note edit on the card page: Save takes the passage and extra as they are when it is pressed and previews
  them. The deletion dialog's Confirm saves exactly that passage and extra. If the passage or extra changes after
  the preview was made (while it is loading or while the dialog is open), the preview is dropped: nothing is saved
  and the dialog closes, so the user saves (and previews) again.
- After a confirmed cloze edit deletes the open card's own gap, focus lands on the heading of the card the page
  moves to. A test covers this.
- Move `EditCard`, `ClozeEditCard`, `McqEditCard` and `CardTags`, with their helpers (`clozeSavedMessage`,
  `sameTagSet`, the schedule choices), from `src/renderer/src/screens/CardDetail.tsx` to
  `src/renderer/src/screens/cardEdit/`, one form per file. No behaviour changes.
- The Library bulk Add tag / Remove tag panel reads its text with `readTagText` from `@shared/tags`, like Write
  cards and the card page Tags field, so a broken tag rule gives the same message. Remove still takes any number
  of tags.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `cloze-cards`: a new requirement that a confirmed cloze note edit saves the text that was previewed and that
  focus is defined after this card's gap is deleted.
- `card-tags`: a new requirement that every tag field reads typed tag text the same way and gives the same
  message for a broken rule, the bulk Remove panel taking any number of tags.

## Impact

- `src/renderer/src/screens/CardDetail.tsx` (shorter; imports the forms).
- New `src/renderer/src/screens/cardEdit/` module (`EditCard.tsx`, `ClozeEditCard.tsx`, `McqEditCard.tsx`,
  `CardTags.tsx`, `common.ts`, `index.ts`).
- `src/renderer/src/screens/Library.tsx` (bulk tag panel).
- Tests: `CardDetail.test.tsx`, `Library.test.tsx`, a small test for the moved helpers.
- No IPC, database, main-process or dependency changes.

## Assumptions

- Acceptance criterion 2 (the forms move out of `CardDetail.tsx`) is a code-organisation change with no
  observable behaviour, so it gets no spec requirement. The existing card page requirements and the unchanged
  CardDetail tests are what show that behaviour is the same.
- "Previewed" means the preview Save fetches when pressed (the one the deletion dialog's count comes from). A
  passage or extra change after that preview drops it silently, with no message: the user is still editing, and
  the form's live line already shows the new count. The schedule choice is not part of the preview and is read
  when Confirm is pressed, as before.
- A save whose preview finds no gap removed saves straight away, as before; it too sends the text it previewed,
  and is dropped if the form changed while the preview was loading.
- Focus after this card's gap is deleted: the heading of the remaining card the page moves to, as when a related
  card link is opened. Before this change focus went back to Save passage (where the closed dialog returned it),
  which by then belonged to another card's form; the new test pins the heading down.
