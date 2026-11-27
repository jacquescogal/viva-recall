## ADDED Requirements

### Requirement: Agents see images as descriptions
The generator, appeal agent, repair assistant, question rework chat, multiple-choice option suggestions and notes-to-cards SHALL receive the model-text view of all card text they are given (question, answer key, exam question, options, notes, a cloze note's passage and extra, settled and test answers): images as "[Image: alt]", maths unchanged. A cloze card's derived question and answer SHALL be converted too. No media hash SHALL be sent to them.

#### Scenario: Maths in the answer reaches the generator unchanged
- **GIVEN** a queued card whose answer is "The roots are $x = \pm 2$"
- **WHEN** its checks are generated
- **THEN** the generator's message contains "The roots are $x = \pm 2$" exactly, and the stored check set carries the current generator prompt version

#### Scenario: Image in a cloze passage
- **GIVEN** a cloze card whose derived question contains "![heart](media:<64-hex hash>)"
- **WHEN** its checks are generated
- **THEN** the generator's message shows "[Image: heart]" in its place and contains no media hash

#### Scenario: Image in an appeal
- **GIVEN** a card whose answer key contains an image reference with alt "graph"
- **WHEN** the appeal agent's context is built
- **THEN** it contains "[Image: graph]" and no media hash

### Requirement: Image and maths note in agent prompts
Each agent prompt that receives card text (generator, appeal, repair, question rework, multiple-choice options, notes-to-cards) SHALL say that images appear only as a description in the form "[Image: …]" and that maths is written in LaTeX between $ signs. Changing a prompt SHALL bump its version.

#### Scenario: Prompts carry the note
- **WHEN** each of these prompts is built
- **THEN** it contains the image and maths note, and its version differs from the version before this change

### Requirement: Images kept in proposed rewrites
When an appeal proposal or a repair or question rework option proposes a new question, answer or cloze passage containing an "[Image: alt]" description of an image in that same field's current text, the system SHALL put the image's reference back, so accepting it keeps the image. Only references read as images count (not ones in code or maths), and an image never moves from one field into another.

#### Scenario: Rewritten question keeps its image
- **GIVEN** a card whose question is "Name the chamber marked A ![diagram](media:<64-hex hash>)"
- **WHEN** the repair assistant offers a rewrite "Which heart chamber is marked A? [Image: diagram]"
- **THEN** the stored option's new question is "Which heart chamber is marked A? ![diagram](media:<64-hex hash>)"

#### Scenario: Answer image stays out of a rewritten question
- **GIVEN** a card whose answer, not its question, holds an image with alt "graph"
- **WHEN** the repair assistant offers a question rewrite containing "[Image: graph]"
- **THEN** the stored new question keeps "[Image: graph]" as text

#### Scenario: Passage fix keeps the passage's image
- **GIVEN** a cloze card whose passage holds an image with alt "chest"
- **WHEN** the repair assistant offers a new passage containing "[Image: chest]"
- **THEN** the stored new passage holds that image's reference in its place

### Requirement: Image-only answers are self-marked
When a card's answer has no text, code or maths outside its image references, the system SHALL NOT send it to the generator. It SHALL switch the card to manual marking, clear any active check set written for earlier text, make it ready with the reason "This answer is an image, so you mark it yourself", and schedule it. The card page SHALL show that reason.

#### Scenario: Answer is only an image
- **GIVEN** a card whose answer is "![mitral valve](media:<64-hex hash>)"
- **WHEN** it is queued for generation
- **THEN** no generator call is made, and the card is ready, self-marked, with the reason "This answer is an image, so you mark it yourself"

#### Scenario: Answer with an image and text
- **GIVEN** a card whose answer is "The mitral valve ![mitral valve](media:<64-hex hash>)"
- **WHEN** it is queued for generation
- **THEN** the generator is called with "The mitral valve [Image: mitral valve]" as the answer key

#### Scenario: Answer edited to only an image
- **GIVEN** a card with active checks whose answer is edited to only an image
- **WHEN** it is regenerated and the learner later unticks manual marking
- **THEN** its old checks are no longer active, and it is queued again and self-marked again without a generator call

#### Scenario: Card page shows the reason
- **GIVEN** a ready, self-marked card with the reason "This answer is an image, so you mark it yourself"
- **WHEN** the card page is opened
- **THEN** the reason is shown
