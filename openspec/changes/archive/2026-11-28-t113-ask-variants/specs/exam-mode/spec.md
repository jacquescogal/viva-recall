## ADDED Requirements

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
