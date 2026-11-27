## MODIFIED Requirements

### Requirement: Scheduling settings
The system SHALL keep global scheduling settings: desired retention (default 0.9, 0.70–0.97), maximum interval in days (default 36500, 1–36500) and fuzz (default on). Fuzz SHALL spread intervals of 3 days or more slightly, seeded from the card's state and review time; shorter ones are never fuzzed. No interval SHALL exceed the maximum. A save without these settings SHALL keep the stored ones. A change SHALL apply from each card's next rating; due dates SHALL stay unchanged.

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

#### Scenario: Short intervals are not fuzzed
- **WHEN** fuzz is on and a rating gives an interval of 1 or 2 days
- **THEN** the interval is exactly that many days

## ADDED Requirements

### Requirement: Inherited deck retention
The system SHALL tell what desired retention a deck inherits when it has no override of its own: the override of its nearest ancestor deck that has one, naming that deck, else the global setting. This SHALL follow the same rule the scheduler uses for the deck's cards.

#### Scenario: Inherits from an ancestor
- **WHEN** "Cell" is under "Bio", Bio overrides retention with 0.8 and the global setting is 0.9
- **THEN** Cell inherits 0.8 from Bio

#### Scenario: Inherits the global setting
- **WHEN** neither a deck nor any ancestor overrides retention and the global setting is 0.85
- **THEN** the deck inherits 0.85 from the global setting

#### Scenario: Own override ignored
- **WHEN** "Bio" itself overrides retention with 0.8 and has no ancestor with one
- **THEN** Bio inherits the global setting
