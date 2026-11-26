# Spec Delta

## MODIFIED Requirements

### Requirement: Marking exam answers
Exam answers SHALL be marked as study marks them, but only once the exam is submitted: multiple-choice answers by the chosen option, and free-text answers by the configured marker, decided at the active thresholds. Saving an answer during the exam SHALL only store it, with its answer time, and SHALL make no marker request. Each marked answer SHALL store the verdict and the reason.

#### Scenario: Saving makes no marker request
- **GIVEN** a running exam with a free-text and a multiple-choice question
- **WHEN** the learner saves an answer to each
- **THEN** both are recorded as answered, no marker request is made and neither has a verdict yet

#### Scenario: Free-text answer is marked by the marker
- **GIVEN** a saved free-text answer that meets the card's rule
- **WHEN** the exam is submitted
- **THEN** the stored verdict is correct, decided at the active marker profile's thresholds

#### Scenario: Multiple-choice answer
- **GIVEN** a saved wrong option on a multiple-choice question
- **WHEN** the exam is submitted
- **THEN** the stored verdict is wrong, with a reason naming the correct option, and no marker request is made for it

#### Scenario: Second answer to the same question
- **GIVEN** a question with a saved answer in a running exam
- **WHEN** it is answered again
- **THEN** the second answer replaces the first, and only the second is marked at submit

#### Scenario: Marker failure
- **WHEN** the marker fails while marking a free-text answer at submit
- **THEN** the failure is recorded for that answer, which stays unmarked, and the exam stays submitted

### Requirement: Finishing and scoring
Submitting (finishing) an exam SHALL record when it finished, then mark every saved answer that has no verdict yet, each exactly once, and score the exam as the number of correct answers out of its size. Answers that already have a verdict SHALL keep it and SHALL NOT be marked again. Unanswered questions SHALL count as wrong, with the reason "not answered". Unsure answers SHALL NOT score. Once finished, an exam SHALL accept no more answers.

#### Scenario: Finish with unanswered questions
- **GIVEN** an exam of 5 questions with 2 correct answers, 1 wrong and 2 unanswered
- **WHEN** it finishes
- **THEN** the score is 2 of 5 and both unanswered questions are wrong with the reason "not answered"

#### Scenario: Each answer is marked once
- **GIVEN** an exam with three saved free-text answers
- **WHEN** it is submitted, and then submitted again
- **THEN** the marker is asked three times in all

#### Scenario: Marks from an older in-progress exam are kept
- **GIVEN** an in-progress exam from before deferred marking with one answer already marked and one saved but unmarked
- **WHEN** it is submitted
- **THEN** only the unmarked answer is marked, and the marked one keeps its verdict

#### Scenario: Answer after finishing
- **WHEN** an answer arrives for a finished exam
- **THEN** it is not recorded and the results do not change: an exam the learner ended early refuses it with an error, and an exam finished at its deadline replies that time is up with the finished exam

### Requirement: Time limit
When an exam has a time limit, its deadline SHALL be its start time plus the limit. An answer that arrives after the deadline SHALL be rejected with the time-up reply carrying the finished exam, and the exam SHALL be finished, with unanswered questions counted as wrong. A running exam that is past its deadline SHALL be finished when it is next read. An answer saved by the deadline SHALL count.

#### Scenario: Answer after the limit
- **GIVEN** an exam with a 5-minute limit and one question answered
- **WHEN** an answer arrives 6 minutes after the start
- **THEN** the answer is rejected, the exam is finished, and every unanswered question counts as wrong

#### Scenario: Expired exam is read later
- **GIVEN** an exam with a time limit was left running past its deadline
- **WHEN** the exam is opened or the exams are listed
- **THEN** it shows as finished

#### Scenario: Answer to an exam finished at its deadline
- **GIVEN** an exam that was finished at its deadline
- **WHEN** another answer arrives
- **THEN** the reply says time is up and carries the finished exam, and the results do not change

### Requirement: Taking an exam in the app
While an exam runs, the screen SHALL show "Question N of M" (M being the exam size) and the current question, with an answer box for free text or the options in the exam's order for multiple choice. Saving SHALL record the answer and show the next unanswered question without any verdict, reason or answer key. When every question is answered, the screen SHALL show the review step. The user SHALL be able to finish at any time through the review step.

#### Scenario: Submitting shows no verdict
- **GIVEN** question 1 of 10 is shown
- **WHEN** the user saves an answer
- **THEN** "Question 2 of 10" is shown and no verdict, reason or answer key appears

#### Scenario: Last answer shows results
- **GIVEN** every question but one is answered
- **WHEN** the last answer is saved, and the user then presses Submit exam on the review step
- **THEN** the review step lists every question first, with nothing marked yet, and submitting it shows the score and every question's verdict, reason and correct answer

#### Scenario: Marker error during an exam
- **GIVEN** the marker is unavailable
- **WHEN** the user saves a free-text answer during the exam
- **THEN** the answer is saved with no error, as nothing is marked until the exam is submitted

