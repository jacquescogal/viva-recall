# card-notes Specification

## Purpose

Notes own text shared by several sibling cards and derive each card's question and answer from it. A reverse note
asks one front/back pair in both directions; later note kinds (such as cloze notes) reuse the same model.

## Requirements

### Requirement: Notes and sibling cards
A note SHALL have a kind (reverse or cloze), named text fields and its cards. Each card of a note SHALL have an ordinal unique within that note and SHALL keep its own question, answer, checks, schedule and history. A card SHALL report the note it belongs to (id, kind and ordinal) or none. Cards made without a note SHALL stay standalone. Cards of a note SHALL be free-text cards.

#### Scenario: A standalone card has no note
- **WHEN** a free-text card is created on its own
- **THEN** the card reports no note

#### Scenario: Ordinals are unique within a note
- **GIVEN** a note with a card at ordinal 0
- **WHEN** another card is added to that note at ordinal 0
- **THEN** it is refused and nothing changes

### Requirement: Creating a reverse card
Creating a reverse card from a front and a back SHALL save one reverse note with those fields and two free-text cards in the chosen deck together: ordinal 0 asks the front with the back as its answer, ordinal 1 asks the back with the front as its answer. Both cards SHALL be queued for check generation. A blank front or back, or a missing deck, SHALL be refused and save nothing.

#### Scenario: Two queued cards with swapped text
- **GIVEN** a deck
- **WHEN** a reverse card is created with front "Mitochondria" and back "Powerhouse of the cell"
- **THEN** two queued free-text cards exist with the same note id and ordinals 0 and 1, the first asking "Mitochondria" with answer "Powerhouse of the cell" and the second the other way round, and two generation jobs are queued

#### Scenario: Blank side refused
- **WHEN** a reverse card is created with a blank back
- **THEN** it is refused and no note or card is saved

### Requirement: Adding a reverse to an existing card
Adding a reverse to a standalone free-text card SHALL make a reverse note from its question (front) and answer (back), put the card in it as ordinal 0 with its status, checks, schedule and history unchanged, and add a new ordinal-1 sibling in the same deck, queued for check generation. It SHALL be refused for a multiple-choice card and for a card already in a note.

#### Scenario: The card keeps its history and gains a sibling
- **GIVEN** a ready, scheduled free-text card with checks and reviews
- **WHEN** a reverse is added to it
- **THEN** it is ordinal 0 of a new note with the same status, active checks, schedule and review history, and a new queued ordinal-1 card asks its answer with its question as the answer

#### Scenario: Multiple-choice card refused
- **WHEN** a reverse is added to a multiple-choice card
- **THEN** it is refused and nothing changes

#### Scenario: Card already in a note refused
- **WHEN** a reverse is added to a card that is already in a note
- **THEN** it is refused and nothing changes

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

### Requirement: Deleting cards of a note
Deleting a card of a note SHALL leave its siblings in the note, working as normal cards. When the last card of a note is deleted, the note SHALL be deleted too.

#### Scenario: One card deleted
- **GIVEN** a reverse note with two cards
- **WHEN** one card is deleted
- **THEN** the other card remains in the note and can still be studied, and the note still exists

#### Scenario: Last card deleted
- **GIVEN** a reverse note with one card left
- **WHEN** that card is deleted
- **THEN** the note no longer exists

### Requirement: Duplicating a card of a note
Duplicating a card that belongs to a note SHALL make a standalone copy that is in no note; the original note and its cards SHALL be unchanged.

#### Scenario: Copy is standalone
- **GIVEN** a card of a reverse note
- **WHEN** it is duplicated
- **THEN** the copy reports no note and the note still has its two cards

