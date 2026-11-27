# Proposal

## Why

The app no longer supports cloze cards or reverse cards (human decision R-040, final). This change is step 1 of 3:
it takes every way of making, editing and drawing them out of the screens and the e2e run, so the later steps can
delete the stored cards and the main-side services without any screen still depending on them.

## What Changes

- **BREAKING (UI)** Write cards: the card type bar offers only Free text and Multiple choice. The Cloze type (Passage,
  Extra, the gap keys and the "Makes N cards" hint) and the "Also make the reverse card" checkbox are gone.
- **BREAKING (UI)** Card page: no cloze passage, no Related cards line, no Add reverse card action, no note editors
  (reverse front/back, cloze passage and its deletion dialog) and no reverse-card repair copy. A card that still
  belongs to a note is shown as a plain free-text card; its Edit card tab says its card type is no longer supported
  instead of offering an editor. Tags typed on the card page are saved on that card only.
- Study and the editors' Preview no longer draw a cloze passage; such a card shows its question and answer like any
  other free-text card.
- Repair pane: no "New passage" line or passage hint. Appeal: no "this card has a reverse card" note.
- Shortcuts help: the cloze gap keys and the Passage/Extra Enter keys are gone.
- Text import preview: no "cloze notes making N cards" wording and no "Cloze note, N cards" sample marker; the preview
  counts cards only.
- e2e: the Write cards reverse and cloze shots, the card page reverse/cloze shots, the cloze Study shots and the
  walkthrough's both-ways, cloze, card-notes and cloze-edit steps are removed. The walkthrough's image step moves to the
  free-text Answer, and the "image added on the card page reaches Study" check moves to a free-text card's Answer
  (new shot `study-answer-image`).
- Main, shared code and IPC are unchanged: the renderer only stops calling the cloze, reverse and note channels.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-authoring`: Write cards loses the Cloze type and the reverse checkbox; tags, image fields, Preview and the
  card-page image requirement drop their cloze and reverse parts; a requirement fixes the two card types offered.
- `cloze-cards`: the card page passage, card page note editing, deletion confirmation, confirmed-edit and Study
  passage requirements (all UI) are removed. The main-side requirements stay for the next step.
- `card-notes`: Related cards, Add reverse card, the reverse Edit card form and the reverse repair copy are removed;
  the appeal proposal no longer names the reverse card; a requirement says how a card still in a note is shown.
- `keyboard-navigation`: the gap shortcuts, the cloze writing keys, the card page cloze keys and their help entries are
  removed; the Write cards Tab order and the walkthrough's image step lose their cloze and reverse parts; the Tags
  Enter key keeps its own requirement.
- `card-tags`: the card page Tags field saves on the card only (it no longer reaches a note's other cards).
- `card-formatting`: the formatted cloze passage drawing is removed.
- `card-import-export`: the text import preview no longer reports cloze notes among the cards to import.
- `card-repair`: the pane no longer shows a cloze option's new passage.

## Impact

- Renderer: `screens/Author.tsx`, `screens/CardDetail.tsx`, `screens/cardEdit/*`, `screens/Study.tsx`,
  `screens/Repair.tsx`, `screens/Appeal.tsx`, `screens/ImportPanel.tsx`, `components/ImageInsert.tsx`,
  `components/RichText.tsx`, `shortcuts.ts`, `styles.css`; deleted `clozeDraft.ts`, `useGapShortcut.ts`,
  `components/ClozeText.tsx`, `screens/cardEdit/ClozeEditCard.tsx` and their tests.
- e2e: `e2e/run.mjs` (EXPECTED_SHOTS, checks and walkthrough steps).
- No change to main, shared types, IPC channels, the database or dependencies.

## Assumptions

- The deck package import keeps saying that cloze notes and reverse cards are skipped and counts them: R-040 says
  imports skip and count them, so those messages (and the e2e package's reverse card that proves the skip) stay.
- The card-tags, card-formatting, card-import-export and card-repair deltas are outside the task's listed
  capabilities but are needed to keep those specs true once the renderer stops reading notes and drawing passages.
- A card still in a note (until the next step deletes them) is drawn as a plain free-text card, and its Edit card tab
  shows a neutral "no longer supported" note rather than an editor, so no screen calls a note channel.
- The renderer's study stats hold no cloze or reverse counts, and Exam draws no cloze passage, so neither changes.
