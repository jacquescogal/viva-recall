## ADDED Requirements

### Requirement: Limited and due counts in the Study lobby
The Study lobby SHALL show, for the selected decks, the cards to study today and the cards due as "{to study} to study today · {due} due". When the daily limits hold cards back, it SHALL say how many new cards and how many reviews are held back by daily limits, and which limits apply, as the queue applies them: one selected deck's own limit and figures, shared with its subdecks, whose own limits also apply; or that each deck has its own limit, a selected parent's also covering its subdecks.

#### Scenario: Import flood in the lobby
- **WHEN** 500 cards are due, 30 are to study today and 470 new cards are held back
- **THEN** the lobby reads "30 to study today · 500 due" and says 470 new cards are held back by daily limits

#### Scenario: Nothing held back
- **WHEN** 12 cards are due and none are held back
- **THEN** the lobby reads "12 to study today · 12 due" and shows no held-back line

#### Scenario: One parent deck selected
- **WHEN** only "Bio", which has subdecks, is selected with the default limits and new cards are held back
- **THEN** the held-back line says Bio's limit of 30 new cards and 300 reviews a day is shared with its subdecks, and each subdeck's own limit also applies to its cards

#### Scenario: One deck without subdecks
- **WHEN** only "Chem", which has no subdecks, is selected and cards are held back
- **THEN** the held-back line says Chem's daily limit applies, with its figures

#### Scenario: Subdeck studied alone
- **WHEN** only "Cell", a subdeck of "Bio", is selected and cards are held back
- **THEN** the held-back line says Cell, studied on its own, uses its own limit, with its figures, and if Cell has subdecks, that it is shared with them and their own limits also apply

#### Scenario: Selected parent and subdeck
- **WHEN** "Bio" and its subdeck "Cell" are both selected and cards are held back
- **THEN** the held-back line says each selected deck has its own daily limit, which also covers its subdecks, and each subdeck's own limit applies too

#### Scenario: Unrelated decks selected
- **WHEN** "Bio" and "Chem", neither inside the other, are selected and cards are held back
- **THEN** the held-back line says the same: each selected deck has its own daily limit, which also covers its subdecks, and each subdeck's own limit applies too

#### Scenario: All decks
- **WHEN** no deck is selected and cards are held back
- **THEN** the held-back line says each deck has its own daily limit and a parent deck's limit also covers its subdecks

### Requirement: Study beyond daily limits
When the daily limits hold cards back, the Study lobby SHALL offer "Study them anyway", which starts a session of every due card in the selected decks with the limits ignored. The session SHALL show a "Beyond daily limits" badge. The button SHALL be reachable with Tab after Start session and work with Enter or Space; Start session SHALL keep its default focus, and Enter with nothing focused SHALL still start the limited session.

#### Scenario: Study them anyway from the keyboard
- **WHEN** 470 new cards are held back, focus is on Start session, and the user presses Tab and then Enter
- **THEN** a session starts with every due card, limits ignored, and shows a "Beyond daily limits" badge

#### Scenario: Not offered when nothing is held back
- **WHEN** no cards are held back
- **THEN** the lobby shows no "Study them anyway" button

#### Scenario: Default stays limited
- **WHEN** cards are held back and the user presses Enter on Start session or with nothing focused
- **THEN** the session holds only today's limited queue and shows no "Beyond daily limits" badge

### Requirement: Other due counts are not limited
The due counts in the Library and the deck picker SHALL stay raw due counts: every ready card due now, whatever the daily limits hold back. Only the Study lobby's "to study today" figure and the forecast's held-back figure for today reflect the limits.

#### Scenario: Deck picker after an import
- **WHEN** 500 new cards are due in "Bio" and the limits hold back 470
- **THEN** the deck picker and the Library show 500 due for Bio
