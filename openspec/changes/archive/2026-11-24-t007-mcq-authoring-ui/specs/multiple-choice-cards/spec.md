## ADDED Requirements

### Requirement: Write multiple-choice cards
The Write cards screen SHALL offer a Free text / Multiple choice switch. In Multiple choice mode the answer box SHALL be replaced by an option list where the user can add options (up to 8), remove options, and choose the one correct option with a radio button. Empty option slots SHALL be ignored when submitting. After a successful submit the question and options SHALL clear while the mode and the chosen deck stay.

#### Scenario: Submit a multiple-choice card
- **WHEN** the user in Multiple choice mode writes a question, fills 3 options, marks one correct and submits
- **THEN** a multiple-choice card with those 3 options and that correct option is created in the chosen deck, and the editor clears with Multiple choice mode and the deck still selected

#### Scenario: Empty slots are ignored
- **WHEN** the user fills 3 options, leaves a fourth slot empty, marks one correct and submits
- **THEN** the card is created with the 3 filled options

#### Scenario: Remove an option
- **WHEN** the user removes the option marked correct
- **THEN** the option disappears and no option is marked correct

#### Scenario: Switch back to free text
- **WHEN** the user switches from Multiple choice to Free text
- **THEN** the answer box is shown again and the question text is kept

### Requirement: Multiple-choice submit is blocked until valid
In Multiple choice mode, submitting SHALL be disabled while the question and filled options break the multiple-choice option rules, and the screen SHALL show a hint naming what is wrong.

#### Scenario: No correct option chosen
- **WHEN** the user has a question and 3 filled options but has not marked any option correct
- **THEN** the submit button is disabled, a hint says to mark exactly one option as correct, and pressing Enter does not create a card

#### Scenario: Repeated option
- **WHEN** two filled options are the same ignoring case and surrounding spaces
- **THEN** the submit button is disabled and the hint names the repeated option

### Requirement: Keyboard flow for multiple-choice writing
Enter SHALL advance through the multiple-choice editor without the mouse: Enter in the question moves to the first option; Enter in a filled option moves to the next option, adding a new empty option after the last one while fewer than 8 exist; Enter in an empty option submits the card when it is valid. Shift+Enter in the question inserts a new line.

#### Scenario: Enter through the options
- **WHEN** the user types a question and presses Enter, then types an option and presses Enter after each of the 3 default slots
- **THEN** focus moves from the question to option 1, 2 and 3, and then to a newly added fourth empty option

#### Scenario: Enter in an empty option submits
- **WHEN** the card is valid and the user presses Enter in an empty option
- **THEN** the card is submitted

### Requirement: View and edit options in card detail
Card detail for a multiple-choice card SHALL show its question, options and correct option, and SHALL let the user edit them and save under the multiple-choice option rules, keeping the schedule. It SHALL NOT show the checks, run checks or regression bank views, the Regenerate checks action, the Manual marking toggle or the repair assistant for a multiple-choice card.

#### Scenario: Edit an option and save
- **WHEN** the user opens a multiple-choice card, changes the text of an option and saves
- **THEN** the card's options are updated, the card stays a ready multiple-choice card with its schedule, and no checks panel is shown

#### Scenario: Change the correct option
- **WHEN** the user marks a different option correct and saves
- **THEN** the card's correct option and answer become that option

#### Scenario: Invalid edit is blocked
- **WHEN** the user clears the correct mark or makes two options the same
- **THEN** saving is disabled with a hint naming the problem

#### Scenario: Free-text card detail unchanged
- **WHEN** the user opens a free-text card
- **THEN** the checks, run checks, regression bank, edit card, history and appeals views and the Manual marking toggle are shown as before