#### Scenario: End early
- **WHEN** the user presses Finish, then Submit exam on the review step and confirms
- **THEN** the exam finishes, unanswered questions count as wrong, and the results are shown

### Requirement: Exam countdown
With a time limit, the running exam SHALL show the time left, counting down to the deadline. When it reaches zero, the screen SHALL wait for any answer still being saved, then submit the exam without the review step and show the results. When finishing the exam fails, the screen SHALL show the error with a retry action that finishes the exam and shows the results.

#### Scenario: Countdown reaches zero
- **GIVEN** an exam with a time limit is running, on a question or on the review step
- **WHEN** the countdown reaches zero
- **THEN** the exam ends without the review step and its results are shown

#### Scenario: Answer being marked at zero
- **GIVEN** an answer was saved before the deadline and its save has not returned yet
- **WHEN** the countdown reaches zero
- **THEN** the results are shown after the save ends, and they include that answer's verdict

#### Scenario: Finishing fails at zero
- **GIVEN** the countdown reached zero and finishing the exam failed
- **WHEN** the error shows and the user chooses the retry action
- **THEN** the exam finishes and its results are shown

### Requirement: Exam progress tracker
While an exam runs, the screen SHALL show "Question N of M" as the same progress tracker the Study screen uses: a thin bar under the heading with the text "Question <position> of <exam size>" on its right. The bar SHALL fill by the questions answered out of the exam size. The text SHALL be the button that opens the question navigator; nothing SHALL pop up on hover.

#### Scenario: Partly through an exam
- **GIVEN** a 12-question exam with 2 questions answered
- **WHEN** question 3 is shown
- **THEN** the bar is 2/12 filled with "Question 3 of 12" on its right

#### Scenario: Answering advances the tracker
- **GIVEN** question 1 of 10 is shown with none answered
- **WHEN** the user saves an answer
- **THEN** the bar is 1/10 filled and the text reads "Question 2 of 10"

### Requirement: Exam results screen
The results screen SHALL show the exam's score out of its size, its date, its decks ("All decks" when none were chosen), and for each question the question, the learner's answer ("not answered" when there is none), the correct answer, the verdict and the reason. Questions flagged to come back to SHALL be marked as flagged.

#### Scenario: Results of an exam with an unanswered question
- **GIVEN** a finished exam of 3 with 2 answers, 1 correct
- **WHEN** its results are shown
- **THEN** the score reads 1 / 3 and the unanswered question shows "not answered" as the answer, wrong as the verdict and the correct answer

#### Scenario: Flagged question in the results
- **GIVEN** a finished exam where question 2 was flagged
- **WHEN** its results are shown
- **THEN** question 2 shows a flagged mark

### Requirement: Past exams list
The Exam screen SHALL list past exams newest first with their date, decks and score, or "in progress" for a running exam. Opening a finished exam SHALL show its saved results, marking any saved answers not marked yet first. Opening a running exam SHALL resume it at its first unanswered question, or at the review step when every question is answered.

#### Scenario: Open a past exam
- **GIVEN** a finished exam in the past-exams list
- **WHEN** the user opens it
- **THEN** its saved score and each question's answer, correct answer, verdict and reason are shown

#### Scenario: Resume a running exam
- **GIVEN** an untimed exam with question 1 answered was left running
- **WHEN** the user opens it from the list
- **THEN** it shows "Question 2 of" its size

#### Scenario: Resume a fully answered exam
- **GIVEN** a running exam with every question answered
- **WHEN** the user opens it from the list
- **THEN** the review step is shown

## ADDED Requirements

### Requirement: Saved answers and flags in a running exam
While an exam is running, each question SHALL also carry the learner's saved answer (none when unanswered) and whether it is flagged, so the UI can pre-fill answers and show flags. These SHALL NOT include any verdict, reason or answer key.

#### Scenario: Running exam carries saved answers and flags
- **GIVEN** a running exam with question 1 answered "Mars" and question 2 flagged
- **WHEN** the UI reads it
- **THEN** question 1 carries the answer "Mars" and is not flagged, question 2 carries no answer and is flagged, and neither carries a verdict

### Requirement: Question navigator
The tracker's "Question N of M ▾" button SHALL open a list of every question of the running exam, showing its number, a short snippet of the question, and marks for answered and flagged. The current question SHALL be indicated. Selecting a question SHALL show it.

#### Scenario: Navigator lists every question
- **GIVEN** a 12-question exam with questions 1 and 2 answered and question 5 flagged
- **WHEN** the user opens the navigator
- **THEN** it lists 12 entries, each with its number and a snippet, questions 1 and 2 marked answered and question 5 marked flagged

#### Scenario: Jump to a question
- **GIVEN** the navigator is open on question 1
- **WHEN** the user selects question 7
- **THEN** the navigator closes and "Question 7 of 12" is shown with question 7

