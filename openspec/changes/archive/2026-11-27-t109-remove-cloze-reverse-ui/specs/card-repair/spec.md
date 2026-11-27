## ADDED Requirements

### Requirement: Cloze card passage fixes
On a cloze card, `correct_answer` and `rewrite_question` options SHALL carry a whole new passage that parses as a cloze passage with at least one gap and deletes none of the note's cards; otherwise the option is not shown and the assistant is asked to correct it. Applying it SHALL save the passage through the note's cloze edit (extra and schedules kept) under the card's fixing marker and regenerate this card's checks.

#### Scenario: Clarifying a flagged cloze card
- **GIVEN** a cloze card flagged with a quality warning that its passage lacks context
- **WHEN** the user applies a `rewrite_question` option with new passage "The price I recorded for one apple at FairPrice was {{c1::$5}}"
- **THEN** the note's passage is the new passage, the card's question follows it, its checks are regenerated, and no "Edit this card's note instead" error is shown

#### Scenario: Invalid passage is refused
- **WHEN** an option's new passage has no gaps, does not parse, or would delete one of the note's cards
- **THEN** the option is not shown as clickable and the assistant is asked to correct it

#### Scenario: Reverse card question rewrite still applies
- **WHEN** the user applies a `rewrite_question` option on a reverse card
- **THEN** its note's field and the card's question change, and its checks are regenerated

### Requirement: Repair pane shows no new passage
The repair pane SHALL show an option that carries a new passage like any other option of its action: with no "New passage" line and with the action's own hint.

#### Scenario: No passage shown in the pane
- **WHEN** a repair option with a new passage is shown
- **THEN** the pane shows no "New passage" line, and its hint is the action's own hint

## REMOVED Requirements

### Requirement: Passage fixes on cloze cards
**Reason**: Replaced by "Cloze card passage fixes": the repair pane no longer shows a cloze option's new passage or a passage hint (R-040).
**Migration**: None; the main-side fix behaviour is unchanged until a later step removes it.
