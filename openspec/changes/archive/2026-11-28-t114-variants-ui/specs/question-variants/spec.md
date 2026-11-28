## ADDED Requirements

### Requirement: Question variants section on the card page
A free-text card's page SHALL have a "Question variants" section listing the card's reworded questions (at most two),
each with its text and a Delete button. It SHALL say plainly that Generate, Recheck and Regenerate each make one model
call. A multiple-choice card's page SHALL have no such section.

#### Scenario: Two variants listed
- **GIVEN** a free-text card written with reworded questions requested, whose generation has finished
- **WHEN** its card page opens
- **THEN** the Question variants section lists its two reworded questions and "Use reworded questions" is on

#### Scenario: Delete one
- **GIVEN** a card page with two reworded questions
- **WHEN** the user presses Delete on one
- **THEN** it is deleted with no model call, one is left and Generate becomes available

### Requirement: Generate one more from the card page
The Question variants section SHALL offer "Generate one more", which asks for one reworded question. When the card
already has two fresh reworded questions, Generate SHALL be unavailable and the section SHALL show "This card already
has two reworded questions. Delete one to make another."

#### Scenario: Generate unavailable at two
- **GIVEN** a card page with two fresh reworded questions
- **WHEN** it opens
- **THEN** Generate is unavailable, pressing it makes no request, and the section says "This card already has two reworded questions. Delete one to make another."

#### Scenario: Generate one more
- **GIVEN** a card page with one fresh reworded question
- **WHEN** the user presses Generate one more
- **THEN** one request for one reworded question is made, the new one is listed and the change is announced

### Requirement: Stale variants on the card page
A stale reworded question SHALL be labelled "Stale: the question or answer changed" and SHALL offer Recheck and
Regenerate. When its stale reason is not the edit reason (a recheck found it no longer matches), the reason SHALL be
shown too. Recheck SHALL recheck it. Regenerate SHALL delete it and ask for one new reworded question in its place.

#### Scenario: Answer edited
- **GIVEN** a card with two reworded questions whose answer was edited
- **WHEN** its page opens
- **THEN** both are labelled "Stale: the question or answer changed" with Recheck and Regenerate

#### Scenario: Regenerate one
- **GIVEN** a card page with two stale reworded questions
- **WHEN** the user presses Regenerate on one
- **THEN** that one is replaced by a fresh reworded question from one generator call, and the other stays stale

#### Scenario: Recheck succeeds
- **GIVEN** a stale reworded question
- **WHEN** the user presses Recheck and the generator says it still matches
- **THEN** it is no longer labelled stale and "Reworded question is up to date again" is announced

### Requirement: A failed Regenerate says the stale one is gone
When Regenerate has deleted the stale reworded question but making the new one fails, the section SHALL say "The
stale reworded question was deleted, and making a new one failed: <reason>. Press Generate one more to try again."
and focus SHALL go to Generate one more.

#### Scenario: Regenerate fails after the delete
- **GIVEN** a card page with a stale reworded question
- **WHEN** the user presses Regenerate and the new one can't be made
- **THEN** the stale one is gone, the section says it was deleted and that making a new one failed with the reason, and focus is on Generate one more

### Requirement: The card page waits for a running variant call
While a request for the card's reworded questions is running, waiting for a slot, or the card's writing-time job will
make them, Generate, Recheck and Regenerate SHALL be unavailable. The section SHALL say "Making reworded questions for
this card… Generate, Recheck and Regenerate come back when it finishes." It SHALL follow the app's card change events,
so it updates when a call finishes while the page is open. The page SHALL never navigate away when a call finishes.

#### Scenario: Writing-time job pending
- **GIVEN** a card whose writing-time job will make its reworded questions
- **WHEN** its page opens
- **THEN** Generate, Recheck and Regenerate are unavailable with that message, and become available once the card changes and nothing is in progress

#### Scenario: Press while busy
- **GIVEN** a request for the card's reworded questions is running
- **WHEN** the user presses Generate
- **THEN** no request is made

