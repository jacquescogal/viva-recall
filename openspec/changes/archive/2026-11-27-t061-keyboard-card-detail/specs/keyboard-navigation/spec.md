# Spec Delta

## ADDED Requirements

### Requirement: Card page tabs are a tab list
The tabs on a card's page SHALL be a labelled tab list whose tabs mark the selected one, with the content shown as a tab panel labelled by it. Only the selected tab SHALL be in the Tab order. With focus on a tab, ← and → SHALL select the previous and next tab (wrapping at the ends), and Home and End the first and last, moving focus with the selection and showing its panel.

#### Scenario: Arrow and End keys
- **WHEN** focus is on the Checks tab of a free-recall card and the user presses → then End
- **THEN** Run checks is selected with focus and its panel shown, then Appeals is selected with focus and its panel shown

#### Scenario: One Tab stop
- **WHEN** the user Tabs through the card page
- **THEN** focus enters the tab list once, on the selected tab, and the next Tab leaves the tab list

### Requirement: Card page action panels keep focus
Move, Duplicate and Delete on a card's page SHALL stay enabled while their panel is open and SHALL report whether it is open; pressing the open panel's button again SHALL close it. Opening a panel SHALL move focus into it (the deck search of Move, the deck button of Duplicate, Cancel of Delete). Esc with focus in the panel SHALL close it, and closing a panel by Esc, Cancel or a move SHALL return focus to the button that opened it, never to the page body.

#### Scenario: Move with the keyboard
- **WHEN** the user focuses Move and presses Enter
- **THEN** focus is in the move panel's deck search, Move is still enabled and marked expanded, and pressing Esc closes the panel with focus on Move

#### Scenario: Delete confirmation in order
- **WHEN** the user activates Delete with Enter
- **THEN** focus is on the confirmation's Cancel button, Tab reaches Delete card next, and Esc closes the confirmation with focus on Delete

### Requirement: Card page deck lists keep focus
Esc in the Move panel's open deck list SHALL close the Move panel. Choosing a deck or pressing Esc in the Duplicate panel's deck list SHALL put focus on its deck button, so the panel's Duplicate and Cancel buttons follow in Tab order.

#### Scenario: Duplicate deck list
- **WHEN** the duplicate panel is open and the user opens its deck list and chooses a deck with Enter
- **THEN** focus is on the deck button, and Tab reaches the panel's Duplicate button

### Requirement: Card page focus after an appeal
Coming back from an appeal opened from a card's Appeals tab SHALL show the Appeals tab with focus on that appeal's Transcript or Continue button; coming back from an appeal opened with Dispute on the Mark history tab SHALL show Mark history with focus on that mark's Dispute button. Focus SHALL only be moved if nothing in particular has focus by the time the row is shown.

#### Scenario: Back from an appeal
- **WHEN** the user opens an appeal from the Appeals tab and closes it
- **THEN** the card page shows the Appeals tab with focus on that appeal's button

### Requirement: Card page edit forms use the writing keys
On a card's Edit card tab, Enter in Question SHALL move focus to Answer and Enter in Answer SHALL save, following the Write cards rules: Shift+Enter inserts a newline, Enter does nothing in an empty field, Enter in Answer with an empty Question moves focus to Question, and an unchanged card is not saved. Esc in the form SHALL neither discard the edits nor leave the page.

#### Scenario: Enter through the edit form
- **WHEN** the user changes the answer on Edit card, presses Enter in Question, then Enter in Answer
- **THEN** focus moves to Answer, then the card is saved exactly as with Save and regenerate

#### Scenario: Shift+Enter in the edit form
- **WHEN** the user presses Shift+Enter in Question or Answer on Edit card
- **THEN** a newline is inserted and nothing is saved

### Requirement: Card page options form uses the writing keys
On a multiple-choice card's Options tab, Enter in a non-empty Question SHALL move focus to the first option, and Enter in the option rows SHALL follow the Write cards rules, saving the card when the draft is valid and changed.

#### Scenario: Enter from the question
- **WHEN** the user presses Enter in the Question of a multiple-choice card's Options tab
- **THEN** focus moves to the Answer option row and no newline is inserted
