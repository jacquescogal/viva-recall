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
The system SHALL let the user switch any card to manual marking. A manual card SHALL be `ready` whatever its markability result, SHALL skip the marker during study, and SHALL be self-rated by the user. The user SHALL be able to turn manual marking off. If the card's current checks have not passed the markability test, turning manual marking off SHALL run that test again.

#### Scenario: Resolve by manual marking
- **WHEN** the user turns on manual marking for a needs-attention card
- **THEN** the card becomes `ready`, loses its `!` indicator, and is shown as manually marked

#### Scenario: Switch back to auto marking
- **WHEN** the user turns manual marking off on a card whose checks never passed the markability test
- **THEN** the markability test runs, and the card becomes `ready` or `needs_attention` from the result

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
