# Spec Delta

## MODIFIED Requirements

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
Finishing SHALL first show a review step listing every question with its number, a snippet, its status (answered or unanswered, and flagged) and a short preview of the saved answer. Selecting a question SHALL go back to it with its answer editable. A "Submit exam" button SHALL end the exam and show the results; while marking runs, the screen SHALL show that it is busy. The review step SHALL NOT open with focus on "Submit exam", so a stray Enter can't submit.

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

#### Scenario: Enter after the last answer does not submit
- **GIVEN** one question is unanswered and none is flagged
- **WHEN** the user saves the last answer with Enter and presses Enter again
- **THEN** the review step is shown and the exam is not submitted
