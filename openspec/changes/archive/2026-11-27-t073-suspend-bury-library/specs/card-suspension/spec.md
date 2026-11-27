## ADDED Requirements

### Requirement: Suspend and bury from the card page
The card page SHALL have a "Suspend" button, reading "Unsuspend" while the card is suspended, and a "Bury until tomorrow" button, reading "Unbury" while the card is buried, beside Move, Duplicate and Delete. Pressing one SHALL suspend, unsuspend, bury (in the learner's time zone) or unbury the card, keep focus on that button with its new label, and announce the change.

#### Scenario: Suspend a ready card
- **GIVEN** the card page of a ready card that is not suspended
- **WHEN** the learner activates "Suspend"
- **THEN** the card is suspended, a "Suspended" badge shows, and the button reads "Unsuspend" with focus kept on it

#### Scenario: Unsuspend
- **GIVEN** the card page of a suspended card
- **WHEN** the learner activates "Unsuspend"
- **THEN** the card is no longer suspended, the badge is gone and the button reads "Suspend" with focus on it

#### Scenario: Bury and unbury
- **GIVEN** the card page of a card that is not buried
- **WHEN** the learner activates "Bury until tomorrow"
- **THEN** the card is buried until the next local day, a "Buried until tomorrow" badge shows and the button reads "Unbury" with focus on it
- **WHEN** the learner activates "Unbury"
- **THEN** the burial ends and the button reads "Bury until tomorrow"

### Requirement: Suspension and burial badges on the card page
The card page header SHALL show "Suspended" for a card suspended by the learner and "Suspended (leech)" for one suspended as a leech. It SHALL show "Buried until tomorrow" while the card's burial ends on the next local day, or "Buried until <date>" for a later end. A burial that has already ended SHALL show no badge, and the card SHALL be offered for burying again.

#### Scenario: Leech suspension
- **WHEN** the card page of a card suspended as a leech is shown
- **THEN** it shows "Suspended (leech)" and an "Unsuspend" button

#### Scenario: Burial over
- **GIVEN** a card whose burial ended yesterday
- **WHEN** its card page is shown
- **THEN** no burial badge shows and the button reads "Bury until tomorrow"

### Requirement: Suspend and bury selected cards in the Library
The Library toolbar SHALL have "Suspend", "Unsuspend" and "Bury" buttons beside "Move to…", disabled when no rows are selected. Each SHALL act on every selected shown card (burying in the learner's time zone), clear the selection, show a flash such as "Suspended 12 cards", "Unsuspended 1 card" or "Buried 3 cards until tomorrow", and move focus to the flash. If the request fails, the Library SHALL show the error and keep the selection.

#### Scenario: Bury three cards
- **GIVEN** 3 rows are selected in the Library
- **WHEN** the learner activates "Bury"
- **THEN** those 3 cards are buried until the next local day, no rows are selected, the flash reads "Buried 3 cards until tomorrow" and focus is on the flash

#### Scenario: Suspend one card from the keyboard
- **WHEN** the learner selects a row with Space, Tabs to "Suspend" and presses Enter
- **THEN** the card is suspended, its row shows a "suspended" badge and the flash reads "Suspended 1 card"

#### Scenario: Nothing selected
- **WHEN** no rows are selected
- **THEN** "Suspend", "Unsuspend" and "Bury" are disabled

#### Scenario: Request fails
- **WHEN** 2 rows are selected and suspending them fails
- **THEN** the error is shown and the 2 rows stay selected
