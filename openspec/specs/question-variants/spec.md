# question-variants Specification

## Purpose
Free-text cards can hold up to two reworded versions of their question that ask for exactly the same answer, so learners recall the idea rather than the wording. Rewordings are made when a card is written or on demand, go stale when the card's question or answer changes, and are never asked while stale.

## Requirements

### Requirement: Reworded questions belong to a free-text card
The system SHALL let a free-text card carry at most TWO reworded questions. Each reworded question SHALL ask for exactly
the same answer as the card's question, SHALL be marked with the card's own checks (which are written from the
original question) and SHALL record the prompt version and the question and answer it was written for. Multiple-choice
cards SHALL have none. There SHALL be no deck setting for reworded questions.

#### Scenario: Multiple-choice card refused
- **WHEN** reworded questions are requested for a multiple-choice card
- **THEN** the request is refused with "Only free-text cards can have reworded questions." and no model call is made

#### Scenario: Deleting a card deletes its reworded questions
- **WHEN** a card with reworded questions is deleted
- **THEN** its reworded questions are deleted with it

### Requirement: Make reworded questions on demand
The system SHALL make reworded questions for a card on request with one call to the generator agent, filling up to
the card's free slots (two minus its fresh reworded questions). When the card already has two fresh reworded
questions, the request SHALL be refused with a readable message and no model call. New reworded questions SHALL
replace the card's oldest stale ones when needed to stay within two. Making reworded questions SHALL switch the card's
"Use reworded questions" setting on.

#### Scenario: One slot left, then none
- **WHEN** a card has one reworded question and reworded questions are requested twice
- **THEN** the first request adds one (two in total) and the second is refused with "This card already has two reworded questions. Delete one to make another."

#### Scenario: Stale ones are replaced
- **WHEN** a card has two stale reworded questions and two are requested
- **THEN** two fresh ones are made and the stale ones are deleted

### Requirement: One request at a time per card
The system SHALL make or recheck a card's reworded questions with at most one request at a time. While a generator
call for them (to make or recheck) is running, waiting for a free generation slot, or the card's generation job will
write them, another make or recheck request SHALL be refused before any model call with "Already making reworded
questions for this card.", and the system SHALL say that they are being made so the card page can show it.

#### Scenario: Double click
- **WHEN** reworded questions are requested twice for a card before the first request's generator call returns
- **THEN** the second request is refused with "Already making reworded questions for this card." and only one generator call is made

#### Scenario: Writing-time job pending
- **WHEN** a card was written with reworded questions requested and its generation job has not written them yet
- **THEN** a request from the card page is refused with the same message and the card reports them as being made

#### Scenario: Double recheck
- **WHEN** a stale reworded question is rechecked twice before the first recheck's generator call returns
- **THEN** the second recheck is refused with the same message and only one generator call is made

#### Scenario: Recheck and make together
- **WHEN** reworded questions are requested for a card while one of its reworded questions is being rechecked, or the other way round
- **THEN** the second request is refused with the same message, and the rechecked reworded question is not deleted while its call runs

### Requirement: Reworded questions are validated
The system SHALL accept a reworded question only when its wording differs from the card's question, from the card's
other reworded questions and from the others in the same reply, is at least 3 characters
and at most the larger of 200 and twice the question's length (never more than 2,000), and uses no image the question
does not have.

#### Scenario: Equal to the original, repaired
- **WHEN** the generator's first reply repeats the original question (in different letter case) and its second reply is valid
- **THEN** the first reply is rejected, the generator is asked once more with the error, and the second reply's reworded questions are saved

### Requirement: Near-duplicates are not rewordings
Two texts SHALL count as the same wording when their words are the same, ignoring letter case, spacing, punctuation
and hyphenation, or when they differ only by one added or removed filler word (such as "the", "really" or "then").

#### Scenario: Punctuation only
- **WHEN** the question is "Why do rate hikes slow inflation" and a reply is "Why do rate hikes slow inflation?"
- **THEN** the reply is rejected as the same as the original question

