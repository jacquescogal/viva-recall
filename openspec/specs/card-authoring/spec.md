# card-authoring

## Purpose

Writing cards, the background generation queue, the markability test, the needs-attention state and the manual-marking toggle.

## Requirements

### Requirement: Create cards with user-written question and answer
The system SHALL let the user create a card with a question and an answer they write. The answer is the authority for what counts as correct. Cards SHALL belong to a deck. The Write cards screen SHALL choose the deck with the single-select deck picker, with creation enabled, so the user can create a new deck without leaving the screen. The chosen deck SHALL stay selected for the next card.

#### Scenario: Submit a card
- **WHEN** the user writes a question and an answer and submits the card
- **THEN** the card is saved with status `queued` and the editor clears so the user can write the next card

#### Scenario: Create a deck while writing
- **WHEN** the user types a new deck name into the deck picker on Write cards and chooses "Create deck “…”"
- **THEN** the deck is created and selected, and the next submitted card is saved into it

#### Scenario: No decks yet
- **WHEN** no decks exist
- **THEN** the deck picker prompts the user to type a name to create their first deck, and submitting is disabled until a deck is chosen

### Requirement: Background generation queue
The system SHALL generate checks for queued cards in a background queue in the main process, so the user can keep writing cards during an authoring session. The queue SHALL limit concurrent requests to the generator (default 2), SHALL retry on rate-limit errors with backoff, and SHALL survive the app restarting (queued cards resume on the next launch).

#### Scenario: Keep writing while generating
- **WHEN** three cards are generating and the user submits a fourth
- **THEN** the fourth card joins the queue and the editor stays responsive

#### Scenario: App restarted mid-queue
- **WHEN** the app closes while cards are `queued` or `generating`
- **THEN** on the next launch those cards return to `queued` and generation resumes

### Requirement: Markability test after generation
After checks are generated, the system SHALL mark each of the card's seeded test answers with the active marker profile. A card SHALL become `ready` only if every test answer gets its expected verdict. Otherwise it SHALL become `needs_attention`, with a reason naming the failing test answer and the checks that misfired.

#### Scenario: All test answers pass
- **WHEN** every seeded test answer is marked with its expected verdict
- **THEN** the card status becomes `ready`

#### Scenario: Paraphrase fails
- **WHEN** the seeded correct paraphrase is marked `wrong` because check `kp2` came back no
- **THEN** the card becomes `needs_attention` with the reason "A correct answer worded differently failed check kp2"

#### Scenario: Generator flags a likely factual error
- **WHEN** the generator's output includes an accuracy warning (for example, the answer says Pluto is a planet)
- **THEN** the card becomes `needs_attention` with the reason "Your answer may be wrong: …", checked before markability and quality warnings, and the checks still follow the user's answer

#### Scenario: Generator flags the question as vague
- **WHEN** the generator's output includes a quality warning (for example, the question asks two things)
- **THEN** the card becomes `needs_attention` with that warning as the reason, even if the test answers pass

### Requirement: Generation failure handling
If generation fails (provider error, or output that is still invalid after one retry with the validation errors fed back), the system SHALL set the card to `failed` and show the error. The user SHALL be able to retry.

#### Scenario: Invalid JSON twice
- **WHEN** the generator returns output that fails schema validation twice in a row
- **THEN** the card status becomes `failed`, the validation error is shown, and a Retry action is available

### Requirement: Session review screen
The system SHALL provide an end-of-session view listing the session's cards grouped by status (`ready`, `needs_attention`, `generating`/`queued`, `failed`), and SHALL show progress until no cards are still in the queue.

#### Scenario: End session with cards still generating
- **WHEN** the user ends the session while two cards are still generating
- **THEN** the review screen shows a progress indicator and updates each card's group as generation finishes

### Requirement: Needs-attention cards are blocked
A card in `needs_attention` SHALL show a `!` indicator and its reason wherever it is listed, and SHALL be left out of study queues until it is resolved. The user SHALL resolve it by editing the question and answer and regenerating, by editing checks (see marking-checks), or by turning on manual marking.

#### Scenario: Blocked from study
- **WHEN** a study session builds its due queue
- **THEN** no card with status `needs_attention`, `queued`, `generating`, or `failed` is included

#### Scenario: Regenerate after edit
- **WHEN** the user edits a needs-attention card's answer and chooses Regenerate
- **THEN** the card returns to `queued`, and the new checks are saved as a new check version

### Requirement: Manual marking toggle
The system SHALL let the user switch any free-text card to manual marking. A manual card SHALL be `ready` whatever its markability result, SHALL skip the marker during study, and SHALL be self-rated by the user. The user SHALL be able to turn manual marking off. If the card's current checks have not passed the markability test, turning manual marking off SHALL run that test again. Card detail SHALL NOT offer the toggle for multiple-choice cards.

#### Scenario: Resolve by manual marking
- **WHEN** the user turns on manual marking for a needs-attention card
- **THEN** the card becomes `ready`, loses its `!` indicator, and is shown as manually marked

#### Scenario: Switch back to auto marking
- **WHEN** the user turns manual marking off on a card whose checks never passed the markability test
- **THEN** the markability test runs, and the card becomes `ready` or `needs_attention` from the result

#### Scenario: No toggle for multiple-choice cards
- **WHEN** the user opens a multiple-choice card in Card detail
- **THEN** no Manual marking toggle is shown

### Requirement: Editing a ready card's question or answer
Editing the question or answer of a `ready` card SHALL require regenerating checks, and SHALL keep the card's FSRS schedule unless the user chooses to reset it.

#### Scenario: Minor edit to answer
- **WHEN** the user edits the answer of a ready card and keeps the schedule
- **THEN** checks are regenerated as a new version and the card's due date is unchanged

