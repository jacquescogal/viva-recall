## ADDED Requirements

### Requirement: Deck states
Every deck SHALL have a state: `active`, `inactive` or `archived`. New decks SHALL be `active`, and upgrading SHALL make every existing deck `active`. An inactive deck stays visible but is left out of "all decks". An archived deck is hidden from deck lists by default and can't be studied, but keeps its cards and history and can be made active again.

#### Scenario: New and upgraded decks are active
- **WHEN** a deck is created, or a database from before deck states is upgraded
- **THEN** the deck's state is `active`

#### Scenario: Unarchive keeps history
- **WHEN** "Physics" has cards with review history, is archived and is then set back to `active`
- **THEN** its cards, schedules and review history are unchanged

### Requirement: Effective deck state
A deck's effective state SHALL be the strictest of its own state and the states of all its ancestors, where `archived` is stricter than `inactive` and `inactive` is stricter than `active`. Every rule about inactive or archived decks SHALL use the effective state. Each listed deck SHALL report both its own state and its effective state.

#### Scenario: Archived parent
- **WHEN** deck A is archived and its subdeck B is active
- **THEN** B's effective state is `archived` and B's cards are not studyable

#### Scenario: Inactive parent
- **WHEN** deck A is inactive and its subdeck B is active
- **THEN** B's effective state is `inactive`

#### Scenario: Moving under an archived deck
- **WHEN** an active deck B is moved under archived deck A
- **THEN** B's own state stays `active` and its effective state becomes `archived`

### Requirement: Set a deck's state
The app SHALL let a deck's own state be set to `active`, `inactive` or `archived`. Setting it SHALL NOT change its subdecks' own states, and SHALL be refused for a deck that does not exist or an unknown state.

#### Scenario: Archive a deck
- **WHEN** the state of "Physics" is set to `archived`
- **THEN** "Physics" reports state `archived`, and its subdecks keep their own states

#### Scenario: Unknown deck
- **WHEN** the state of a deck that no longer exists is set
- **THEN** the request fails with an error

### Requirement: All decks means active decks
Wherever an empty deck selection means "all decks" for study, study ahead, due counts and Study screen statistics, it SHALL cover only effectively active decks. Inactive decks SHALL still be selectable explicitly.

#### Scenario: Inactive deck left out of all decks
- **WHEN** "Biology" is active, "Chemistry" is inactive, both have due cards, and the Study screen shows statistics with no deck selected
- **THEN** the due count and statistics cover only Biology's cards

### Requirement: Archived decks hidden from deck lists
Listing decks for pickers, the Library and Manage decks SHALL omit effectively archived decks, unless archived decks are explicitly requested, in which case they SHALL be included with their states. The Library's unfiltered card list SHALL omit cards in effectively archived decks. Importing SHALL still match deck names against every deck, archived ones included.

#### Scenario: Archived deck absent from a picker
- **WHEN** "Physics" is archived and decks are listed for a picker
- **THEN** "Physics" is absent

#### Scenario: Including archived decks
- **WHEN** "Physics" is archived and decks are listed with archived decks included
- **THEN** "Physics" is present with state `archived`

#### Scenario: Library hides archived cards
- **WHEN** "Physics" is archived and the Library shows all cards
- **THEN** no card from Physics, or from any deck below it, is listed

### Requirement: Forecast breakdown shows deck paths
The forecast calendar's per-day breakdown SHALL label each deck with its full path.

#### Scenario: Subdeck in the breakdown
- **WHEN** a day's due cards include cards in subdeck B of deck A
- **THEN** the breakdown row reads "A / B"

## MODIFIED Requirements

### Requirement: Deck counts include subdecks
A deck's card count and due count SHALL include the cards of all its subdecks, at every depth. The due count SHALL include only subdecks that the deck's selection would study: those with the same effective state as the deck. An effectively archived deck SHALL show no due cards.

#### Scenario: Parent counts a subdeck's cards
- **WHEN** "B" is moved under "A", "A" has one due card and "B" has two cards of which one is due
- **THEN** "A" shows 3 cards and 2 due, and "B" shows 2 cards and 1 due

#### Scenario: Inactive subdeck's due cards
- **WHEN** active "A" has one due card and its inactive subdeck "B" has one due card
- **THEN** "A" shows 2 cards and 1 due, and "B" shows 1 due

#### Scenario: Archived deck's due count
- **WHEN** "Physics" is archived and has due cards
- **THEN** its due count is 0
