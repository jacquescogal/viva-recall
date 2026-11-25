# keyboard-navigation

## Purpose

Lets the user write cards, study, and dispute marks using only the keyboard, with predictable default focus and guards that stop fast typing from skipping feedback or recording unintended ratings.

## Requirements

### Requirement: Enter advances through card writing
On the Write cards screen, pressing Enter in the Question field SHALL move focus to the Answer field, and pressing Enter in the Answer field SHALL submit the card. Shift+Enter in either field SHALL insert a newline. Enter SHALL do nothing while the focused field is empty or whitespace-only.

#### Scenario: Enter moves from question to answer
- **WHEN** the Question field contains text and the user presses Enter in it
- **THEN** focus moves to the Answer field and no newline is inserted

#### Scenario: Enter submits from answer
- **WHEN** the Question and Answer both contain text, a deck is selected, and the user presses Enter in the Answer field
- **THEN** the card is submitted exactly as if the Submit button were pressed

#### Scenario: Shift+Enter inserts a newline
- **WHEN** the user presses Shift+Enter in the Question or Answer field
- **THEN** a newline is inserted and focus does not move

#### Scenario: Enter on an empty field does nothing
- **WHEN** the focused Question or Answer field is empty or whitespace-only and the user presses Enter
- **THEN** focus does not move and nothing is submitted

#### Scenario: Enter in answer with empty question
- **WHEN** the Answer has text, the Question is empty, and the user presses Enter in the Answer field
- **THEN** nothing is submitted and focus moves to the Question field

### Requirement: Rapid card writing loop
After a card is submitted, the Question and Answer fields SHALL be cleared, the selected deck SHALL stay selected, and focus SHALL return to the Question field.

#### Scenario: Ready for the next card
- **WHEN** a card is submitted from the keyboard
- **THEN** both fields are empty, the deck is unchanged, and the Question field has focus

#### Scenario: Reaching the deck picker
- **WHEN** the Question field has focus and the user presses Shift+Tab
- **THEN** focus moves to the deck picker, which can be operated with the keyboard

### Requirement: Esc ends the writing session
On the Write cards screen, Esc SHALL end the writing session and show the session review, provided at least one card has been written this session. On the session review, Enter or Esc SHALL return to writing with focus in the Question field. An Esc that closes the open deck picker SHALL only close the picker.

#### Scenario: Esc shows the session review
- **WHEN** at least one card was written this session and the user presses Esc on the Write cards screen
- **THEN** the session review is shown

#### Scenario: Esc with no cards written
- **WHEN** no card has been written this session and the user presses Esc
- **THEN** nothing happens

#### Scenario: Back to writing
- **WHEN** the session review is shown and the user presses Enter or Esc
- **THEN** the writing form returns with focus in the Question field

#### Scenario: Esc closes the deck picker only
- **WHEN** the deck picker is open and the user presses Esc
- **THEN** the picker closes and the writing session does not end

### Requirement: Keyboard study start and finish
On the study deck screen, Start session SHALL have focus when the screen opens, and Enter SHALL start the session while Start or nothing in particular has focus. On the session-complete or nothing-due screen, Back SHALL have focus and Enter SHALL go back to the deck screen. Enter on any other focused control SHALL activate that control instead.

#### Scenario: Start with Enter
- **WHEN** the study deck screen is shown, the deck picker is closed, and the user presses Enter
- **THEN** the study session starts with the selected decks

#### Scenario: Another control has focus
- **WHEN** a different control, such as a sidebar button or the deck picker, has focus and the user presses Enter
- **THEN** that control is activated and the session does not start

#### Scenario: Finish with Enter
- **WHEN** the session-complete screen is shown and the user presses Enter
- **THEN** the deck screen is shown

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

### Requirement: Arrow keys move between result actions
Once a result is shown, its available actions SHALL form one row. Left and Right arrows SHALL move focus to the previous and next action, stopping at the ends of the row, and Enter SHALL activate the focused action.

