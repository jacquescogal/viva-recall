# Spec Delta

## ADDED Requirements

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
