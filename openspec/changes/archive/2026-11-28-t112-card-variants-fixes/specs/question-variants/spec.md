## MODIFIED Requirements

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
