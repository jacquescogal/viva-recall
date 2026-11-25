# Spec Delta

## MODIFIED Requirements

### Requirement: Mark history
The system SHALL store every mark produced by the marker with:
- card ID and check-set version ID
- marker profile ID
- the learner answer
- every check's raw probability and band
- verdict, subtype and reason
- timestamp
- whether the mark was later overridden or flagged suspect

The card view SHALL show this history, including how each check's probability compares across versions.

#### Scenario: Inspect history
- **WHEN** the user opens a card's mark history
- **THEN** each past mark shows the answer, the verdict, the check version, and every check's probability

## ADDED Requirements

### Requirement: Multiple-choice mark history
A multiple-choice mark SHALL be stored with the card ID, the chosen option, verdict and reason, timestamp and answer time, and SHALL have no check-set version, no marker profile and no check results. The card's mark history SHALL list it with the chosen option and verdict, without a check version.

#### Scenario: Multiple-choice mark history
- **WHEN** the user opens the mark history of a multiple-choice card that has been studied
- **THEN** each past mark shows the chosen option and the verdict, with no check version and no check probabilities
