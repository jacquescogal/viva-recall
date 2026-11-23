# Spec Delta

## ADDED Requirements

### Requirement: Appeal agent text formatting
The appeal chat SHALL render inline emphasis in agent-written text, both chat messages and the proposal explanation: `**bold**` as bold, `*italic*` or `_italic_` as italic, and `` `code` `` as inline code. All other markdown SHALL be shown as plain text, line breaks SHALL be kept, and agent text SHALL never be rendered as HTML or links. The learner's own messages SHALL be shown verbatim.

#### Scenario: Bold quote from the answer key
- **WHEN** the agent replies `The key says **"As a dwarf planet."**`
- **THEN** the chat shows `"As a dwarf planet."` in bold, with no asterisks

#### Scenario: Proposal explanation is formatted
- **WHEN** a proposal's explanation contains `` `kp1` `` and `**dwarf**`
- **THEN** the proposed outcome panel shows `kp1` as inline code and `dwarf` in bold

#### Scenario: Unsupported markdown stays as text
- **WHEN** an agent message contains `## Heading`, `- item` lines or `[link](https://example.com)`
- **THEN** those characters are shown as written, on their own lines, and no link is created

#### Scenario: HTML is not interpreted
- **WHEN** an agent message contains `<b>hi</b>` or `<img src=x onerror=alert(1)>`
- **THEN** the text is shown literally and no element is created from it

#### Scenario: Unmatched markers stay as text
- **WHEN** an agent message contains `2 * 3 = 6` or an opening `**` with no closing `**`
- **THEN** the asterisks are shown as written

#### Scenario: Learner messages are verbatim
- **WHEN** the learner sends `I wrote **dwarf**`
- **THEN** their message is shown with the asterisks, unformatted

#### Scenario: Saved transcripts render the same way
- **WHEN** the learner reopens an appeal whose saved transcript has agent messages with `**bold**`
- **THEN** those messages show bold text, with no asterisks

### Requirement: Appeal agent writes plain prose
The appeal agent's instructions SHALL ask for short plain sentences without headings, lists or tables, using bold only to quote the answer key or the learner's answer.

#### Scenario: Prompt states the formatting rule
- **WHEN** the appeal agent's system prompt is built
- **THEN** it includes the instruction to write plain sentences and to use bold only for quotes
