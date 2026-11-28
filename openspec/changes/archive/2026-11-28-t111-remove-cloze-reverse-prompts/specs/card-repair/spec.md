## ADDED Requirements

### Requirement: Repair options change only the question, answer or checks
A repair option SHALL carry no proposed change other than a new question, a new answer or a check set. Any other field the assistant writes into an option, such as a passage, SHALL be dropped and the rest of the option kept. The repair assistant's prompt SHALL describe only these proposals.

#### Scenario: Only question, answer and check proposals
- **GIVEN** a repair session on a free-text card
- **WHEN** the assistant proposes a `rewrite_question` option with a new question and also a new passage
- **THEN** the option shown carries the new question and no passage, and every option's proposed change is a new question, a new answer or a check set

## REMOVED Requirements

### Requirement: Repair context for cloze cards
**Reason**: Cloze and reverse cards no longer exist (R-040), so every card is standalone: the repair context names no note kind, shows no passage and has no cloze rules.
**Migration**: None.

### Requirement: Repair pane shows no new passage
**Reason**: Repair options no longer carry a new passage (R-040), so the pane has none to show or hide.
**Migration**: None.