#### Scenario: Hyphenation only
- **WHEN** a reply writes "rate-hikes" where the question has "rate hikes" and is otherwise the same
- **THEN** the reply is rejected as the same as the original question

#### Scenario: One filler word added
- **WHEN** a reply only adds "really" to the question
- **THEN** the reply is rejected as the same as the original question

### Requirement: Reworded questions do not give the answer away
The system SHALL reject a reworded question that contains the answer's text as whole words, ignoring case and spacing,
unless the card's question itself already contains it. An answer that is one word of two characters or fewer SHALL
not be looked for. The model SHALL be told not to use the answer, words of it the original question doesn't already
use, or obvious synonyms of those; words the question already uses may stay.

#### Scenario: Contains the answer twice
- **WHEN** both replies contain a reworded question that includes the answer text
- **THEN** no reworded question is saved and the request fails with a message naming the problem

#### Scenario: Very short answer
- **WHEN** the answer is "No" and a reworded question uses the word "no"
- **THEN** the reworded question is not rejected for containing the answer

#### Scenario: Shared subject words
- **WHEN** the question is "What do mitochondria produce?" and the answer is "Mitochondria produce ATP"
- **THEN** a reworded question may still name mitochondria, as long as it does not contain the answer

### Requirement: One repair retry for an invalid reply
A reply SHALL contain exactly the number of reworded questions asked for. An invalid reply SHALL get one repair retry
that lists the errors; a second invalid reply SHALL save none and report why.

#### Scenario: Wrong count, repaired
- **WHEN** two reworded questions are asked for and the first reply has one, and the second reply has two valid ones
- **THEN** the two from the second reply are saved after exactly two generator calls

### Requirement: Editing a card makes its reworded questions stale
Changing a card's question or answer SHALL mark every reworded question written for different text stale, with the
reason, and SHALL keep it. A stale reworded question SHALL NOT be asked until it is rechecked or replaced.

#### Scenario: Answer edited
- **WHEN** the answer of a card with reworded questions is edited
- **THEN** its reworded questions are kept and marked stale with "The question or answer was edited after this was written"

### Requirement: Recheck a stale reworded question
The system SHALL recheck a stale reworded question against the card's current question and answer: first the
validation rules (no model call when they fail), then one generator call asking whether it still asks for exactly the
current answer. Rechecking one that is not stale SHALL be refused without a model call. A reply that cannot be read
SHALL leave it stale and return an error.

#### Scenario: Fails validation without a call
- **WHEN** a stale reworded question now contains the card's edited answer and is rechecked
- **THEN** it stays stale with the validation reason and no model call is made

#### Scenario: Unreadable recheck reply
- **WHEN** a stale reworded question is rechecked and the generator's reply is not a readable verdict
- **THEN** it stays stale and the recheck fails with an error saying the reply couldn't be read and to try again

### Requirement: Recheck outcome
When the generator says a rechecked reworded question still matches, it SHALL no longer be stale and SHALL record the
current question, answer and prompt version. When it says it does not, it SHALL stay stale with the generator's reason.

#### Scenario: Recheck succeeds
- **WHEN** a stale reworded question is rechecked and the generator says it still matches
- **THEN** it is no longer stale

#### Scenario: Recheck finds a mismatch
- **WHEN** a stale reworded question is rechecked and the generator says it no longer matches, giving a reason
- **THEN** it stays stale and its reason is the generator's reason

### Requirement: Delete a reworded question and the per-card setting
The system SHALL let the user delete one reworded question, and SHALL keep a per-card "Use reworded questions"
setting, on by default, that the user can switch off and on. It SHALL only have an effect while the card has a fresh
reworded question.

#### Scenario: Delete one
- **WHEN** the user deletes one of a card's two reworded questions
- **THEN** the card has one left and one free slot

#### Scenario: Switch it off
- **WHEN** the user switches "Use reworded questions" off for a card
- **THEN** the card's setting is off and its reworded questions are kept

