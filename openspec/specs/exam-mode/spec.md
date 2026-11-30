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

### Requirement: Exam progress
While an exam is running, the system SHALL give each question its position, the question text and, for multiple choice, the options in a random order fixed for that exam. It SHALL also give the exam size, how many questions are answered and, with a time limit, the deadline, so the UI can show "question N of M" and a countdown. Verdicts (or whether an answer is marked), reasons, answer keys and the score SHALL NOT be revealed before the exam is finished.

#### Scenario: Running exam hides results
- **WHEN** the UI reads a running exam after answering some questions
- **THEN** it gets each question's position, text, options and whether it is answered, plus the size and deadline, but no verdicts, reasons, answer keys or score

#### Scenario: Answering does not reveal the verdict
- **WHEN** an answer is accepted during an exam
- **THEN** the reply says it was recorded and how many questions are answered, without the verdict

### Requirement: Marking exam answers
Exam answers SHALL be marked as study marks them, but only once the exam is submitted: multiple-choice answers by the chosen option, and free-text answers by the configured marker, decided at the active thresholds. Saving an answer during the exam SHALL only store it, with its answer time, and SHALL make no marker request. Each marked answer SHALL store the verdict and the reason, and a free-text answer SHALL also store each check's probability and band.

#### Scenario: Saving makes no marker request
- **GIVEN** a running exam with a free-text and a multiple-choice question
- **WHEN** the learner saves an answer to each
- **THEN** both are recorded as answered, no marker request is made and neither has a verdict yet

#### Scenario: Free-text answer is marked by the marker
- **GIVEN** a saved free-text answer that meets the card's rule
- **WHEN** the exam is submitted
- **THEN** the stored verdict is correct, decided at the active marker profile's thresholds, with each check's probability and band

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

### Requirement: Exams do not affect study
Taking an exam SHALL NOT create marks or review-log entries and SHALL NOT change any card's FSRS state or due date, whatever the verdicts. Exam results SHALL be open to appeals once the exam is finished (see Disputing an exam answer); an appeal on an exam answer SHALL NOT create marks or review-log entries or change FSRS state either.

#### Scenario: Wrong exam answer leaves the schedule alone
- **GIVEN** a card in an exam with a known FSRS state, marks and review log
- **WHEN** its exam answer is marked wrong and the exam finishes
- **THEN** the card's FSRS state, due date, marks and review log are unchanged

#### Scenario: Disputed exam answer leaves the schedule alone
- **GIVEN** a finished exam whose free-text answer was marked wrong, on a card with a known FSRS state, marks and review log
- **WHEN** an appeal on that answer closes with the verdict changed to correct
- **THEN** the card's FSRS state, due date, marks and review log are unchanged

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
When an exam has a time limit, its deadline SHALL be its start time plus the limit. An answer that arrives after the deadline and its grace window SHALL be rejected with the time-up reply carrying the finished exam, and the exam SHALL be finished, with unanswered questions counted as wrong. A running exam that is past its deadline and its grace window SHALL be finished, at its deadline, when it is next read or flagged. An answer saved by the deadline SHALL count.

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

#### Scenario: Read inside the grace window
- **GIVEN** a running exam whose deadline passed 2 seconds ago
- **WHEN** it is read or a question is flagged, and then the draft shown is saved as an answer
- **THEN** the exam is still running when read, the answer is recorded, and once submitted its finish time is the deadline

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

### Requirement: Keyboard use in exams
The exam screens SHALL follow the study keyboard conventions. On setup, Enter SHALL start the exam when nothing else has focus. In a free-text question, Enter SHALL submit and Shift+Enter SHALL add a new line. In a multiple-choice question, the number keys SHALL choose the option shown at that position and Enter SHALL submit the choice. A held Enter SHALL never submit. On the results screen, Enter SHALL go back to the setup screen when nothing else has focus.

#### Scenario: Enter submits a free-text exam answer
- **WHEN** the user types an answer and presses Enter
- **THEN** the answer is submitted, and Shift+Enter instead adds a new line

