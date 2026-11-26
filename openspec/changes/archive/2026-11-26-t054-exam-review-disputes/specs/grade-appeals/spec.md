# Spec Delta

## MODIFIED Requirements

### Requirement: Dispute any mark
The system SHALL let the user dispute any auto-marked review, and any `unsure` mark, from the review screen or from mark history, and any marked free-text answer of a finished exam, from the exam's review mode. Disputing SHALL open an appeal chat with the appeal agent. Multiple-choice marks and multiple-choice exam answers are the exception: they are marked by the chosen option, not by checks, and SHALL NOT be disputable.

#### Scenario: Dispute from review screen
- **WHEN** the user taps Dispute on a `wrong` verdict
- **THEN** an appeal chat opens for that mark

#### Scenario: Multiple-choice mark
- **WHEN** the user views a multiple-choice mark on the review screen or in mark history, or an appeal is requested for it
- **THEN** no Dispute action is offered, the request fails with a message saying multiple-choice marks can't be disputed, and no appeal is created

#### Scenario: Dispute an exam answer
- **GIVEN** a finished exam with a free-text answer marked wrong
- **WHEN** the user taps Dispute on it in the exam's review mode
- **THEN** an appeal chat opens with that exam answer as the disputed answer

### Requirement: Override applies to FSRS
When an appeal changes the verdict of a mark that already has an FSRS rating, the system SHALL apply the schedule replay described in review-scheduling. An appeal on an exam answer SHALL instead change only that exam answer's verdict and the exam's score, and SHALL NOT change FSRS state or the review log.

#### Scenario: Marker misjudged
- **WHEN** an appeal closes as `marker_misjudged` with final verdict `correct` on a review rated Again
- **THEN** the original log entry is superseded by one rated Good and the card's schedule is replayed

#### Scenario: Exam answer overridden
- **WHEN** an appeal on an exam answer marked wrong closes as `marker_misjudged` with final verdict `correct`
- **THEN** the exam answer is correct and the exam's score goes up by one, and the card's FSRS state and review log are unchanged

### Requirement: Appeal record
Each appeal SHALL be stored with what it disputes (its mark ID, or the exam and question position for an exam answer), the chat transcript, the outcome proposal, the confirmed `fix_type`, the old and new check-set versions (if they changed), and timestamps. Appeals on a card's exam answers SHALL show in the card's appeal history with its other appeals.

#### Scenario: Review past appeals
- **WHEN** the user opens a card's appeal history
- **THEN** each appeal shows its outcome, transcript, and any check-version change

#### Scenario: Exam appeal in the card's history
- **GIVEN** a closed appeal on an exam answer for a card
- **WHEN** the user opens that card's appeal history
- **THEN** the appeal is listed with its outcome

## ADDED Requirements

### Requirement: Exam appeals run like study appeals
An appeal on an exam answer SHALL run as a study appeal does: the agent receives the card, the check set that marked the answer, the exam answer with its verdict, reason and check results, the regression bank and past appeals, and it ends with one of the seven outcomes, gated and confirmed as in study.

#### Scenario: Agent sees the exam answer
- **WHEN** the learner sends a message in an appeal on an exam answer
- **THEN** the agent's context holds the exam answer, its verdict and reason, its check results and the check set that marked it

### Requirement: Exam appeals fix the card
Confirmed check, question and answer-key changes from an exam appeal SHALL apply to the card as in study, and the exam answer SHALL join the card's regression bank with the final verdict and source `appeal`.

#### Scenario: Check fix from an exam lands on the card
- **GIVEN** an appeal on an exam answer that proposes `unanticipated_answer` with a check set that passes the bank
- **WHEN** the user confirms it
- **THEN** a new check-set version is the card's active check set, recorded on the appeal, and the exam answer is in the card's regression bank with the final verdict and source `appeal`
