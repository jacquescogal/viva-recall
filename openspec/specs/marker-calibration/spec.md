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
The system SHALL calibrate only the Laya marker (experimental). Calibration SHALL run every fixture through Laya once, search pairs (YES ≥ t_yes, NO ≤ t_no, t_no < t_yes) and pick the pair with the highest balanced agreement. Ties go to the pair closest to 0.7 / 0.3, then the narrower unsure band. The system SHALL NOT run fixtures through Jev.

#### Scenario: Laya calibration
- **WHEN** the user runs calibration with Laya selected
- **THEN** the system reports fitted thresholds chosen by balanced agreement

#### Scenario: Jev health check
- **WHEN** Jev is the active marker
- **THEN** the app offers no health check or calibration run, and sends no fixture answers to Jev

### Requirement: Calibration report
Calibration SHALL report agreement for each expected verdict (correct, wrong, unsure), the balanced agreement (the mean of those), the unsure rate, every fixture whose verdict disagreed, and every *borderline* fixture (one where a check landed between 0.3 and 0.7).

#### Scenario: A marker that rejects everything
- **WHEN** a marker marks every fixture wrong, so overall agreement is high because most fixtures expect wrong
- **THEN** agreement on expected-correct fixtures is 0%, balanced agreement stays low, and the low-agreement warning is shown

#### Scenario: Low agreement warning
- **WHEN** agreement for any expected verdict is below 80%
- **THEN** the system warns that auto-marking with this marker will be unreliable, and still lets the user save the result or switch marker

### Requirement: Marker profiles
The system SHALL store thresholds as a marker profile keyed by marker type and model version (for example `jev/jev-1.14.0`, or `laya/english@fd4f9dbcf4fd`: the pinned checkpoint plus its revision from `GET /health`). Laya profiles come from calibration; Jev profiles are static (see Static Jev thresholds). Every mark produced by the marker SHALL record the marker profile ID it used; multiple-choice marks, which use no marker, record none.

#### Scenario: Model version change
- **WHEN** the configured Laya checkpoint or revision differs from every saved Laya profile
- **THEN** the system requires a new calibration before auto-marking, and the old profile is kept for history

#### Scenario: Jev model version change
- **WHEN** the configured Jev model version changes
- **THEN** answers are auto-marked straight away under a profile for the new version with thresholds 0.7 / 0.3, and the old profile is kept for history

#### Scenario: Multiple-choice mark
- **WHEN** a multiple-choice answer is marked
- **THEN** its mark records no marker profile and no marker request is made

### Requirement: Default thresholds before calibration
The system SHALL NOT auto-mark study answers with a Laya marker that has not been calibrated. Jev never needs calibration. The Run checks tool MAY use default thresholds of 0.7 and 0.3 for previews before Laya is calibrated, and SHALL label them as uncalibrated.

#### Scenario: Study before calibration
- **WHEN** the user starts a study session with Laya active and no Laya profile for its model version
- **THEN** the app asks them to calibrate first

#### Scenario: Study with Jev
- **WHEN** the user starts a study session with Jev configured
- **THEN** answers are auto-marked without any calibration step, and no "calibration needed" prompt is shown

### Requirement: Recalibration with the user's own data
The system SHALL let the user recalibrate Laya using the fixture suite plus their own regression-bank answers, and SHALL show agreement separately for fixtures and for the user's own data.

#### Scenario: Recalibrate with personal data
- **WHEN** the user runs Laya recalibration after collecting regression-bank answers
- **THEN** the report shows separate agreement rates for the fixture suite and for the user's own answers

### Requirement: Static Jev thresholds
A Jev marker profile SHALL use fixed thresholds of 0.7 / 0.3, TypeSafe's recommendation for its calibrated probabilities. The system SHALL create it automatically the first time it is needed for a model version, without running fixtures. If a Jev profile already exists for that model version, the system SHALL reuse it.

#### Scenario: Jev profile created automatically
- **WHEN** Jev is configured with a model version that has no saved profile and an answer is marked
- **THEN** the system creates a Jev profile for that model version with thresholds 0.7 / 0.3, without running any fixtures, and the mark records that profile

#### Scenario: Existing Jev profile reused
- **WHEN** a Jev profile from an earlier health check exists for the configured model version
- **THEN** marks use that profile and no new profile is created
