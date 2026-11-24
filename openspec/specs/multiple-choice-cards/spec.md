# multiple-choice-cards Specification

## Purpose

Multiple-choice cards: a card kind whose answer is one correct option among several, created ready to study without generated checks.

## Requirements

### Requirement: Card kind
Every card SHALL have a kind, either `free` (a written answer marked by generated checks) or `mcq` (multiple choice). A multiple-choice card SHALL store its options in order and which one is correct. Cards that existed before multiple-choice support SHALL become `free` when the app upgrades and SHALL behave exactly as before.

#### Scenario: Existing card after upgrade
- **WHEN** the app upgrades a database that has a free-text card
- **THEN** the card has kind `free`, no options, and keeps its question, answer, status, checks and schedule

#### Scenario: New free-text card
- **WHEN** the user creates a card with a question and a written answer
- **THEN** the card has kind `free` and is queued for generation as before

### Requirement: Multiple-choice option rules
A multiple-choice card SHALL have a non-blank question and between 2 and 8 options. No option SHALL be blank, options SHALL be unique ignoring letter case and surrounding spaces, and exactly one option SHALL be marked correct. When any rule is broken the system SHALL refuse with a readable message naming the problem and SHALL save nothing. Option text and the question SHALL be saved trimmed.

#### Scenario: Only one option
- **WHEN** the user creates a multiple-choice card with a single option
- **THEN** creation fails with a message saying at least 2 options are needed, and no card is saved

#### Scenario: Too many options
- **WHEN** the user creates a multiple-choice card with 9 options
- **THEN** creation fails with a message saying at most 8 options are allowed, and no card is saved

#### Scenario: Two correct options
- **WHEN** the user marks two options as correct
- **THEN** creation fails with a message saying exactly one option must be correct, and no card is saved

#### Scenario: No correct option
- **WHEN** no option is marked correct
- **THEN** creation fails with a message saying exactly one option must be correct, and no card is saved

#### Scenario: Duplicate options
- **WHEN** the options include "Mars" and " mars "
- **THEN** creation fails with a message naming the repeated option, and no card is saved

#### Scenario: Blank option
- **WHEN** one of the options is empty or only spaces
- **THEN** creation fails with a message saying options can't be blank, and no card is saved

### Requirement: Create a multiple-choice card
The system SHALL let the user create a multiple-choice card in a deck from a question and its options. The card SHALL be saved with status `ready`, SHALL be scheduled due immediately, and SHALL NOT enter the generation queue. The card's answer SHALL be the text of the correct option.

#### Scenario: Create a valid multiple-choice card
- **WHEN** the user creates a card with the question "Which planet is largest?", options Mars, Venus and Jupiter, and Jupiter marked correct
- **THEN** the card has kind `mcq`, status `ready`, its answer is "Jupiter", it is due now, and no generation job exists for it

#### Scenario: Unknown deck
- **WHEN** the user creates a multiple-choice card in a deck that does not exist
- **THEN** creation fails and no card is saved

### Requirement: Edit a multiple-choice card
The system SHALL let the user edit a multiple-choice card's question, options and correct option under the same rules as creation. Editing SHALL keep the card's schedule and review history, and SHALL NOT queue generation. Actions that only apply to free-text cards (editing the written answer, regenerating checks) SHALL refuse multiple-choice cards with a readable message.

#### Scenario: Edit options keeps the schedule
- **WHEN** the user changes the options of a scheduled multiple-choice card and marks a different option correct
- **THEN** the new options and correct option are saved, the answer becomes the new correct option's text, the due date and review history are unchanged, and no generation job is created

#### Scenario: Invalid edit
- **WHEN** the user edits a multiple-choice card so that two options are the same
- **THEN** the edit fails with a readable message and the card keeps its previous question and options

#### Scenario: Edit a free-text card as multiple choice
- **WHEN** a multiple-choice edit is requested for a free-text card
- **THEN** the edit fails with a message saying the card is not multiple choice, and the card is unchanged

#### Scenario: Toggle manual marking on a multiple-choice card
- **WHEN** manual marking is turned on or off for a multiple-choice card
- **THEN** the card stays `ready` and no generation job is created

#### Scenario: Regenerate a multiple-choice card
- **WHEN** check regeneration or a written-answer edit is requested for a multiple-choice card
- **THEN** it fails with a message saying multiple-choice cards have no generated checks, and no generation job is created

### Requirement: Multiple-choice cards are held out of study for now
Until study sessions can present and mark multiple-choice cards (a later task, T-008, lifts this), the study queue and study-ahead SHALL NOT include multiple-choice cards, even when they are due. They keep their schedule while held out.

#### Scenario: Due multiple-choice card in a study session
- **WHEN** a deck has a due free-text card and a due multiple-choice card and the user starts studying it, now or ahead
- **THEN** the session contains only the free-text card, and the multiple-choice card keeps its schedule
