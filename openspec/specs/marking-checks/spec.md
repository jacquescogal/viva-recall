# marking-checks

## Purpose

The versioned check-set format (key points with any-of groups, misconceptions, off-target checks, rule, test answers, warnings), the regression bank and Run checks.

## Requirements

### Requirement: Check set schema
Each card's checks SHALL be stored as a versioned check set containing:
- `key_points`: 1–6 checks that together define a correct answer
- `misconceptions`: 0–4 checks, each with a `why_wrong` feedback sentence
- `off_target`: 0–2 checks
- a `rule`
- `test_answers`: 3–5 entries

Each check SHALL have:
- an `id`
- `instructions`: one yes/no question about `learner_answer`
- `criteria.true` and `criteria.false`: concrete situations

#### Scenario: Valid check set
- **WHEN** a generated check set is validated
- **THEN** it is accepted only if every field above is present and well-formed

### Requirement: Rule with any-of groups
The rule SHALL be a list of groups. Each group SHALL list one or more key-point IDs, and a group passes when ANY of its checks pass. The rule SHALL also have a `min_groups` count (default: all groups). An answer meets the rule when at least `min_groups` groups pass. Every key point SHALL belong to exactly one group.

#### Scenario: Alternative check satisfies a group
- **WHEN** the rule is `[{any_of:[kp1]}, {any_of:[kp2a, kp2b]}]` and the answer passes kp1 and kp2b
- **THEN** the rule is met

#### Scenario: Any 2 of 3
- **WHEN** the rule has three single-check groups with `min_groups: 2` and the answer passes two of them
- **THEN** the rule is met

### Requirement: Accuracy warnings
The generator SHALL report a likely factual error in the user's answer as an `accuracy_warnings` entry that states the error and the likely correct fact. It SHALL NOT change the checks to match its own view; the user's answer stays the authority until the user changes it.

#### Scenario: Wrong answer key
- **WHEN** the card asks "Is Pluto a planet?" with the answer "Yes"
- **THEN** the checks still treat "Pluto is a planet" as correct, and `accuracy_warnings` notes that Pluto has been classified as a dwarf planet since 2006

### Requirement: Generator grounds checks in the user's answer
The check generator SHALL write checks from the card's question and the user's answer. Every key point SHALL be stated in, or follow directly from, the user's answer. Checks SHALL follow these writing rules:
- one judgment per check
- no negations
- no counting
- no references to other checks or to "the answer key"
- `true` criteria SHALL say that any wording is fine and give an example paraphrase
- `false` criteria SHALL describe a specific near-miss

#### Scenario: Key point outside the user's answer
- **WHEN** validation finds a key point the generator flagged as not grounded in the user's answer
- **THEN** the check set is rejected and regenerated

### Requirement: Generator output validation and repair
The system SHALL validate generator output against the schema and check that every ID in the rule refers to an existing key point. On failure it SHALL retry once, sending the validation errors back to the generator.

#### Scenario: Rule references a missing ID
- **WHEN** the rule references `kp4` but there is no such key point
- **THEN** validation fails and the generator is asked to repair its output once

### Requirement: Seeded test answers
Each check set SHALL include 3–5 test answers, each with its expected verdict. They SHALL include at least one correct answer worded differently from the key points and one answer containing a misconception. They SHALL include an incomplete answer only when a correct answer needs two or more rule groups; a single-fact card has nothing to leave out. Seeded test answers SHALL become the first entries in the card's regression bank.

#### Scenario: Single-fact card
- **WHEN** a generated check set has one rule group and no incomplete test answer
- **THEN** it passes validation

#### Scenario: Seeding the bank
- **WHEN** a check set is generated and validated
- **THEN** its test answers are stored as regression-bank entries with source `seeded`

### Requirement: Check versioning
Every change to a card's checks or rule SHALL create a new, immutable check-set version. The version records its parent version, author (`generator`, `user`, or `appeal_agent`), and `fix_type` if there is one. The card SHALL point to its active version.

#### Scenario: User edits a check
- **WHEN** the user saves an edited `criteria.true` on kp2
- **THEN** a new version is created with author `user`, the previous version is kept, and the card points to the new version

