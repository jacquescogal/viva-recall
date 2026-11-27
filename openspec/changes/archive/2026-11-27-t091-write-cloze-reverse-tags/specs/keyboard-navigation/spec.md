## ADDED Requirements

### Requirement: Cloze gap shortcuts
In the Write cards Passage field, Ctrl+Shift+C (⌘⇧C on macOS) SHALL wrap the selected text, without its surrounding spaces, in a gap numbered one above the highest gap number in the passage (c1 when it has none), or insert an empty gap with the caret inside it when nothing is selected. Ctrl+Alt+Shift+C (⌘⌥⇧C) SHALL do the same with the highest number itself. Focus SHALL stay in Passage with the caret after the new gap's text.

#### Scenario: Wrap a selection
- **GIVEN** the Passage "The powerhouse of the cell is the mitochondria" with "mitochondria" selected
- **WHEN** the user presses Ctrl/Cmd+Shift+C
- **THEN** the Passage reads "The powerhouse of the cell is the {{c1::mitochondria}}" and the hint says "Makes 1 card"

#### Scenario: Next number
- **GIVEN** a Passage already using c1 and c2, with a word selected
- **WHEN** the user presses Ctrl/Cmd+Shift+C
- **THEN** the word becomes a c3 gap

#### Scenario: Same number
- **GIVEN** a Passage already using c1 and c2, with a word selected
- **WHEN** the user presses Ctrl/Cmd+Alt+Shift+C
- **THEN** the word becomes a c2 gap

#### Scenario: Empty gap at the caret
- **WHEN** nothing is selected in a Passage with no gaps and the user presses Ctrl/Cmd+Shift+C
- **THEN** "{{c1::}}" is inserted at the caret, with the caret between "::" and "}}"

### Requirement: Writing keys in cloze mode and the new Write cards fields
In Cloze mode, Enter in Passage SHALL move focus to Extra when Passage has text, and Enter in Extra SHALL submit a valid passage, or move focus to Passage without saving when it is invalid. Enter in Tags SHALL submit the card when it can be submitted; otherwise it SHALL keep focus in Tags when the tags are invalid, else move focus to the card's first field. Shift+Enter SHALL add a new line in Passage and Extra. Esc SHALL end the session from these fields as from the others.

#### Scenario: Cloze card by keyboard
- **GIVEN** a valid passage in Passage
- **WHEN** the user presses Enter, then Enter again in Extra
- **THEN** the cloze card is saved and focus is back in an empty Passage

#### Scenario: Invalid passage by keyboard
- **GIVEN** a passage with no gaps
- **WHEN** the user presses Enter in Passage and then Enter in Extra
- **THEN** nothing is saved and focus is back in Passage

#### Scenario: Enter in Tags submits
- **GIVEN** a complete free-text card
- **WHEN** the user presses Enter in Tags
- **THEN** the card is saved and focus is back in Question

#### Scenario: Enter in Tags with an incomplete card
- **GIVEN** an empty Question and valid tags
- **WHEN** the user presses Enter in Tags
- **THEN** nothing is saved and focus moves to Question

### Requirement: Cloze keys in the shortcuts help
The shortcuts help SHALL list the cloze gap keys and the Passage and Extra Enter keys under Write cards.

#### Scenario: Help lists the cloze keys
- **WHEN** the user opens the shortcuts help
- **THEN** the Write cards group lists Ctrl+Shift+C (⌘⇧C) and Ctrl+Alt+Shift+C (⌘⌥⇧C) for cloze gaps

## MODIFIED Requirements

### Requirement: Write cards Tab order
On Write cards, Tab SHALL reach every control of the form once, in visual order: the source bar, the deck picker, the card type bar, Question or Passage, the answer, option or Extra controls, the reverse card checkbox (Free text), Tags, Submit and End session. Each segmented bar SHALL be one stop.

#### Scenario: Tab through a free-text card
- **WHEN** the user Tabs through the Write form for a free-text card
- **THEN** each control is reached once, in visual order

#### Scenario: Tab through a multiple-choice card
- **WHEN** the user Tabs through the Write form for a multiple-choice card
- **THEN** focus reaches Question, each option row's field and its Remove, Add option, Generate, Tags and Submit once, in that order

#### Scenario: Tab through a cloze card
- **WHEN** the user Tabs through the Write form for a cloze card
- **THEN** focus reaches the card type bar, Passage, Extra, Tags and Submit once, in that order
