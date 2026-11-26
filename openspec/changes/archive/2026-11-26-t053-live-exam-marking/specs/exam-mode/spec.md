# Spec Delta

## ADDED Requirements

### Requirement: Live marking screen
Submitting an exam, from the review step or when its time runs out, SHALL show a marking screen listing every question with its number, a snippet and its state: "marking…" while its answer is being marked, then its mark (✓ correct, ✗ wrong, ? unsure) as soon as that mark arrives. The shared progress bar SHALL fill by the questions with a mark out of the exam size, with a short running tally of the marks so far.

#### Scenario: Marks arrive one by one
- **GIVEN** an exam of 3 free-text questions, all answered
- **WHEN** the exam is submitted and the first answer's mark arrives as correct
- **THEN** the marking screen shows question 1 as ✓ and questions 2 and 3 as "marking…", and the bar is 1/3 filled

#### Scenario: Multiple-choice and unanswered questions resolve at once
- **GIVEN** an exam with an answered multiple-choice question, an unanswered question and an answered free-text question
- **WHEN** the exam is submitted
- **THEN** the marking screen shows the multiple-choice and unanswered questions with their marks straight away, and only the free-text question as "marking…"

### Requirement: Opening the results from the marking screen
Once no answer is being marked, the marking screen SHALL offer "See results", which opens the results screen. Until then "See results" SHALL NOT be available. Enter SHALL open the results when nothing else has focus.

#### Scenario: All answers marked
- **GIVEN** the marking screen with every answer marked
- **WHEN** the user presses See results
- **THEN** the results screen shows the score and every question's verdict

#### Scenario: Still marking
- **GIVEN** the marking screen with one answer still being marked
- **WHEN** the user looks for See results
- **THEN** it can't be pressed

### Requirement: Marking failures on the marking screen
An answer whose marking failed SHALL show a failure mark ("!") with a Retry action that marks only that answer again. When any answer failed, the screen SHALL also offer "Retry all failed", which marks every failed answer again. Failed answers SHALL NOT keep the results closed: See results SHALL open them, with the failed answers listed as not marked.

#### Scenario: One answer fails
- **GIVEN** the marker fails for question 2 of a submitted exam
- **WHEN** its failure arrives
- **THEN** question 2 shows "!" with Retry, and See results opens results listing question 2 as not marked

#### Scenario: Retry one answer
- **GIVEN** question 2 failed to mark and the marker works again
- **WHEN** the user presses its Retry
- **THEN** question 2 shows "marking…" and then its mark, and no other answer is marked again

#### Scenario: Retry all failed
- **GIVEN** two answers failed to mark
- **WHEN** the user presses Retry all failed
- **THEN** both are marked again

### Requirement: Parallel marking
After submit, multiple-choice answers SHALL be marked at once, and free-text answers SHALL be marked in parallel with at most 3 marker requests in flight at a time across the app. Each answer SHALL still be marked only once, also when several submits or retries overlap.

#### Scenario: At most three at a time
- **GIVEN** an exam with 5 saved free-text answers and a slow marker
- **WHEN** the exam is submitted
- **THEN** 3 marker requests are in flight at first, and the others start as those finish

#### Scenario: Overlapping submits
- **GIVEN** an exam with 3 saved free-text answers
- **WHEN** it is submitted twice at the same time, then once more
- **THEN** the marker is asked 3 times in all

### Requirement: Marking progress events
Each answer marked, or failed, after submit SHALL be reported to every listener in the app as a progress event naming the exam, the question position, the verdict or the error, and how many of the exam's answers are still being marked, whichever call started the marking. While an answer is being marked, reading the exam SHALL say so for that question.

#### Scenario: Every listener hears every mark
- **GIVEN** two listeners for marking progress
- **WHEN** an exam with 2 saved free-text answers is submitted
- **THEN** each listener hears 2 events for that exam, the last saying none are still being marked

#### Scenario: Reading during marking
- **GIVEN** a submitted exam whose free-text answer is still being marked
- **WHEN** the exam is read
- **THEN** that question is reported as being marked and has no verdict yet

### Requirement: Marking continues away from the screen
Marking SHALL continue when the learner leaves the marking screen. Opening the exam again SHALL show the marking screen in its current state: answers marked meanwhile show their marks, answers still being marked show "marking…" and are not marked twice.

