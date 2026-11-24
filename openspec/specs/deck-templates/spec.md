# deck-templates Specification

## Purpose

Bundled starter-deck content: the template file format that describes a deck tree and its cards with pre-generated checks, how templates are validated, and the guarantee that bundled cards mark as intended.

## Requirements

### Requirement: Deck template format
A deck template SHALL be a JSON file with a format version, a template id and name, and a deck tree. Each deck in the tree SHALL have a name, optional child decks, and optional cards. Each card SHALL have a template-unique id, a question, an answer and a check set in the marking-checks format, including its seeded test answers. Deck names SHALL be unique case-insensitively across the tree. Cards SHALL be free text.

#### Scenario: Loading a valid template
- **WHEN** a template file with format version 1, a deck tree and valid cards is loaded
- **THEN** the loader returns the typed template and a flat list of its cards, each with the path of deck names from the root to its deck

#### Scenario: Unsupported format version
- **WHEN** a template file declares a format version other than 1
- **THEN** loading fails with an error naming the unsupported version

#### Scenario: Duplicate deck names or card ids
- **WHEN** a template has two decks named "Moons" and "moons", or two cards with the same id
- **THEN** validation fails with an error naming the duplicate

### Requirement: Template cards carry valid checks
Every card in a template SHALL have a check set that passes check-set validation with the seeded-test-answer rules: 3 to 5 test answers, including a correct paraphrase and a wrong answer containing a misconception, plus a wrong incomplete answer when the rule has two or more groups. Validation SHALL report every failing card by id.

#### Scenario: Bundled template validated offline
- **WHEN** the unit test suite runs without network access
- **THEN** every card in the bundled Solar System template passes check-set validation and has 3 to 5 test answers including a paraphrase and a misconception

#### Scenario: Card with an invalid check set
- **WHEN** a template card's rule references a key point that does not exist, or it has no misconception test answer
- **THEN** validation fails with an error that names the card id and the check-set error

### Requirement: Solar System starter template
The app SHALL bundle a Solar System template with a root deck "Solar System" and child decks "Planets", "Moons" and "Sun & Small Bodies", holding about 30 factually correct free-text cards between them. Checks SHALL be committed as static JSON, not generated at runtime.

#### Scenario: Bundled tree and size
- **WHEN** the bundled Solar System template is loaded
- **THEN** its root deck is "Solar System" with children "Planets", "Moons" and "Sun & Small Bodies", and it has between 25 and 35 cards

### Requirement: Live alignment check against Jev
The project SHALL have an opt-in live test that marks every bundled card with Jev at the default thresholds (0.7 / 0.3): the card's own answer, expected correct, and each seeded test answer, expected its stated verdict. Any mismatch SHALL be reported with the card, the answer, the verdict and the checks that misfired. Without `TYPESAFE_API_KEY` the test SHALL be skipped.

#### Scenario: Card answers marked correct
- **WHEN** `TYPESAFE_API_KEY` is set and `npm test -- solarSystem.live` runs
- **THEN** every card's own answer is marked `correct` by Jev at 0.7 / 0.3 against its bundled checks

#### Scenario: Seeded test answers get their expected verdicts
- **WHEN** `TYPESAFE_API_KEY` is set and the live test runs
- **THEN** every seeded test answer gets its expected verdict, and any mismatch is reported naming the card, the answer and the checks whose bands misfired

#### Scenario: No API key
- **WHEN** `TYPESAFE_API_KEY` is not set and `npm test` runs
- **THEN** the live test is skipped and the suite passes

### Requirement: Solar System deck seeded once at startup
When the app starts, the system SHALL seed the bundled Solar System template unless the `seeded_templates` setting already records `solar-system`, independent of the setup wizard so existing users also receive it. Seeding SHALL create the deck tree and cards and record the seeding in one transaction. Once recorded, the template SHALL NOT be seeded again. If a top-level deck named "Solar System" (case-insensitive) exists, seeding SHALL create nothing and still record the seeding.

#### Scenario: Fresh install
- **WHEN** the app starts with an empty database
- **THEN** "Solar System" with its subdecks "Planets", "Moons" and "Sun & Small Bodies" exists and holds every template card

#### Scenario: Deleted after seeding
- **WHEN** the deck was seeded, the user deleted it, and the app restarts
- **THEN** the Solar System deck is not recreated

#### Scenario: Existing top-level Solar System deck
- **WHEN** an existing user already has a top-level deck named "Solar System" and first starts this version
- **THEN** no deck or card is added and the seeding is recorded

#### Scenario: Template file unavailable
- **WHEN** the bundled template file cannot be read or fails validation at startup
- **THEN** the app still starts, nothing is created, and seeding is not recorded so a later start can retry

### Requirement: Seeded cards are study-ready without generation
Each seeded card SHALL be a ready free-text card with manual marking off, an active check set at version 1 taken from the template (author `generator`, prompt version `template:solar-system@<format version>`, markability passed), its test answers stored as `seeded` regression-bank entries, and a fresh review schedule. Seeding SHALL NOT enqueue a generation job or call the generator. The template file SHALL be found in both development and packaged builds.

#### Scenario: Seeded cards are ready
- **WHEN** the app starts on a fresh install
- **THEN** every template card is `ready` with an active check set and seeded bank entries, and no generation job or generator request exists

#### Scenario: Seeded card is auto-marked
- **WHEN** Jev is configured and the user studies a seeded card and types its expected answer
- **THEN** the answer is auto-marked through the normal marker path, with no calibration, generation or other extra setup
