## ADDED Requirements

### Requirement: Study undo shortcut
In a study session and on its summary, Ctrl+Z (⌘Z on macOS) with no Shift or Alt SHALL do what the Undo rating control does, when no text field has focus and no dialog is open. A held (auto-repeated) key and a key that is part of an IME composition SHALL do nothing. The control SHALL show the key, and the shortcuts help SHALL list it under Study.

#### Scenario: Undo from the result
- **WHEN** a card's rating is recorded, focus is on its result actions, and the user presses Ctrl+Z (⌘Z on macOS)
- **THEN** the same question is shown unanswered with focus in its answer box

#### Scenario: Key hint and help
- **WHEN** a study session is shown, or the user opens the shortcuts help
- **THEN** the Undo rating control shows Ctrl+Z (⌘Z on macOS), and the help's Study group lists it

#### Scenario: With Shift
- **WHEN** the user presses Ctrl+Shift+Z (⌘⇧Z on macOS)
- **THEN** no rating is undone

### Requirement: Study undo leaves text fields alone
While a text field has focus, such as the study answer box, Ctrl/⌘+Z SHALL reach the field as usual and undo typing, never a rating.

#### Scenario: Typing an answer
- **WHEN** an earlier card was rated, focus is in the answer box, and the user presses Ctrl+Z (⌘Z on macOS)
- **THEN** no rating is undone and the same question stays shown