### Requirement: Variant errors are shown on the card page
When reworded questions asked for at writing time were not made, the section SHALL show the card's recorded reason.
A Generate, Recheck, Regenerate, Delete or toggle that fails SHALL show its error in the section, without leaving the
page.

#### Scenario: Failed writing-time generation
- **GIVEN** a card whose writing-time reworded questions failed
- **WHEN** its page opens
- **THEN** the section shows the recorded reason

#### Scenario: Refused request
- **WHEN** a Generate request is refused with "Already making reworded questions for this card."
- **THEN** the section shows that message and the page stays open

### Requirement: Use reworded questions toggle on the card page
The section SHALL show a "Use reworded questions" checkbox reflecting the card's setting. Changing it SHALL save the
setting with no model call and announce the new state. While the card has no fresh reworded question, the section
SHALL say the setting has no effect until it has one.

#### Scenario: Switch it off
- **WHEN** the user unticks "Use reworded questions"
- **THEN** the card's setting is saved off, no model call is made and "Reworded questions off for this card" is announced

### Requirement: Study shows a Reworded badge
When Study asks a card with one of its reworded questions, it SHALL show a small "Reworded" badge with the question.
When it asks the card's own question, no badge SHALL be shown.

#### Scenario: Variant asked
- **GIVEN** a study queue item that carries a reworded question
- **WHEN** the question shows
- **THEN** the reworded question's text is shown with a "Reworded" badge

#### Scenario: Original asked
- **GIVEN** a study queue item with no reworded question
- **WHEN** the question shows
- **THEN** no "Reworded" badge is shown

### Requirement: Appeal screen shows the question shown
The Appeal screen SHALL show the question as the learner was shown it. When it differs from the card's question, it
SHALL also show the card's question, and say "a reworded question" when the question shown matches the text of one of
the card's current reworded questions, and "a rewording or an earlier wording of your card's question" otherwise.

#### Scenario: Appeal on a reworded question
- **GIVEN** a study mark of an answer to one of the card's reworded questions
- **WHEN** the Appeal screen opens
- **THEN** it shows the reworded question as the question shown, labelled as a reworded question, and the card's question

#### Scenario: Appeal on the original question
- **GIVEN** a study mark of an answer to the card's unchanged question
- **WHEN** the Appeal screen opens
- **THEN** it shows only the card's question

### Requirement: Appeal regression uses the question shown
The regression gate for an appeal's proposed check change, and the regression run when it is confirmed, SHALL mark
the disputed answer against the question shown, unless the proposal rewrites the question, in which case against the
new question. The bank's other answers SHALL be marked against the card's question as before.

#### Scenario: Gate marks the disputed answer against the question shown
- **GIVEN** an appeal on an answer to a reworded question whose proposal changes the checks but not the question
- **WHEN** the gate runs
- **THEN** the disputed answer is marked with the reworded question and the bank's other answers with the card's question

#### Scenario: Proposal rewrites the question
- **GIVEN** an appeal on an answer to a reworded question whose proposal rewrites the question
- **WHEN** the gate runs
- **THEN** the disputed answer is marked with the new question

### Requirement: Appeal agent is told what the question shown was
When the question shown differs from the card's question, the appeal agent SHALL be told it was a reworded question
when it matches one of the card's current reworded questions, and otherwise that it was a rewording or an earlier
wording, without claiming the card was edited. In both cases it SHALL be told that a confusing rewording is not a
reason to rewrite the card's question.

#### Scenario: Appeal agent told it was a rewording
- **GIVEN** a study mark of an answer to a reworded question
- **WHEN** it is appealed and the learner sends a message
- **THEN** the appeal agent's context holds the reworded question as the question asked, says it is a reworded question and that a confusing rewording is not a reason to rewrite the card's question, and holds the card's question

#### Scenario: Shown question matches no reworded question
- **GIVEN** a study mark of an answer to a question that matches neither the card's question nor any of its current reworded questions
- **WHEN** it is appealed
- **THEN** the appeal agent's context says it was a rewording or an earlier wording, makes no claim that the card was edited, and keeps the confusing-rewording rule
