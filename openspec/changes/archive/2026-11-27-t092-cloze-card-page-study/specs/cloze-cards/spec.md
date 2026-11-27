## ADDED Requirements

### Requirement: Cloze card page shows the passage
The page of a card of a cloze note SHALL show the note's passage with every gap filled in and the gaps of this card's number highlighted, followed by the note's extra when it has one. Its related cards list SHALL name every card of the note by gap number, this card included and marked as this card, with each other card a link to its page.

#### Scenario: Gap highlighted on the card page
- **GIVEN** a cloze note "The {{c1::mitochondria}} makes {{c2::ATP}}" with extra "Chapter 4"
- **WHEN** the user opens the page of its gap 2 card
- **THEN** the page shows "The mitochondria makes ATP" with only "ATP" highlighted, and "Chapter 4" below it

#### Scenario: Related cards list every gap
- **GIVEN** a cloze note with gaps 1, 2 and 3
- **WHEN** the user opens the page of its gap 1 card
- **THEN** the related cards list names gap 1 as this card, without a link, and links to gap 2 and gap 3

### Requirement: Editing a cloze note on the card page
The Edit card tab of a cloze card SHALL edit its note's passage and extra, starting from the saved ones, and save them as a cloze note edit with the chosen schedule choice. While the passage is valid it SHALL say how many cards it makes, from the passage preview; while it is invalid it SHALL name the problem and saving SHALL be unavailable. An unchanged form SHALL not be saved. After saving, the page SHALL show the note's cards as saved.

#### Scenario: Adding a gap makes a card
- **GIVEN** the page of a card of a cloze note with gaps 1 and 2
- **WHEN** the user adds a gap 3 to the passage and saves
- **THEN** the form says "Makes 3 cards" before saving, a new card is made for gap 3, and the related cards list names gaps 1, 2 and 3

#### Scenario: Invalid passage is not saved
- **WHEN** the user edits the passage so that a gap is not closed
- **THEN** the form names the problem, and the save button is disabled

### Requirement: Confirming the deletion of a cloze note's cards
Saving a cloze note edit whose passage no longer has some of the note's gap numbers SHALL first open a confirmation dialog naming how many cards will be deleted, and saying so when this card is one of them. The dialog SHALL take focus; Esc or Cancel SHALL close it with nothing saved and focus back where it was. Confirming SHALL save the edit, deleting those cards; when this card was deleted, the page SHALL move to a card of the note that remains.

#### Scenario: Removing a gap asks first
- **GIVEN** the page of the gap 1 card of a cloze note with gaps 1, 2 and 3
- **WHEN** the user removes gap 2 from the passage and saves
- **THEN** a dialog with focus says 1 card will be deleted, and nothing is saved yet

#### Scenario: Esc cancels the deletion
- **GIVEN** the deletion confirmation is open
- **WHEN** the user presses Esc
- **THEN** the dialog closes, the note and its three cards are unchanged, and the edited passage is still in the form

#### Scenario: Confirming deletes the card
- **GIVEN** the deletion confirmation for gap 2 is open
- **WHEN** the user confirms
- **THEN** the edit is saved, the gap 2 card is deleted, and the related cards list names gaps 1 and 3

#### Scenario: This card's gap removed
- **GIVEN** the page of the gap 2 card of a cloze note with gaps 1 and 2
- **WHEN** the user removes gap 2, saves and confirms
- **THEN** the dialog said this card is among those deleted, and the page shows the gap 1 card

### Requirement: Study result shows a cloze card's passage
When a cloze card's answer has been marked in Study, or is shown for the learner to rate, the result SHALL show the note's passage with every gap filled in and this card's gaps highlighted, with the note's extra below it when it has one. Other cards' results SHALL be unchanged.

#### Scenario: Cloze result
- **GIVEN** a study session showing the gap 1 card of "The {{c1::mitochondria}} makes {{c2::ATP}}" with extra "Chapter 4"
- **WHEN** the user's answer is marked
- **THEN** the result shows "The mitochondria makes ATP" with "mitochondria" highlighted, and "Chapter 4" below it

#### Scenario: Reverse card result unchanged
- **WHEN** a reverse card's answer is marked in Study
- **THEN** its result shows no passage
