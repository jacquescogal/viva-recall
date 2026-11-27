## ADDED Requirements

### Requirement: Related cards on the card page
The card page of a card in a note SHALL show a Related cards line with one link per other card of the note: a reverse card's other direction (labelled with its question) or a cloze card's "gap n". Each link SHALL be reachable with Tab and opened with Enter, opening that card's page with the same Back destination as the page it was opened from. A standalone card SHALL show no Related cards line.

#### Scenario: Opening the reverse card from the keyboard
- **GIVEN** a reverse card's page opened from the Library
- **WHEN** the user Tabs to the related card link and presses Enter
- **THEN** the sibling's page opens, and its Back button returns to the Library

#### Scenario: Cloze siblings are labelled by gap
- **GIVEN** the page of gap 1 of a cloze note with gaps 1, 2 and 3
- **WHEN** it is shown
- **THEN** the Related cards line links to "gap 2" and "gap 3"

#### Scenario: No line for a standalone card
- **WHEN** a standalone card's page is shown
- **THEN** there is no Related cards line

### Requirement: A new reverse card gets the card's tags
Adding a reverse to a card SHALL give the new reverse card the same tags as the card, in the same transaction, so both cards of the new note start with one tag set.

#### Scenario: Tagged card gains a tagged reverse
- **GIVEN** a standalone free-text card tagged `bio` and `ch-4`
- **WHEN** a reverse is added to it
- **THEN** the new reverse card is tagged `bio` and `ch-4`

### Requirement: Adding a reverse from the card page
The card page of a standalone free-text card SHALL offer Add reverse card in its actions. Choosing it, by mouse or keyboard, SHALL add a reverse to the card (see "Adding a reverse to an existing card"), announce that the reverse card was added in a status message, show the Related cards link to the new card and move focus to that link. The action SHALL be absent for multiple-choice cards and for cards already in a note.

#### Scenario: Add reverse from the keyboard
- **GIVEN** a standalone free-text card's page
- **WHEN** the user Tabs to Add reverse card and presses Enter
- **THEN** a reverse sibling is created, a status message announces it, and focus is on the new related card link

#### Scenario: Not offered for multiple-choice or note cards
- **WHEN** the page of a multiple-choice card, or of a card in a note, is shown
- **THEN** there is no Add reverse card action

### Requirement: Editing a reverse card on the card page
The Edit card tab of a reverse card SHALL edit its note's front and back with the Write cards keys (Enter in Front goes to Back, Enter in Back saves, Shift+Enter is a new line) and SHALL say that saving updates and regenerates both cards. Its schedule choice SHALL say it applies to both cards. After saving, both cards SHALL show the new text and the form SHALL state that both were updated.

#### Scenario: Changing the front from the keyboard
- **GIVEN** a reverse card's Edit card tab
- **WHEN** the user changes the front and saves with Enter in Back
- **THEN** both cards show the new text and the form says both cards were updated

#### Scenario: Schedule choice names both cards
- **WHEN** a scheduled reverse card's Edit card tab is shown
- **THEN** its reset option says it resets both cards' schedules


### Requirement: Repair copy on a reverse card
Where a reverse card's page offers Fix with assistant, it SHALL say that a fix to the question or answer also updates and regenerates the reverse card, while only this card shows the fixing marker.

#### Scenario: Repair copy names the reverse card
- **WHEN** a reverse card's page offers Fix with assistant
- **THEN** it says a fix to the question or answer also updates and regenerates the reverse card

### Requirement: Appeal question fixes on note cards
Confirming an ambiguous-question appeal fix on a reverse card SHALL rewrite its question and the note field it comes from, keep its new checks without regenerating it, and give the sibling the matching answer, regenerating it with its schedule kept. The proposal SHALL say the reverse card's answer changes too. A question the note can't take SHALL be refused before anything is saved. On a cloze card the outcome SHALL be refused, sent back to the agent as invalid, and never applied.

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

#### Scenario: A question the note can't take is refused up front
- **WHEN** an ambiguous-question fix whose new question is blank is confirmed on a reverse card
- **THEN** it is refused and no checks, question, note field or sibling change
