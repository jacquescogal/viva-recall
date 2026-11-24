## ADDED Requirements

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
