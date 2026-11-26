## ADDED Requirements

### Requirement: Multiple-choice drafts from notes
A multiple-choice draft made from notes SHALL have a question, one correct answer and wrong options so that the total equals the configured default number of options (2–4). Options SHALL be non-blank, at most 2,000 characters and distinct ignoring case, and no wrong option SHALL equal the answer; a reply breaking these rules SHALL be treated as invalid output.

#### Scenario: Configured option count
- **WHEN** the default number of options is 3 and the user generates Multiple choice drafts
- **THEN** each draft has a question, the correct answer and 2 wrong options

#### Scenario: Wrong number of options
- **WHEN** the generator returns a multiple-choice draft with a different number of wrong options than asked for
- **THEN** the reply is treated as invalid output

### Requirement: Keeping a multiple-choice draft
Keeping a multiple-choice draft SHALL save it as edited through the normal multiple-choice create path, with the answer marked correct, so it saves like a hand-written multiple-choice card and needs no generated checks. A draft failing the multiple-choice option rules SHALL NOT be kept and SHALL show why.

#### Scenario: Edit and keep a multiple-choice draft
- **WHEN** the user edits a wrong option of a multiple-choice draft and presses Keep
- **THEN** a multiple-choice card is created in the chosen deck with the edited options and the answer as the correct option

#### Scenario: Repeated option in a draft
- **WHEN** the user edits a wrong option to match the answer
- **THEN** Keep is disabled and the draft shows the repeated-option error