### Requirement: Regression bank gate
Before a new check-set version becomes active, the system SHALL mark every regression-bank entry for that card with the new version. It SHALL show each entry whose verdict changed. If any entry now disagrees with its expected verdict, the system SHALL block activation unless the user explicitly chooses "Save anyway". Saving anyway SHALL be recorded on the version.

#### Scenario: Edit lets a misconception through
- **WHEN** an edit causes the seeded misconception answer to be marked `correct`
- **THEN** the diff shows "misconception-1: now correct (expected wrong)" and the version is not activated unless the user chooses Save anyway

#### Scenario: Clean edit
- **WHEN** every regression-bank entry keeps its expected verdict under the new version
- **THEN** the new version becomes active

### Requirement: Viewing and editing checks
The system SHALL show a card's checks, rule, and regression bank, and SHALL let the user:
- edit, add, or remove checks
- move key points between any-of groups
- add a regression-bank entry with an expected verdict

#### Scenario: Add a bank entry
- **WHEN** the user adds the answer "loans cost more so folks buy less" with expected verdict `correct`
- **THEN** the entry is stored with source `user` and is included in future regression runs

### Requirement: Run checks tool
The system SHALL provide a Run checks action that marks any sample answer against a chosen check-set version (active or draft). It SHALL show each check's probability, band, the rule outcome, and the final verdict. Run checks SHALL NOT change any FSRS state or mark history.

#### Scenario: Preview a draft
- **WHEN** the user runs checks on a sample answer against an unsaved draft
- **THEN** per-check probabilities and the resulting verdict are shown and nothing is saved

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

### Requirement: Image and maths note in agent prompts
Each agent prompt that receives card text (generator, appeal, repair, question rework, multiple-choice options, notes-to-cards) SHALL say that images appear only as a description in the form "[Image: …]" and that maths is written in LaTeX between $ signs. Changing a prompt SHALL bump its version.

#### Scenario: Prompts carry the note
- **WHEN** each of these prompts is built
- **THEN** it contains the image and maths note, and its version differs from the version before this change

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

### Requirement: Image-only answers are self-marked
When a card's answer has no text, code or maths outside its image references, the system SHALL NOT send it to the generator. It SHALL switch the card to self-marking, clear any active check set written for earlier text, make it ready with the reason "This answer is an image, so you mark it yourself", and schedule it. The card page SHALL show that reason.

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
- **WHEN** it is regenerated, the learner later unticks self-marking and presses Regenerate checks
- **THEN** its old checks are no longer active, and it is queued again and self-marked again without a generator call

#### Scenario: Card page shows the reason
- **GIVEN** a ready, self-marked card with the reason "This answer is an image, so you mark it yourself"
- **WHEN** the card page is opened
- **THEN** the reason is shown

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

### Requirement: Copy instruction only where images are restored
Only the agent prompts whose output can get image references back (generator, appeal, repair, question rework) SHALL ask the agent to copy an image's "[Image: …]" description exactly. The notes-to-cards and multiple-choice options prompts SHALL carry the image and maths note without that instruction.

#### Scenario: No copy instruction where images are not restored
- **WHEN** the notes-to-cards and multiple-choice options system prompts are built
- **THEN** each says images appear as "[Image: …]" descriptions and maths as LaTeX, neither asks to copy an "[Image: …]" description, and both prompt versions differ from the versions before this change

### Requirement: Self-marked image answer regains text
When the answer of a card that still carries the reason "This answer is an image, so you mark it yourself" is edited to hold text again, the system SHALL turn self-marking off and queue the card for check generation. A card the learner chose to self-mark SHALL keep self-marking when edited.

#### Scenario: Image-only answer regains text
- **GIVEN** a card self-marked with the reason "This answer is an image, so you mark it yourself"
- **WHEN** its answer is edited to "The mitral valve" followed by the image
- **THEN** self-marking is off, and the card is queued and its checks are generated

#### Scenario: Learner's own self-marking is kept
- **GIVEN** a card the learner set to self-marking, without the image-only reason
- **WHEN** its answer is edited
- **THEN** self-marking stays on
