# Spec Delta

## MODIFIED Requirements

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
