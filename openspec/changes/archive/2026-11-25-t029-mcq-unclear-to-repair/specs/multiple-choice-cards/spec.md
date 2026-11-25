## ADDED Requirements

### Requirement: Unclear-question declines are identifiable
When option generation is declined because the question is too unclear, the failure that reaches the editor SHALL carry the stable code `mcq_unclear_question` together with the readable message, and the model's reason SHALL be recoverable from it. Other generation failures SHALL NOT carry that code.

#### Scenario: Decline carries the code
- **WHEN** the generator declines a request because "it" is ambiguous
- **THEN** the failure returned to the editor has code `mcq_unclear_question`, the message says the question is too unclear to suggest options, and the reason reads that "it" is ambiguous

#### Scenario: Other failures have no unclear code
- **WHEN** a request is refused because the question is blank, or the model's replies are invalid twice
- **THEN** the failure has no `mcq_unclear_question` code and no Fix with assistant is offered

### Requirement: Unclear questions offer Fix with assistant
When generating options fails because the question is too unclear, the editor's error SHALL offer "Fix with assistant", on Write cards and in multiple-choice card detail. It SHALL open the question rework chat for the draft, given the draft's question, its answer and wrong options, and the generator's reason. This is the only assistant multiple-choice card detail offers.

#### Scenario: Unclear error offers the assistant
- **WHEN** the user presses Generate and the generator declines because the question is unclear
- **THEN** the error with the reason is shown beside the rows with a "Fix with assistant" action, and the rows are unchanged

#### Scenario: Chat starts from the question and reason
- **WHEN** the user clicks Fix with assistant
- **THEN** the question rework chat opens and its first message, about the question and the generator's reason, arrives without the user typing anything

### Requirement: Using a reworded question
Choosing a reworded question in the question rework chat SHALL put it in the draft's question, close the chat and clear the error, leaving the rows as they were and saving nothing, so Generate can be pressed again. Editing the question SHALL also clear a shown generation error.

#### Scenario: Use a reworded question on an unsaved draft
- **WHEN** on Write cards the user chooses a reworded question in the chat
- **THEN** the chat closes, the question box holds the new question, the rows are unchanged, no card is created, the error is gone and Generate is enabled

#### Scenario: Use a reworded question in card detail
- **WHEN** in a multiple-choice card's detail the user chooses a reworded question in the chat
- **THEN** the chat closes, the question box holds the new question, the card itself is unchanged until the user saves, and Generate can be pressed again

#### Scenario: Editing the question clears the error
- **WHEN** an unclear-question error is shown and the user edits the question
- **THEN** the error is cleared

### Requirement: Draft is locked while generating
While Generate is busy, the multiple-choice editor's rows, the question box and the screen's Submit (Write cards) or Save (card detail) SHALL be disabled, the Write cards card-type switch SHALL be disabled, and Enter SHALL NOT submit. A generation result SHALL be applied only to the draft it was requested for: when the draft's question or rows no longer match the request, or the draft was replaced, the result SHALL be dropped and the draft left as it is.

#### Scenario: Submit disabled while generating
- **WHEN** the user presses Generate on a valid Write cards draft that still has an empty row
- **THEN** until the result arrives, the Submit button and the question box are disabled and pressing Enter does not create a card

#### Scenario: Save disabled while generating
- **WHEN** the user presses Generate in a multiple-choice card's detail
- **THEN** until the result arrives, Save and the question box are disabled

#### Scenario: Late result for a replaced draft is dropped
- **WHEN** a generation result arrives after the draft it was requested for was replaced by a new empty draft
- **THEN** the new draft stays empty

#### Scenario: Late result for a changed question is dropped
- **WHEN** a generation result arrives after the draft's question changed
- **THEN** the rows are left as they are

## MODIFIED Requirements

### Requirement: View and edit options in card detail
Card detail for a multiple-choice card SHALL show its question and options in the Write cards editor, the correct option in the Answer row and the others below in saved order, and SHALL let the user edit and save them under the multiple-choice option rules, keeping the schedule; the Answer row's option is saved as correct. It SHALL NOT show the checks, run checks or regression bank views, Regenerate checks, Manual marking or the flagged-card repair assistant.

#### Scenario: Edit an option and save
- **WHEN** the user opens a multiple-choice card, changes the text of an option and saves
- **THEN** the card's options are updated, the card stays a ready multiple-choice card with its schedule, and no checks panel is shown

#### Scenario: Change the correct option
- **WHEN** the user replaces the text in the Answer row and saves
- **THEN** the card's correct option and answer become that text

#### Scenario: Invalid edit is blocked
- **WHEN** the user clears the Answer row or makes two options the same
- **THEN** saving is disabled with a hint naming the problem

#### Scenario: Free-text card detail unchanged
- **WHEN** the user opens a free-text card
- **THEN** the checks, run checks, regression bank, edit card, history and appeals views and the Manual marking toggle are shown as before

#### Scenario: Correct option shown on top
- **WHEN** the user opens a card whose correct option is the third of its options
- **THEN** that option is shown in the Answer row, the other options follow in order, and saving keeps it as the correct option

#### Scenario: No flagged-card repair for multiple choice
- **WHEN** the user opens a multiple-choice card
- **THEN** no flagged-card "Fix with assistant" notice is shown; Fix with assistant appears only on an unclear-question generation error
