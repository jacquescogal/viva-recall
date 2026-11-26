## ADDED Requirements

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
- **THEN** the bar track, fill and popup use theme colour tokens and are legible

### Requirement: Study progress popup
Hovering the progress bar or focusing it with the keyboard SHALL show a styled popup reading "Card <current> of <total> · <left> left", where `<left>` counts the current card. The popup SHALL hide when the pointer leaves or focus moves away.

#### Scenario: Hover or focus shows the numbers
- **WHEN** the user hovers or keyboard-focuses the bar on card 3 of a 12-card session
- **THEN** a popup reads "Card 3 of 12 · 10 left"
- **AND** it disappears when the pointer leaves or the bar loses focus

### Requirement: Accessible study progress
The progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the session total, a current value of the cards finished, and a value text equal to the popup text. Focusing the bar SHALL NOT change the study keyboard flow, and the bar SHALL NOT take focus on its own.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the bar on card 3 of 12 with 2 finished
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Card 3 of 12 · 10 left"

#### Scenario: Focus stays with the card
- **WHEN** a new card is shown or a result appears
- **THEN** focus goes to the answer box, option list or action row as before, not to the bar
