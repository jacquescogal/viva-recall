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

### Requirement: Write multiple-choice cards
The Write cards screen SHALL offer a Free text / Multiple choice switch. In Multiple choice mode the answer box SHALL be replaced by an option list where the user can add options (up to 8), remove options, and choose the one correct option with a radio button. Empty option slots SHALL be ignored when submitting. After a successful submit the question and options SHALL clear while the mode and the chosen deck stay.

#### Scenario: Submit a multiple-choice card
- **WHEN** the user in Multiple choice mode writes a question, fills 3 options, marks one correct and submits
- **THEN** a multiple-choice card with those 3 options and that correct option is created in the chosen deck, and the editor clears with Multiple choice mode and the deck still selected

#### Scenario: Empty slots are ignored
- **WHEN** the user fills 3 options, leaves a fourth slot empty, marks one correct and submits
- **THEN** the card is created with the 3 filled options

#### Scenario: Remove an option
- **WHEN** the user removes the option marked correct
- **THEN** the option disappears and no option is marked correct

#### Scenario: Switch back to free text
- **WHEN** the user switches from Multiple choice to Free text
- **THEN** the answer box is shown again and the question text is kept

### Requirement: Multiple-choice submit is blocked until valid
In Multiple choice mode, submitting SHALL be disabled while the question and filled options break the multiple-choice option rules, and the screen SHALL show a hint naming what is wrong.

#### Scenario: No correct option chosen
- **WHEN** the user has a question and 3 filled options but has not marked any option correct
- **THEN** the submit button is disabled, a hint says to mark exactly one option as correct, and pressing Enter does not create a card

#### Scenario: Repeated option
- **WHEN** two filled options are the same ignoring case and surrounding spaces
- **THEN** the submit button is disabled and the hint names the repeated option

### Requirement: Keyboard flow for multiple-choice writing
Enter SHALL advance through the multiple-choice editor without the mouse: Enter in the question moves to the first option; Enter in a filled option moves to the next option, adding a new empty option after the last one while fewer than 8 exist; Enter in an empty option submits the card when it is valid. Shift+Enter in the question inserts a new line.

#### Scenario: Enter through the options
- **WHEN** the user types a question and presses Enter, then types an option and presses Enter after each of the 3 default slots
- **THEN** focus moves from the question to option 1, 2 and 3, and then to a newly added fourth empty option

#### Scenario: Enter in an empty option submits
- **WHEN** the card is valid and the user presses Enter in an empty option
- **THEN** the card is submitted

### Requirement: View and edit options in card detail
Card detail for a multiple-choice card SHALL show its question, options and correct option, and SHALL let the user edit them and save under the multiple-choice option rules, keeping the schedule. It SHALL NOT show the checks, run checks or regression bank views, the Regenerate checks action, the Manual marking toggle or the repair assistant for a multiple-choice card.

#### Scenario: Edit an option and save
- **WHEN** the user opens a multiple-choice card, changes the text of an option and saves
- **THEN** the card's options are updated, the card stays a ready multiple-choice card with its schedule, and no checks panel is shown

#### Scenario: Change the correct option
- **WHEN** the user marks a different option correct and saves
- **THEN** the card's correct option and answer become that option

#### Scenario: Invalid edit is blocked
- **WHEN** the user clears the correct mark or makes two options the same
- **THEN** saving is disabled with a hint naming the problem

#### Scenario: Free-text card detail unchanged
- **WHEN** the user opens a free-text card
- **THEN** the checks, run checks, regression bank, edit card, history and appeals views and the Manual marking toggle are shown as before

### Requirement: Multiple-choice cards in study
Due multiple-choice cards SHALL be part of the study queue and study-ahead together with free-text cards, ordered by due date. The due counts shown for decks and on the Study screen, the forecast and the maturity figures SHALL count exactly the cards a study session would present.

#### Scenario: Due multiple-choice card in a study session
- **WHEN** a deck has a due free-text card and a due multiple-choice card and the user starts studying it, now or ahead
- **THEN** the session contains both cards

#### Scenario: Due counts agree with the session
- **WHEN** a deck has one due free-text card and one due multiple-choice card
- **THEN** the deck's due count and the Study screen's due count are both 2, and the forecast counts both cards

### Requirement: Shuffled options in study
Each time a multiple-choice card is presented in a study session, its options SHALL be shown in a fresh random order, each numbered by its displayed position. The order SHALL NOT reveal which option is correct.

#### Scenario: Shown twice across sessions
- **WHEN** the same multiple-choice card is presented in two study sessions
- **THEN** each session shuffles its options independently, and the submitted choice is marked by which option it is, not by where it was shown

### Requirement: Choosing and submitting an option
While a multiple-choice card is shown, the user SHALL choose an option by clicking it or pressing its number, and SHALL submit the chosen option with Submit or Enter. Submitting SHALL be impossible until an option is chosen, and choosing another option before submitting SHALL replace the choice.

#### Scenario: Nothing chosen
- **WHEN** a multiple-choice card is shown and the user presses Enter without choosing an option
- **THEN** nothing is submitted

#### Scenario: Change the choice
- **WHEN** the user clicks one option and then another, then submits
- **THEN** the second option is submitted

### Requirement: Deterministic multiple-choice marking
Submitting a multiple-choice answer SHALL be marked by comparing the chosen option with the card's correct option, without any marker request and without needing a calibrated marker. A correct choice SHALL get verdict `correct` and rating Good, with the usual one-tap Easy upgrade; a wrong choice SHALL get verdict `wrong` and rating Again. The same rule SHALL be reusable wherever multiple-choice answers are marked.

#### Scenario: Correct option
- **WHEN** the user picks the correct option of a due multiple-choice card and submits
- **THEN** the verdict is `correct`, FSRS gets Good, and no marker request is made

