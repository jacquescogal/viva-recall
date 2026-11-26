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
Finishing an exam SHALL record when it finished and score it as the number of correct answers out of its size. Unanswered questions SHALL count as wrong, with the reason "not answered". Unsure answers SHALL NOT score. Once finished, an exam SHALL accept no more answers, except a timely answer still being marked when the exam finished at its deadline.

#### Scenario: Finish with unanswered questions
- **GIVEN** an exam of 5 questions with 2 correct answers, 1 wrong and 2 unanswered
- **WHEN** it finishes
- **THEN** the score is 2 of 5 and both unanswered questions are wrong with the reason "not answered"

#### Scenario: Answer after finishing
- **WHEN** an answer arrives for a finished exam
- **THEN** it is not recorded and the results do not change: an exam the learner ended early refuses it with an error, and an exam finished at its deadline replies that time is up with the finished exam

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

### Requirement: Exam setup screen
The app SHALL have an Exam entry in its navigation. Its setup screen SHALL let the user pick decks (several at once, none meaning every active deck), set the number of questions (10 by default) and optionally a time limit in whole minutes. Starting SHALL show the first question. Invalid input or a failed start SHALL be reported without starting. When the marker is not calibrated, the setup SHALL say that exams with free-text cards can't start until it is.

#### Scenario: Start an untimed exam of 10
- **GIVEN** the setup screen with decks holding at least 10 eligible cards
- **WHEN** the user picks decks, enters 10 questions, leaves the time limit empty and starts
- **THEN** the screen shows "Question 1 of 10" with the first question and no countdown

#### Scenario: Invalid number of questions
- **WHEN** the user enters 0 questions and starts
- **THEN** the screen says the number of questions must be a whole number from 1 to 500, and no exam starts

#### Scenario: Uncalibrated marker notice
- **GIVEN** the active marker is not calibrated
- **WHEN** the setup screen opens
- **THEN** it says that exams with free-text cards can't start until the marker is calibrated, and offers to calibrate

### Requirement: Taking an exam in the app
While an exam runs, the screen SHALL show "Question N of M" (M being the exam size) and the current question, with an answer box for free text or the options in the exam's order for multiple choice. Submitting SHALL record the answer and show the next unanswered question without any verdict, reason or answer key. When every question is answered, the exam SHALL finish and show its results. A marker error SHALL offer retry or skip. The user SHALL be able to end the exam early after confirming.

#### Scenario: Submitting shows no verdict
- **GIVEN** question 1 of 10 is shown
- **WHEN** the user submits an answer
- **THEN** "Question 2 of 10" is shown and no verdict, reason or answer key appears

#### Scenario: Last answer shows results
- **GIVEN** every question but one is answered
- **WHEN** the last answer is submitted
- **THEN** the exam finishes and the results screen shows the score and every question's verdict, reason and correct answer

#### Scenario: Marker error during an exam
- **WHEN** the marker fails on a free-text answer
- **THEN** the error is shown, the answer stays in the box, and the user can retry or skip to the next unanswered question

#### Scenario: End early
- **WHEN** the user ends the exam and confirms
- **THEN** the exam finishes, unanswered questions count as wrong, and the results are shown

### Requirement: Exam countdown
With a time limit, the running exam SHALL show the time left, counting down to the deadline. When it reaches zero, the screen SHALL wait for any answer still being marked, then finish the exam and show the results. When finishing the exam fails, the screen SHALL show the error with a retry action that finishes the exam and shows the results.

#### Scenario: Countdown reaches zero
- **GIVEN** an exam with a time limit is running
- **WHEN** the countdown reaches zero
- **THEN** the exam ends and its results are shown

#### Scenario: Answer being marked at zero
- **GIVEN** a free-text answer was submitted before the deadline and is still being marked
- **WHEN** the countdown reaches zero
- **THEN** the results are shown after the marking ends, and they include that answer's verdict

#### Scenario: Finishing fails at zero
- **GIVEN** the countdown reached zero and finishing the exam failed
- **WHEN** the error shows and the user chooses the retry action
- **THEN** the exam finishes and its results are shown

### Requirement: Keyboard use in exams
The exam screens SHALL follow the study keyboard conventions. On setup, Enter SHALL start the exam when nothing else has focus. In a free-text question, Enter SHALL submit and Shift+Enter SHALL add a new line. In a multiple-choice question, the number keys SHALL choose the option shown at that position and Enter SHALL submit the choice. A held Enter SHALL never submit. On the results screen, Enter SHALL go back to the setup screen.

