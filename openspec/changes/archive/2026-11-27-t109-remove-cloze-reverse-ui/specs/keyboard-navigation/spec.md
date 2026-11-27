## ADDED Requirements

### Requirement: Enter in the Write cards Tags field
Enter in Tags SHALL submit the card when it can be submitted; otherwise it SHALL keep focus in Tags when the tags are invalid, else move focus to the card's first field. Esc SHALL end the session from Tags as from the other fields.

#### Scenario: Enter in Tags submits
- **GIVEN** a complete free-text card
- **WHEN** the user presses Enter in Tags
- **THEN** the card is saved and focus is back in Question

#### Scenario: Enter in Tags with an incomplete card
- **GIVEN** an empty Question and valid tags
- **WHEN** the user presses Enter in Tags
- **THEN** nothing is saved and focus moves to Question

### Requirement: Write cards Tab stops
On Write cards, Tab SHALL reach every control of the form once, in visual order: the source bar, the deck picker, the card type bar, Question, the answer or option controls, Insert image…, Preview, Tags, Submit and End session. Each segmented bar SHALL be one stop.

#### Scenario: Tab through a free-text card
- **WHEN** the user Tabs through the Write form for a free-text card
- **THEN** each control is reached once, in visual order, and the Answer is followed by Insert image…

#### Scenario: Tab through a multiple-choice card
- **WHEN** the user Tabs through the Write form for a multiple-choice card
- **THEN** focus reaches Question, each option row's field and its Remove, Add option, Generate, Insert image…, Preview, Tags and Submit once, in that order

## MODIFIED Requirements

### Requirement: Keyboard walkthrough inserts and previews an image
The e2e keyboard-only walkthrough SHALL include a step that, on Write cards with keys alone, inserts an image with Insert image… (the dialog stubbed to pick the fixture image), checks focus is back in the field holding the reference, turns Preview on and checks the image is drawn, and the walkthrough SHALL stay green. The walkthrough SHALL have no cloze, reverse card or related card steps.

#### Scenario: Image step in the walkthrough
- **WHEN** the keyboard walkthrough runs in Light and in Dark
- **THEN** its image step inserts the fixture image into the free-text Answer, the preview shows it loaded, no mouse event reaches the window and the run passes

#### Scenario: No cloze or reverse shots
- **WHEN** the e2e run checks its screenshots
- **THEN** the expected screenshots hold no cloze, reverse or related-card screenshot and every expected one was written

## REMOVED Requirements

### Requirement: Writing keys in cloze mode and the new Write cards fields
**Reason**: Replaced by "Enter in the Write cards Tags field": cloze mode and its Passage and Extra keys no longer exist (R-040).
**Migration**: None.

### Requirement: Write cards Tab order
**Reason**: Replaced by "Write cards Tab stops", which has no Passage, Extra or reverse checkbox stops.
**Migration**: None.

### Requirement: Cloze gap shortcuts
**Reason**: Cloze cards are no longer supported (R-040); there is no Passage field for the gap keys.
**Migration**: None; Ctrl/⌘+Shift+C and Ctrl/⌘+Alt+Shift+C do nothing in the app's fields.

### Requirement: Cloze keys in the shortcuts help
**Reason**: The gap keys and the Passage and Extra Enter keys no longer exist.
**Migration**: None.

### Requirement: Gap shortcuts are undoable text edits
**Reason**: The gap shortcuts are removed.
**Migration**: None.

### Requirement: Card page cloze form uses the writing keys
**Reason**: The card page offers no cloze passage editor.
**Migration**: None.

### Requirement: Card page cloze keys in the shortcuts help
**Reason**: The card page gap keys and Passage and Extra Enter keys no longer exist.
**Migration**: None.
