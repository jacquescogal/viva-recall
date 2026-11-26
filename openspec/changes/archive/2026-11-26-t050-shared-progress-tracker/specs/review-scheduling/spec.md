# Spec Delta

## MODIFIED Requirements

### Requirement: Study session progress bar
During a study session the Study screen SHALL show a thin progress bar under the heading, spanning the card panel's width, instead of any numeric "i / N" text beside the heading. The bar SHALL fill by the cards finished out of the session total; a card is finished once its outcome (verdict-derived or self-chosen rating) is recorded. The "Studying ahead to …" badge SHALL remain. The bar SHALL use the app's theme colour tokens.

#### Scenario: Partly through a session
- **WHEN** a 12-card session is on card 3 with 2 cards finished
- **THEN** the bar is 2/12 filled and no "3 / 12" text is shown beside the heading

#### Scenario: Last card finished
- **WHEN** the last card of the session has its outcome recorded
- **THEN** the bar is full, before the session summary is shown

#### Scenario: Themes
- **WHEN** the app uses the light or the dark theme
- **THEN** the bar track, fill and the text beside the bar use theme colour tokens and are legible

### Requirement: Retries grow the session total
Each time a card is put back into the session, the session total SHALL grow by one. The progress bar's maximum, the text beside it and its value text SHALL use the grown total, and the cards finished SHALL count every finished entry, so the fill MAY step back slightly when a card is put back.

#### Scenario: Total after a retry
- **WHEN** card 1 of a 5-card session is marked wrong and the user moves on
- **THEN** the progress bar's maximum is 6 and the text beside it reads "Question 2 of 6"

## ADDED Requirements

### Requirement: Study progress text
The Study progress bar SHALL have the always-visible text "Question <current> of <total>" on its right, where `<current>` is the position of the card shown in the session queue and `<total>` is the session total. Hovering or focusing near the bar SHALL NOT show a popup.

#### Scenario: Text beside the bar
- **WHEN** a 12-card session is on card 3 with 2 cards finished
- **THEN** "Question 3 of 12" is shown to the right of the 2/12-filled bar

#### Scenario: No popup on hover
- **WHEN** the user hovers the bar
- **THEN** no popup or tooltip appears

### Requirement: Accessible study progress tracker
The Study progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the session total, a current value of the cards finished, and a value text equal to the visible text "Question <current> of <total>". The bar SHALL NOT be focusable and SHALL NOT take focus, so number keys, Enter and rating keys act on the current card as before.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the bar on card 3 of 12 with 2 finished
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Question 3 of 12"

#### Scenario: Focus stays with the card
- **WHEN** a new card is shown or a result appears
- **THEN** focus goes to the answer box, option list or action row as before, not to the bar

#### Scenario: Bar is not a tab stop
- **WHEN** a multiple-choice card is shown with focus on the option list and the user presses Shift+Tab
- **THEN** focus does not land on the progress bar

#### Scenario: Keyboard flow unchanged
- **WHEN** a multiple-choice card is shown and the user presses 1, then Enter
- **THEN** option 1 is chosen and the answer is submitted, and the result's rating and Next keys work as before

## REMOVED Requirements

### Requirement: Study progress popup
**Reason**: The user chose an always-visible "Question i of n" text beside the bar instead of a hover/focus popup, shared with the Exam screen.
**Migration**: Read the text to the right of the bar; screen readers get the same words as the bar's value text.

### Requirement: Accessible study progress
**Reason**: Its value text matched the removed popup ("Card i of n · k left") and it required a focusable bar; the bar is no longer focusable.
**Migration**: Replaced by "Accessible study progress tracker", with value text "Question i of n" and no tab stop.
