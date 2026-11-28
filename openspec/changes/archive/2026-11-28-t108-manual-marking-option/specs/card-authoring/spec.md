# Spec Delta

## ADDED Requirements

### Requirement: Mark written cards for self-marking
Write cards SHALL have a "Mark these myself" checkbox beside the Tags field, unchecked when the screen opens. When it
is checked, every free-text card Submit creates SHALL be saved `ready`, with manual marking on and a schedule due
now, together in one save, and no check generation SHALL be queued or run for it. The card's tags SHALL be saved
with it as usual.

#### Scenario: A self-marked free-text card
- **GIVEN** Write cards with "Mark these myself" checked
- **WHEN** a free-text card is saved
- **THEN** it is `ready`, manually marked and due now, and no generation job is created for it

#### Scenario: Unchecked saves as before
- **GIVEN** Write cards with "Mark these myself" unchecked
- **WHEN** a free-text card is saved
- **THEN** it is saved `queued` and checks are generated in the background

#### Scenario: Keyboard only
- **WHEN** the user Tabs from the Tags field
- **THEN** the next control is the "Mark these myself" checkbox, with a visible focus ring, Space toggles it, and
  the e2e keyboard walkthrough writes one self-marked card this way

### Requirement: Self-marking option stays set
The "Mark these myself" checkbox SHALL stay as the user set it after each Submit and across switching card type,
until the user changes it or leaves Write cards.

#### Scenario: Sticky across cards and card types
- **GIVEN** "Mark these myself" checked
- **WHEN** three free-text cards are written in a row and the card type is switched to Multiple choice and back
- **THEN** the box is still checked and all three cards were saved self-marked

### Requirement: No self-marking option for multiple choice
Multiple-choice cards never generate checks, so Write cards SHALL hide the "Mark these myself" checkbox in Multiple
choice mode, and a multiple-choice card SHALL save as usual whatever the box was set to.

#### Scenario: Hidden for multiple choice
- **GIVEN** "Mark these myself" checked
- **WHEN** the user switches to Multiple choice and writes a card
- **THEN** the box is not shown or reachable and the multiple-choice card saves as usual

### Requirement: Self-marked save is announced
After a self-marked card is saved, Write cards SHALL show and announce, in a polite status line, "Saved as
self-marked: no checks will be generated." Each self-marked save SHALL be announced, even right after another. The
next save that is not self-marked SHALL clear it. Focus SHALL go back to the Question as after any Submit.

#### Scenario: Flash after a self-marked save
- **GIVEN** "Mark these myself" checked
- **WHEN** a free-text card is saved
- **THEN** the status line reads "Saved as self-marked: no checks will be generated." and focus is in the empty
  Question

#### Scenario: Two self-marked saves in a row
- **GIVEN** "Mark these myself" checked
- **WHEN** two free-text cards are saved one after the other
- **THEN** the status line is announced after each save, although its text is the same

### Requirement: Card creation keeps older callers working
Creating a free-text card SHALL accept an optional options object after the tags, whose optional `manual` flag asks
for a self-marked card. A request with only deck, question and answer, or with tags too, SHALL behave as before: the
card is queued for check generation.

#### Scenario: An older caller
- **WHEN** a free-text card is created with three or four arguments (no options object)
- **THEN** it is saved `queued` with manual marking off and generation is queued, as before

#### Scenario: Options without manual
- **WHEN** a free-text card is created with an options object that does not set `manual`
- **THEN** it is queued for generation as before

### Requirement: Self-marking hint
In Free text mode with "Mark these myself" checked, the Write cards hint SHALL read exactly "You mark these cards
yourself; no checks are generated."

#### Scenario: Free text hint while self-marking
- **GIVEN** "Mark these myself" checked
- **WHEN** the user is on Write cards in Free text mode
- **THEN** the hint reads "You mark these cards yourself; no checks are generated."

## MODIFIED Requirements

### Requirement: Write cards hints
The Write cards screen SHALL show one short hint under the editor. In Free text mode, unless self-marking, it SHALL read exactly "Checks are generated in the background." In Multiple choice mode it SHALL read exactly "Multiple-choice cards need no generated checks." Neither hint SHALL describe keyboard keys. The keyboard behaviour SHALL be unchanged: Shift+Enter in the Free text fields adds a new line, and Enter in an empty option row submits a valid multiple-choice card.

#### Scenario: Free text hint
- **WHEN** the user is on Write cards in Free text mode
- **THEN** the hint reads "Checks are generated in the background." and does not mention Shift+Enter

#### Scenario: Shift+Enter still adds a new line
- **WHEN** the user presses Shift+Enter in the Free text Question field
- **THEN** a new line is inserted and nothing is submitted

#### Scenario: Multiple choice hint
- **WHEN** the user is on Write cards in Multiple choice mode
- **THEN** the hint reads "Multiple-choice cards need no generated checks." and does not mention Enter

#### Scenario: Enter in an empty option still submits
- **WHEN** a multiple-choice card is valid and the user presses Enter in an empty option row
- **THEN** the card is submitted
