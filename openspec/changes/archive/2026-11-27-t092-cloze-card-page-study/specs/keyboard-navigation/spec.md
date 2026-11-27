## MODIFIED Requirements

### Requirement: Cloze gap shortcuts
In a cloze Passage field (Write cards, and a cloze card's Edit card tab), Ctrl+Shift+C (⌘⇧C on macOS) SHALL wrap the selected text, without its surrounding spaces, in a gap numbered one above the highest gap number in the passage (c1 when it has none), or insert an empty gap with the caret inside it when nothing is selected. Ctrl+Alt+Shift+C (⌘⌥⇧C) SHALL do the same with the highest number itself. Focus SHALL stay in Passage with the caret after the new gap's text.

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

#### Scenario: Gap shortcut on the card page
- **GIVEN** a cloze card's Edit card tab whose Passage uses c1 and c2, with a word selected
- **WHEN** the user presses Ctrl/Cmd+Shift+C
- **THEN** the word becomes a c3 gap and the form says "Makes 3 cards"

## ADDED Requirements

### Requirement: Gap shortcuts are undoable text edits
A gap made with a gap shortcut SHALL be one text edit of the Passage, so the field's own undo (Ctrl+Z, ⌘Z on macOS) restores the passage as it was before the gap. The gap shortcuts SHALL do nothing while AltGraph is held, since AltGr reports as Ctrl+Alt on Windows and AltGr+Shift+C types a character on some layouts; held keys and text composition SHALL not make gaps either.

#### Scenario: Undo a gap
- **GIVEN** a word made a gap with Ctrl/Cmd+Shift+C
- **WHEN** the user presses Ctrl/Cmd+Z in the Passage
- **THEN** the Passage is back to the text before the gap

#### Scenario: AltGraph held
- **WHEN** the user presses Ctrl+Alt+Shift+C with AltGraph held in a Passage
- **THEN** no gap is made

### Requirement: Card page cloze form uses the writing keys
On a cloze card's Edit card tab, Enter in Passage SHALL move focus to Extra when Passage has text, and Enter in Extra SHALL save a valid, changed passage, or move focus to Passage without saving when the passage is invalid. Shift+Enter SHALL add a new line in Passage and Extra. Esc in the form SHALL neither discard the edits nor leave the page.

#### Scenario: Cloze edit by keyboard
- **GIVEN** a cloze card's Edit card tab with a gap added to the Passage
- **WHEN** the user presses Enter in Passage, then Enter in Extra
- **THEN** focus moves to Extra, then the note is saved and a card is made for the new gap

#### Scenario: Invalid passage by keyboard on the card page
- **GIVEN** a Passage with a gap that is not closed
- **WHEN** the user presses Enter in Extra
- **THEN** nothing is saved and focus is in Passage

### Requirement: Card page cloze keys in the shortcuts help
The shortcuts help SHALL list the gap keys and the Passage and Extra Enter keys under Card page, written in the same form as the Write cards entries and the Passage placeholder.

#### Scenario: Help lists the card page cloze keys
- **WHEN** the user opens the shortcuts help
- **THEN** the Card page group lists Ctrl+Shift+C (⌘+Shift+C) and Ctrl+Alt+Shift+C (⌘+Alt+Shift+C) for cloze gaps
