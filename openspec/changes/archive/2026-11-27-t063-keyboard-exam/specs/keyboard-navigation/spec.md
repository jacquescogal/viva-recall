## ADDED Requirements

### Requirement: Exam review keys
In the review mode of a finished exam, ← SHALL show the previous question and → the next one, unless a text field or the question list has focus; at the first or last question the key SHALL do nothing. Esc SHALL go back to the results. After every move (these keys, Previous, Next or the question navigator) focus SHALL be on the shown question's heading, which counts as nothing in particular having focus.

#### Scenario: Arrows step through the review
- **GIVEN** the exam review on question 2 of 3 with nothing typed into
- **WHEN** the user presses →
- **THEN** question 3 is shown with focus on its heading, and pressing ← shows question 2 again with focus on its heading

#### Scenario: Esc leaves the review
- **GIVEN** the exam review on any question
- **WHEN** the user presses Esc
- **THEN** the results screen is shown

#### Scenario: Question list keeps its keys
- **GIVEN** the question navigator's list is open in the review
- **WHEN** the user presses ← or →
- **THEN** the question shown does not change

#### Scenario: Next button moves focus to the question
- **WHEN** the user presses Next in the review
- **THEN** the next question is shown with focus on its heading

### Requirement: Exam dispute returns focus
Closing the dispute screen opened from the exam review (with Esc, Close or Done) SHALL show the same review question with focus on its Dispute button, or on the question's heading when it no longer offers Dispute.

#### Scenario: Esc from a dispute
- **GIVEN** a disputable answer in the exam review
- **WHEN** the user Tabs to Dispute, presses Enter and then closes the dispute with Esc
- **THEN** the same review question is shown with focus on Dispute

### Requirement: Exam submit confirmation focus
When the review step's submit confirmation is shown, focus SHALL move inside it, onto its Cancel button, so a second Enter does not submit. Esc SHALL cancel it, and focus SHALL go back to Submit exam, which stays enabled while the confirmation is shown.

#### Scenario: Confirmation takes focus
- **GIVEN** the review step with an unanswered question
- **WHEN** the user presses Submit exam
- **THEN** the confirmation is shown with focus inside it

#### Scenario: Esc cancels the confirmation
- **GIVEN** the submit confirmation is shown
- **WHEN** the user presses Esc
- **THEN** the confirmation closes, the exam is not submitted, and focus is on Submit exam

### Requirement: Exam marking and results by keyboard
On the marking screen, each Retry, Retry all failed and See results SHALL be reachable with Tab and work with Enter. When a retry ends with nothing left marking and focus was lost, focus SHALL move to See results. On the results screen, Review questions and Back SHALL come in that order in the Tab order, followed by Try again when it is shown; on the setup screen each past exam's Open or Resume button SHALL be reachable with Tab.

#### Scenario: Retry from the keyboard
- **GIVEN** the marking screen with failed answers and nothing marking
- **WHEN** the user Tabs to Retry and presses Enter, then Tabs to Retry all failed and presses Enter
- **THEN** the first marks that answer again and the second marks every failed answer again

#### Scenario: Results Tab order
- **GIVEN** the results screen of an exam with questions
- **WHEN** the user presses Shift+Tab from Back
- **THEN** focus is on Review questions

### Requirement: Exam setup default focus
The exam setup screen SHALL open with focus on Start exam, its default control (as Start session is on Study), so after opening Exam from the sidebar with Enter, a second Enter is a press on that focused, labelled button rather than a key acting on nothing in particular. The results screen SHALL open with focus on Back.

#### Scenario: Setup opens on Start exam
- **WHEN** the user opens Exam from the sidebar with the keyboard
- **THEN** focus is on Start exam, not on the heading

#### Scenario: Results open on Back
- **WHEN** the results screen of a finished exam is shown
- **THEN** focus is on Back
