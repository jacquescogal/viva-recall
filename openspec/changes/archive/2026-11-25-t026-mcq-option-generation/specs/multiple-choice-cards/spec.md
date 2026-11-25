## ADDED Requirements

### Requirement: Suggest multiple-choice options
The system SHALL let the user ask the generator agent to fill the empty option slots of a multiple-choice draft from its question, an optional answer, the wrong options already written, and the number of empty slots. The result SHALL hold the answer separately from the newly generated wrong options. The answer SHALL be the user's answer when one was given; otherwise it SHALL be generated and use one of the slots. Generating options SHALL NOT save or change any card.

#### Scenario: Fill wrong options for a given answer
- **WHEN** the user asks for options for "Which planet is largest?" with answer "Jupiter", wrong option "Mars" and 2 empty slots, and the model replies with " Saturn " and "Neptune"
- **THEN** the result's answer is "Jupiter" and its wrong options are "Saturn" and "Neptune", trimmed

#### Scenario: Generate the answer too
- **WHEN** the user asks for options with only a question and 2 empty slots, and the model replies with an answer and one wrong option
- **THEN** the result's answer is the generated answer and its wrong options are the one generated wrong option

#### Scenario: Nothing is saved
- **WHEN** options are generated for a draft
- **THEN** no card is created or changed

#### Scenario: Live generation
- **WHEN** the opt-in live test runs with live credentials and a question-only request
- **THEN** the generator returns a plausible answer and distinct wrong options different from it

### Requirement: Option suggestion requests are checked
A request to suggest options SHALL have a non-blank question and at least one empty slot, and its filled options plus empty slots SHALL total at most 4. Options already written SHALL NOT be blank, repeated ignoring letter case, or equal to the answer. A request breaking these rules SHALL be refused with a readable message naming the problem, without asking the model.

#### Scenario: Too many options for authoring
- **WHEN** the user asks for 2 slots with an answer and 2 wrong options already written
- **THEN** the request fails with a message saying at most 4 options are allowed, and the model is not asked

#### Scenario: Blank question
- **WHEN** the user asks for options with a question that is only spaces
- **THEN** the request fails with a message asking for a question, and the model is not asked

### Requirement: Generated options are checked
Generated options SHALL be trimmed and SHALL be non-blank, unique ignoring letter case, different from the answer and from every option already written, and exactly as many as the empty slots need. When the model's reply breaks a rule, the system SHALL ask once more, sending the problems found, and SHALL use the second reply if it is valid. When the second reply is also invalid, the request SHALL fail with a readable message naming the problems.

#### Scenario: Duplicate fixed on retry
- **WHEN** the model's first reply repeats the answer or an option already written, and its second reply is valid
- **THEN** the system retries once with the problems found and returns the second reply's options

#### Scenario: Invalid twice
- **WHEN** both of the model's replies break the rules
- **THEN** the request fails with a readable message naming the problems

### Requirement: Unclear questions are declined
The generator agent SHALL be able to decline when a question is too unclear to answer or to write alternatives for. A declined request SHALL fail with a readable message saying the question is too unclear, including the model's reason, SHALL NOT be retried, and SHALL save nothing.

#### Scenario: Model declines an unclear question
- **WHEN** the model declines because the question is unclear
- **THEN** the call fails with a message saying the question is too unclear to suggest options, with the model's reason, and nothing is saved
