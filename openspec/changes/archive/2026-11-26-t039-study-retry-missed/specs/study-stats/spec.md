## MODIFIED Requirements

### Requirement: Session summary
When a session with at least one card ends, the Study screen SHALL show a summary: distinct cards reviewed (a card retried after a miss counts once) and time taken; recalled vs missed per card, missed if any attempt was rated Again; retries, if any; for auto-marked answers, correct, wrong and unsure counts, with wrong split by reason; disputes opened and how many changed the outcome; and cards due tomorrow and in the next 7 days. A session with no cards SHALL still say nothing is due.

#### Scenario: Mixed session
- **WHEN** a session of 12 cards ends with 9 recalled and 3 missed, 2 of the misses incomplete and 1 a misconception
- **THEN** the summary shows 12 reviewed, 9 recalled, 3 missed, "2 incomplete · 1 misconception", and the time taken

#### Scenario: Appeal changes an outcome
- **WHEN** a wrong verdict is disputed during the session and the appeal changes the rating to Good
- **THEN** the summary counts that card as recalled, and shows 1 dispute with 1 changed outcome

#### Scenario: Study-ahead session
- **WHEN** a study-ahead session ends
- **THEN** the summary is shown the same way, and its "due next" figures reflect the rescheduled cards

#### Scenario: Summary after a retry
- **WHEN** a 5-card session ends in which card 1 was missed, retried once and then answered correctly, and the other cards were answered correctly
- **THEN** the summary shows 5 cards, 4 recalled, 1 missed and 1 retry

### Requirement: Missed questions list
The session summary SHALL list the questions of the cards missed in the session (any attempt rated Again), each card once, in the order they were first studied, with how many times the card was retried. Selecting one SHALL open that card's detail.

#### Scenario: Review a miss
- **WHEN** the summary lists "What does QE do to yields?" and the user selects it
- **THEN** the card detail screen for that card opens

#### Scenario: Clean session
- **WHEN** every card in the session was recalled
- **THEN** no missed list is shown

#### Scenario: Missed card retried
- **WHEN** a card was missed, retried twice and recalled on its second retry
- **THEN** the missed list shows its question once, with "2 retries"
