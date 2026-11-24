# Proposal

## Why

T-006 added multiple-choice cards to the data model and IPC (`cards:createMcq`, `cards:editMcq`), but the user still has no way to write or edit them: Write cards only takes a free-text answer, and Card detail shows checks, the regression bank and repair tools that make no sense for a card without generated checks.

## What Changes

- Write cards gets a **Free text / Multiple choice** switch. Multiple choice mode replaces the Answer box with an option list editor: add and remove options (2 to 8), and pick the single correct option with a radio button.
- The Enter-to-advance flow carries over: Enter in the question moves to the first option, Enter in a filled option moves to the next one (adding a new slot after the last), and Enter in an empty slot submits when the card is valid.
- Submitting is disabled while the multiple-choice card is invalid, with a hint naming what is missing (using the shared option rules). Empty option slots are dropped before submitting.
- After a submit the editor clears and keeps the mode and the deck.
- Card detail, for a multiple-choice card, shows an Options tab that lists and edits the question, options and correct option, and hides the checks, run checks and regression bank tabs, the Regenerate checks button, the Manual marking toggle and the repair assistant.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `multiple-choice-cards`: adds the Write cards multiple-choice editor and the Card detail view/edit of options.
- `card-authoring`: the Manual marking toggle is offered for free-text cards only.

## Impact

- `src/renderer/src/screens/Author.tsx`, `src/renderer/src/screens/CardDetail.tsx`, `src/renderer/src/styles.css`.
- New renderer modules: a pure option-list draft module (`src/renderer/src/mcqDraft.ts`, unit tested) and a shared option list editor component.
- No main-process, IPC or database changes. Due counts in deck stats are left alone (T-008 aligns them with study).

## Assumptions

- The option editor starts with 3 empty slots; blank slots are ignored on submit, so a card may be submitted with any 2 to 8 filled options.
- In Card detail, multiple-choice cards keep the Mark history and Appeals tabs (they may gain marks once T-008 lets them be studied); the Options tab is the default tab for them.
- The hint lists every rule the current draft breaks (from the shared `validateMcq`), not just the missing correct option.