#### Scenario: Number keys choose an exam option
- **GIVEN** a multiple-choice question with 4 options
- **WHEN** the user presses 3 and then Enter
- **THEN** the third option shown is submitted

#### Scenario: Enter with nothing focused on setup
- **GIVEN** the setup screen with nothing in particular focused
- **WHEN** the user presses Enter
- **THEN** the exam starts

#### Scenario: Enter leaves the results
- **GIVEN** the results screen with nothing in particular focused, or with focus on Back
- **WHEN** the user presses Enter
- **THEN** the setup screen is shown

### Requirement: Exam results screen
The results screen SHALL show the exam's score out of its size, its date, its decks ("All decks" when none were chosen), and for each question the question, the learner's answer ("Not answered" when there is none), the correct answer, the verdict and the reason. An unanswered question SHALL show a muted "Not answered" badge in place of the verdict, here and when reviewing the questions, and SHALL still count as wrong in the score. Questions flagged to come back to SHALL be marked as flagged.

#### Scenario: Results of an exam with an unanswered question
- **GIVEN** a finished exam of 3 with 2 answers, 1 correct
- **WHEN** its results are shown
- **THEN** the score reads 1 / 3 and the unanswered question shows "Not answered" as the answer, a muted "Not answered" badge instead of a wrong verdict, and the correct answer

#### Scenario: Reviewing an unanswered question
- **GIVEN** a finished exam of 2 with 1 question left unanswered
- **WHEN** the learner reviews that question from the results
- **THEN** it shows a muted "Not answered" badge, not wrong, and the score still reads 1 / 2 with the unanswered question counted as wrong

#### Scenario: Flagged question in the results
- **GIVEN** a finished exam where question 2 was flagged
- **WHEN** its results are shown
- **THEN** question 2 shows a flagged mark

### Requirement: Past exams list
The Exam screen SHALL list past exams newest first with their date, decks and score, or "In progress" for a running exam. A finished exam with answers not marked yet SHALL show "· N not marked" beside its score. Opening a finished exam with no unmarked answers SHALL show its saved results; opening one with unmarked answers SHALL mark them and show the marking screen. Opening a running exam SHALL resume it at its first unanswered question, or at the review step when every question is answered.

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

### Requirement: Exam options are checked
A multiple-choice exam answer that is not one of the question's options SHALL be refused with a message saying so, and nothing SHALL be recorded.

#### Scenario: Not one of the options
- **WHEN** a multiple-choice exam answer is not one of the question's options
- **THEN** it is refused with a message that it is not one of this question's options, and the question stays unanswered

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

### Requirement: Accessible exam progress
The exam progress bar SHALL expose role `progressbar` with a minimum of 0, a maximum of the exam size, a current value of the questions answered and the value text "Question <position> of <exam size>". It SHALL NOT be focusable.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches the exam's progress bar on question 3 of 12 with 2 answered
- **THEN** it exposes role progressbar with min 0, max 12, now 2 and value text "Question 3 of 12"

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
Finishing SHALL first show a review step listing every question with its number, a snippet, its status ("Answered" or "Unanswered", and "⚑ Flagged") and a short preview of the saved answer. Selecting a question SHALL go back to it with its answer editable. A "Submit exam" button SHALL end the exam and show the marking screen; while the submit is being sent, the screen SHALL show that it is busy. The review step SHALL NOT open with focus on "Submit exam", so a stray Enter can't submit.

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
When marking an answer fails at submit, the exam SHALL stay submitted and the failure SHALL be recorded for that answer, which counts toward no score until marked. The results SHALL show such answers as not marked with the error, and offer a retry that marks only the answers still unmarked, on the marking screen.

#### Scenario: Marker down at submit
- **GIVEN** an exam with two saved free-text answers and a marker that fails
- **WHEN** the exam is submitted
- **THEN** the exam is finished, both answers show as not marked with the marker's error, and the score counts neither

#### Scenario: Retry marking
- **GIVEN** a submitted exam with answers that failed to mark
- **WHEN** the marker works again and the user retries from the results
- **THEN** the marking screen shows only those answers being marked, and the score is updated

