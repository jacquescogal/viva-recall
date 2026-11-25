## ADDED Requirements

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
With a time limit, the running exam SHALL show the time left, counting down to the deadline. When it reaches zero, the screen SHALL wait for any answer still being marked, then finish the exam and show the results.

#### Scenario: Countdown reaches zero
- **GIVEN** an exam with a time limit is running
- **WHEN** the countdown reaches zero
- **THEN** the exam ends and its results are shown

#### Scenario: Answer being marked at zero
- **GIVEN** a free-text answer was submitted before the deadline and is still being marked
- **WHEN** the countdown reaches zero
- **THEN** the results are shown after the marking ends, and they include that answer's verdict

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

## MODIFIED Requirements

### Requirement: Finishing and scoring
Finishing an exam SHALL record when it finished and score it as the number of correct answers out of its size. Unanswered questions SHALL count as wrong, with the reason "not answered". Unsure answers SHALL NOT score. Once finished, an exam SHALL accept no more answers, except a timely answer still being marked when the exam finished at its deadline.

#### Scenario: Finish with unanswered questions
- **GIVEN** an exam of 5 questions with 2 correct answers, 1 wrong and 2 unanswered
- **WHEN** it finishes
- **THEN** the score is 2 of 5 and both unanswered questions are wrong with the reason "not answered"

#### Scenario: Answer after finishing
- **WHEN** an answer arrives for a finished exam
- **THEN** it is refused and the results do not change
