## MODIFIED Requirements

### Requirement: Which cards an exam can use
An exam SHALL use only ready cards that are not suspended; buried cards SHALL stay eligible. Multiple-choice cards SHALL always be eligible. Free-text cards SHALL be eligible only when they are marked automatically (not manual marking) and have an active check set. An exam SHALL include at most one card of any note. If the sample includes a free-text card and the active marker is not calibrated, starting SHALL fail with the message study uses and save nothing.

#### Scenario: Manual-marking cards are skipped
- **GIVEN** the chosen deck has a manual-marking free-text card and a multiple-choice card with manual marking set
- **WHEN** an exam starts
- **THEN** the free-text card is not in the exam and the multiple-choice card can be

#### Scenario: Uncalibrated marker
- **GIVEN** the active marker is not calibrated and the chosen deck has free-text cards
- **WHEN** an exam starts
- **THEN** starting fails with a message to run calibration first, and no exam is saved

#### Scenario: Suspended card skipped, buried card kept
- **GIVEN** the chosen deck has two multiple-choice cards, one suspended and one buried
- **WHEN** an exam of two questions starts
- **THEN** only the buried card is in the exam

#### Scenario: One card per note
- **GIVEN** the chosen deck's only eligible cards are the two cards of one reverse note
- **WHEN** an exam of two questions starts
- **THEN** it has one question
