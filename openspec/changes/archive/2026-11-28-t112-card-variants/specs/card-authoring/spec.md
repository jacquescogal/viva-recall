## ADDED Requirements

### Requirement: Reworded questions when a card is written
Creating a free-text card SHALL accept an optional request for reworded questions; calls without it SHALL behave as
before. When requested, the card's existing generation job SHALL, once its checks are saved and assessed, make two
reworded questions with one extra generator call (plus at most one repair retry), and the card's "Use reworded
questions" setting SHALL be on. The request SHALL survive the app restarting with the job.

#### Scenario: Written with reworded questions
- **WHEN** a free-text card is created with reworded questions requested and its generation job finishes
- **THEN** the card has two valid reworded questions from one extra generator call and "Use reworded questions" is on

#### Scenario: Not requested
- **WHEN** a free-text card is created without the request
- **THEN** its generation job makes only its checks and no extra generator call

### Requirement: Reworded questions for a self-marked card
A free-text card created self-marked with reworded questions requested SHALL still get them: one background generator
call returning both (plus at most one repair retry), with no check generation.

#### Scenario: Self-marked with reworded questions
- **WHEN** a free-text card is created self-marked with reworded questions requested
- **THEN** it is saved ready and self-marked, and gets two reworded questions from exactly one generator call, with no checks generated

### Requirement: Reworded-question failure never fails the card
A failure making reworded questions at writing time SHALL NOT fail the card or change its status. The reason SHALL be
recorded on the card for the card page and cleared when reworded questions are next made.

#### Scenario: Reworded questions fail
- **WHEN** the extra generator call fails for a card created with reworded questions requested
- **THEN** the card is still ready (or needs attention as its checks decide), has no reworded questions, and records why they were not made
