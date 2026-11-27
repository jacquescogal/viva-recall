## MODIFIED Requirements

### Requirement: FSRS scheduling
The system SHALL schedule every `ready` card with FSRS, using the `ts-fsrs` library with the library's default weights and short-term steps, and with the card's scheduling parameters (desired retention, maximum interval and fuzz) resolved at each rating as defined in **Scheduling settings** and **Deck desired retention**. A new card SHALL start due immediately.

#### Scenario: New card
- **WHEN** a card first becomes `ready`
- **THEN** it gets a new FSRS card state with its due date set to now

#### Scenario: Lower retention gives longer intervals
- **WHEN** global retention is 0.9, deck "Bio" overrides it with 0.8, and the same new card state is rated Good twice, once in Bio and once in a deck without an override
- **THEN** the interval after the second rating is longer in Bio

### Requirement: Schedule replay after overturned mark
When an appeal overturns a past mark's rating, the system SHALL mark the original log entry `superseded`, write a replacement entry with the corrected rating and its original timestamp, and recompute the card's FSRS state by replaying every live entry (neither superseded nor undone) from the card's initial state in time order, using the card's scheduling parameters as they are at replay time.

#### Scenario: Override the most recent review
- **WHEN** the last review was rated Again and an appeal overturns it to Good
- **THEN** the card's FSRS state and due date equal what they would have been had Good been applied at that original time

#### Scenario: Override an older review
- **WHEN** an appeal overturns a review that has later reviews after it
- **THEN** all later live reviews are replayed in order on top of the corrected one, and the card's current state reflects the full corrected history

#### Scenario: Undone entries are not replayed
- **WHEN** an appeal overturns a review and the card has an undone entry
- **THEN** the undone entry is left out of the replay and stays undone

#### Scenario: Replay is deterministic with fuzz on
- **WHEN** fuzz is on and the same live history is replayed twice with the same parameters
- **THEN** both replays give identical states and due dates

## ADDED Requirements

### Requirement: Scheduling settings
The system SHALL keep global scheduling settings: desired retention (default 0.9, 0.70–0.97), maximum interval in days (default 36500, 1–36500) and fuzz (default on). Fuzz SHALL spread longer intervals slightly, seeded from the card's state and review time. No interval SHALL exceed the maximum. A save without these settings SHALL keep the stored ones. A change SHALL apply from each card's next rating; existing due dates SHALL stay unchanged.

#### Scenario: Defaults
- **WHEN** no scheduling settings were ever saved
- **THEN** desired retention is 0.9, the maximum interval is 36500 days and fuzz is on

#### Scenario: Maximum interval caps a review
- **WHEN** the maximum interval is 30 days and a mature card is rated Easy
- **THEN** its next due date is at most 30 days after the review

#### Scenario: Retention change is future-only
- **WHEN** global retention changes from 0.9 to 0.85
- **THEN** every card's due date stays as it was until that card's next rating, which uses 0.85

#### Scenario: Out-of-range stored values
- **WHEN** the stored settings hold a retention or maximum interval outside its range
- **THEN** the value used is clamped to the range

### Requirement: Deck desired retention
A deck SHALL optionally override the desired retention (0.70–0.97); clearing it SHALL make the deck inherit again. A card SHALL use the override of its own deck, else of the nearest ancestor deck with one, else the global setting. Setting a value outside the range or on a missing deck SHALL be refused, changing nothing.

#### Scenario: Subdeck inherits its parent's override
- **WHEN** subdeck "Cell" has no override and its parent "Bio" overrides retention with 0.8
- **THEN** Cell's cards are scheduled with 0.8

#### Scenario: Subdeck's own override wins
- **WHEN** "Cell" overrides retention with 0.95 under "Bio" at 0.8
- **THEN** Cell's cards are scheduled with 0.95

#### Scenario: Clearing an override
- **WHEN** Bio's override is cleared
- **THEN** Bio's and Cell's cards use the global retention again

#### Scenario: Out-of-range override refused
- **WHEN** an override of 0.5 is set
- **THEN** it is refused and the deck keeps its previous value
