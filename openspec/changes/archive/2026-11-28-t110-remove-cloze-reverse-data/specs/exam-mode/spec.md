## ADDED Requirements

### Requirement: Exams keep results of deleted cloze and reverse cards
When the upgrade deletes cloze and reverse cards, every exam that asked one SHALL stay listed and readable with its score, each question's snapshot text, answer, verdict and reason. Appeals on those exam answers SHALL be deleted with the cards' checks. An answer to such a card that was never marked SHALL show that its checks no longer exist.

#### Scenario: Finished exam with a cloze card
- **GIVEN** a finished exam with a cloze card's question and a free card's question, both marked
- **WHEN** the upgrade runs and the exam's results are opened
- **THEN** both questions show their snapshot text, answer and verdict, and the score is unchanged

## MODIFIED Requirements

### Requirement: Which cards an exam can use
An exam SHALL use only ready cards that are not suspended; buried cards SHALL stay eligible. Multiple-choice cards SHALL always be eligible. Free-text cards SHALL be eligible only when they are marked automatically (not manual marking) and have an active check set. If the sample includes a free-text card and the active marker is not calibrated, starting SHALL fail with the message study uses and save nothing.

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
- **GIVEN** the chosen deck's only eligible cards are two cards asking the same pair of texts both ways
- **WHEN** an exam of two questions starts
- **THEN** it has two questions: no card is left out for its text
