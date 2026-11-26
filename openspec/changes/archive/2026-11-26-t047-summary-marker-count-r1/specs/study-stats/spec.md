## MODIFIED Requirements

### Requirement: Marker counts cover only marker-marked answers
The session summary's marker counts SHALL count each answer the marker marked, retries included, and SHALL NOT count multiple-choice answers, which are checked locally. Multiple-choice answers SHALL still count toward reviewed, recalled and missed. When no answer in the session was marked by the marker, the marker counts SHALL NOT be shown. A count that is zero SHALL be left out of the marker counts.

#### Scenario: Multiple-choice answers are not marker counts
- **WHEN** a session ends with 2 free-text answers the marker marked, 1 correct and 1 wrong, and 1 multiple-choice answer chosen correctly
- **THEN** the summary shows "Marker: 1 correct · 1 wrong", does not count the multiple-choice answer there, and counts it as recalled

#### Scenario: Only multiple-choice cards
- **WHEN** a session of only multiple-choice cards ends
- **THEN** no marker counts are shown, and recalled and missed still cover every card

#### Scenario: Marker counts after a retry
- **WHEN** a free-text card is marked wrong, retried and then marked correct by the marker
- **THEN** the marker counts include both answers, 1 wrong and 1 correct, while the card counts once as missed

#### Scenario: Zero counts are left out
- **WHEN** a session ends whose marker-marked answers were 2 correct and 1 wrong, none unsure
- **THEN** the marker counts read "2 correct · 1 wrong", with no "0 unsure"