#### Scenario: Enter submits a free-text exam answer
- **WHEN** the user types an answer and presses Enter
- **THEN** the answer is submitted, and Shift+Enter instead adds a new line

#### Scenario: Number keys choose an exam option
- **GIVEN** a multiple-choice question with 4 options
- **WHEN** the user presses 3 and then Enter
- **THEN** the third option shown is submitted

### Requirement: Exam results screen
The results screen SHALL show the exam's score out of its size, its date, its decks ("All decks" when none were chosen), and for each question the question, the learner's answer ("not answered" when there is none), the correct answer, the verdict and the reason.

#### Scenario: Results of an exam with an unanswered question
- **GIVEN** a finished exam of 3 with 2 answers, 1 correct
- **WHEN** its results are shown
- **THEN** the score reads 1 / 3 and the unanswered question shows "not answered" as the answer, wrong as the verdict and the correct answer

### Requirement: Past exams list
The Exam screen SHALL list past exams newest first with their date, decks and score, or "in progress" for a running exam. Opening a finished exam SHALL show its saved results. Opening a running exam SHALL resume it at its first unanswered question.

#### Scenario: Open a past exam
- **GIVEN** a finished exam in the past-exams list
- **WHEN** the user opens it
- **THEN** its saved score and each question's answer, correct answer, verdict and reason are shown

#### Scenario: Resume a running exam
- **GIVEN** an untimed exam with question 1 answered was left running
- **WHEN** the user opens it from the list
- **THEN** it shows "Question 2 of" its size

### Requirement: Answers marked across the deadline
An answer that arrived by the deadline SHALL still be recorded, and the score updated, if the exam was finished at its deadline while the answer was being marked. An answer to an exam already finished at its deadline SHALL get the time-up reply with the finished exam, not an error.

#### Scenario: Deadline passes while an answer is being marked
- **GIVEN** a free-text answer arrives one second before the deadline and the marker takes two seconds
- **WHEN** the exam is finished at its deadline while the answer is being marked, and then the marking ends correct
- **THEN** the answer is recorded with its verdict, and the score counts it

#### Scenario: Answer to an exam finished at its deadline
- **GIVEN** an exam that was finished at its deadline
- **WHEN** another answer arrives
- **THEN** the reply says time is up and carries the finished exam, and the results do not change

### Requirement: Exam options are checked
A multiple-choice exam answer that is not one of the question's options SHALL be refused with a message saying so, and nothing SHALL be recorded.

#### Scenario: Not one of the options
- **WHEN** a multiple-choice exam answer is not one of the question's options
- **THEN** it is refused with a message that it is not one of this question's options, and the question stays unanswered

### Requirement: End-exam confirmation while finishing
While the End-exam confirmation is open, Enter in the answer box SHALL NOT submit an answer. While the exam is finishing, the confirmation SHALL show as busy and SHALL NOT accept another confirm.

#### Scenario: Enter while the End-exam confirmation is open
- **GIVEN** the End-exam confirmation is open
- **WHEN** the user presses Enter in the answer box
- **THEN** no answer is submitted

#### Scenario: Confirmation is busy while finishing
- **GIVEN** the user has confirmed ending the exam
- **WHEN** the exam is still finishing
- **THEN** the confirmation shows as busy and its confirm button can't be pressed again

### Requirement: Exam progress tracker
While an exam runs, the screen SHALL show "Question N of M" as the same progress tracker the Study screen uses: a thin bar under the heading with the text "Question <position> of <exam size>" on its right. The bar SHALL fill by the questions answered out of the exam size. It SHALL show no popup.

#### Scenario: Partly through an exam
- **GIVEN** a 12-question exam with 2 questions answered
- **WHEN** question 3 is shown
- **THEN** the bar is 2/12 filled with "Question 3 of 12" on its right

#### Scenario: Answering advances the tracker
- **GIVEN** question 1 of 10 is shown with none answered
- **WHEN** the user submits an answer
- **THEN** the bar is 1/10 filled and the text reads "Question 2 of 10"

### Requirement: Accessible exam progress
The exam progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the exam size, a current value of the questions answered and the value text "Question <position> of <exam size>". It SHALL NOT be focusable.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the exam's progress bar on question 3 of 12 with 2 answered
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Question 3 of 12"