### Requirement: Live marking screen
Submitting an exam, from the review step or when its time runs out, SHALL show a marking screen listing every question with its number, a snippet and its state: "Marking…" while its answer is being marked, then its mark (✓ correct, ✗ wrong, ? unsure), or a muted "Not answered" mark (–), not ✗, if it was not answered. The progress bar SHALL fill by the marked answers out of the answered ones ("Marked N of A answers"), with a running tally that counts unanswered questions separately.

#### Scenario: Marking keeps the Exam title
- **WHEN** the marking screen shows
- **THEN** its title is "Exam", with "Marking" under it

#### Scenario: Marks arrive one by one
- **GIVEN** an exam of 3 free-text questions, all answered
- **WHEN** the exam is submitted and the first answer's mark arrives as correct
- **THEN** the marking screen shows question 1 as ✓ and questions 2 and 3 as "Marking…", and the bar is 1/3 filled with "Marked 1 of 3 answers"

#### Scenario: Multiple-choice and unanswered questions resolve at once
- **GIVEN** an exam with an answered multiple-choice question, an unanswered question and an answered free-text question
- **WHEN** the exam is submitted
- **THEN** the marking screen shows the multiple-choice question with its mark and the unanswered question as "Not answered" straight away, and only the free-text question as "Marking…"

#### Scenario: Unanswered question is not shown as wrong
- **GIVEN** a submitted exam of 3 questions with 1 left unanswered
- **WHEN** the marking screen shows
- **THEN** that question shows the "Not answered" mark, not ✗, and the progress text reads out of the 2 answered questions

#### Scenario: Not-answered tally and score
- **GIVEN** a submitted exam of 3 questions with 2 answered correctly and 1 left unanswered
- **WHEN** both answers are marked
- **THEN** the tally shows 2 correct, 0 wrong and 1 not answered, the progress reads "Marked 2 of 2 answers · 1 not answered", and the exam's score is 2 of 3

#### Scenario: Nothing was answered
- **GIVEN** a submitted exam with no question answered
- **WHEN** the marking screen shows
- **THEN** every question shows "Not answered", the progress reads "No answers to mark", and See results can be pressed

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
- **THEN** question 2 shows "Marking…" and then its mark, and no other answer is marked again

#### Scenario: Retry all failed
- **GIVEN** two answers failed to mark
- **WHEN** the user presses Retry all failed
- **THEN** both are marked again

### Requirement: Parallel marking
After submit, multiple-choice answers SHALL be marked at once, and free-text answers SHALL be marked in parallel with at most 3 marker requests in flight at a time across the app. Answers waiting for a free slot SHALL start in first-come, first-served order: when a request finishes, its slot goes to the answer that has waited longest. Each answer SHALL still be marked only once, also when several submits or retries overlap.

#### Scenario: At most three at a time
- **GIVEN** an exam with 5 saved free-text answers and a slow marker
- **WHEN** the exam is submitted
- **THEN** 3 marker requests are in flight at first, and the others start as those finish

#### Scenario: Queued answers start in order
- **GIVEN** an exam with 5 saved free-text answers and a slow marker, with 3 requests in flight and 2 answers waiting
- **WHEN** marker requests finish one by one
- **THEN** the waiting answers start in the order they were queued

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
Marking SHALL continue when the learner leaves the marking screen. Opening the exam again SHALL show the marking screen in its current state: answers marked meanwhile show their marks, answers still being marked show "Marking…" and are not marked twice.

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
With the system setting to reduce motion, the marking screen SHALL play no non-essential animation: marks SHALL appear without animating, "Marking…" SHALL NOT pulse, and the progress bar SHALL change without a transition.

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

### Requirement: Reviewing exam questions after the results
The results screen of a finished exam SHALL offer "Review questions", which SHALL step through every question again, one at a time, with the progress tracker and the question navigator. Each question SHALL show the learner's answer (for multiple choice, the options with the chosen and correct ones marked), the verdict (or "Not answered" if unanswered), any reason, and the correct answer. Previous, Next and Back to results SHALL move around; nothing SHALL be editable.