### Requirement: Navigator keyboard use
The navigator SHALL be operable with the keyboard alone: its button SHALL be reachable with Tab and open with Enter, Space or Down; Up, Down, Home and End SHALL move through the list, Enter SHALL jump to the highlighted question and Escape SHALL close it and return focus to the button. While it is closed, number keys and Enter SHALL act on the question as before.

#### Scenario: Keyboard jump
- **GIVEN** question 1 of 5 is shown
- **WHEN** the user focuses the navigator button, presses Enter, Down twice and Enter
- **THEN** question 3 is shown with focus on its answer box or options

#### Scenario: Escape closes
- **WHEN** the navigator is open and the user presses Escape
- **THEN** it closes without jumping and focus is on its button

#### Scenario: Question keys still work
- **GIVEN** a multiple-choice question after a jump from the navigator
- **WHEN** the user presses 2 and then Enter
- **THEN** the second option is saved as the answer

### Requirement: Flag a question to come back to
The question view SHALL have a "Come back to this" toggle that flags or unflags the current question. The flag SHALL be stored with the exam, so leaving and resuming the exam keeps it, and SHALL be refused once the exam is finished.

#### Scenario: Flag survives resuming
- **GIVEN** the user toggles "Come back to this" on question 4
- **WHEN** they leave the exam and resume it from the past-exams list
- **THEN** the navigator still shows question 4 as flagged

#### Scenario: Unflag
- **GIVEN** question 4 is flagged
- **WHEN** the user toggles "Come back to this" again
- **THEN** question 4 is no longer flagged

### Requirement: Answers stay editable until submit
Until the exam is submitted, the learner SHALL be able to go back to any answered question, see the saved answer pre-filled (the text, or the chosen option selected) and save a new answer that replaces it. A replaced answer SHALL be marked at submit from its latest text only.

#### Scenario: Change an answer
- **GIVEN** question 2 was answered "Mars"
- **WHEN** the user jumps back to question 2, sees "Mars" selected, chooses "Jupiter" and saves
- **THEN** the stored answer is "Jupiter", and at submit "Jupiter" is marked

### Requirement: Review step before submitting
Finishing SHALL first show a review step listing every question with its number, a snippet, its status (answered or unanswered, and flagged) and a short preview of the saved answer. Selecting a question SHALL go back to it with its answer editable. A "Submit exam" button SHALL end the exam and show the results; while marking runs, the screen SHALL show that it is busy.

#### Scenario: Review lists every question
- **GIVEN** a 5-question exam with 3 answered and 1 of them flagged
- **WHEN** the user presses Finish
- **THEN** the review step lists 5 questions: 3 answered with answer previews, 2 unanswered, and the flagged one marked flagged

#### Scenario: Back from review to a question
- **GIVEN** the review step is shown
- **WHEN** the user selects question 4
- **THEN** question 4 is shown with its saved answer pre-filled

#### Scenario: Submit from review
- **GIVEN** every question is answered and none is flagged
- **WHEN** the user presses Submit exam on the review step
- **THEN** the exam is marked and the results are shown

### Requirement: Submit confirmation counts
Submitting from the review step with unanswered or flagged questions SHALL first ask to confirm, saying how many questions are unanswered (they count as wrong) and how many are flagged. While the exam is finishing, the confirmation SHALL show as busy and SHALL NOT accept another confirm.

#### Scenario: Confirmation with unanswered and flagged questions
- **GIVEN** 2 questions are unanswered and 1 is flagged
- **WHEN** the user presses Submit exam
- **THEN** the confirmation says 2 unanswered questions will count as wrong and 1 question is flagged

#### Scenario: Confirmation is busy while finishing
- **GIVEN** the user has confirmed submitting the exam
- **WHEN** the exam is still finishing
- **THEN** the confirmation shows as busy and its confirm button can't be pressed again

### Requirement: Marking failures at submit
When marking an answer fails at submit, the exam SHALL stay submitted and the failure SHALL be recorded for that answer, which counts toward no score until marked. The results SHALL show such answers as not marked with the error, and offer a retry that marks only the answers still unmarked.

#### Scenario: Marker down at submit
- **GIVEN** an exam with two saved free-text answers and a marker that fails
- **WHEN** the exam is submitted
- **THEN** the exam is finished, both answers show as not marked with the marker's error, and the score counts neither

#### Scenario: Retry marking
- **GIVEN** a submitted exam with answers that failed to mark
- **WHEN** the marker works again and the user retries from the results
- **THEN** only those answers are marked and the score is updated

## REMOVED Requirements

### Requirement: Answers marked across the deadline
**Reason**: Saving an answer no longer waits for the marker, so an answer can't be in the middle of marking when the deadline passes; marking happens after the exam is finished.
**Migration**: The time-up reply for answers to an exam finished at its deadline moves to "Time limit"; answers saved by the deadline are marked at submit.

### Requirement: End-exam confirmation while finishing
**Reason**: The End-exam confirmation is replaced by the review step; there is no answer box on the review step for Enter to submit from.
**Migration**: See "Review step before submitting" and "Submit confirmation counts", which keep the busy confirmation.
