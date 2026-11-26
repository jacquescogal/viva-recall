## MODIFIED Requirements

### Requirement: Session summary
When a session with at least one card ends, the Study screen SHALL show a summary: distinct cards reviewed (a card retried after a miss counts once) and time taken; recalled vs missed per card, missed if any attempt was rated Again; retries, if any; for answers the marker marked, correct, wrong and unsure counts, with wrong split by reason; disputes opened and how many changed the outcome; and cards due tomorrow and in the next 7 days. A session with no cards SHALL still say nothing is due.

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

## ADDED Requirements

### Requirement: Marker counts cover only marker-marked answers
The session summary's marker counts SHALL count each answer the marker marked, retries included, and SHALL NOT count multiple-choice answers, which are checked locally. Multiple-choice answers SHALL still count toward reviewed, recalled and missed. When no answer in the session was marked by the marker, the marker counts SHALL NOT be shown.

#### Scenario: Multiple-choice answers are not marker counts
- **WHEN** a session ends with 2 free-text answers the marker marked, 1 correct and 1 wrong, and 1 multiple-choice answer chosen correctly
- **THEN** the summary shows "Marker: 1 correct · 1 wrong", does not count the multiple-choice answer there, and counts it as recalled

#### Scenario: Only multiple-choice cards
- **WHEN** a session of only multiple-choice cards ends
- **THEN** no marker counts are shown, and recalled and missed still cover every card

#### Scenario: Marker counts after a retry
- **WHEN** a free-text card is marked wrong, retried and then marked correct by the marker
- **THEN** the marker counts include both answers, 1 wrong and 1 correct, while the card counts once as missed