#### Scenario: Step through a finished exam
- **GIVEN** a finished exam of 3 questions
- **WHEN** the user presses Review questions on its results
- **THEN** "Question 1 of 3" is shown with the learner's answer, the verdict, the reason and the correct answer, and Next shows question 2 the same way

#### Scenario: Jump with the navigator in review
- **GIVEN** the review mode on question 1 of 5
- **WHEN** the user selects question 4 in the navigator
- **THEN** question 4 is shown with its answer, verdict and correct answer

#### Scenario: Unanswered question in review
- **GIVEN** the review mode on a question the learner left unanswered
- **WHEN** it is shown
- **THEN** it shows "Not answered" in place of a verdict, and as its answer

#### Scenario: Review tracker follows the position
- **GIVEN** the review mode of a finished exam of 4 questions, on question 2
- **WHEN** it is shown
- **THEN** the progress bar is filled 2 of 4, whatever number of questions were answered

#### Scenario: No empty reason in review
- **GIVEN** a marked question whose mark has no reason
- **WHEN** it is shown in the results or the review
- **THEN** no Reason row is shown for it

### Requirement: Disputing an exam answer
In the review mode, a marked free-text answer SHALL offer Dispute, which opens the appeal chat with the exam answer as the disputed answer, with its verdict, reason and check results, judged against the check set that marked it. Closing the chat SHALL return to the same question of the review, showing its current mark.

#### Scenario: Dispute a free-text exam answer
- **GIVEN** the review mode on a free-text question marked wrong
- **WHEN** the user presses Dispute
- **THEN** the appeal chat opens showing that exam answer, its verdict and reason as the disputed answer

#### Scenario: Back from the appeal
- **GIVEN** the user disputed question 2 and the appeal changed its verdict to correct
- **WHEN** they close the appeal chat
- **THEN** the review shows question 2 as correct and adjusted

### Requirement: Exam answers that can't be disputed
Multiple-choice answers, unanswered questions, answers not marked yet and questions whose card was deleted SHALL NOT offer Dispute, and an appeal requested for one SHALL fail with a readable message and create no appeal.

#### Scenario: Multiple-choice exam answer
- **GIVEN** the review mode on a multiple-choice question
- **WHEN** it is shown, or an appeal is requested for it
- **THEN** no Dispute action is offered, and the request fails with a message saying multiple-choice answers can't be disputed

#### Scenario: Unanswered question
- **WHEN** an appeal is requested for an unanswered exam question
- **THEN** it fails and no appeal is created

### Requirement: Adjusted exam marks
When an appeal on an exam answer closes with a verdict different from the answer's, that answer's verdict SHALL change to the appeal's, its reason SHALL become the appeal's explanation, the exam's score SHALL be recounted, and the answer and exam SHALL show as adjusted. An appeal that keeps the verdict SHALL leave the verdict, reason and score as they were. Other answers, in this or any other exam, SHALL keep the marks they were given against their check set.

#### Scenario: Verdict changed by an appeal
- **GIVEN** a finished exam scored 1 of 2, whose free-text answer at question 2 was marked wrong
- **WHEN** an appeal on it closes as `marker_misjudged` with final verdict correct
- **THEN** question 2 is correct with the appeal's explanation as its reason, the score is 2 of 2, and the exam is adjusted

#### Scenario: Mark stands
- **WHEN** an appeal on an exam answer closes as `learner_wrong`
- **THEN** the answer's verdict, reason and the exam's score are unchanged and the exam is not adjusted

#### Scenario: Check fix leaves other exams alone
- **GIVEN** two finished exams that asked the same card, both answers marked wrong
- **WHEN** an appeal on the first exam's answer saves a new check set and changes its verdict to correct
- **THEN** the second exam's answer is still wrong and that exam is not adjusted

