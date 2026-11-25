## RENAMED Requirements

- FROM: `### Requirement: Manage decks panel`
- TO: `### Requirement: Manage the current deck`

- FROM: `### Requirement: New subdeck from Manage decks`
- TO: `### Requirement: New subdeck of the current deck`

- FROM: `### Requirement: Move a deck from Manage decks`
- TO: `### Requirement: Move the current deck`

- FROM: `### Requirement: Deck state badges in Manage decks`
- TO: `### Requirement: Deck state badge for the current deck`

- FROM: `### Requirement: Deck state control in Manage decks`
- TO: `### Requirement: Deck state control for the current deck`

## MODIFIED Requirements

### Requirement: Manage the current deck
With a deck current (selected in the deck navigation panel, which shows the tree), the Library content pane header SHALL show its path, card and due counts (both including its subdecks, archived ones included), and Rename, New subdeck, Move to…, a state control and Delete. There SHALL be no separate "Manage decks" panel. The delete dialog's subdeck count SHALL cover archived subdecks, and when any are effectively archived the dialog SHALL say how many.

#### Scenario: Open panel
- **WHEN** the user selects a deck in the deck navigation panel
- **THEN** the content pane header shows its card and due counts and Rename and Delete actions

#### Scenario: Tree with roll-up counts
- **WHEN** "B" (2 cards) is under "A" (1 card) and "A" is expanded in the deck navigation panel
- **THEN** "B" is listed indented directly under "A", the header shows 3 cards when "A" is current, and it shows 2 cards when "B" is current

#### Scenario: Delete dialog counts archived subdecks
- **WHEN** "A" has an active subdeck and an archived subdeck, and the user clicks Delete with "A" current
- **THEN** the dialog says "A" has 2 subdecks

#### Scenario: Delete dialog names archived subdecks
- **WHEN** "A" has 3 subdecks, 2 of them archived, and the user clicks Delete with "A" current
- **THEN** the dialog says its 3 subdecks include 2 archived subdecks

#### Scenario: No archived subdecks
- **WHEN** none of "A"'s subdecks are archived and the user clicks Delete with "A" current
- **THEN** the dialog does not mention archived subdecks

#### Scenario: No Manage decks panel
- **WHEN** the Library is open
- **THEN** it offers no "Manage decks" button or panel

#### Scenario: Rename the current deck
- **WHEN** "B" under "A" is current and the user renames it to "Bee"
- **THEN** the deck navigation panel, the header and the Deck column of B's cards show "Bee"

#### Scenario: Rename onto a sibling's name
- **WHEN** "A" contains "B" and "C", "B" is current, and the user renames it to "c"
- **THEN** a readable "already exists in A" message is shown and "B" keeps its name

### Requirement: New subdeck of the current deck
With a deck current, the content pane header SHALL offer "New subdeck", which asks for a name and creates a deck under the current deck, following the unique-name rule. The new subdeck SHALL become the current deck, and its parent SHALL be expanded in the deck navigation panel.

#### Scenario: Add a subdeck
- **WHEN** "A" is current and the user adds subdeck "C"
- **THEN** "C" appears indented under "A" in the deck navigation panel with 0 cards and becomes the current deck

#### Scenario: Subdeck name taken
- **WHEN** "A" contains "C" and the user adds subdeck "c" under "A"
- **THEN** a readable "already exists in A" message is shown and no deck is added

### Requirement: Move the current deck
With a deck current, the content pane header SHALL offer "Move to…", which lets the user choose "Top level" or another deck and then moves the current deck there. The deck itself and its subdecks SHALL NOT be offered as targets. A refused move SHALL show its readable message. After a move, the deck SHALL stay current and its new parent SHALL be expanded in the deck navigation panel.

#### Scenario: Move to the top level
- **WHEN** "A" contains "B", "B" is current, and the user picks "Move to…" > "Top level"
- **THEN** "B" appears at the root of the deck navigation panel and stays current

#### Scenario: Own subdecks not offered
- **WHEN** "A" contains "B" and the user opens "Move to…" with "A" current
- **THEN** neither "A" nor "B" is offered as a target

