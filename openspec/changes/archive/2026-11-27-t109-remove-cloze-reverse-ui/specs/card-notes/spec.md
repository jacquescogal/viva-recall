## ADDED Requirements

### Requirement: Card page shows a card in a note as a plain card
The card page SHALL treat a card that still belongs to a note like a standalone free-text card: it SHALL show the card's question and answer, and SHALL show no note passage, no Related cards line, no Add reverse card action and no note editor. Its Edit card tab SHALL say that the card's type is no longer supported and that the card can still be studied, moved or deleted, and SHALL offer no editor. The card page SHALL offer Add reverse card for no card.

#### Scenario: A reverse card's page
- **GIVEN** a card of a reverse note
- **WHEN** its page opens
- **THEN** it shows the card's question and answer, no Related cards line and no Add reverse card action

#### Scenario: A cloze card's page
- **GIVEN** a card of a cloze note
- **WHEN** its page opens
- **THEN** it shows the card's question and answer, no passage and no Related cards line

#### Scenario: Edit card tab of a card in a note
- **GIVEN** a card of a note
- **WHEN** the user opens its Edit card tab
- **THEN** the tab says the card's type is no longer supported and shows no editor

#### Scenario: Standalone card page
- **WHEN** a standalone free-text card's page opens
- **THEN** it offers no Add reverse card action

## MODIFIED Requirements

### Requirement: Appeal question fixes on note cards
Confirming an ambiguous-question appeal fix on a reverse card SHALL rewrite its question and the note field it comes from, keep its new checks without regenerating it, and give the sibling the matching answer, regenerating it with its schedule kept. A question the note can't take SHALL be refused before anything is saved. On a cloze card the outcome SHALL be refused, sent back to the agent as invalid, and never applied.

#### Scenario: Clarified question follows to the sibling
- **GIVEN** a reverse note with front "ATP?" and back "Energy currency"
- **WHEN** an ambiguous-question fix on the ordinal-0 card with question "What is ATP?" is confirmed
- **THEN** the note's front and that card's question are "What is ATP?" with the appeal's checks still active, and the ordinal-1 card's answer is "What is ATP?" and it is queued to regenerate

#### Scenario: Later note edits keep the clarified question
- **GIVEN** a reverse card whose question was clarified by an appeal
- **WHEN** the note's back is then edited
- **THEN** the card still asks the clarified question

#### Scenario: Refused on a cloze card
- **WHEN** the appeal agent proposes an ambiguous-question fix for a cloze card
- **THEN** the proposal is sent back as invalid and the card's question is unchanged

#### Scenario: A blocked fix leaves the note alone
- **GIVEN** an ambiguous-question fix on a reverse card whose new checks fail the regression bank
- **WHEN** it is confirmed without saving anyway
- **THEN** the card's question, the note's fields and the sibling are unchanged and the appeal stays open

#### Scenario: A failed check save leaves the card and note alone
- **GIVEN** an ambiguous-question fix on a reverse card
- **WHEN** confirming it fails because its check set is invalid or the marker fails
- **THEN** the card's question, the note's fields and the sibling are unchanged and the appeal stays open

#### Scenario: A question the note can't take is refused up front
- **WHEN** an ambiguous-question fix whose new question is blank is confirmed on a reverse card
- **THEN** it is refused and no checks, question, note field or sibling change

#### Scenario: The proposal does not name a reverse card
- **GIVEN** an appeal on a reverse card proposing an ambiguous-question fix
- **WHEN** the proposed outcome is shown
- **THEN** it shows the new question and says nothing about a reverse card

## REMOVED Requirements

### Requirement: Related cards on the card page
**Reason**: Reverse and cloze cards are no longer supported (R-040); the card page links to no related cards.
**Migration**: Find a card from the Library's search or deck list.

### Requirement: Adding a reverse from the card page
**Reason**: Reverse cards are no longer supported (R-040).
**Migration**: Write a second free-text card that asks the other way round, if wanted.

### Requirement: Editing a reverse card on the card page
**Reason**: Reverse cards are no longer supported (R-040); the card page offers no note editor.
**Migration**: None; the Edit card tab of such a card says its card type is no longer supported.

### Requirement: Repair copy on a reverse card
**Reason**: Reverse cards are no longer supported (R-040); the card page no longer explains how a fix reaches a reverse card.
**Migration**: None.
