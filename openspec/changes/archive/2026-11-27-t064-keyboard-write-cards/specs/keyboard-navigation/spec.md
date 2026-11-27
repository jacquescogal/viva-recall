## ADDED Requirements

### Requirement: Write cards draft review keeps focus
On Write cards' From notes, after a draft is kept or discarded focus SHALL move to the next draft's Question field, or the previous draft's when the last one went, or Generate when no drafts are left, never to the page body. Discard all SHALL put focus on Undo and Undo on the first restored draft. A draft that could not be kept SHALL keep focus on its Keep. Focus SHALL only move when it is on nothing in particular or still on the pressed button.

#### Scenario: Keep the first of three drafts
- **GIVEN** From notes shows three drafts
- **WHEN** the user focuses the first draft's Keep and presses Enter
- **THEN** the first draft is saved and leaves the list, and focus is on the second draft's Question field

#### Scenario: Discard the last draft
- **GIVEN** From notes shows one draft
- **WHEN** the user discards it with the keyboard
- **THEN** focus is on Generate

#### Scenario: Discard all and Undo
- **WHEN** the user presses Discard all with the keyboard, then Undo
- **THEN** focus is on Undo after Discard all, then on the first restored draft's Question field

### Requirement: Write cards draft controls in order
On From notes, Tab SHALL reach the deck picker, the Notes field, the draft type bar (one stop), Generate, Keep all and Discard all, then for each draft in order its Question, its answer or option fields, Keep and Discard.

#### Scenario: Tab through drafts
- **GIVEN** From notes shows two drafts
- **WHEN** the user Tabs from the Notes field
- **THEN** focus reaches each of those controls once, in that order

### Requirement: Write cards option rows keep focus
In the Write cards multiple-choice option rows, removing a row SHALL put focus in the row that takes its place, or the previous row when the last row was removed. When Generate finishes, focus SHALL go to the first row it filled, or to "Fix with assistant" or Generate when it failed, provided focus was lost or still on Generate.

#### Scenario: Remove row 2 of 4 with Enter
- **GIVEN** the option editor has four rows
- **WHEN** the user focuses row 2's Remove and presses Enter
- **THEN** focus is in the text field of the row now second

#### Scenario: Generate from the keyboard
- **WHEN** the user presses Enter on Generate and it fills the empty rows
- **THEN** focus is in the first row it filled

### Requirement: Write cards rework chat returns focus
Closing the question rework chat opened from Write cards with Esc or Close SHALL return focus to the "Fix with assistant" button that opened it. Esc with the chat open SHALL close only the chat; the writing session SHALL NOT end.

#### Scenario: Esc closes the chat
- **GIVEN** a card was written this session and the rework chat was opened with "Fix with assistant"
- **WHEN** the user presses Esc
- **THEN** the chat closes, focus is on "Fix with assistant", and the session review is not shown

### Requirement: Write cards Tab order
On Write cards, Tab SHALL reach every control of the form once, in visual order: the source bar, the deck picker, the card type bar, Question, the answer or option controls, Submit and End session. Each segmented bar SHALL be one stop.

#### Scenario: Tab through a free-text card
- **WHEN** the user Tabs through the Write form for a free-text card
- **THEN** each control is reached once, in visual order

#### Scenario: Tab through a multiple-choice card
- **WHEN** the user Tabs through the Write form for a multiple-choice card
- **THEN** focus reaches Question, each option row's field and its Remove, Add option, Generate and Submit once, in that order