### Requirement: No hidden reworded-question model calls
The system SHALL call the generator for reworded questions only when the user asks: at writing time when requested,
on demand, or on recheck. It SHALL NOT make or recheck them in the background on its own.

#### Scenario: Edit makes no call
- **WHEN** a card's question is edited
- **THEN** its reworded questions are marked stale and no reworded-question model call is made

### Requirement: Which question is asked
Each time a card is put in a study queue or an exam, the system SHALL choose the question to ask. It SHALL ask the
card's original question on the card's first showing (the card has never been rated), when the card's "Use reworded
questions" setting is off, for a multiple-choice card, and when the card has no fresh reworded question. Otherwise it
SHALL ask the original or one of the card's fresh reworded questions, each equally likely. A stale reworded question
SHALL never be asked.

#### Scenario: First showing is the original
- **GIVEN** a new card that has never been rated and has two fresh reworded questions
- **WHEN** it is first studied
- **THEN** the original question is shown

#### Scenario: Only the original or a fresh reworded question
- **GIVEN** a review card with one fresh and one stale reworded question
- **WHEN** it is studied repeatedly with a seeded random source
- **THEN** each showing is the original or the fresh reworded question, both are shown at least once, and the stale one is never shown

#### Scenario: Setting off
- **GIVEN** a review card with a fresh reworded question and "Use reworded questions" switched off
- **WHEN** it is studied or examined
- **THEN** the original question is always shown

#### Scenario: Only stale reworded questions
- **GIVEN** a review card whose reworded questions are all stale
- **WHEN** it is studied
- **THEN** the original question is shown

### Requirement: Reworded questions are marked with the card's checks
An answer to a reworded question SHALL be marked by one marker request against the card's own checks, with the
question as shown given to the marker. Asking a reworded question SHALL make no other model call.

#### Scenario: Marker sees the reworded question
- **GIVEN** a review card shown with its fresh reworded question
- **WHEN** the learner submits an answer
- **THEN** one marker request is made with the reworded question and the card's checks, and no generator call is made

### Requirement: Appeals use the question as shown
An appeal on a study mark or an exam answer SHALL give the appeal agent the question as it was shown, and the card's
question (which its checks were written for) when the two differ. A study mark with no recorded question SHALL use
the card's question.

#### Scenario: Appeal on a reworded question
- **GIVEN** a study mark of an answer to a reworded question
- **WHEN** it is appealed and the learner sends a message
- **THEN** the appeal agent's context holds the reworded question's text as the question asked, and the card's question

#### Scenario: Appeal on the original question
- **GIVEN** a study mark of an answer to the card's unchanged original question
- **WHEN** it is appealed
- **THEN** the appeal agent's context shows the card's question only

### Requirement: Reworded questions section on the card page
A free-text card's page SHALL have a "Reworded questions" section listing the card's reworded questions (at most two),
each with its text and a Delete button. It SHALL say plainly that Generate, Recheck and Regenerate each make one model
call. A multiple-choice card's page SHALL have no such section.

#### Scenario: Two variants listed
- **GIVEN** a free-text card written with reworded questions requested, whose generation has finished
- **WHEN** its card page opens
- **THEN** the Reworded questions section lists its two reworded questions and "Use reworded questions" is on

#### Scenario: Delete one
- **GIVEN** a card page with two reworded questions
- **WHEN** the user presses Delete on one
- **THEN** it is deleted with no model call, one is left and Generate becomes available

### Requirement: Generate one more from the card page
The Reworded questions section SHALL offer "Generate one more", which asks for one reworded question. When the card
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
A stale reworded question SHALL be labelled "Out of date: question or answer changed" and SHALL offer Recheck and
Regenerate. When its stale reason is not the edit reason (a recheck found it no longer matches), the reason SHALL be
shown too. Recheck SHALL recheck it. Regenerate SHALL delete it and ask for one new reworded question in its place.

#### Scenario: Answer edited
- **GIVEN** a card with two reworded questions whose answer was edited
- **WHEN** its page opens
- **THEN** both are labelled "Out of date: question or answer changed" with Recheck and Regenerate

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
