# Spec Delta

## MODIFIED Requirements

### Requirement: Due queue
A study session SHALL include only cards that are `ready`, not suspended, and due (due date ≤ now, and any burial ended) in the selected deck(s), ordered by due date, within the daily limits. The Study screen SHALL choose decks with the multi-select deck picker, showing each deck's due count, without creation. An empty selection SHALL mean all effectively active decks. A study-ahead session SHALL instead use the end of a chosen local date as its cutoff, as defined in **Study ahead**.

#### Scenario: Mixed statuses
- **WHEN** a deck has due cards that are `ready`, `needs_attention`, and `generating`
- **THEN** only the `ready` cards appear in the session

#### Scenario: Study across decks
- **WHEN** the user selects "Biology" and "Chemistry" and starts a session
- **THEN** due ready cards from both decks are queued together, ordered by due date

#### Scenario: Nothing selected
- **WHEN** the user starts a session with no deck selected
- **THEN** due ready cards from every effectively active deck are queued

#### Scenario: Inactive deck left out of an empty selection
- **WHEN** "Biology" is active, "Chemistry" is inactive, both have due cards, and the user studies with no deck selected
- **THEN** only Biology's due cards are queued

#### Scenario: Inactive deck selected explicitly
- **WHEN** "Chemistry" is inactive and the user selects it and starts a session
- **THEN** its due ready cards are queued

#### Scenario: Archived deck selected
- **WHEN** "Physics" is effectively archived and its id is in the selection
- **THEN** none of its cards are queued, and submitting an answer for one of them is refused

#### Scenario: Daily limit applied
- **WHEN** a deck has 500 due new cards, nothing was reviewed today and the limits are the defaults
- **THEN** the session queues 30 of them, the earliest due first

#### Scenario: Suspended and buried cards left out
- **WHEN** a deck has three due ready cards, one suspended and one buried today
- **THEN** only the third card is queued, and the deck's due count is 1
