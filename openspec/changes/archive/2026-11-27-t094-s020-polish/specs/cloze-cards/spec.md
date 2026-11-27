## ADDED Requirements

### Requirement: A confirmed cloze note edit saves what was previewed
Saving a cloze note edit on the card page SHALL preview the passage and extra as they are when Save is pressed, and a confirmed save SHALL send exactly that passage and extra. If the passage or extra changes after that preview was made, the preview SHALL be dropped: the deletion dialog closes and nothing is saved until the user saves again. When a confirmed edit deletes this card's gap, focus SHALL land on the heading of the card the page moves to.

#### Scenario: Confirm saves the previewed passage
- **GIVEN** the deletion confirmation is open for a passage without gap 2
- **WHEN** the user confirms
- **THEN** the saved passage and extra are exactly the ones the confirmation was made for

#### Scenario: A change after the preview is not saved
- **GIVEN** the deletion confirmation is open for a passage without gap 2
- **WHEN** the passage is changed
- **THEN** the dialog closes, nothing is saved, and saving again previews the changed passage first

#### Scenario: A change while the preview loads is not saved
- **GIVEN** the user pressed Save and the preview has not arrived yet
- **WHEN** the passage is changed before it arrives
- **THEN** nothing is saved and no confirmation opens for the old passage

#### Scenario: Focus after this card's gap is deleted
- **GIVEN** the page of the gap 2 card of a cloze note with gaps 1 and 2
- **WHEN** the user removes gap 2, saves and confirms
- **THEN** the page shows the gap 1 card and focus is on its heading
