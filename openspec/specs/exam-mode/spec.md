# exam-mode Specification

## Purpose

Exam mode: practice exams that sample a set number of random ready cards from the chosen decks, due or not, with an optional overall time limit. Answers are marked the same way as in study, but verdicts stay hidden until the exam ends, and taking an exam never changes marks, the FSRS schedule or the review log. Finished exams are saved with their score and each question's verdict and reason, so they can be reviewed later.

## Requirements

### Requirement: Starting an exam
The user SHALL be able to start an exam of N questions from a deck selection, with an optional overall time limit. The selection SHALL follow the study rules: empty means every effectively active deck, selected decks include their subdecks, and archived decks are never included. The exam SHALL sample N distinct ready cards at random, whether or not they are due. If fewer cards are eligible, the exam SHALL use all of them. With none, starting SHALL fail readably and save nothing.

#### Scenario: Sample from ready cards, due or not
- **GIVEN** 40 ready cards in the chosen decks, most of them not yet due
- **WHEN** an exam of 10 starts
- **THEN** it has 10 questions on 10 distinct cards from those decks, and some of the cards are not yet due

#### Scenario: Fewer eligible cards than requested
- **GIVEN** 3 eligible cards in the chosen decks
- **WHEN** an exam of 10 starts
- **THEN** it has 3 questions

#### Scenario: Nothing to sample
- **WHEN** an exam starts on decks with no eligible cards
- **THEN** starting fails with a message saying there are no cards to examine, and no exam is saved

#### Scenario: Archived and non-ready cards are left out
- **GIVEN** a selected deck has an archived subdeck and a card that is still generating
- **WHEN** an exam starts
- **THEN** no question comes from the archived subdeck or the generating card

### Requirement: Which cards an exam can use
An exam SHALL use only ready cards. Multiple-choice cards SHALL always be eligible. Free-text cards SHALL be eligible only when they are marked automatically (not manual marking) and have an active check set. If the sample includes a free-text card and the active marker is not calibrated, starting SHALL fail with the message study uses and save nothing.

#### Scenario: Manual-marking cards are skipped
- **GIVEN** the chosen deck has a manual-marking free-text card and a multiple-choice card with manual marking set
- **WHEN** an exam starts
- **THEN** the free-text card is not in the exam and the multiple-choice card can be

#### Scenario: Uncalibrated marker
- **GIVEN** the active marker is not calibrated and the chosen deck has free-text cards
- **WHEN** an exam starts
- **THEN** starting fails with a message to run calibration first, and no exam is saved

### Requirement: Exam progress
While an exam is running, the system SHALL give each question its position, the question text and, for multiple choice, the options in a random order fixed for that exam. It SHALL also give the exam size, how many questions are answered and, with a time limit, the deadline, so the UI can show "question N of M" and a countdown. Verdicts, reasons, answer keys and the score SHALL NOT be revealed before the exam is finished.

#### Scenario: Running exam hides results
- **WHEN** the UI reads a running exam after answering some questions
- **THEN** it gets each question's position, text, options and whether it is answered, plus the size and deadline, but no verdicts, reasons, answer keys or score

#### Scenario: Answering does not reveal the verdict
- **WHEN** an answer is accepted during an exam
- **THEN** the reply says it was recorded and how many questions are answered, without the verdict

### Requirement: Marking exam answers
Exam answers SHALL be marked as study marks them: multiple-choice answers by the chosen option, and free-text answers by the configured marker, decided at the active thresholds. Each answer SHALL store the learner's answer, the verdict, the reason and the answer time. A question SHALL take one answer only. A free-text answer whose marking fails SHALL NOT be recorded, and the error SHALL be returned so the learner can retry.

#### Scenario: Free-text answer is marked by the marker
- **WHEN** the learner answers a free-text question with an answer that meets the card's rule
- **THEN** the stored verdict is correct, decided at the active marker profile's thresholds

#### Scenario: Multiple-choice answer
- **WHEN** the learner picks a wrong option on a multiple-choice question
- **THEN** the stored verdict is wrong, with a reason naming the correct option, and no marker request is made

#### Scenario: Second answer to the same question
- **WHEN** a question that already has an answer is answered again
- **THEN** the second answer is refused and the first one stays

#### Scenario: Marker failure
- **WHEN** the marker fails while marking a free-text exam answer
- **THEN** the reply reports the marker error and the question stays unanswered

### Requirement: Exams do not affect study
Taking an exam SHALL NOT create marks or review-log entries and SHALL NOT change any card's FSRS state or due date, whatever the verdicts. Exam results SHALL NOT be open to appeals.

#### Scenario: Wrong exam answer leaves the schedule alone
- **GIVEN** a card in an exam with a known FSRS state, marks and review log
- **WHEN** its exam answer is marked wrong and the exam finishes
- **THEN** the card's FSRS state, due date, marks and review log are unchanged

### Requirement: Finishing and scoring
Finishing an exam SHALL record when it finished and score it as the number of correct answers out of its size. Unanswered questions SHALL count as wrong, with the reason "not answered". Unsure answers SHALL NOT score. Once finished, an exam SHALL accept no more answers.

#### Scenario: Finish with unanswered questions
- **GIVEN** an exam of 5 questions with 2 correct answers, 1 wrong and 2 unanswered
- **WHEN** it finishes
- **THEN** the score is 2 of 5 and both unanswered questions are wrong with the reason "not answered"

#### Scenario: Answer after finishing
- **WHEN** an answer arrives for a finished exam
- **THEN** it is refused and the results do not change

### Requirement: Time limit
When an exam has a time limit, its deadline SHALL be its start time plus the limit. An answer that arrives after the deadline SHALL be rejected, and the exam SHALL be finished and scored, with unanswered questions counted as wrong. A running exam that is past its deadline SHALL be finished when it is next read.

#### Scenario: Answer after the limit
- **GIVEN** an exam with a 5-minute limit and one question answered correctly
- **WHEN** an answer arrives 6 minutes after the start
- **THEN** the answer is rejected, the exam is finished, and every unanswered question counts as wrong

#### Scenario: Expired exam is read later
- **GIVEN** an exam with a time limit was left running past its deadline
- **WHEN** the exam is opened or the exams are listed
- **THEN** it shows as finished and scored

### Requirement: Reviewing past exams
Exams SHALL be saved, and the user SHALL be able to list them newest first and open any one again. A finished exam SHALL show its date, decks, score and, for each question, the question, the learner's answer, the answer key, the verdict and the reason. These details SHALL still show after the card is edited or deleted.

#### Scenario: List finished exams
- **GIVEN** a finished exam
- **WHEN** exams are listed
- **THEN** it shows the date, decks, score and each question's verdict and reason

#### Scenario: Card deleted after the exam
- **GIVEN** a finished exam that included a card
- **WHEN** the card is deleted and the exam is opened
- **THEN** that question still shows its text, answer, verdict and reason
