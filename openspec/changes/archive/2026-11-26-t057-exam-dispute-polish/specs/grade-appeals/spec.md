## MODIFIED Requirements

### Requirement: Appeal agent context
The appeal agent SHALL receive the card's question and answer key, the check set used to mark the disputed answer (labelled as the check set used for marking, with its version), the learner's answer, every check's probability and band, the verdict and its reason, the card's regression bank, and the card's past appeal outcomes. The agent SHALL treat the card's answer key as the authority on what is correct, not how persuasive the user's argument is.

#### Scenario: Persuasive but wrong argument
- **WHEN** the user argues their answer is right but it contradicts the card's answer key
- **THEN** the agent explains, quoting the answer key, why the mark stands

#### Scenario: Check set labelled as the one used for marking
- **WHEN** an appeal on a study mark or an exam answer sends a message
- **THEN** the agent's context labels the check set "Check set used for marking (version N)", where N is the version that marked the disputed answer

### Requirement: Exam appeals run like study appeals
An appeal on an exam answer SHALL run as a study appeal does: the agent receives the card, the check set that marked the answer, the exam answer with its verdict, reason and check results, the regression bank and past appeals, and it ends with one of the seven outcomes, gated and confirmed as in study. The agent's context SHALL show the question as it was asked in the exam and, when the card's question has been edited since, the card's current question too.

#### Scenario: Agent sees the exam answer
- **WHEN** the learner sends a message in an appeal on an exam answer
- **THEN** the agent's context holds the exam answer, its verdict and reason, its check results and the check set that marked it

#### Scenario: Card question edited after the exam
- **GIVEN** an exam answer whose card's question was edited after the exam
- **WHEN** an appeal on it sends a message
- **THEN** the agent's context shows the question as asked in the exam, labelled as such, and the card's current question

#### Scenario: Card question unchanged
- **GIVEN** an exam answer whose card's question is unchanged since the exam
- **WHEN** an appeal on it sends a message
- **THEN** the agent's context shows the question as asked in the exam once, with no separate current question

### Requirement: Appeal record
Each appeal SHALL be stored with what it disputes (its mark ID, or the exam and question position for an exam answer), the chat transcript, the outcome proposal, the confirmed `fix_type`, the old and new check-set versions (if they changed), and timestamps. Appeals on a card's exam answers SHALL show in the card's appeal history with its other appeals, and each appeal in that history SHALL say whether it came from an exam or from study.

#### Scenario: Review past appeals
- **WHEN** the user opens a card's appeal history
- **THEN** each appeal shows its outcome, transcript, and any check-version change

#### Scenario: Exam appeal in the card's history
- **GIVEN** a closed appeal on an exam answer for a card
- **WHEN** the user opens that card's appeal history
- **THEN** the appeal is listed with its outcome

#### Scenario: Exam and study appeals are labelled
- **GIVEN** a card with one appeal on a study mark and one on an exam answer
- **WHEN** the card's Appeals tab is shown
- **THEN** the exam appeal's source reads Exam and the other's reads Study