#### Scenario: Move and activate
- **WHEN** a correct result shows That was easy, Dispute and Next, Next has focus, and the user presses Left then Enter
- **THEN** Dispute is activated

#### Scenario: Stops at the end
- **WHEN** the last action in the row has focus and the user presses Right
- **THEN** focus stays on the last action

### Requirement: Next is the default result action
When a result is shown and Next is available, Next SHALL have focus, so Enter moves to the next card.

#### Scenario: Correct or wrong answer
- **WHEN** a correct or wrong verdict is shown and its rating has been applied
- **THEN** Next has focus and Enter moves to the next card

#### Scenario: After rating
- **WHEN** the user applies a rating on a result that had no rating yet
- **THEN** Next appears and has focus

#### Scenario: Back from a dispute
- **WHEN** the user closes the dispute screen and returns to the study result
- **THEN** Next has focus if it is available

### Requirement: No default rating
When a result needs the user to rate (unsure verdict, manual marking, or marker error), no action SHALL be activated by Enter until the user moves focus with the arrow keys or presses a rating key.

#### Scenario: Unsure verdict
- **WHEN** an unsure verdict is shown and the user presses Enter without first pressing an arrow or number key
- **THEN** no rating is recorded and no action is activated

#### Scenario: Arrow then Enter
- **WHEN** an unsure verdict is shown and the user presses Right to focus Good, then Enter
- **THEN** Good is recorded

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

### Requirement: Guard against accidental activation
For about 300 ms after a result appears, Enter and number keys SHALL be ignored. A key press that is an auto-repeat from a held key SHALL never activate an action, submit, or move focus between fields.

#### Scenario: Double Enter
- **WHEN** the user presses Enter to submit and presses Enter again within 300 ms of the result appearing
- **THEN** the second press is ignored and the result stays on screen

#### Scenario: Held Enter
- **WHEN** the user holds Enter down so that it auto-repeats
- **THEN** only the first press has an effect

#### Scenario: Deliberate press after the guard
- **WHEN** more than 300 ms has passed since the result appeared and the user presses Enter on Next
- **THEN** the next card is shown

### Requirement: Keyboard dispute screen
On the dispute screen, the reply box SHALL have focus when the screen opens and after each reply is sent. ⌘+Enter (macOS) or Ctrl+Enter (other platforms) SHALL confirm the proposed outcome when Confirm is enabled. Esc SHALL close the dispute screen. "Save anyway" SHALL have no keyboard shortcut.

#### Scenario: Start typing straight away
- **WHEN** the user presses Dispute
- **THEN** the dispute screen opens with focus in the reply box

#### Scenario: Confirm from the keyboard
- **WHEN** a proposal is shown, Confirm is enabled, and the user presses ⌘/Ctrl+Enter
- **THEN** the proposal is confirmed exactly as if Confirm were pressed

#### Scenario: Confirm disabled
- **WHEN** the regression bank failed so Confirm is disabled, and the user presses ⌘/Ctrl+Enter
- **THEN** nothing is confirmed or saved

#### Scenario: Close with Esc
- **WHEN** the user presses Esc on the dispute screen
- **THEN** the dispute screen closes exactly as if its Close or Done button were pressed

### Requirement: IME composition is ignored
Key presses that are part of an active input-method composition SHALL NOT trigger any shortcut, submission, or focus change.

#### Scenario: Confirming a composed character
- **WHEN** the user presses Enter to confirm a character in an IME composition in any text field
- **THEN** the composition is committed and nothing is submitted or moved

### Requirement: Visible key hints and focus
Buttons with a keyboard shortcut SHALL show their key (for example "↵ Next", "1 Again", "Esc"), and the focused button SHALL show a clearly visible focus indicator in both light and dark themes.

#### Scenario: Hints on result actions
- **WHEN** a result row is shown
- **THEN** each button with a key shows that key, and the focused button is visibly distinguished from the others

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