#### Scenario: Leave and come back
- **GIVEN** an exam is being marked with one answer marked and two still marking
- **WHEN** the learner goes to another screen, the remaining marks arrive, and they open the exam again from the past exams list
- **THEN** every question shows its mark and See results can be pressed

### Requirement: Marker profile failure during marking
If loading the marker profile fails while marking a submitted exam, the error SHALL be recorded on each free-text answer waiting to be marked, which stay unmarked and can be retried; multiple-choice answers SHALL still be marked.

#### Scenario: Profile can't be loaded
- **GIVEN** a submitted exam with a free-text and a multiple-choice answer, and loading the marker profile throws "Database is locked"
- **WHEN** its answers are marked
- **THEN** the free-text answer is unmarked with the error "Database is locked", and the multiple-choice answer is marked

### Requirement: Reduced motion on the marking screen
With the system setting to reduce motion, the marking screen SHALL play no non-essential animation: marks SHALL appear without animating, "marking…" SHALL NOT pulse, and the progress bar SHALL change without a transition.

#### Scenario: Reduce motion
- **GIVEN** the system asks for reduced motion
- **WHEN** marks arrive on the marking screen
- **THEN** no animation or transition plays

### Requirement: Grace window for late answers
An answer that arrives within 5 seconds after an exam's deadline, while the exam is still running, SHALL be recorded and count, so a draft saved as time runs out is kept. The exam's finish time SHALL still be its deadline.

#### Scenario: Answer within the grace window
- **GIVEN** a running exam with a 5-minute limit
- **WHEN** an answer arrives 2 seconds after the deadline and the exam is then submitted
- **THEN** the answer is recorded and marked, and the exam's finish time is its deadline

### Requirement: Edge cases when leaving a question
When the draft saved on the way out of a question fails to save, the learner SHALL stay on the question with the error. A whitespace-only draft SHALL count as empty and send nothing. When that save answers the last unanswered question, the learner SHALL still go where they asked.

#### Scenario: A jump that answers the last question
- **GIVEN** every question but the one shown is answered and the user picked an option on it
- **WHEN** they jump to question 1 with the navigator
- **THEN** the option is saved and question 1 is shown, not the review step

#### Scenario: Save fails on the way out
- **GIVEN** the user typed a draft and saving it fails
- **WHEN** they jump to another question
- **THEN** the question stays shown with the error

#### Scenario: Blank draft sends nothing
- **GIVEN** an unanswered free-text question whose answer box holds only spaces
- **WHEN** the user presses Finish
- **THEN** nothing is saved and the question is still unanswered on the review step

## MODIFIED Requirements

### Requirement: Exam progress
While an exam is running, the system SHALL give each question its position, the question text and, for multiple choice, the options in a random order fixed for that exam. It SHALL also give the exam size, how many questions are answered and, with a time limit, the deadline, so the UI can show "question N of M" and a countdown. Verdicts (or whether an answer is marked), reasons, answer keys and the score SHALL NOT be revealed before the exam is finished.

#### Scenario: Running exam hides results
- **WHEN** the UI reads a running exam after answering some questions
- **THEN** it gets each question's position, text, options and whether it is answered, plus the size and deadline, but no verdicts, reasons, answer keys or score

#### Scenario: Answering does not reveal the verdict
- **WHEN** an answer is accepted during an exam
- **THEN** the reply says it was recorded and how many questions are answered, without the verdict

### Requirement: Time limit
When an exam has a time limit, its deadline SHALL be its start time plus the limit. An answer that arrives after the deadline and its grace window SHALL be rejected with the time-up reply carrying the finished exam, and the exam SHALL be finished, with unanswered questions counted as wrong. A running exam that is past its deadline SHALL be finished when it is next read. An answer saved by the deadline SHALL count.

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

### Requirement: Reviewing past exams
Exams SHALL be saved, and the user SHALL be able to list them newest first and open any one again. A finished exam SHALL show its date, decks, score and, for each question, the question, the learner's answer, the answer key, the verdict and the reason; an answer not marked yet SHALL have no verdict and show that it is not marked, with the last marking error if there was one. These details SHALL still show after the card is edited or deleted.