### Requirement: Adjusted scores are shown
When an appeal changed any verdict of an exam, its score SHALL read as adjusted (e.g. "8 / 10 · adjusted") on the results screen and in the past exams list, and each changed question SHALL be marked adjusted on the results and in the review mode.

#### Scenario: Adjusted score on the results
- **GIVEN** a finished exam of 10 scored 7, where an appeal changed question 4 from wrong to correct
- **WHEN** its results are shown
- **THEN** the score reads "8 / 10 · adjusted" and question 4 is marked adjusted

#### Scenario: Adjusted exam in the list
- **GIVEN** a finished exam of 10 whose score an appeal changed to 8
- **WHEN** the past exams list shows it
- **THEN** it reads "8 / 10 · adjusted"

### Requirement: Disputed exam answer follows a new check set
When an exam appeal saves a new check-set version, the disputed answer SHALL move to that version whether or not its verdict changed. Its stored check results SHALL become its results against the new version from the confirm-time regression run, or none when that run has none, and SHALL NOT stay the old version's.

#### Scenario: New check set with the verdict kept
- **GIVEN** a finished exam answer marked wrong against check-set version 1
- **WHEN** an appeal on it closes as `paraphrase_rejected` with final verdict wrong and saves version 2
- **THEN** the answer's check set is version 2 and its check results are not version 1's results, while its verdict, reason, the exam's score and `adjusted_from` are unchanged and the exam is not adjusted

### Requirement: Disputability is looked up once per exam list
When exams are listed or one exam is opened, whether each finished answer can be disputed SHALL be decided with one lookup of the cards and one lookup of the check sets for the whole call, not one lookup per answer. The outcome SHALL be the same as checking each answer on its own.

#### Scenario: Listing several finished exams
- **GIVEN** 3 finished exams of 5 answers each
- **WHEN** exams are listed
- **THEN** the cards are looked up once and the check sets once for the whole list, and each answer's disputable value is what it was before

### Requirement: Marks explained in words
On the marking screen, the tally's unanswered count SHALL be followed by the words "not answered", so "–" can't read as a minus sign. Every settled mark and every tally item SHALL name its meaning in a tooltip; a failed mark's tooltip SHALL be its marking error when there is one.

#### Scenario: Not-answered tally in words
- **GIVEN** a submitted exam with 2 questions left unanswered
- **WHEN** the marking screen shows
- **THEN** the tally item reads "– 2 not answered" with the tooltip "2 not answered", and each – mark has the tooltip "Not answered"

#### Scenario: Tooltips on the other marks
- **GIVEN** a marking screen with a correct and a wrong answer
- **WHEN** the user hovers the ✓ mark or the ✗ tally item
- **THEN** the tooltips read "correct" and "1 wrong"

### Requirement: Exams keep results of deleted cloze and reverse cards
When the upgrade deletes cloze and reverse cards, every exam that asked one SHALL stay listed and readable with its score, each question's snapshot text, answer, verdict and reason. Appeals on those exam answers SHALL be deleted with the cards' checks. An answer to such a card that was never marked SHALL show that its checks no longer exist.

#### Scenario: Finished exam with a cloze card
- **GIVEN** a finished exam with a cloze card's question and a free card's question, both marked
- **WHEN** the upgrade runs and the exam's results are opened
- **THEN** both questions show their snapshot text, answer and verdict, and the score is unchanged

### Requirement: Exams snapshot the question asked
When an exam starts, the system SHALL choose each free-text question's wording as study does (see **Which question is
asked** in question-variants) and SHALL save the chosen text with the exam. The exam SHALL show, mark and appeal that
saved text, even if the card or its reworded questions change later.

#### Scenario: Exam asks a reworded question
- **GIVEN** a review card with one fresh reworded question, in an exam started with a random source that picks it
- **WHEN** the exam is shown and its answer is marked
- **THEN** the question is the reworded question, and the marker request uses it with the card's checks

#### Scenario: Setting off in an exam
- **GIVEN** a review card with a fresh reworded question and "Use reworded questions" switched off
- **WHEN** exams are started on it repeatedly
- **THEN** its question is always the original