#### Scenario: Easy upgrade
- **WHEN** the result of a correct choice is shown and the user presses That was easy
- **THEN** the Good rating is replaced by Easy

#### Scenario: Wrong option
- **WHEN** the user picks a wrong option and submits
- **THEN** the verdict is `wrong`, FSRS gets Again, and no marker request is made

#### Scenario: Option removed mid-session
- **WHEN** the chosen option no longer exists on the card because the card was edited after the session started
- **THEN** submitting fails with a readable message and no mark or rating is recorded

### Requirement: Multiple-choice answers are recorded
Each submitted multiple-choice answer SHALL be stored as a mark holding the chosen option's text, the verdict and the answer time, with no check-set version and no marker profile, and SHALL add a review-log entry with source `auto` linked to that mark. The answer time SHALL run from when the question is shown until submit.

#### Scenario: Mark and log entry
- **WHEN** the question was shown for 12 seconds before the user submitted a choice
- **THEN** a mark with the chosen option and verdict is stored, and a review-log entry with source `auto` links to it, both recording about 12 seconds

#### Scenario: Mark history
- **WHEN** the user opens a multiple-choice card's mark history after studying it
- **THEN** each past choice is listed with its verdict and time, without a check version

### Requirement: Multiple-choice result
After a multiple-choice answer is submitted, the result SHALL show the verdict, highlight the correct option, and mark the chosen option when it was wrong. The rating SHALL already be applied, so Next SHALL be available, and That was easy SHALL be offered after a correct choice.

#### Scenario: Wrong choice result
- **WHEN** the user picks a wrong option and submits
- **THEN** the correct option is highlighted, the chosen option is shown as wrong, the rating is Again, and Next has focus

### Requirement: Multiple-choice marks cannot be disputed
A multiple-choice mark SHALL NOT be disputable: the study result and the card's mark history SHALL NOT show Dispute for it, and opening an appeal on it SHALL fail with a message saying multiple-choice marks can't be disputed.

#### Scenario: No Dispute on the result
- **WHEN** a multiple-choice result is shown, correct or wrong
- **THEN** no Dispute action is shown

#### Scenario: Appeal refused
- **WHEN** an appeal is requested for a multiple-choice mark
- **THEN** it fails with a readable message and no appeal is created

### Requirement: Multiple-choice cards ignore manual marking in study
A multiple-choice card SHALL always be marked by its options in study, even if manual marking is turned on for it.

#### Scenario: Manual marking on
- **WHEN** manual marking is on for a multiple-choice card and the user submits a choice
- **THEN** the choice is marked as correct or wrong and rated automatically

### Requirement: Suggest multiple-choice options
The system SHALL let the user ask the generator agent to fill the empty option slots of a multiple-choice draft from its question, an optional answer, the wrong options already written, and the number of empty slots. The result SHALL hold the answer separately from the newly generated wrong options. The answer SHALL be the user's answer when one was given; otherwise it SHALL be generated and use one of the slots. Generating options SHALL NOT save or change any card.

#### Scenario: Fill wrong options for a given answer
- **WHEN** the user asks for options for "Which planet is largest?" with answer "Jupiter", wrong option "Mars" and 2 empty slots, and the model replies with " Saturn " and "Neptune"
- **THEN** the result's answer is "Jupiter" and its wrong options are "Saturn" and "Neptune", trimmed

#### Scenario: Generate the answer too
- **WHEN** the user asks for options with only a question and 2 empty slots, and the model replies with an answer and one wrong option
- **THEN** the result's answer is the generated answer and its wrong options are the one generated wrong option

#### Scenario: Nothing is saved
- **WHEN** options are generated for a draft
- **THEN** no card is created or changed

#### Scenario: Live generation
- **WHEN** the opt-in live test runs with live credentials and a question-only request
- **THEN** the generator returns a plausible answer and distinct wrong options different from it

### Requirement: Option suggestion requests are checked
A request to suggest options SHALL have a non-blank question and at least one empty slot, and its filled options plus empty slots SHALL total at most 4. Options already written SHALL NOT be blank, repeated ignoring letter case, or equal to the answer. A request breaking these rules SHALL be refused with a readable message naming the problem, without asking the model.

#### Scenario: Too many options for authoring
- **WHEN** the user asks for 2 slots with an answer and 2 wrong options already written
- **THEN** the request fails with a message saying at most 4 options are allowed, and the model is not asked

#### Scenario: Blank question
- **WHEN** the user asks for options with a question that is only spaces
- **THEN** the request fails with a message asking for a question, and the model is not asked

### Requirement: Generated options are checked
Generated options SHALL be trimmed and SHALL be non-blank, unique ignoring letter case, different from the answer and from every option already written, and exactly as many as the empty slots need. When the model's reply breaks a rule, the system SHALL ask once more, sending the problems found, and SHALL use the second reply if it is valid. When the second reply is also invalid, the request SHALL fail with a readable message naming the problems.

#### Scenario: Duplicate fixed on retry
- **WHEN** the model's first reply repeats the answer or an option already written, and its second reply is valid
- **THEN** the system retries once with the problems found and returns the second reply's options

#### Scenario: Invalid twice
- **WHEN** both of the model's replies break the rules
- **THEN** the request fails with a readable message naming the problems

### Requirement: Unclear questions are declined
The generator agent SHALL be able to decline when a question is too unclear to answer or to write alternatives for. A declined request SHALL fail with a readable message saying the question is too unclear, including the model's reason, SHALL NOT be retried, and SHALL save nothing.

#### Scenario: Model declines an unclear question
- **WHEN** the model declines because the question is unclear
- **THEN** the call fails with a message saying the question is too unclear to suggest options, with the model's reason, and nothing is saved
