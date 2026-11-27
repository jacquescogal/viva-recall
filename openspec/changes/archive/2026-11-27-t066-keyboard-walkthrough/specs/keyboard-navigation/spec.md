## ADDED Requirements

### Requirement: Esc closes an inline panel from its trigger
An inline panel or form that a button opens in place (the Library's deck forms and pickers, the card page's Move,
Duplicate and Delete panels, the exam submit confirmation) SHALL also close on Esc while focus is on the button
that opened it, exactly as Esc inside the panel does, and focus SHALL stay on that button. Esc with focus on any
other control outside the panel SHALL leave the panel open.

#### Scenario: Esc on the trigger
- **GIVEN** an inline panel is open and the user has moved focus back to the button that opened it
- **WHEN** the user presses Esc
- **THEN** the panel closes and focus stays on that button

#### Scenario: Esc elsewhere
- **GIVEN** an inline panel is open and focus is on a control that is neither inside it nor its trigger
- **WHEN** the user presses Esc
- **THEN** the panel stays open

### Requirement: Exam submit button reports its confirmation
While the review step's submit confirmation can be opened, Submit exam SHALL report whether it is expanded, and while the confirmation is shown it SHALL name the confirmation as the panel it controls, so it is not mistaken for the confirmation's own Submit exam button.

#### Scenario: Confirmation open
- **GIVEN** the review step with an unanswered question
- **WHEN** the user presses Submit exam
- **THEN** Submit exam is marked expanded and controls the confirmation; after Esc it is marked collapsed

#### Scenario: Nothing to confirm
- **GIVEN** the review step with every question answered and none flagged
- **WHEN** the review step is shown
- **THEN** Submit exam carries no expanded state

## MODIFIED Requirements

### Requirement: Exam submit confirmation focus
When the review step's submit confirmation is shown, focus SHALL move inside it, onto its Cancel button, so a second Enter does not submit. Esc SHALL cancel it, both with focus inside it and with focus on Submit exam, and focus SHALL go back to Submit exam, which stays enabled while the confirmation is shown.

#### Scenario: Confirmation takes focus
- **GIVEN** the review step with an unanswered question
- **WHEN** the user presses Submit exam
- **THEN** the confirmation is shown with focus inside it

#### Scenario: Esc cancels the confirmation
- **GIVEN** the submit confirmation is shown
- **WHEN** the user presses Esc
- **THEN** the confirmation closes, the exam is not submitted, and focus is on Submit exam

#### Scenario: Esc from Submit exam
- **GIVEN** the submit confirmation is shown and the user has moved focus back to Submit exam
- **WHEN** the user presses Esc
- **THEN** the confirmation closes, the exam is not submitted, and focus stays on Submit exam

#### Scenario: Time runs out with the confirmation open
- **GIVEN** a timed exam on the review step with the submit confirmation shown
- **WHEN** the time runs out
- **THEN** the exam is submitted exactly once
