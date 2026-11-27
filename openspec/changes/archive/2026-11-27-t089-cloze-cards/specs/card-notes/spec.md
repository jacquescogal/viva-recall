## MODIFIED Requirements

### Requirement: Editing a note
Editing a reverse note's fields SHALL save them and re-derive every card it still has; each SHALL regenerate its checks and keep or reset its schedule as chosen, as when a card's text is edited. Blank or unknown reverse fields SHALL be refused and change nothing. Cloze notes SHALL follow the cloze-cards requirement "Editing a cloze note". Editing a reverse card's text SHALL edit its note (the sibling follows); editing the text of a card in another kind of note SHALL be refused.

#### Scenario: Changing the back updates both cards
- **GIVEN** a reverse note with two scheduled cards
- **WHEN** its back is changed with the schedule kept
- **THEN** the first card's answer and the second card's question are the new back, both cards are queued to regenerate checks, and both keep their schedules

#### Scenario: Editing one card's text edits the note
- **GIVEN** a reverse note
- **WHEN** the ordinal-1 card's answer is edited
- **THEN** the note's front and the ordinal-0 card's question change to match, and both cards regenerate checks
