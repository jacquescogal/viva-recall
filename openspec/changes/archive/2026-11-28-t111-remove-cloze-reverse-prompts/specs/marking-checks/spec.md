## ADDED Requirements

### Requirement: Agent prompts name no removed card types
No agent prompt SHALL describe cloze or reverse cards. Every system prompt, user message and feedback message built for the generator, appeal agent, repair assistant, question rework chat, multiple-choice option suggestions and notes-to-cards SHALL contain neither "cloze", the word "gap" (or "gaps"), nor "reverse card", in any letter case. The generator's message SHALL be the plain question and answer key message for every card.

#### Scenario: No prompt mentions cloze, gaps or reverse cards
- **WHEN** every agent's system prompt, user message and feedback message is built for a sample card
- **THEN** none contains "cloze", the word "gap" or "gaps", or "reverse card", in any letter case

#### Scenario: Every card gets the plain generator message
- **GIVEN** a queued free-text card with question "Q?" and answer "A."
- **WHEN** its checks are generated
- **THEN** the generator's message is the question and the answer key only, with nothing before them

### Requirement: Prompt versions
Each agent prompt SHALL have a version string. When a prompt's text changes, its version SHALL change to a new string not used before. Every generated check set SHALL record the generator prompt version current when it was written. No marking, gate or calibration behaviour SHALL depend on comparing prompt versions.

#### Scenario: A changed prompt has a new version
- **GIVEN** an agent prompt whose text is changed
- **WHEN** its version is read
- **THEN** it is a string no earlier version of that prompt used, and prompts whose text did not change keep their versions

#### Scenario: Generated check set records the version
- **GIVEN** a queued free-text card
- **WHEN** its checks are generated
- **THEN** the stored check set carries the current generator prompt version

## MODIFIED Requirements

### Requirement: Agents see images as descriptions
The generator, appeal agent, repair assistant, question rework chat, multiple-choice option suggestions and notes-to-cards SHALL receive the model-text view of all card text they are given (question, answer key, exam question, options, notes, settled and test answers): images as "[Image: alt]", maths unchanged. No media hash SHALL be sent to them.

#### Scenario: Maths in the answer reaches the generator unchanged
- **GIVEN** a queued card whose answer is "The roots are $x = \pm 2$"
- **WHEN** its checks are generated
- **THEN** the generator's message contains "The roots are $x = \pm 2$" exactly, and the stored check set carries the current generator prompt version

#### Scenario: Image in a question
- **GIVEN** a card whose question contains "![heart](media:<64-hex hash>)"
- **WHEN** its checks are generated
- **THEN** the generator's message shows "[Image: heart]" in its place and contains no media hash

#### Scenario: Image in an appeal
- **GIVEN** a card whose answer key contains an image reference with alt "graph"
- **WHEN** the appeal agent's context is built
- **THEN** it contains "[Image: graph]" and no media hash

### Requirement: Images kept in proposed rewrites
When an appeal proposal or a repair or question rework option proposes a new question or answer containing an "[Image: alt]" description of an image in that same field's current text, the system SHALL put the image's reference back, so accepting it keeps the image. Only references read as images count (not ones in code or maths), and an image never moves from one field into another.

#### Scenario: Rewritten question keeps its image
- **GIVEN** a card whose question is "Name the chamber marked A ![diagram](media:<64-hex hash>)"
- **WHEN** the repair assistant offers a rewrite "Which heart chamber is marked A? [Image: diagram]"
- **THEN** the stored option's new question is "Which heart chamber is marked A? ![diagram](media:<64-hex hash>)"

#### Scenario: Answer image stays out of a rewritten question
- **GIVEN** a card whose answer, not its question, holds an image with alt "graph"
- **WHEN** the repair assistant offers a question rewrite containing "[Image: graph]"
- **THEN** the stored new question keeps "[Image: graph]" as text

#### Scenario: Answer fix keeps the answer's image
- **GIVEN** a card whose answer holds an image with alt "chest"
- **WHEN** the repair assistant offers a corrected answer containing "[Image: chest]"
- **THEN** the stored option's new answer holds that image's reference in its place

## REMOVED Requirements

### Requirement: Generator message for cloze cards
**Reason**: Cloze cards no longer exist (R-040), so the generator has no cloze message; every card gets the plain question and answer key message, and the prompt version recording moves to "Prompt versions".
**Migration**: None.

### Requirement: Quality warnings on cloze cards
**Reason**: Cloze cards no longer exist (R-040), so there is no cloze quality rule; every card's quality warnings follow the generator's standalone criteria.
**Migration**: None.
