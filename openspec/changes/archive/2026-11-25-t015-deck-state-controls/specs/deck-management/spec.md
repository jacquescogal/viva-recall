## MODIFIED Requirements

### Requirement: Manage decks panel
The Library SHALL offer a "Manage decks" panel listing every deck as an indented tree, each subdeck under its parent, archived decks included, with its card count and due count (both including its subdecks), and Rename, New subdeck, Move to…, a state control and Delete actions for each. The delete dialog's subdeck count SHALL cover archived subdecks.

#### Scenario: Open panel
- **WHEN** the user clicks "Manage decks" in the Library
- **THEN** each deck is listed with its card and due counts and Rename and Delete actions

#### Scenario: Tree with roll-up counts
- **WHEN** "B" (2 cards) is under "A" (1 card) and the user opens Manage decks
- **THEN** "B" is listed indented directly under "A", "A" shows 3 cards and "B" shows 2 cards

#### Scenario: Delete dialog counts archived subdecks
- **WHEN** "A" has an active subdeck and an archived subdeck and the user clicks Delete on "A"
- **THEN** the dialog says "A" has 2 subdecks

### Requirement: Archived decks hidden from deck lists
Listing decks for pickers and the Library deck filter SHALL omit effectively archived decks, unless archived decks are explicitly requested, in which case they SHALL be included with their states. Manage decks SHALL request them. The Library's unfiltered card list SHALL omit cards in effectively archived decks unless archived cards are explicitly requested. Importing SHALL still match deck names against every deck, archived ones included.

#### Scenario: Archived deck absent from a picker
- **WHEN** "Physics" is archived and decks are listed for a picker
- **THEN** "Physics" is absent

#### Scenario: Including archived decks
- **WHEN** "Physics" is archived and decks are listed with archived decks included
- **THEN** "Physics" is present with state `archived`

#### Scenario: Library hides archived cards
- **WHEN** "Physics" is archived and the Library shows all cards
- **THEN** no card from Physics, or from any deck below it, is listed

#### Scenario: Including archived cards
- **WHEN** "Physics" is archived and cards are listed with archived cards included
- **THEN** Physics's cards are listed

## ADDED Requirements

### Requirement: Deck state badges in Manage decks
In Manage decks, a deck whose effective state is inactive or archived SHALL show a badge naming that state and, when the state comes from an ancestor, naming that ancestor.

#### Scenario: Archived deck listed with a badge
- **WHEN** "Physics" is archived and the user opens Manage decks
- **THEN** "Physics" is listed with an "Archived" badge and an Unarchive action

#### Scenario: Inherited state badge
- **WHEN** "Physics" is archived, its subdeck "Mechanics" is active, and the user opens Manage decks
- **THEN** "Mechanics" shows a badge saying it is archived from "Physics"

### Requirement: Deck state control in Manage decks
Each deck in Manage decks SHALL offer a state control. A deck whose own state is `active` or `inactive` SHALL offer Active, Inactive and Archive; a deck whose own state is `archived` SHALL offer Unarchive, which sets it to `active`. Changing the state SHALL update every deck picker, the Library and the Study screen without restarting.

#### Scenario: Archive a deck
- **WHEN** in Manage decks the user archives "Physics"
- **THEN** "Physics" disappears from the Study and Write deck pickers and from the Library deck filter, and stays listed in Manage decks as archived

#### Scenario: Unarchive a deck
- **WHEN** "Physics" is archived and shown in Manage decks and the user clicks Unarchive
- **THEN** "Physics" is active, is offered in the Study deck picker, and its due cards are queued when it is studied

#### Scenario: Make a deck inactive
- **WHEN** in Manage decks the user sets "Chemistry" to Inactive
- **THEN** "Chemistry" shows an "Inactive" badge and is dimmed in deck pickers

### Requirement: Deck states in pickers
Deck pickers SHALL leave out effectively archived decks unless the caller asks for them. They SHALL dim effectively inactive decks and mark them "inactive", while keeping them selectable. When a caller asks for archived decks, each SHALL be marked "archived" in the list and in the chosen deck's label or chip.

#### Scenario: Inactive deck dimmed
- **WHEN** "Chemistry" is inactive and the Study deck picker opens
- **THEN** "Chemistry" is listed dimmed and marked "inactive", and can be chosen

#### Scenario: Subdeck of an inactive deck
- **WHEN** "A" is inactive, its subdeck "B" is active, and a deck picker opens
- **THEN** "B" is dimmed and marked "inactive"

### Requirement: Name clash with an archived deck
When creating, renaming or moving a deck fails because the name is taken by an effectively archived sibling, the message SHALL say that the existing deck is archived.

#### Scenario: Create next to a hidden archived deck
- **WHEN** top-level "Physics" is archived and the user creates a top-level deck named "physics"
- **THEN** creation fails with a message naming "Physics" and saying it is archived

### Requirement: Archived decks refuse ratings
Every way of recording a study rating (submitting an answer, a manual rating, a self-rating and the one-tap Easy upgrade) SHALL be refused for a card whose deck is effectively archived, recording no mark and no review log entry and leaving its schedule unchanged.

#### Scenario: Deck archived mid-session
- **WHEN** a study session shows a card from "Physics", the user archives "Physics" and then rates the card manually or self-rates it
- **THEN** the rating is refused with a message saying the deck is archived and the card's review log and schedule are unchanged

#### Scenario: Easy upgrade after archiving
- **WHEN** a card was marked correct, its deck is then archived and the user taps Easy
- **THEN** the upgrade is refused and the Good rating stays
