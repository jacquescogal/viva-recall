## ADDED Requirements

### Requirement: One card per note in study queues
Every study queue (today's limited queue, a study-ahead queue and a queue with limits ignored) SHALL hold at most one card of each note: of the note's cards the queue would include, only the one with the earliest effective due date SHALL be queued, the lower ordinal winning a tie. The other cards SHALL be deferred, not removed: their schedules are unchanged. Standalone cards SHALL be unaffected.

#### Scenario: A reverse pair due now
- **GIVEN** both cards of a reverse note are due now, ordinal 1 due earlier than ordinal 0
- **WHEN** today's queue is built
- **THEN** it holds the ordinal-1 card only

#### Scenario: Tie broken by ordinal
- **GIVEN** both cards of a reverse note are due at the same moment
- **WHEN** a queue is built
- **THEN** it holds the ordinal-0 card only

#### Scenario: Study ahead holds one card per note
- **GIVEN** a reverse note whose cards are both due by the end of a later day
- **WHEN** a study-ahead queue to that day is built
- **THEN** it holds only one of them

#### Scenario: Limits ignored
- **GIVEN** both cards of a reverse note are due now
- **WHEN** a queue is asked for with limits ignored
- **THEN** it holds only one of them

### Requirement: Rating a card buries its siblings for the day
Every new study rating of a card (an automatically marked or multiple-choice answer, a manual rating or a self rating) SHALL bury each sibling in its note that is ready, not suspended and effectively due before the next local day starts, until that start, and SHALL record which rating buried it. Siblings due later, suspended or not ready SHALL be left alone. Replacing a rating with Easy SHALL bury nothing more. The rating's result SHALL list the siblings it buried. This SHALL always be on.

#### Scenario: Rating one card of a pair
- **GIVEN** both cards of a reverse note are due today
- **WHEN** one is rated Good
- **THEN** the other is buried until the next local day start, is no longer counted as due, and is listed in the rating's result

#### Scenario: Sibling due next week
- **GIVEN** a reverse note whose other card is due next week
- **WHEN** one card is rated
- **THEN** the other card is not buried

#### Scenario: Suspended sibling
- **GIVEN** a reverse note whose other card is suspended and due today
- **WHEN** one card is rated
- **THEN** the suspended card is not buried and stays suspended

#### Scenario: Standalone card
- **WHEN** a card in no note is rated
- **THEN** no card is buried and the result lists no buried siblings

### Requirement: Undoing a rating unburies its siblings
Undoing a rating SHALL unbury exactly the siblings that rating buried, including after the rating was replaced with Easy. Burying or unburying a card by hand SHALL clear its record of the rating that buried it, so undo SHALL leave a card buried by hand buried.

#### Scenario: Undo unburies the sibling
- **GIVEN** a reverse card was rated and its sibling buried by that rating
- **WHEN** the rating is undone
- **THEN** the sibling is no longer buried and is due by its schedule

#### Scenario: A sibling buried by hand stays buried
- **GIVEN** a sibling buried by a rating that the learner then buried by hand
- **WHEN** the rating is undone
- **THEN** the sibling stays buried until the next local day start

#### Scenario: Undo after the Easy upgrade
- **GIVEN** a rating that buried a sibling was replaced with Easy
- **WHEN** the Easy rating is undone
- **THEN** the sibling is unburied

### Requirement: Ratings carry the local timezone
Submitting an answer, a manual rating and a self rating SHALL accept an optional timezone offset after their other arguments, used to find the next local day start for sibling burying; without one, an offset of 0 (UTC) SHALL be used. The Study screen SHALL send the device's offset.

#### Scenario: Older callers without a timezone
- **GIVEN** a reverse pair both due now
- **WHEN** one card is rated without a timezone offset
- **THEN** the rating succeeds and the sibling is buried until the next UTC day start
