## MODIFIED Requirements

### Requirement: Write multiple-choice cards
The Write cards screen SHALL offer a Free text / Multiple choice switch. In Multiple choice mode the answer box SHALL be replaced by an option list whose top row is the Answer (labelled, no correct-option radio) and whose other rows are wrong options. Empty wrong-option rows SHALL be ignored on submit; the Answer row's option is saved as correct. After a successful submit the question and options SHALL clear while the mode and the chosen deck stay.

#### Scenario: Submit a multiple-choice card
- **WHEN** the user in Multiple choice mode writes a question, an answer in the Answer row and 2 wrong options, and submits
- **THEN** a multiple-choice card with those 3 options, the answer as the correct one, is created in the chosen deck, and the editor clears with Multiple choice mode and the deck still selected

#### Scenario: Empty slots are ignored
- **WHEN** the user fills the answer and 2 wrong options, leaves a fourth row empty and submits
- **THEN** the card is created with the 3 filled options

#### Scenario: Remove an option
- **WHEN** the user removes a wrong-option row while 3 rows exist
- **THEN** the row disappears and the Answer row stays on top unchanged

#### Scenario: Switch back to free text
- **WHEN** the user switches from Multiple choice to Free text
- **THEN** the answer box is shown again and the question text is kept

### Requirement: Multiple-choice submit is blocked until valid
In Multiple choice mode, submitting SHALL be disabled while the answer is blank, fewer than 2 options (the answer plus at least one wrong option) are filled, or the question and filled options break the multiple-choice option rules, and the screen SHALL show a hint naming what is wrong.

#### Scenario: No correct option chosen
- **WHEN** the user has a question and 2 filled wrong options but the Answer row is empty
- **THEN** the submit button is disabled, a hint says to write the answer, and pressing Enter does not create a card

#### Scenario: Repeated option
- **WHEN** two filled options are the same ignoring case and surrounding spaces
- **THEN** the submit button is disabled and the hint names the repeated option

#### Scenario: Fewer than 2 filled options
- **WHEN** the user has a question and an answer but no filled wrong option
- **THEN** the submit button is disabled and the hint says at least 2 options are needed

### Requirement: Keyboard flow for multiple-choice writing
Enter SHALL advance through the multiple-choice editor without the mouse: Enter in the question moves to the Answer row; Enter in a filled row moves to the next row, adding a new empty row after the last one while fewer than 4 exist; Enter in an empty row, or in the last row when 4 exist, submits the card when it is valid. Shift+Enter in the question inserts a new line.

#### Scenario: Enter through the options
- **WHEN** the setting is 2 and the user types a question and presses Enter, then types into each row and presses Enter
- **THEN** focus moves from the question to the Answer row, then to the wrong-option row, then to newly added rows until 4 rows exist

#### Scenario: Enter in an empty option submits
- **WHEN** the card is valid and the user presses Enter in an empty row
- **THEN** the card is submitted

### Requirement: View and edit options in card detail
Card detail for a multiple-choice card SHALL show its question and options in the Write cards editor, the correct option in the Answer row and the others below in saved order, and SHALL let the user edit and save them under the multiple-choice option rules, keeping the schedule; the Answer row's option is saved as correct. It SHALL NOT show the checks, run checks or regression bank views, the Regenerate checks action, the Manual marking toggle or the repair assistant for a multiple-choice card.

#### Scenario: Edit an option and save
- **WHEN** the user opens a multiple-choice card, changes the text of an option and saves
- **THEN** the card's options are updated, the card stays a ready multiple-choice card with its schedule, and no checks panel is shown

#### Scenario: Change the correct option
- **WHEN** the user replaces the text in the Answer row and saves
- **THEN** the card's correct option and answer become that text

#### Scenario: Invalid edit is blocked
- **WHEN** the user clears the Answer row or makes two options the same
- **THEN** saving is disabled with a hint naming the problem

#### Scenario: Free-text card detail unchanged
- **WHEN** the user opens a free-text card
- **THEN** the checks, run checks, regression bank, edit card, history and appeals views and the Manual marking toggle are shown as before