#### Scenario: List finished exams
- **GIVEN** a finished exam
- **WHEN** exams are listed
- **THEN** it shows the date, decks, score and each question's verdict and reason

#### Scenario: Unmarked answer in a past exam
- **GIVEN** a finished exam whose free-text answer failed to mark
- **WHEN** exams are listed
- **THEN** that question has no verdict, its reason says it is not marked yet, and it carries the marking error

#### Scenario: Card deleted after the exam
- **GIVEN** a finished exam that included a card
- **WHEN** the card is deleted and the exam is opened
- **THEN** that question still shows its text, answer, verdict and reason

### Requirement: Taking an exam in the app
While an exam runs, the screen SHALL show "Question N of M" (M being the exam size) and the current question, with an answer box for free text or the options in the exam's order for multiple choice. Saving SHALL record the answer and show the next unanswered question without any verdict, reason or answer key. When every question is answered, the screen SHALL show the review step. The user SHALL be able to finish at any time through the review step.

#### Scenario: Submitting shows no verdict
- **GIVEN** question 1 of 10 is shown
- **WHEN** the user saves an answer
- **THEN** "Question 2 of 10" is shown and no verdict, reason or answer key appears

#### Scenario: Last answer shows results
- **GIVEN** every question but one is answered
- **WHEN** the last answer is saved, and the user then presses Submit exam on the review step
- **THEN** the review step lists every question first, with nothing marked yet, and submitting it shows the marking screen, from which See results shows the score and every question's verdict, reason and correct answer

#### Scenario: Marker error during an exam
- **GIVEN** the marker is unavailable
- **WHEN** the user saves a free-text answer during the exam
- **THEN** the answer is saved with no error, as nothing is marked until the exam is submitted

#### Scenario: End early
- **WHEN** the user presses Finish, then Submit exam on the review step and confirms
- **THEN** the exam finishes, unanswered questions count as wrong, and the marking screen is shown

### Requirement: Exam countdown
With a time limit, the running exam SHALL show the time left, counting down to the deadline. When it reaches zero, the screen SHALL wait for any answer still being saved, save a changed, non-empty draft on the question shown, then submit the exam without the review step and show the marking screen. When submitting the exam fails, the screen SHALL show the error with a retry action that submits the exam and shows the marking screen.

#### Scenario: Countdown reaches zero
- **GIVEN** an exam with a time limit is running, on a question or on the review step
- **WHEN** the countdown reaches zero
- **THEN** the exam ends without the review step and the marking screen is shown

#### Scenario: Answer being marked at zero
- **GIVEN** an answer was saved before the deadline and its save has not returned yet
- **WHEN** the countdown reaches zero
- **THEN** the exam is submitted after the save ends, and its marking includes that answer

#### Scenario: Typed draft at zero
- **GIVEN** the learner has typed an answer on the question shown without saving it
- **WHEN** the countdown reaches zero
- **THEN** the draft is saved as the answer before the exam is submitted

#### Scenario: Finishing fails at zero
- **GIVEN** the countdown reached zero and submitting the exam failed
- **WHEN** the error shows and the user chooses the retry action
- **THEN** the exam is submitted and the marking screen is shown

### Requirement: Past exams list
The Exam screen SHALL list past exams newest first with their date, decks and score, or "in progress" for a running exam. A finished exam with answers not marked yet SHALL show "· N not marked" beside its score. Opening a finished exam with no unmarked answers SHALL show its saved results; opening one with unmarked answers SHALL mark them and show the marking screen. Opening a running exam SHALL resume it at its first unanswered question, or at the review step when every question is answered.

#### Scenario: Open a past exam
- **GIVEN** a finished exam in the past-exams list
- **WHEN** the user opens it
- **THEN** its saved score and each question's answer, correct answer, verdict and reason are shown

#### Scenario: Finished exam with unmarked answers
- **GIVEN** a finished exam of 5 with a score of 2 and 2 answers not marked yet (e.g. its deadline passed while the app was closed)
- **WHEN** the past exams list shows it and the user opens it
- **THEN** the list reads "2 / 5 · 2 not marked", and opening it marks those answers on the marking screen