### Requirement: One card per note in study queues
Every study queue (today's limited queue, a study-ahead queue and a queue with limits ignored) SHALL hold at most one card of each note: of the note's cards the queue would include, only the one with the earliest effective due date SHALL be queued, the lower ordinal winning a tie; today's limited queue SHALL prefer a card in review or learning over a new one. The other cards SHALL be deferred, not removed: their schedules are unchanged. Standalone cards SHALL be unaffected.

#### Scenario: A reverse pair due now
- **GIVEN** both cards of a reverse note are due now, ordinal 1 due earlier than ordinal 0
- **WHEN** today's queue is built
- **THEN** it holds the ordinal-1 card only

#### Scenario: A due review is not hidden by a new sibling
- **GIVEN** a note's new card is due earlier than its sibling's due review, and the new-card limit is 0
- **WHEN** today's queue is built
- **THEN** it holds the review

#### Scenario: Tie broken by ordinal
- **GIVEN** both cards of a reverse note are due at the same moment
- **WHEN** a queue is built
- **THEN** it holds the ordinal-0 card only

#### Scenario: Study ahead holds one card per note
- **GIVEN** a reverse note whose cards are both due by the end of a later day
- **WHEN** a study-ahead queue to that day is built
- **THEN** it holds only one of them

#### Scenario: Limits ignored
- **GIVEN** both cards of a reverse note are due now
- **WHEN** a queue is asked for with limits ignored
- **THEN** it holds only one of them

### Requirement: Rating a card buries its siblings for the day
Every new study rating of a card (an automatically marked or multiple-choice answer, a manual rating or a self rating) SHALL bury each sibling in its note that is ready, not suspended and effectively due before the next local day starts, until that start, and SHALL record which rating buried it. Siblings due later, suspended or not ready SHALL be left alone. Replacing a rating with Easy SHALL bury nothing more. The rating's result SHALL list the siblings it buried. This SHALL always be on.

#### Scenario: Rating one card of a pair
- **GIVEN** both cards of a reverse note are due today
- **WHEN** one is rated Good
- **THEN** the other is buried until the next local day start, is no longer counted as due, and is listed in the rating's result

#### Scenario: Sibling due next week
- **GIVEN** a reverse note whose other card is due next week
- **WHEN** one card is rated
- **THEN** the other card is not buried

#### Scenario: Suspended sibling
- **GIVEN** a reverse note whose other card is suspended and due today
- **WHEN** one card is rated
- **THEN** the suspended card is not buried and stays suspended

#### Scenario: Standalone card
- **WHEN** a card in no note is rated
- **THEN** no card is buried and the result lists no buried siblings

### Requirement: Undoing a rating unburies its siblings
Undoing a rating SHALL unbury exactly the siblings that rating buried, including after the rating was replaced with Easy. Burying or unburying a card by hand SHALL clear its record of the rating that buried it, so undo SHALL leave a card buried by hand buried.

#### Scenario: Undo unburies the sibling
- **GIVEN** a reverse card was rated and its sibling buried by that rating
- **WHEN** the rating is undone
- **THEN** the sibling is no longer buried and is due by its schedule

#### Scenario: A sibling buried by hand stays buried
- **GIVEN** a sibling buried by a rating that the learner then buried by hand
- **WHEN** the rating is undone
- **THEN** the sibling stays buried until the next local day start

#### Scenario: Undo after the Easy upgrade
- **GIVEN** a rating that buried a sibling was replaced with Easy
- **WHEN** the Easy rating is undone
- **THEN** the sibling is unburied

### Requirement: Ratings carry the local timezone
Submitting an answer, a manual rating and a self rating SHALL accept an optional timezone offset after their other arguments, used to find the next local day start for sibling burying; without one, an offset of 0 (UTC) SHALL be used. The Study screen SHALL send the device's offset.

#### Scenario: Older callers without a timezone
- **GIVEN** a reverse pair both due now
- **WHEN** one card is rated without a timezone offset
- **THEN** the rating succeeds and the sibling is buried until the next UTC day start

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

#### Scenario: A failed check save leaves the card and note alone
- **GIVEN** an ambiguous-question fix on a reverse card
- **WHEN** confirming it fails because its check set is invalid or the marker fails
- **THEN** the card's question, the note's fields and the sibling are unchanged and the appeal stays open

#### Scenario: A question the note can't take is refused up front
- **WHEN** an ambiguous-question fix whose new question is blank is confirmed on a reverse card
- **THEN** it is refused and no checks, question, note field or sibling change
