## MODIFIED Requirements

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

### Requirement: Reviewing exam questions after the results
The results screen of a finished exam SHALL offer "Review questions", which SHALL step through every question again, one at a time, with the progress tracker and the question navigator. Each question SHALL show the learner's answer (for multiple choice, the options with the chosen and correct ones marked), the verdict (or "not answered" for an unanswered question) and reason, and the correct answer. Previous, Next and Back to results SHALL move around; nothing SHALL be editable.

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
- **THEN** it shows "not answered" in place of a verdict, and as its answer

## ADDED Requirements

### Requirement: Marks explained in words
On the marking screen, the tally's unanswered count SHALL be followed by the words "not answered", so "–" can't read as a minus sign. Every settled mark and every tally item SHALL name its meaning in a tooltip; a failed mark's tooltip SHALL be its marking error when there is one.

#### Scenario: Not-answered tally in words
- **GIVEN** a submitted exam with 2 questions left unanswered
- **WHEN** the marking screen shows
- **THEN** the tally item reads "– 2 not answered" with the tooltip "2 not answered", and each – mark has the tooltip "not answered"

#### Scenario: Tooltips on the other marks
- **GIVEN** a marking screen with a correct and a wrong answer
- **WHEN** the user hovers the ✓ mark or the ✗ tally item
- **THEN** the tooltips read "correct" and "1 wrong"
