# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Reviewing exam questions after the results
The results screen of a finished exam SHALL offer "Review questions", which SHALL step through every question again, one at a time, with the progress tracker and the question navigator. Each question SHALL show the learner's answer (for multiple choice, the options with the chosen and correct ones marked), the verdict and reason, and the correct answer. Previous, Next and Back to results SHALL move around; nothing SHALL be editable.

#### Scenario: Step through a finished exam
- **GIVEN** a finished exam of 3 questions
- **WHEN** the user presses Review questions on its results
- **THEN** "Question 1 of 3" is shown with the learner's answer, the verdict, the reason and the correct answer, and Next shows question 2 the same way

#### Scenario: Jump with the navigator in review
- **GIVEN** the review mode on question 1 of 5
- **WHEN** the user selects question 4 in the navigator
- **THEN** question 4 is shown with its answer, verdict and correct answer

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
When an appeal on an exam answer closes with a verdict different from the answer's, that answer's verdict SHALL change to the appeal's, its reason SHALL become the appeal's explanation, the exam's score SHALL be recounted, and the answer and exam SHALL show as adjusted. An appeal that keeps the verdict SHALL leave the exam unchanged. Other answers, in this or any other exam, SHALL keep the marks they were given against their check set.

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
