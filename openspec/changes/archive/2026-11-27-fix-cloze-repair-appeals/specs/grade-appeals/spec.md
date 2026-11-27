## ADDED Requirements

### Requirement: Answer key fixes on cloze cards
Confirming an `answer_key_wrong` outcome on a cloze card SHALL split the new answer on "; " and, when it has exactly one part per hidden span of the note's passage, replace the spans' texts in order, keeping any hints, and save the passage through the note's cloze edit, so the note and its cards stay in step and changed cards regenerate. Otherwise the outcome SHALL be refused: sent back to the agent as invalid, and refused at confirm with nothing changed.

#### Scenario: Answer key corrected on a cloze card
- **GIVEN** a cloze card whose note's passage is "{{c1::Rate hikes::cause}} slow inflation."
- **WHEN** the user confirms an `answer_key_wrong` proposal with new answer "Interest rate rises"
- **THEN** the note's passage is "{{c1::Interest rate rises::cause}} slow inflation.", the card's answer is "Interest rate rises", and its checks are regenerated

#### Scenario: Several hidden spans replaced in order
- **GIVEN** a cloze card whose passage is "{{c1::Rate hikes}} slow {{c1::inflation}}."
- **WHEN** an `answer_key_wrong` proposal with new answer "Rate rises; price growth" is confirmed
- **THEN** the passage is "{{c1::Rate rises}} slow {{c1::price growth}}."

#### Scenario: Mismatched answer refused
- **GIVEN** a cloze card whose passage has two hidden spans
- **WHEN** the appeal agent proposes `answer_key_wrong` with a one-part new answer
- **THEN** the proposal is sent back as invalid, and confirming a stored one is refused with the passage unchanged
