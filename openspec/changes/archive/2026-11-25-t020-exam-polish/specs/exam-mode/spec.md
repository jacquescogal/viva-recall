## MODIFIED Requirements

### Requirement: Finishing and scoring
Finishing an exam SHALL record when it finished and score it as the number of correct answers out of its size. Unanswered questions SHALL count as wrong, with the reason "not answered". Unsure answers SHALL NOT score. Once finished, an exam SHALL accept no more answers, except a timely answer still being marked when the exam finished at its deadline.

#### Scenario: Finish with unanswered questions
- **GIVEN** an exam of 5 questions with 2 correct answers, 1 wrong and 2 unanswered
- **WHEN** it finishes
- **THEN** the score is 2 of 5 and both unanswered questions are wrong with the reason "not answered"

#### Scenario: Answer after finishing
- **WHEN** an answer arrives for a finished exam
- **THEN** it is not recorded and the results do not change: an exam the learner ended early refuses it with an error, and an exam finished at its deadline replies that time is up with the finished exam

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

## ADDED Requirements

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