### Requirement: Confirm before deleting a card
Deleting a card SHALL require an in-app confirmation that states that the card's marks, appeals and review history will be deleted. Cancelling SHALL leave the card unchanged.

#### Scenario: Cancel delete
- **WHEN** the user clicks Delete on a card and then Cancel
- **THEN** the card and its history remain

### Requirement: Move cards to another deck
The system SHALL move a set of cards to another existing deck in one transaction. Moved cards SHALL keep their check versions, active check set, marks, appeals, regression bank, review log and schedule unchanged, the same as cards moved when their deck is deleted. If the target deck or any of the cards does not exist, the move SHALL fail and no card SHALL change.

#### Scenario: Move cards with history
- **WHEN** 3 cards in Chemistry with review history are moved to Biology
- **THEN** they are in Biology with identical FSRS state, review log and check versions

#### Scenario: Move to a nonexistent deck
- **WHEN** a move targets a deck that does not exist
- **THEN** the move fails with a readable error and every card stays in its deck with nothing changed

#### Scenario: Move includes a deleted card
- **WHEN** a move lists a card that no longer exists alongside existing cards
- **THEN** the move fails and none of the existing cards change deck

### Requirement: Duplicate a card
The system SHALL duplicate a card into an existing deck as a new card with the source's question, answer, manual-marking flag, status and other card content. The active check set SHALL be copied as the copy's version 1, with its markability verdict and data, and the bank entries SHALL be copied. The copy SHALL get a fresh schedule due now and SHALL have no marks, appeals, repair sessions or review log.

#### Scenario: Duplicate a ready card
- **WHEN** a ready card with checks and 4 bank entries is duplicated
- **THEN** the new card is `ready` with an identical active check set at version 1, has 4 bank entries, is due now, and has no marks or review log

#### Scenario: Source is untouched
- **WHEN** a card with marks and review history is duplicated
- **THEN** the source card keeps its deck, check versions, bank, marks, review log and schedule unchanged

#### Scenario: Duplicate a card still generating
- **WHEN** a card that is `queued` or `generating` is duplicated
- **THEN** the copy is `queued` and joins the generation queue

#### Scenario: Duplicate a multiple-choice card
- **WHEN** a multiple-choice card is duplicated
- **THEN** the copy is a `ready` multiple-choice card with the same question and options, a fresh schedule due now, and it is never put in the generation queue

#### Scenario: Duplicate into a nonexistent deck
- **WHEN** a card is duplicated into a deck that does not exist
- **THEN** the duplication fails and no card is created

### Requirement: Card page deck and actions
The card page SHALL show the card's deck by its full path, and SHALL offer "Move to…" and "Duplicate" beside Delete for both free-text and multiple-choice cards. A failed move or duplicate SHALL show a readable error and change nothing.

#### Scenario: Multiple-choice card
- **WHEN** the user opens a multiple-choice card
- **THEN** "Move to…" and "Duplicate" are shown beside Delete

#### Scenario: Duplicate a card that was deleted
- **WHEN** the card is deleted elsewhere and the user then duplicates it
- **THEN** a readable sentence says the card no longer exists and no card is created

### Requirement: Move a card from its page
"Move to…" on the card page SHALL open the single-select deck picker without the card's current deck. Choosing a deck SHALL move the card there, and the page SHALL then show the new deck.

#### Scenario: Move from the card page
- **WHEN** the user clicks "Move to…" on a card in Biology and chooses Chemistry
- **THEN** the card is in Chemistry and the page shows Chemistry as its deck

### Requirement: Duplicate a card from its page
"Duplicate" on the card page SHALL offer a target deck that defaults to the card's current deck. Confirming SHALL create the copy in the target deck and open the copy's page.

#### Scenario: Duplicate into the same deck
- **WHEN** the user opens a card in Biology, clicks Duplicate and confirms without changing the deck
- **THEN** a copy of the card is created in Biology and its page opens

#### Scenario: Duplicate into another deck
- **WHEN** the user clicks Duplicate, chooses Chemistry and confirms
- **THEN** the copy is created in Chemistry and its page opens, and the original stays in its deck

### Requirement: Explain a missing deck when writing a multiple-choice card
When the user is writing a multiple-choice card and no deck is chosen, the hint beside Submit SHALL say to choose a deck.

#### Scenario: No deck chosen
- **WHEN** the user is in multiple-choice mode and no deck is chosen
- **THEN** Submit is disabled and the hint beside it includes "Choose a deck"

### Requirement: Write cards hints
The Write cards screen SHALL show one short hint under the editor. In Free text mode it SHALL read exactly "Checks are generated in the background." In Multiple choice mode it SHALL read exactly "Multiple-choice cards need no generated checks." Neither hint SHALL describe keyboard keys. The keyboard behaviour SHALL be unchanged: Shift+Enter in the Free text fields adds a new line, and Enter in an empty option row submits a valid multiple-choice card.

#### Scenario: Free text hint
- **WHEN** the user is on Write cards in Free text mode
- **THEN** the hint reads "Checks are generated in the background." and does not mention Shift+Enter

#### Scenario: Shift+Enter still adds a new line
- **WHEN** the user presses Shift+Enter in the Free text Question field
- **THEN** a new line is inserted and nothing is submitted

#### Scenario: Multiple choice hint
- **WHEN** the user is on Write cards in Multiple choice mode
- **THEN** the hint reads "Multiple-choice cards need no generated checks." and does not mention Enter

#### Scenario: Enter in an empty option still submits
- **WHEN** a multiple-choice card is valid and the user presses Enter in an empty option row
- **THEN** the card is submitted
