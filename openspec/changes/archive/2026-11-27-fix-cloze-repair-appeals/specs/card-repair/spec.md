## ADDED Requirements

### Requirement: Repair context for cloze cards
The repair context SHALL name the card's note kind. For a cloze card it SHALL also include the note's whole passage and its extra, say that a fix to the question or answer changes the passage all of the note's cards share, and tell the assistant to judge the card by the cloze quality rule: only a gap without a single clear fill-in is a problem, never missing context, dates, sources or qualifiers.

#### Scenario: Cloze card context
- **GIVEN** a card of a cloze note with passage "The price of one apple at FairPrice is {{c1::$5}}"
- **WHEN** its repair context is built
- **THEN** it says this is a cloze card, shows the whole passage and extra, says fixes change the shared passage, and states the cloze quality rule

#### Scenario: Standalone card context
- **WHEN** the repair context of a standalone card is built
- **THEN** it names the card as standalone and has no passage

### Requirement: Passage fixes on cloze cards
On a cloze card, `correct_answer` and `rewrite_question` options SHALL carry a whole new passage that parses as a cloze passage with at least one gap and deletes none of the note's cards; otherwise the option is not shown and the assistant is asked to correct it. Applying it SHALL save the passage through the note's cloze edit (extra and schedules kept) under the card's fixing marker and regenerate this card's checks. The pane SHALL show the new passage and say it changes the passage.

#### Scenario: Clarifying a flagged cloze card
- **GIVEN** a cloze card flagged with a quality warning that its passage lacks context
- **WHEN** the user applies a `rewrite_question` option with new passage "The price I recorded for one apple at FairPrice was {{c1::$5}}"
- **THEN** the note's passage is the new passage, the card's question follows it, its checks are regenerated, and no "Edit this card's note instead" error is shown

#### Scenario: Invalid passage is refused
- **WHEN** an option's new passage has no gaps, does not parse, or would delete one of the note's cards
- **THEN** the option is not shown as clickable and the assistant is asked to correct it

#### Scenario: Passage shown in the pane
- **WHEN** a repair option with a new passage is shown
- **THEN** the pane shows "New passage" with the passage and the hint "Changes the passage, then regenerates the checks for its gaps"

#### Scenario: Reverse card question rewrite still applies
- **WHEN** the user applies a `rewrite_question` option on a reverse card
- **THEN** its note's field and the card's question change, and its checks are regenerated
