## MODIFIED Requirements

### Requirement: Live marking screen
Submitting an exam, from the review step or when its time runs out, SHALL show a marking screen listing every question with its number, a snippet and its state: "marking…" while its answer is being marked, then its mark (✓ correct, ✗ wrong, ? unsure), or a muted "not answered" mark (–), not ✗, if it was not answered. The progress bar SHALL fill by the marked answers out of the answered ones ("N of A answers marked"), with a running tally that counts unanswered questions separately.

#### Scenario: Marks arrive one by one
- **GIVEN** an exam of 3 free-text questions, all answered
- **WHEN** the exam is submitted and the first answer's mark arrives as correct
- **THEN** the marking screen shows question 1 as ✓ and questions 2 and 3 as "marking…", and the bar is 1/3 filled with "1 of 3 answers marked"

#### Scenario: Multiple-choice and unanswered questions resolve at once
- **GIVEN** an exam with an answered multiple-choice question, an unanswered question and an answered free-text question
- **WHEN** the exam is submitted
- **THEN** the marking screen shows the multiple-choice question with its mark and the unanswered question as "not answered" straight away, and only the free-text question as "marking…"

#### Scenario: Unanswered question is not shown as wrong
- **GIVEN** a submitted exam of 3 questions with 1 left unanswered
- **WHEN** the marking screen shows
- **THEN** that question shows the "not answered" mark, not ✗, and the progress text reads out of the 2 answered questions

#### Scenario: Not-answered tally and score
- **GIVEN** a submitted exam of 3 questions with 2 answered correctly and 1 left unanswered
- **WHEN** both answers are marked
- **THEN** the tally shows 2 correct, 0 wrong and 1 not answered, the progress reads "2 of 2 answers marked", and the exam's score is 2 of 3

#### Scenario: Nothing was answered
- **GIVEN** a submitted exam with no question answered
- **WHEN** the marking screen shows
- **THEN** every question shows "not answered", the progress reads "No answers to mark", and See results can be pressed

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

### Requirement: Exam results screen
The results screen SHALL show the exam's score out of its size, its date, its decks ("All decks" when none were chosen), and for each question the question, the learner's answer ("not answered" when there is none), the correct answer, the verdict and the reason. An unanswered question SHALL show a muted "not answered" badge in place of the verdict, here and when reviewing the questions, and SHALL still count as wrong in the score. Questions flagged to come back to SHALL be marked as flagged.

#### Scenario: Results of an exam with an unanswered question
- **GIVEN** a finished exam of 3 with 2 answers, 1 correct
- **WHEN** its results are shown
- **THEN** the score reads 1 / 3 and the unanswered question shows "not answered" as the answer, a muted "not answered" badge instead of a wrong verdict, and the correct answer

#### Scenario: Reviewing an unanswered question
- **GIVEN** a finished exam of 2 with 1 question left unanswered
- **WHEN** the learner reviews that question from the results
- **THEN** it shows a muted "not answered" badge, not wrong, and the score still reads 1 / 2 with the unanswered question counted as wrong

#### Scenario: Flagged question in the results
- **GIVEN** a finished exam where question 2 was flagged
- **WHEN** its results are shown
- **THEN** question 2 shows a flagged mark
