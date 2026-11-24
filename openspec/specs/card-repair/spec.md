# card-repair

## Purpose

The "Fix with assistant" chat that explains why a card is flagged or failed and applies one-click fixes the user chooses.

## Requirements

### Requirement: Fix with assistant
Every card in `needs_attention` or `failed` SHALL offer a "Fix with assistant" action. It SHALL open a repair chat for that card, which uses the appeal agent's configured model and key.

#### Scenario: Open from a flagged card
- **WHEN** the user clicks "Fix with assistant" on a needs-attention card
- **THEN** a repair chat opens and the assistant's first message arrives without the user typing anything

### Requirement: Repair pane layout
The chat SHALL open as a pane docked to the right of the card detail screen. The card header, tab bar and tab content SHALL stay in place, so the checks remain visible while chatting. When the window is too narrow for both columns, the pane SHALL open as an overlay drawer from the right instead. The chat's message list SHALL scroll within the pane, and the input SHALL stay pinned to its bottom.

#### Scenario: Tab bar stays put
- **WHEN** the repair pane opens on a wide window
- **THEN** it appears to the right of the card, and the tab bar and checks keep their position

#### Scenario: Narrow window
- **WHEN** the repair pane opens and the window is too narrow for two columns
- **THEN** it opens as an overlay drawer from the right that can be closed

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

#### Scenario: Wrong answer key
- **WHEN** the card's accuracy warning says Pluto is a dwarf planet
- **THEN** the options include `correct_answer` with a corrected answer and `keep_answer`

### Requirement: Answer changes are only offered
The assistant MAY say the user's answer looks factually wrong, but SHALL present changing it as an option, never apply it.

#### Scenario: Prompt keeps answer changes optional
- **WHEN** the repair assistant's system prompt is built
- **THEN** it says the assistant may call the answer factually wrong, but changing the answer is only ever an option the user chooses

### Requirement: Applying an option
Nothing SHALL change until the user clicks an option. Applying SHALL work as follows:
- `correct_answer` and `rewrite_question` update the card (keeping the schedule) and regenerate its checks.
- `regenerate` regenerates the checks.
- `manual_marking` turns manual marking on.
- `keep_answer` saves a new check-set version with the accuracy warnings cleared, then reruns the markability test.
- `edit_checks` is applied as described in "Applying an edit_checks option".

#### Scenario: Option invalid
- **WHEN** an `edit_checks` option's check set fails validation
- **THEN** the option is not shown as clickable, and the assistant is asked to correct it (at most twice)

### Requirement: Applying an edit_checks option
Applying an `edit_checks` option SHALL first mark the user's own (non-seeded) bank entries under the new check set. It is blocked if any verdict flips, unless the user chooses "Apply anyway". It then saves a new version, replaces the seeded test answers with the option's test answers, and reruns the markability test.

#### Scenario: Replace a bad test answer
- **WHEN** the user applies an `edit_checks` option whose test answers drop a contrived incomplete answer
- **THEN** a new check-set version is saved, the seeded bank holds the new test answers, the markability test reruns, and the card becomes `ready` if it passes

### Requirement: After applying an option
When an apply succeeds, the app SHALL navigate to the Library and show a flash message naming the applied option and, if checks are being regenerated, that the card will be retested. When an `edit_checks` apply is blocked, the user SHALL stay in the chat, which shows the verdicts that would flip and "Apply anyway".

#### Scenario: Apply sends the user to the Library
- **WHEN** the user applies `correct_answer`
- **THEN** the app shows the Library with "Applied: <option label> · new checks are being generated", and the card's row updates live as it moves through queued, generating and ready (or needs attention)

#### Scenario: Blocked apply stays in the chat
- **WHEN** an `edit_checks` apply would flip the verdict of a disputed answer
- **THEN** the user stays in the repair pane, which lists the flipped answer and offers "Apply anyway"

### Requirement: Repair record
Each repair session SHALL be stored with the card, the check-set version it started from, the transcript, the last options offered, the applied action, and timestamps.

#### Scenario: Session persists
- **WHEN** the user closes the repair chat without applying anything and reopens it
- **THEN** the previous transcript and options are shown

### Requirement: Repair assistant text formatting
The repair chat SHALL render inline emphasis in assistant-written text, both chat messages and each option's explanation: `**bold**` as bold, `*italic*` or `_italic_` as italic, and `` `code` `` as inline code. All other markdown SHALL be shown as plain text, line breaks SHALL be kept, and assistant text SHALL never be rendered as HTML or links. Option labels and the user's own messages SHALL be shown verbatim.

#### Scenario: Bold in a diagnosis message
- **WHEN** the assistant replies `The check for **"Pluto is not a planet"** failed`
- **THEN** the chat shows `"Pluto is not a planet"` in bold, with no asterisks

#### Scenario: Option explanation is formatted
- **WHEN** an option's explanation contains `*broadens*`
- **THEN** the option shows `broadens` in italics

#### Scenario: HTML is not interpreted
- **WHEN** an assistant message contains `<script>` or `<a href="…">`
- **THEN** the text is shown literally and no element is created from it

#### Scenario: User messages are verbatim
- **WHEN** the user sends `use *this* wording`
- **THEN** their message is shown with the asterisks, unformatted

### Requirement: Repair assistant writes plain prose
The repair assistant's instructions SHALL ask for plain sentences without headings or tables, using bold only to quote the card's text or name a check.

#### Scenario: Prompt states the formatting rule
- **WHEN** the repair assistant's system prompt is built
- **THEN** it includes the instruction to write plain sentences and to use bold only for quotes and check names
