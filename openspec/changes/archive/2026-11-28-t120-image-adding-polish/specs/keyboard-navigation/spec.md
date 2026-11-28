## ADDED Requirements

### Requirement: Image add leaves focus where the user moved it
When an image add (paste, drop or Insert image…) finishes, focus SHALL move into the field, caret after the
reference, only if the user has not moved focus away: focus is in that field or on Insert image…, or it is on the
page body and, during the add, was nowhere but that field, Insert image… or the body. Otherwise focus SHALL stay
where it is, with the reference still inserted and the caret placed after it in the field.

#### Scenario: Focus not pulled back after Tab
- **GIVEN** an image pasted into Question is still being added
- **WHEN** the user Tabs to another control and the add then finishes
- **THEN** the reference is in Question and focus is still on the control the user Tabbed to

#### Scenario: Focus not pulled back after Shift+Tab out of the editor
- **GIVEN** an image pasted into Answer is still being added
- **WHEN** the user presses Shift+Tab to the control before it and the add then finishes
- **THEN** focus is still on that control

#### Scenario: Focus into the field when it was not moved
- **GIVEN** Insert image… pressed and an image chosen
- **WHEN** the add finishes with focus still on Insert image…
- **THEN** focus is in the field holding the reference, caret after it

#### Scenario: Focus on the body without having moved
- **GIVEN** an image pasted into Answer, focus then dropping to the page body with no other control focused
- **WHEN** the add finishes
- **THEN** focus is in Answer, caret after the reference

#### Scenario: Control moved to is removed during the add
- **GIVEN** an image pasted into Question is still being added
- **WHEN** the user moves focus to another control, that control is removed (focus falls to the body) and the add then finishes
- **THEN** focus is not moved into Question

### Requirement: Save held while an image is being added
While an image is being added, the editor's save control (Submit on Write cards, Save and regenerate or Save on the
card page) SHALL be disabled with `aria-disabled`, staying focusable, and SHALL save nothing until the add settles;
Enter that would submit from a field SHALL do nothing meanwhile.

#### Scenario: Submit held until the add settles
- **GIVEN** an image add in progress on Write cards with a complete card
- **WHEN** the user reaches Submit and presses Enter
- **THEN** Submit reports `aria-disabled="true"`, focus stays on it and nothing is saved; once the add settles Submit is enabled and saves the card with the reference

### Requirement: Image add status stays truthful
Another paste, drop or Insert image… during an add SHALL be ignored and announced in the polite image status line as
"Still adding an image, so this one was ignored.", once per ignored attempt. If the target field is gone when the
add finishes, nothing SHALL be inserted and the "Adding image…" status SHALL be cleared.

#### Scenario: Second paste announced as ignored
- **GIVEN** an image add in progress
- **WHEN** the user pastes another image
- **THEN** it is not added and the polite status line reads "Still adding an image, so this one was ignored."

#### Scenario: Target field gone
- **GIVEN** an image being added to the free-text Answer
- **WHEN** the user switches the card type to multiple choice and the add finishes
- **THEN** nothing is inserted and the status line no longer reads "Adding image…"

## MODIFIED Requirements

### Requirement: Image controls by keyboard
Insert image… and Preview SHALL be buttons reached by Tab, named by their text, and pressed with Enter or Space; Preview SHALL report whether it is on (pressed). After Insert image… inserts, focus SHALL be in the field the image went to unless the user moved focus away during the add (as "Image add leaves focus where the user moved it" states); after it is cancelled, focus SHALL be back on the button. Pasting an image SHALL use the system paste key (Ctrl/⌘+V) in the field.

#### Scenario: Preview toggled from the keyboard
- **WHEN** the user Tabs to Preview and presses Enter twice
- **THEN** the preview is shown and then hidden, the button reports pressed then not pressed, and focus stays on it

#### Scenario: Cancelled dialog keeps focus
- **WHEN** the user presses Enter on Insert image… and cancels the dialog
- **THEN** focus is back on Insert image… and no text changed

#### Scenario: Focus moved away during Insert image…
- **GIVEN** Insert image… pressed and an image chosen, the add still pending
- **WHEN** the user Tabs to another control before the add finishes
- **THEN** the reference is inserted and focus stays on that control
