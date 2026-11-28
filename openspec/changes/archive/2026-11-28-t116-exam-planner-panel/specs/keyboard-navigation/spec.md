## ADDED Requirements

### Requirement: Exam planner panel by keyboard
The deck pane's Exam planner panel SHALL be usable with the keyboard alone, as the Library's other inline panels are: opening it with Enter SHALL move focus to the exam date field, the date SHALL be enterable with keys and confirmed with Enter, Clear and "Use N new cards a day" SHALL be reachable with Tab and activated with Enter, and Esc SHALL close it with focus back on its button.

#### Scenario: Keyboard walkthrough planner steps
- **WHEN** the e2e keyboard walkthrough runs in Light and in Dark
- **THEN** it opens the "Exam practice" deck, sets its new-card limit to 0 in Study options so the plan is behind, opens its Exam planner with Enter, types an exam date and confirms it, applies the suggestion with Enter, checks the deck's new-card limit and the on-track message, writes the `library-deck-exam-planner` screenshot and closes the panel with Esc, all without a mouse event

### Requirement: Exam planner focus and announcements
After applying, focus SHALL move to the planner panel's status message; after Clear, to the date field; after setting a date, focus SHALL stay where it was. The plan's on-track or behind message and the outcome of Clear SHALL be announced as a polite status. No completion of the panel's requests SHALL move the user to another screen.

#### Scenario: Apply from the keyboard
- **WHEN** the deck's limit is too low for the plan and the user opens the Exam planner with Enter, types a date, presses Enter, Tabs to "Use N new cards a day" and presses Enter
- **THEN** the plan appears, the status says on track, focus is on the status message and the Library is still shown

#### Scenario: Clear from the keyboard
- **WHEN** the deck has an exam date and the user Tabs to Clear and presses Enter
- **THEN** the date field is empty and focused, and "Exam date cleared." is announced