#### Scenario: Move under another deck
- **WHEN** "B" under "A" is current and the user moves it under "C"
- **THEN** the deck navigation panel shows "B" under an expanded "C", "B" stays current, and the header reads "C / B"

### Requirement: Delete dialog for a deck with subdecks
With a deck current, choosing Delete in the content pane header on a deck that has subdecks SHALL open the delete dialog with the "Move cards" and "Delete cards" choices, and SHALL say how many direct subdecks it has and that they move up a level with "Move cards" or are deleted, with all their cards, with "Delete cards". After a deck is deleted, its parent SHALL become the current deck, or "All decks" for a top-level deck.

#### Scenario: Dialog states the subdeck count
- **WHEN** "A" contains 2 subdecks and the user clicks Delete with "A" current
- **THEN** the dialog says those 2 subdecks will move up a level or be deleted, depending on the choice

#### Scenario: Parent becomes current after a delete
- **WHEN** "B" under "A" has subdecks, "B" is current, and the user deletes it with "Move cards"
- **THEN** "B"'s subdecks are listed directly under "A" in the deck navigation panel and "A" becomes the current deck

#### Scenario: Top-level deck deleted
- **WHEN** top-level deck "C" is current and the user deletes it
- **THEN** "All decks" becomes the current deck

### Requirement: Archived decks hidden from deck lists
Listing decks for pickers and the Library's deck navigation panel SHALL omit effectively archived decks unless they are explicitly requested, in which case they SHALL be included with their states. The panel SHALL request them while "Show archived" is on; managing the current deck SHALL always count them. The Library's unfiltered card list SHALL omit cards in effectively archived decks unless requested. Importing SHALL still match deck names against every deck.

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

### Requirement: Deck state badge for the current deck
With a deck current, the content pane header SHALL show a badge naming the deck's state when its effective state is inactive or archived. When the state comes from an ancestor, the badge SHALL name that ancestor.

#### Scenario: Archived deck listed with a badge
- **WHEN** "Physics" is archived, "Show archived" is on, and the user selects "Physics"
- **THEN** the header shows an "Archived" badge and an Unarchive action

#### Scenario: Inherited state badge
- **WHEN** "Physics" is archived, its subdeck "Mechanics" is active, "Show archived" is on, and the user selects "Mechanics"
- **THEN** the header shows a badge saying it is archived from "Physics"

### Requirement: Deck state control for the current deck
With a deck current, the content pane header SHALL offer a state control. A deck whose own state is `active` or `inactive` SHALL offer Active, Inactive and Archive. A deck whose own state is `archived` SHALL offer Unarchive, which sets it to `active`. Changing the state SHALL update every deck picker, the Library and the Study screen without restarting.

#### Scenario: Archive a deck
- **WHEN** "Physics" is current and the user archives it from the header
- **THEN** "Physics" disappears from the Study and Write deck pickers and, while "Show archived" is off, from the deck navigation panel, and it stays listed there as archived while "Show archived" is on

#### Scenario: Unarchive a deck
- **WHEN** "Physics" is archived and current with "Show archived" on, and the user clicks Unarchive
- **THEN** "Physics" is active, is offered in the Study deck picker, and its due cards are queued when it is studied

#### Scenario: Make a deck inactive
- **WHEN** "Chemistry" is current and the user sets it to Inactive from the header
- **THEN** "Chemistry" shows an "Inactive" badge and is dimmed in deck pickers

## ADDED Requirements

### Requirement: New top-level deck
With "All decks" current, the Library content pane header SHALL offer "New deck", which asks for a name and creates a top-level deck following the unique-name rule. The new deck SHALL become the current deck.

#### Scenario: New top-level deck
- **WHEN** "All decks" is current and the user clicks "New deck" and enters "Physics"
- **THEN** a top-level deck "Physics" is created, listed in the deck navigation panel, and becomes the current deck

#### Scenario: New deck name taken
- **WHEN** a top-level deck "Biology" exists and, with "All decks" current, the user creates a new deck named "biology"
- **THEN** a readable "already exists" message is shown and no deck is added
