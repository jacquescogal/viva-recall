# Spec Delta

## MODIFIED Requirements

### Requirement: Enter submits a study answer
While answering a free-text card, the answer field SHALL have focus, Enter SHALL submit the answer, and Shift+Enter SHALL insert a newline. Enter while the answer is empty or whitespace-only SHALL do nothing. While answering a multiple-choice card there is no answer field: Enter SHALL submit the chosen option, and SHALL do nothing while no option is chosen.

#### Scenario: Submit with Enter
- **WHEN** the answer field contains text and the user presses Enter
- **THEN** the answer is submitted for marking

#### Scenario: Multi-line answer
- **WHEN** the user presses Shift+Enter in the answer field
- **THEN** a newline is inserted and nothing is submitted

#### Scenario: Focus on each new card
- **WHEN** a new free-text card is shown in a study session
- **THEN** the answer field has focus

#### Scenario: Submit a chosen option with Enter
- **WHEN** a multiple-choice card is shown, an option is chosen, and the user presses Enter
- **THEN** the chosen option is submitted

### Requirement: Number keys rate
Wherever rating buttons are shown, keys 1, 2, 3 and 4 SHALL apply Again, Hard, Good and Easy respectively. Number keys SHALL do nothing when no rating buttons are shown or while a text field has focus, except while a multiple-choice card is being answered, where they choose an option instead.

#### Scenario: Rate with a number key
- **WHEN** a manual-marking result is shown and the user presses 3
- **THEN** Good is recorded and Next appears with focus

#### Scenario: No rating buttons
- **WHEN** a correct verdict is shown and the user presses 1
- **THEN** nothing happens

#### Scenario: After a multiple-choice result
- **WHEN** a multiple-choice result is shown and the user presses 1
- **THEN** no option is chosen and no rating is recorded

## ADDED Requirements

### Requirement: Number keys choose a multiple-choice option
While a multiple-choice card is being answered, pressing a number from 1 up to the number of options SHALL choose the option shown at that position, replacing any earlier choice. Numbers beyond the option count SHALL do nothing. Once the result is shown, number keys SHALL return to their rating meaning.

#### Scenario: Pick with a number then submit
- **WHEN** a multiple-choice card is on screen and the user presses 2 then Enter
- **THEN** the second displayed option is submitted and its review-log entry has an answer duration

#### Scenario: Number beyond the options
- **WHEN** a multiple-choice card has 3 options and the user presses 5
- **THEN** no option is chosen

#### Scenario: Visible option keys
- **WHEN** a multiple-choice card is shown
- **THEN** each option shows its number key
