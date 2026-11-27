## ADDED Requirements

### Requirement: Lapses and leech status
Every card read SHALL report the card's lapses: how many times it was rated Again while in the Review state, by its live schedule (0 without one). Card search hits SHALL report them too. A card SHALL be a leech while it is ready and its lapses are at or above the leech threshold. Leech status SHALL be derived from the current lapses and threshold, never stored.

#### Scenario: Card reports its lapses
- **GIVEN** a review card rated Again twice in the Review state
- **WHEN** the card is read, listed or found by search
- **THEN** it reports 2 lapses

#### Scenario: Leech status follows the threshold
- **GIVEN** a ready card with 5 lapses
- **WHEN** the threshold is 8
- **THEN** it is not a leech
- **WHEN** the threshold is changed to 5
- **THEN** it is a leech

#### Scenario: A card that is not ready is not a leech
- **GIVEN** a card with 9 lapses whose checks are being regenerated
- **WHEN** it is read with threshold 8
- **THEN** it reports 9 lapses and is not a leech

### Requirement: Leech settings
The app settings SHALL hold a leech threshold, a whole number of lapses from 2 to 99 (default 8), and whether leeches are suspended automatically (default off). A saved settings payload MAY omit them, and the stored values SHALL then be kept; a payload with values out of range SHALL be refused, and stored values out of range SHALL be read clamped.

#### Scenario: Defaults
- **WHEN** settings are read on a fresh install
- **THEN** the leech threshold is 8 and automatic suspension is off

#### Scenario: Older payload keeps the stored values
- **GIVEN** a stored threshold of 5 with automatic suspension on
- **WHEN** settings are saved without leech settings
- **THEN** the threshold is still 5 and automatic suspension is still on

#### Scenario: Out of range refused
- **WHEN** settings are saved with a threshold of 1 or 100
- **THEN** the save is refused

### Requirement: Leech crossing in rating results
When a rating raises a card's lapses from below the threshold to at or above it, the rating's result (a submitted answer, a manual rating or a self rating) SHALL report that the card became a leech, and SHALL report whether it was suspended automatically.

#### Scenario: Crossing reported
- **GIVEN** threshold 3 and a review card with 2 lapses
- **WHEN** it is rated Again
- **THEN** the result reports that it became a leech and the card reports 3 lapses

#### Scenario: No crossing
- **GIVEN** threshold 3 and a review card with 3 lapses
- **WHEN** it is rated Again
- **THEN** the result does not report that it became a leech

### Requirement: Automatic leech suspension
With automatic suspension on, a change that raises a ready, unsuspended card's lapses from below the threshold to at or above it SHALL suspend it with reason `leech`, in the same step as the rating or appeal correction. A card already suspended SHALL keep its reason. Changing the threshold or switching automatic suspension on SHALL NOT suspend or unsuspend any card; they apply to later crossings.

#### Scenario: Crossing with automatic suspension on
- **GIVEN** automatic suspension on, threshold 3 and a due review card with 2 lapses
- **WHEN** it is rated Again
- **THEN** it is suspended as a leech, the result reports the automatic suspension, and the card is no longer in the due queue

#### Scenario: No retry of an automatically suspended card
- **GIVEN** automatic suspension on and a study session
- **WHEN** a rating of Again suspends the card as a leech and the learner moves on
- **THEN** the card is not queued again in that session

#### Scenario: Crossing with automatic suspension off
- **GIVEN** automatic suspension off, threshold 3 and a review card with 2 lapses
- **WHEN** it is rated Again
- **THEN** it is a leech and is not suspended

#### Scenario: Appeal correction crosses the threshold
- **GIVEN** automatic suspension on, threshold 3 and a review card with 2 lapses whose latest review was rated Good
- **WHEN** an appeal changes that rating to Again and the schedule is replayed to 3 lapses
- **THEN** the card is suspended as a leech

#### Scenario: Lowering the threshold suspends nothing
- **GIVEN** automatic suspension on and a ready card with 5 lapses under threshold 8
- **WHEN** the threshold is changed to 4
- **THEN** the card is a leech but is not suspended

### Requirement: Leech suspension lifted by corrections
When an undo, an appeal correction or a schedule reset lowers a card's lapses to below the current threshold, a `leech` suspension SHALL be lifted. A suspension by the learner SHALL never be lifted this way. Resetting a card's schedule SHALL set its lapses to 0, so it is no longer a leech.

#### Scenario: Undo the crossing rating
- **GIVEN** a card suspended as a leech by its latest rating
- **WHEN** that rating is undone
- **THEN** the card is no longer suspended and is due by its restored schedule

#### Scenario: Learner suspension kept on undo
- **GIVEN** a card that became a leech by its latest rating and was then suspended by the learner
- **WHEN** that rating is undone
- **THEN** the card is still suspended by the learner

#### Scenario: Appeal correction lowers the lapses
- **GIVEN** threshold 3 and a card suspended as a leech after its third lapse
- **WHEN** an appeal changes that Again rating to Good
- **THEN** the card is no longer suspended

#### Scenario: Schedule reset clears leech status
- **GIVEN** a leech card suspended as a leech
- **WHEN** its text is edited without keeping its schedule
- **THEN** it reports 0 lapses, is not a leech and is no longer suspended

## MODIFIED Requirements

### Requirement: Suspended cards can't be rated
The system SHALL refuse every new rating of a suspended card: submitting an answer, a manual rating, a self rating and the Easy upgrade, leaving its schedule and history unchanged. Corrections to its history SHALL still apply: undoing its latest rating, and the rating change from a closed appeal, which leave the card suspended unless they lift a leech suspension (see "Leech suspension lifted by corrections"). Buried cards SHALL be rated as usual.

#### Scenario: Submit refused
- **GIVEN** a suspended card
- **WHEN** an answer is submitted for it
- **THEN** the request is refused and nothing is marked or rated

#### Scenario: Manual rating refused
- **GIVEN** a suspended card
- **WHEN** a manual rating is given for it
- **THEN** the request is refused and no review is logged

#### Scenario: Appeal on a suspended card corrects its schedule
- **GIVEN** a card whose answer was marked wrong and rated, and which is then suspended by the learner
- **WHEN** an appeal on that mark closes with the answer judged correct
- **THEN** the rating is replaced and the schedule replayed, and the card is still suspended

#### Scenario: Undo on a suspended card
- **GIVEN** a card with a rating, suspended by the learner
- **WHEN** its latest rating is undone
- **THEN** the rating is undone and the card is still suspended