#### Scenario: Correct option shown on top
- **WHEN** the user opens a card whose correct option is the third of its options
- **THEN** that option is shown in the Answer row, the other options follow in order, and saving keeps it as the correct option

### Requirement: Generated options are checked
Generated options (and a generated answer) SHALL be trimmed, non-blank and at most 2000 characters, unique ignoring letter case, different from the answer and every option already written, and exactly as many as the empty slots need. When the model's reply breaks a rule, the system SHALL ask once more, sending the problems found, and SHALL use the second reply if valid. When the second reply is also invalid, the request SHALL fail with a readable message naming the problems.

#### Scenario: Duplicate fixed on retry
- **WHEN** the model's first reply repeats the answer or an option already written, and its second reply is valid
- **THEN** the system retries once with the problems found and returns the second reply's options

#### Scenario: Invalid twice
- **WHEN** both of the model's replies break the rules
- **THEN** the request fails with a readable message naming the problems

#### Scenario: Over-long option fixed on retry
- **WHEN** the model's first reply has a wrong option longer than 2000 characters and its second reply is valid
- **THEN** the system retries once naming the over-long option and returns the second reply's options

## ADDED Requirements

### Requirement: Default number of multiple-choice options
The app settings SHALL include "Default multiple-choice options", a whole number from 2 to 4 with default 2, giving how many rows (the Answer row included) a new multiple-choice draft starts with. A stored value outside 2–4, or a configuration saved before the setting existed, SHALL be treated as the nearest allowed value or the default.

#### Scenario: Default value
- **WHEN** the user has never changed the setting
- **THEN** it is 2

#### Scenario: Change the setting
- **WHEN** the user sets it to 4 in Settings and saves
- **THEN** a new multiple-choice draft on Write cards starts with the Answer row plus 3 wrong-option rows

### Requirement: Multiple-choice option rows
A new multiple-choice draft SHALL start with as many rows, the Answer row included, as the Default multiple-choice options setting. "Add option" SHALL add an empty wrong-option row while fewer than 4 rows exist and SHALL be disabled at 4. Wrong-option rows SHALL be removable while more than 2 rows exist; the Answer row SHALL always stay. After a successful submit the draft SHALL return to the default number of rows.

#### Scenario: Rows follow the setting
- **WHEN** the Default multiple-choice options setting is 3 and the user switches Write cards to Multiple choice
- **THEN** the editor shows the Answer row plus 2 wrong-option rows; with the default setting of 2 it shows the Answer row plus 1

#### Scenario: Add option stops at 4
- **WHEN** 4 rows exist
- **THEN** "Add option" is disabled

#### Scenario: Remove stops at 2
- **WHEN** 2 rows exist
- **THEN** the wrong-option row cannot be removed

### Requirement: Generate options from the editor
The multiple-choice editor SHALL have a Generate button that asks the generator agent to fill the draft's empty rows from the question, the answer if filled and the filled wrong options. It SHALL be disabled while the question is blank, no row is empty, or more than 4 rows exist, and SHALL show a busy state while the rows are locked. On success only empty rows SHALL be filled (an empty Answer row with the returned answer, then empty wrong rows in order); nothing is saved.

#### Scenario: Answer given, empty rows filled
- **WHEN** the draft has a question, an answer and two empty wrong-option rows and the user presses Generate
- **THEN** only the two empty rows are filled with the generated wrong options and the user's answer stays in the Answer row

#### Scenario: Question only
- **WHEN** the draft has a question and every row empty and the user presses Generate
- **THEN** the Answer row is filled with the generated answer and the other rows with generated wrong options

#### Scenario: Nothing to fill
- **WHEN** every row is filled or the question is blank
- **THEN** Generate is disabled

### Requirement: Failed generation leaves the draft unchanged
When generating options fails, including when the question is too unclear to suggest options, the editor SHALL show the error beside the rows and SHALL leave every row as it was.

#### Scenario: Unclear question
- **WHEN** the generator declines because the question is unclear
- **THEN** a message saying the question is too unclear to suggest options, with the reason, is shown and the rows are unchanged