#### Scenario: Resume a running exam
- **GIVEN** an untimed exam with question 1 answered was left running
- **WHEN** the user opens it from the list
- **THEN** it shows "Question 2 of" its size

#### Scenario: Resume a fully answered exam
- **GIVEN** a running exam with every question answered
- **WHEN** the user opens it from the list
- **THEN** the review step is shown

### Requirement: Flag a question to come back to
The question view SHALL have a "Come back to this" toggle that flags or unflags the current question. The flag SHALL be stored with the exam, so leaving and resuming the exam keeps it, and SHALL be refused once the exam is finished. While a flag is being stored, the toggle SHALL stay enabled but marked busy, and further toggles SHALL be ignored, so a failure restores the value from before it.

#### Scenario: Flag survives resuming
- **GIVEN** the user toggles "Come back to this" on question 4
- **WHEN** they leave the exam and resume it from the past-exams list
- **THEN** the navigator still shows question 4 as flagged

#### Scenario: Unflag
- **GIVEN** question 4 is flagged
- **WHEN** the user toggles "Come back to this" again
- **THEN** question 4 is no longer flagged

#### Scenario: Toggle while a flag is being stored
- **GIVEN** the user toggled "Come back to this" and the flag is still being stored
- **WHEN** they toggle it twice more and the store then fails
- **THEN** only one flag request was made, the toggle shows busy meanwhile, and it ends unflagged

### Requirement: Answers stay editable until submit
Until the exam is submitted, the learner SHALL be able to go back to any answered question, see the saved answer pre-filled (the text, or the chosen option selected) and save a new answer that replaces it. A replaced answer SHALL be marked at submit from its latest text only. Leaving a question by the navigator, Finish or Skip with a changed, non-empty draft SHALL save it first. An answer SHALL NOT be cleared: an emptied draft keeps the saved answer.

#### Scenario: Change an answer
- **GIVEN** question 2 was answered "Mars"
- **WHEN** the user jumps back to question 2, sees "Mars" selected, chooses "Jupiter" and saves
- **THEN** the stored answer is "Jupiter", and at submit "Jupiter" is marked

#### Scenario: Leaving saves a changed draft
- **GIVEN** the user typed an answer or picked an option on a question without saving
- **WHEN** they jump to another question with the navigator, press Finish or press Skip for now
- **THEN** the draft is saved as the answer before the other question or the review step is shown

#### Scenario: Unchanged draft sends nothing
- **GIVEN** an answered question is shown with its saved answer unchanged
- **WHEN** the user leaves it
- **THEN** nothing is saved again

#### Scenario: Emptied draft keeps the answer
- **GIVEN** question 2 was answered and the user clears its answer box
- **WHEN** they leave the question
- **THEN** the saved answer stays and question 2 is still answered

### Requirement: Review step before submitting
Finishing SHALL first show a review step listing every question with its number, a snippet, its status (answered or unanswered, and flagged) and a short preview of the saved answer. Selecting a question SHALL go back to it with its answer editable. A "Submit exam" button SHALL end the exam and show the marking screen; while the submit is being sent, the screen SHALL show that it is busy. The review step SHALL NOT open with focus on "Submit exam", so a stray Enter can't submit.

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
- **THEN** the marking screen is shown and the exam is marked

#### Scenario: Enter after the last answer does not submit
- **GIVEN** one question is unanswered and none is flagged
- **WHEN** the user saves the last answer with Enter and presses Enter again
- **THEN** the review step is shown and the exam is not submitted

### Requirement: Marking failures at submit
When marking an answer fails at submit, the exam SHALL stay submitted and the failure SHALL be recorded for that answer, which counts toward no score until marked. The results SHALL show such answers as not marked with the error, and offer a retry that marks only the answers still unmarked, on the marking screen.

#### Scenario: Marker down at submit
- **GIVEN** an exam with two saved free-text answers and a marker that fails
- **WHEN** the exam is submitted
- **THEN** the exam is finished, both answers show as not marked with the marker's error, and the score counts neither

#### Scenario: Retry marking
- **GIVEN** a submitted exam with answers that failed to mark
- **WHEN** the marker works again and the user retries from the results
- **THEN** the marking screen shows only those answers being marked, and the score is updated
