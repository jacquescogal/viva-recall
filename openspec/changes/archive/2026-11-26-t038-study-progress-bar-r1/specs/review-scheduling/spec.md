## MODIFIED Requirements

### Requirement: Study progress popup
Hovering the progress bar or focusing it with the keyboard SHALL show a styled popup reading "Card <current> of <total> · <left> left", where `<left>` is the number of cards not yet finished (the session total minus the cards finished), so it includes the current card until its outcome is recorded. The popup SHALL hide when the pointer leaves, when focus moves away, or when Escape is pressed.

#### Scenario: Hover or focus shows the numbers
- **WHEN** the user hovers or keyboard-focuses the bar on card 3 of a 12-card session with 2 cards finished
- **THEN** a popup reads "Card 3 of 12 · 10 left"
- **AND** it disappears when the pointer leaves or the bar loses focus

#### Scenario: Last card finished
- **WHEN** the last card of a 12-card session has its outcome recorded
- **THEN** the popup reads "Card 12 of 12 · 0 left"

#### Scenario: Escape hides the popup
- **WHEN** the popup is showing and the user presses Escape
- **THEN** the popup hides

### Requirement: Accessible study progress
The progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the session total, a current value of the cards finished, and a value text equal to the popup text. Focusing the bar SHALL NOT change the study keyboard flow: with the bar focused, the keys that act on the current card (choosing a multiple-choice option, submitting, rating) SHALL work as they do with focus in the card. The bar SHALL NOT take focus on its own.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the bar on card 3 of 12 with 2 finished
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Card 3 of 12 · 10 left"

#### Scenario: Focus stays with the card
- **WHEN** a new card is shown or a result appears
- **THEN** focus goes to the answer box, option list or action row as before, not to the bar

#### Scenario: Keys work with the bar focused
- **WHEN** a multiple-choice card is shown, the user moves focus to the bar and presses 1, then Enter
- **THEN** option 1 is chosen and the answer is submitted
