# Proposal: cloze cards on the card page and in Study

## Why

Cloze notes can be written, imported and edited in the engine, but the card page still treats a cloze card as a
standalone card: its Edit card tab calls the card text edit, which main refuses for a note's card, so a cloze passage
can't be changed anywhere in the app. The card page and Study also show only the card's question (`[…]` in place of
the gap) and its hidden text, never the passage the gap came from, so a learner reading a result can't see the
sentence the answer belongs in, nor the note's extra.

## What Changes

- **Card page, cloze card:** shows the filled passage with this card's gap(s) highlighted, and the note's extra.
  The Edit card tab edits the note's **Passage** and **Extra** (replacing the refused card text edit), with the
  writing keys (Enter in Passage goes to Extra, Enter in Extra saves) and the gap shortcuts of Write cards. A live
  line says "Makes N cards" (from the passage preview) or names the passage's problem. Saving an edit that drops gap
  numbers first asks for confirmation in a dialog naming how many cards will be deleted; Esc cancels with nothing
  changed. If this card is one of them, the page moves to a card that remains.
- **Related cards, cloze note:** the list includes this card as "gap N (this card)" beside the links to the other
  gaps, so it lists every card of the note.
- **Study result, cloze card:** the result shows the whole filled passage with the hidden span highlighted, and the
  note's extra below it. Reverse and standalone cards are unchanged.
- **Gap shortcuts:** shared by Write cards and the card page editor; a gap insert is one native text edit, so
  Ctrl/Cmd+Z undoes it. The AltGraph exclusion (the keys do nothing while AltGraph is held) is written into the spec.
  The Passage placeholder writes the gap key as the shortcuts help does; the help lists the card page cloze keys.
- **Note cards carry tags:** a note's card list (cards:getNote) includes each card's tags, so the card page compares
  its tags with its siblings' from the note it already loads instead of fetching every sibling.
- **One tag text helper:** a tag field's inline check and its save read the same parse of the typed text.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cloze-cards`: card page display and editing of a cloze note, the removal confirmation, and the Study result's
  passage display.
- `keyboard-navigation`: the gap shortcuts apply to the card page Passage too, are undoable and ignore AltGraph;
  the card page cloze form's writing keys; the help lists them under Card page.

## Impact

- Renderer: `screens/CardDetail.tsx` (cloze display, cloze edit form, removal dialog, related list, sibling tags from
  the note), `screens/Study.tsx` (cloze result), `screens/Author.tsx` (shared gap hook, one tag helper, placeholder),
  new `useGapShortcut.ts` and `components/ClozeText.tsx`, `clozeDraft.ts` (generic header, insert range),
  `shortcuts.ts` (Card page block appended, shared gap key labels), `styles.css` (own section).
- Shared: `NoteDetail.cards[].tags` in `types.ts`; `readTagText` in `tags.ts`.
- Main: `repo.getNote` reads the note cards' tags.
- e2e: card page cloze, removal dialog and Study cloze result screenshots (light and dark); the keyboard walkthrough
  edits a cloze note to add a gap.

## Assumptions

- "The related card links list three cards" after adding a third gap is read as the note's related-cards list naming
  all three gaps: two links to the other cards plus this card, unlinked, as "gap N (this card)". Reverse notes keep
  their list as it is.
- The Study result shows the passage in every free-text result kind (marked, manual, marker error); a cloze card is
  never multiple choice.
- Removing this card's own gap saves as confirmed and then opens the note's first remaining card (or the Library when
  none remains); the dialog says this card is among those deleted.
- The schedule choice on the cloze form applies to the cards whose gaps changed (unchanged gaps keep theirs), as the
  edit already defines.
- `keyboard-navigation` is touched alongside `cloze-cards` because the T-091 carry-overs (AltGraph, undo) and the card
  page writing keys are keyboard requirements.
