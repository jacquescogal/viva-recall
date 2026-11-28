## ADDED Requirements

### Requirement: Ask for reworded questions while writing
Write cards SHALL have an "Also make 2 reworded questions" checkbox in the row of options beside Tags, after "Mark
these myself", unchecked when the screen opens, shown only in Free text mode. A note beside it, read with the
checkbox as its description, SHALL say it costs one more model call per card. When it is checked, every free-text card Submit creates SHALL ask for reworded questions
(together with self-marking when that is checked too).

#### Scenario: Saved with the box ticked
- **GIVEN** Write cards with "Also make 2 reworded questions" checked
- **WHEN** a free-text card is saved
- **THEN** it is created with reworded questions requested, and its card page later lists two reworded questions with "Use reworded questions" on

#### Scenario: Both options
- **GIVEN** both "Mark these myself" and "Also make 2 reworded questions" checked
- **WHEN** a free-text card is saved
- **THEN** it is created self-marked with reworded questions requested

#### Scenario: Unchecked saves as before
- **GIVEN** the box unchecked and "Mark these myself" unchecked
- **WHEN** a free-text card is saved
- **THEN** it is created with deck, question, answer and tags only, as before

### Requirement: Reworded-questions option stays set
The "Also make 2 reworded questions" checkbox SHALL stay as the user set it after each Submit and across switching
card type, until the user changes it or leaves Write cards. A multiple-choice card SHALL save as usual whatever the
box was set to.

#### Scenario: Sticky and free text only
- **GIVEN** "Also make 2 reworded questions" checked
- **WHEN** a card is saved, the card type is switched to Multiple choice and back
- **THEN** the box is hidden in Multiple choice mode and still checked back in Free text mode

### Requirement: Editing a self-marked card makes no model call
Editing the question or answer of a card with manual marking on SHALL save the edit with no generation job and no
model call. Its reworded questions SHALL still go stale, and checks written for its old text SHALL stop being active,
so turning manual marking off queues new ones. A card self-marked only because its answer was an image SHALL go back
to generated checks, with one job queued, once its answer has text again.

#### Scenario: Self-marked card edited
- **GIVEN** a card with manual marking on
- **WHEN** its question or answer is edited
- **THEN** no generation job is queued, no model call is made, and its reworded questions are stale

#### Scenario: Image answer regains text
- **GIVEN** a card self-marked because its answer is only an image
- **WHEN** its answer is edited to include text
- **THEN** manual marking is turned off and one generation job is queued

## MODIFIED Requirements

### Requirement: Editing a ready card's question or answer
Editing the question or answer of a `ready` card SHALL require regenerating checks, and SHALL keep the card's FSRS
schedule unless the user chooses to reset it. A card the learner marks themselves is the exception: see "Editing a
self-marked card makes no model call".

#### Scenario: Minor edit to answer
- **WHEN** the user edits the answer of a ready card and keeps the schedule
- **THEN** checks are regenerated as a new version and the card's due date is unchanged
