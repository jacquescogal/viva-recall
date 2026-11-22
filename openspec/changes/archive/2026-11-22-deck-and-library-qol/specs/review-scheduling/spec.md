## MODIFIED Requirements

### Requirement: Due queue
A study session SHALL include only cards that are `ready` and due (due date ≤ now) in the selected deck(s), ordered by due date. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all decks.

#### Scenario: Mixed statuses
- **WHEN** a deck has due cards that are `ready`, `needs_attention`, and `generating`
- **THEN** only the `ready` cards appear in the session

#### Scenario: Study across decks
- **WHEN** the user selects "Biology" and "Chemistry" and starts a session
- **THEN** due ready cards from both decks are queued together, ordered by due date

#### Scenario: Nothing selected
- **WHEN** the user starts a session with no deck selected
- **THEN** due ready cards from every deck are queued
