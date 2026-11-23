# marker-calibration

## Purpose

Marker thresholds and the bundled fixture suite: fixed per-model thresholds for Jev, a threshold search against the fixtures for experimental Laya, and the marker profiles that record which thresholds every mark used.

## Requirements

### Requirement: Bundled fixture suite
The system SHALL ship a fixture suite of cards. Each card has a question, an answer, checks, and labelled learner answers covering at least: a correct paraphrase, a misconception, an incomplete answer, an off-target answer, a blank or "I don't know" answer, and an attempt to instruct the marker. Each learner answer SHALL carry the expected verdict and, where relevant, the expected result of each check.

#### Scenario: Fixture coverage
- **WHEN** the fixture suite is loaded
- **THEN** every answer category listed above is present at least once in the suite

### Requirement: Threshold calibration
The system SHALL run every fixture through the selected marker once. It SHALL report agreement for each expected verdict (correct, wrong, unsure), the balanced agreement (the mean of those), the unsure rate, every fixture whose verdict disagreed, and every *borderline* fixture (one where a check landed between 0.3 and 0.7).
- **Jev (health check):** thresholds SHALL be fixed at 0.7 / 0.3, TypeSafe's recommendation for its calibrated probabilities. No thresholds are fitted.
- **Laya (experimental, threshold search):** the system SHALL search pairs (YES ≥ t_yes, NO ≤ t_no, t_no < t_yes) and pick the pair with the highest balanced agreement. Ties go to the pair closest to 0.7 / 0.3, then the narrower unsure band.

#### Scenario: Jev health check
- **WHEN** the user runs the health check with Jev selected
- **THEN** the report uses thresholds 0.7 / 0.3, whatever the probabilities, and lists any borderline fixtures

#### Scenario: Laya calibration
- **WHEN** the user runs calibration with Laya selected
- **THEN** the system reports fitted thresholds chosen by balanced agreement

#### Scenario: A marker that rejects everything
- **WHEN** a marker marks every fixture wrong, so overall agreement is high because most fixtures expect wrong
- **THEN** agreement on expected-correct fixtures is 0%, balanced agreement stays low, and the low-agreement warning is shown

#### Scenario: Low agreement warning
- **WHEN** agreement for any expected verdict is below 80%
- **THEN** the system warns that auto-marking with this marker will be unreliable, and still lets the user save the result or switch marker

### Requirement: Marker profiles
The system SHALL store calibrated thresholds as a marker profile keyed by marker type and model version (for example `jev/jev-1.14.0`, or `laya/english@fd4f9dbcf4fd`: the pinned checkpoint plus its revision from `GET /health`). Every mark SHALL record the marker profile ID it used.

#### Scenario: Model version change
- **WHEN** the configured marker model version differs from every saved profile
- **THEN** the system requires a new calibration before auto-marking, and the old profile is kept for history

### Requirement: Default thresholds before calibration
The system SHALL NOT auto-mark study answers with a marker profile that has not been calibrated. The Run checks tool MAY use default thresholds of 0.7 and 0.3 for previews before calibration, and SHALL label them as uncalibrated.

#### Scenario: Study before calibration
- **WHEN** the user starts a study session and the active marker profile is not calibrated
- **THEN** the app asks them to calibrate first

### Requirement: Recalibration with the user's own data
The system SHALL let the user recalibrate using the fixture suite plus their own regression-bank answers, and SHALL show agreement separately for fixtures and for the user's own data.

#### Scenario: Recalibrate with personal data
- **WHEN** the user runs recalibration after collecting regression-bank answers
- **THEN** the report shows separate agreement rates for the fixture suite and for the user's own answers
