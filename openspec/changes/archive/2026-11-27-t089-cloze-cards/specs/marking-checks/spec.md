## ADDED Requirements

### Requirement: Generator message for cloze cards
When checks are generated for a card of a cloze note, the generator's message SHALL say that the question is a passage with a gap and that the answer key is the text that fills it: key points SHALL come from the hidden text, and misconceptions SHALL be plausible wrong fill-ins. Other cards SHALL get the plain question and answer key message. Every generated check set SHALL record the current generator prompt version.

#### Scenario: Cloze card generation
- **GIVEN** a queued card of a cloze note
- **WHEN** its checks are generated
- **THEN** the generator's message marks the question as a gap passage, and the stored check set carries the current prompt version

#### Scenario: Standalone card generation
- **GIVEN** a queued standalone free-text card
- **WHEN** its checks are generated
- **THEN** the generator's message does not mention a gap passage
