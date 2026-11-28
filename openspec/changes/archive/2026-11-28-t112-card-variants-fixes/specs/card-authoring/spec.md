## MODIFIED Requirements

### Requirement: Reworded questions when a card is written
Creating a free-text card SHALL accept an optional request for reworded questions; calls without it SHALL behave as
before. When requested, the card's existing generation job SHALL, once its checks are saved and assessed, make two
reworded questions with one extra generator call (plus at most one repair retry), and the card's "Use reworded
questions" setting SHALL be on. The request SHALL survive the app restarting while the job is queued or generating its
checks.

#### Scenario: Written with reworded questions
- **WHEN** a free-text card is created with reworded questions requested and its generation job finishes
- **THEN** the card has two valid reworded questions from one extra generator call and "Use reworded questions" is on

#### Scenario: Not requested
- **WHEN** a free-text card is created without the request
- **THEN** its generation job makes only its checks and no extra generator call

### Requirement: Reworded questions for a self-marked card
A free-text card created self-marked with reworded questions requested SHALL still get them: one background generator
call returning both (plus at most one repair retry), with no check generation. These calls SHALL share the generation
concurrency limit. The request SHALL be lost if the app closes before its call returns.

#### Scenario: Self-marked with reworded questions
- **WHEN** a free-text card is created self-marked with reworded questions requested
- **THEN** it is saved ready and self-marked, and gets two reworded questions from exactly one generator call, with no checks generated

#### Scenario: Many self-marked cards at once
- **WHEN** five self-marked cards with reworded questions requested are saved and the concurrency limit is 2
- **THEN** at most two of their generator calls run at once, and the waiting cards report their reworded questions as being made
