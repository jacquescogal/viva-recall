# Spec Delta

## ADDED Requirements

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
