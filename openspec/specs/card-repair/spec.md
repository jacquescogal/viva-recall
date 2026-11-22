# card-repair

## Purpose

The "Fix with assistant" chat that explains why a card is flagged or failed and applies one-click fixes the user chooses.

## Requirements

### Requirement: Fix with assistant
Every card in `needs_attention` or `failed` SHALL offer a "Fix with assistant" action. It SHALL open a repair chat for that card, which uses the appeal agent's configured model and key.

#### Scenario: Open from a flagged card
- **WHEN** the user clicks "Fix with assistant" on a needs-attention card
- **THEN** a repair chat opens and the assistant's first message arrives without the user typing anything

### Requirement: Repair context
The assistant SHALL receive:
- the card's question and answer, its status and reason
- the active check set, including quality and accuracy warnings
- the latest markability run: each test answer, its expected and actual verdict, and every check's probability
- the user's own regression-bank entries
- for failed cards, the generation error

#### Scenario: Diagnosis names the failing answer in plain words
- **WHEN** a card is flagged because a test answer left the marker unsure on mc1
- **THEN** the assistant's first message describes that test answer and what mc1 checks in plain language, not only the check id

### Requirement: Plain-language diagnosis with one-click options
The assistant's messages SHALL explain the problem without requiring the user to read the checks. Each message that proposes fixes SHALL end with 1–4 options. Each option has a short label, an explanation, and one action:
- `correct_answer` (new answer)
- `rewrite_question` (new question, optional new answer)
- `edit_checks` (full replacement check set, including test answers)
- `keep_answer` (the user confirms their answer; accuracy warnings are cleared)
- `regenerate`
- `manual_marking`

The assistant MAY say the user's answer looks factually wrong, but SHALL present changing it as an option, never apply it.

#### Scenario: Wrong answer key
- **WHEN** the card's accuracy warning says Pluto is a dwarf planet
- **THEN** the options include `correct_answer` with a corrected answer and `keep_answer`

### Requirement: Applying an option
Nothing SHALL change until the user clicks an option. Applying SHALL work as follows:
- `correct_answer` and `rewrite_question` update the card (keeping the schedule) and regenerate its checks.
- `regenerate` regenerates the checks.
- `manual_marking` turns manual marking on.
- `keep_answer` saves a new check-set version with the accuracy warnings cleared, then reruns the markability test.
- `edit_checks` first marks the user's own (non-seeded) bank entries under the new check set. It is blocked if any verdict flips, unless the user chooses "Apply anyway". It then saves a new version, replaces the seeded test answers with the option's test answers, and reruns the markability test.

The chat SHALL show the card's new status after applying.

#### Scenario: Replace a bad test answer
- **WHEN** the user applies an `edit_checks` option whose test answers drop a contrived incomplete answer
- **THEN** a new check-set version is saved, the seeded bank holds the new test answers, the markability test reruns, and the card becomes `ready` if it passes

#### Scenario: Option invalid
- **WHEN** an `edit_checks` option's check set fails validation
- **THEN** the option is not shown as clickable, and the assistant is asked to correct it (at most twice)

### Requirement: Repair record
Each repair session SHALL be stored with the card, the check-set version it started from, the transcript, the last options offered, the applied action, and timestamps.

#### Scenario: Session persists
- **WHEN** the user closes the repair chat without applying anything and reopens it
- **THEN** the previous transcript and options are shown
