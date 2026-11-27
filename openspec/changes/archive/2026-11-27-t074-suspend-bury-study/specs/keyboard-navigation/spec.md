## ADDED Requirements

### Requirement: Study bury and suspend by keyboard
Before a study card is answered, "Bury" and "Suspend" SHALL be Tab-reachable in the session tools row under the progress bar. Once its result shows, they SHALL be in the result's action row, reachable with ← → and activated with Enter, with Next still the default focus. After either one, focus SHALL move to the next card's answer box or option list, or to Back on the summary. No key SHALL be assigned to them.

#### Scenario: Bury with Tab and Enter
- **WHEN** a card is shown unanswered, the user Tabs to "Bury" and presses Enter
- **THEN** the next card is shown with focus in its answer box or option list

#### Scenario: Arrow keys on the result
- **WHEN** a card's result shows with focus on Next and the user presses → until "Suspend" has focus, then Enter
- **THEN** "Bury" and "Suspend" were each reached, and the card is suspended

### Requirement: Study undo control announces its state
The Undo rating control SHALL be described by its "Undo stops at a disputed answer" reason while that shows, and a refused undo, bury or suspend SHALL be announced as an alert.

#### Scenario: Refused undo
- **WHEN** the user chooses Undo rating and the undo is refused
- **THEN** the error is shown in an alert

#### Scenario: Stop reason
- **WHEN** undo stops at a disputed answer
- **THEN** the disabled control is described by the reason

### Requirement: Study waits for undo
While an undo, bury or suspend request is in flight, Next, Enter, Submit, the number keys and the result's other actions SHALL do nothing, so the session cannot move on from a card the request is about to change.

#### Scenario: Enter during an undo
- **WHEN** a rated card's result shows, the user chooses Undo rating, and presses Enter on Next before the undo finishes
- **THEN** the session does not move on, and the same card is shown unanswered once the undo finishes

### Requirement: Study undo key is left alone when nothing can be undone
When nothing in the session can be undone, or an undo is already running, Ctrl/⌘+Z SHALL be left unhandled by the Study screen, so the platform's default for the key applies.

#### Scenario: Nothing to undo
- **WHEN** no rating has been recorded in the session and the user presses Ctrl+Z (⌘Z on macOS)
- **THEN** the Study screen does not claim the key
