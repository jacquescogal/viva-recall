# deck-management

## Purpose

Deck names, creating, renaming and deleting decks, and the shared searchable deck picker.

## Requirements

### Requirement: Unique deck names
Deck names SHALL be unique among decks with the same parent (top-level decks count as siblings) after trimming whitespace and comparing case-insensitively. The database SHALL enforce this with a unique index. Creating, renaming or moving a deck so that its name is taken by a sibling SHALL fail with a readable message naming the existing deck and, for a subdeck, its parent. Blank names SHALL be rejected.

#### Scenario: Duplicate differing only in case
- **WHEN** a deck "Biology" exists and the user creates a deck named " biology "
- **THEN** creation fails with "A deck named “Biology” already exists" and no deck is added

#### Scenario: Existing duplicates at upgrade
- **WHEN** the app upgrades a database that has two decks named "My deck"
- **THEN** the older keeps its name, the newer is renamed "My deck (2)", and the unique index is created

#### Scenario: Same name under different parents
- **WHEN** "Planets" exists under "Solar System" and the user creates "Planets" under "Exoplanets"
- **THEN** creation succeeds

#### Scenario: Duplicate under the same parent names the parent
- **WHEN** "Planets" exists under "Solar System" and the user creates " planets " under "Solar System"
- **THEN** creation fails with "A deck named “Planets” already exists in Solar System" and no deck is added

### Requirement: Rename a deck
The user SHALL be able to rename a deck. The unique-name rule SHALL ignore the deck being renamed, so a deck can change only the case of its own name.

#### Scenario: Change capitalisation
- **WHEN** the user renames "bio" to "Bio"
- **THEN** the rename succeeds

#### Scenario: Rename onto another deck's name
- **WHEN** the user renames "Chem" to "biology" while "Biology" exists
- **THEN** the rename fails with a readable message and "Chem" keeps its name

### Requirement: Delete a deck
Deleting an empty deck (no cards and no subdecks) SHALL remove it immediately. Deleting a deck that has cards or subdecks SHALL require the user to choose between moving its cards to another deck and deleting the cards with the deck. Either path SHALL run in a single transaction.

#### Scenario: Delete an empty deck
- **WHEN** the user deletes a deck that has no cards and no subdecks
- **THEN** the deck is removed without asking what to do with cards

#### Scenario: Failure changes nothing
- **WHEN** "A" contains "B" and deleting "A" with "Move cards" fails because the target deck no longer exists
- **THEN** "A", "B" and all their cards are unchanged

### Requirement: Move cards when deleting a deck
**Move cards** SHALL be the default choice when deleting a deck that has cards: every card moves to another existing deck the user picks, then the deck is deleted. Cards SHALL keep their check versions, marks, appeals, regression bank, review log and FSRS state.

#### Scenario: Move then delete
- **WHEN** the user deletes "Chemistry" (14 cards) choosing to move cards to "Biology"
- **THEN** "Biology" contains the 14 cards with their schedules unchanged and "Chemistry" no longer exists

#### Scenario: Deleting the only deck with cards
- **WHEN** the deck with cards is the only deck
- **THEN** "Move cards" is unavailable and only "Delete cards" is offered

### Requirement: Delete cards with a deck
**Delete cards** SHALL delete the deck and every card in it, with all their history. It SHALL require the user to type the deck's name to confirm.

#### Scenario: Delete with cards requires typed name
- **WHEN** the user chooses "Delete cards" and the typed text does not match the deck name
- **THEN** the delete button stays disabled

### Requirement: Manage decks panel
The Library SHALL offer a "Manage decks" panel listing every deck as an indented tree, each subdeck under its parent, with its card count and due count (both including its subdecks), and Rename, New subdeck, Move to… and Delete actions for each.

#### Scenario: Open panel
- **WHEN** the user clicks "Manage decks" in the Library
- **THEN** each deck is listed with its card and due counts and Rename and Delete actions

#### Scenario: Tree with roll-up counts
- **WHEN** "B" (2 cards) is under "A" (1 card) and the user opens Manage decks
- **THEN** "B" is listed indented directly under "A", "A" shows 3 cards and "B" shows 2 cards

### Requirement: Searchable deck picker
Every place the user chooses decks SHALL use one deck picker component. The picker SHALL open a dropdown with a search box that filters decks case-insensitively: by name, or by full path when the search text contains "/". It SHALL support single-select and multi-select modes; multi-select shows chosen decks as removable chips. It SHALL show each deck's due count where the caller asks for it.

#### Scenario: Filter by name
- **WHEN** the user types "bio" in the picker's search box
- **THEN** only decks whose names contain "bio", ignoring case, are listed

#### Scenario: Selected deck deleted
- **WHEN** a deck selected in a picker is deleted
- **THEN** it is removed from the selection

### Requirement: Create a deck from the picker
When creation is enabled and the trimmed search text matches no top-level deck's name and no deck's full path, case-insensitively, the picker SHALL offer "Create deck “…”", which creates a top-level deck with that name and selects it.

#### Scenario: Create from search
- **WHEN** creation is enabled and the user types "Organic chem" with no such deck
- **THEN** "Create deck “Organic chem”" appears; choosing it creates and selects the deck

#### Scenario: Exact match hides create
- **WHEN** the user types "biology" and "Biology" exists
- **THEN** no create option is shown and "Biology" is listed

#### Scenario: Created deck is top-level
- **WHEN** "A" contains "B" and the user creates "Planets" from the picker
- **THEN** "Planets" is a top-level deck

### Requirement: Keyboard use of the deck picker
The deck picker SHALL be operable with the keyboard: arrow keys move between options, Enter chooses the highlighted option and Escape closes the dropdown.

#### Scenario: Choose with the keyboard
- **WHEN** the dropdown is open and the user presses the down arrow then Enter
- **THEN** the highlighted deck is chosen

#### Scenario: Close with Escape
- **WHEN** the dropdown is open and the user presses Escape
- **THEN** the dropdown closes

#### Scenario: Arrow through the tree
- **WHEN** "A" contains "B", "C" is top-level, and the user opens the picker and presses the down arrow once then Enter
- **THEN** the arrows follow the tree's display order and "B" is chosen

### Requirement: Nested decks
A deck SHALL either be top-level or have exactly one parent deck. The user SHALL be able to create a deck under an existing parent. A deck's path SHALL be shown as its ancestors' names and its own name joined by " / ", from the top-level deck down.

#### Scenario: Create under a parent
- **WHEN** the user creates "Planets" under "Solar System"
- **THEN** "Planets" has "Solar System" as its parent and its path is "Solar System / Planets"

#### Scenario: Unknown parent
- **WHEN** the user creates a deck under a parent that does not exist
- **THEN** creation fails with a readable message and no deck is added

### Requirement: Move a deck
The user SHALL be able to move a deck, with all its subdecks and cards, under another deck or to the top level. Moving a deck into itself or into one of its own subdecks SHALL fail with a readable "can't move a deck inside itself" message and change nothing.

#### Scenario: Move under another deck
- **WHEN** decks "A" and "B" are top-level and the user moves "B" under "A"
- **THEN** "B" has parent "A" and its path is "A / B"

#### Scenario: Move into a descendant
- **WHEN** "A" contains "B" which contains "C" and the user moves "A" under "C"
- **THEN** the move fails with a "can't move a deck inside itself" message and every deck keeps its parent

#### Scenario: Move into itself
- **WHEN** the user moves "A" under "A"
- **THEN** the move fails with a "can't move a deck inside itself" message and "A" keeps its parent

#### Scenario: Move onto a sibling's name
- **WHEN** "B" is top-level, "A" already contains a deck named "b", and the user moves "B" under "A"
- **THEN** the move fails with "A deck named “b” already exists in A" and "B" stays top-level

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

### Requirement: Upgrade keeps decks top-level
Upgrading a database created before nested decks SHALL make every existing deck top-level, keeping its name and cards unchanged.

#### Scenario: Upgrade from flat decks
- **WHEN** the app upgrades a database with decks "Biology" (2 cards) and "Chemistry"
- **THEN** both decks are top-level with the same names, and "Biology" still has its 2 cards

### Requirement: Deleting a deck with subdecks
Deleting a deck that has subdecks SHALL offer the same "Move cards" / "Delete cards" choice for its own cards. With "Move cards", its direct subdecks SHALL move up to the deleted deck's parent (or the top level) with their own subdecks and cards; one whose name is taken there SHALL be renamed "Name (2)", "Name (3)", … The target for the cards SHALL NOT be the deck or any of its subdecks. With "Delete cards", the deck, all its subdecks at every depth and all their cards SHALL be deleted.

#### Scenario: Delete a parent deck
- **WHEN** the user deletes "A" while "A" contains "B" without choosing "Move cards" or "Delete cards"
- **THEN** the delete fails with a readable message asking for the choice and both decks still exist

#### Scenario: Move cards and lift subdecks
- **WHEN** "A" (with cards) contains "B" (with cards) and the user deletes "A" choosing to move cards to "D"
- **THEN** "A"'s cards are in "D", "B" is top-level with its cards untouched, and "A" no longer exists

#### Scenario: Delete the whole subtree
- **WHEN** "A" contains "B" which contains "C", each with cards, and the user deletes "A" choosing "Delete cards" and types "A"
- **THEN** "A", "B", "C" and all their cards are removed

#### Scenario: Lifted subdeck name clash
- **WHEN** "A" contains "B", a top-level deck "B" exists, and the user deletes "A" choosing "Move cards"
- **THEN** the moved subdeck becomes "B (2)"

#### Scenario: Cards can't move into the subtree
- **WHEN** "A" (with cards) contains "B" and the user deletes "A" choosing to move cards to "B"
- **THEN** the delete fails with a readable message and nothing changes

#### Scenario: No cards of its own
- **WHEN** "A" has no cards but contains "B", and the user deletes "A" choosing "Move cards"
- **THEN** no target deck is needed, "B" moves up a level and "A" no longer exists

### Requirement: Deck tree in the picker
With an empty search box, the deck picker SHALL list decks as an indented tree: each top-level deck followed by its subdecks, indented one level per depth, siblings ordered by name case-insensitively.

#### Scenario: Subdeck indented under its parent
- **WHEN** "A" contains "B" and any deck picker opens
- **THEN** "B" is listed directly after "A", indented one level under it

### Requirement: Decks shown by full path
When the search box has text, the picker SHALL list matching decks each labelled with its full path. A chosen deck SHALL be labelled with its full path in the single-select button and in multi-select chips.

#### Scenario: Search by path or name
- **WHEN** "A" contains "B" and the user types "a / b" or "b" in the picker's search box
- **THEN** "B" is listed, shown as "A / B"

#### Scenario: Chosen subdeck label
- **WHEN** the user chooses "B" under "A" in a multi-select picker
- **THEN** its chip reads "A / B"

### Requirement: New subdeck from Manage decks
Each deck in Manage decks SHALL offer "New subdeck", which asks for a name and creates a deck under that deck, following the unique-name rule.

#### Scenario: Add a subdeck
- **WHEN** in Manage decks the user adds subdeck "C" under "A"
- **THEN** "C" appears indented under "A" with 0 cards

#### Scenario: Subdeck name taken
- **WHEN** "A" contains "C" and the user adds subdeck "c" under "A"
- **THEN** a readable "already exists in A" message is shown and no deck is added

### Requirement: Move a deck from Manage decks
Each deck in Manage decks SHALL offer "Move to…", which lets the user choose "Top level" or another deck and then moves the deck there. The deck itself and its subdecks SHALL NOT be offered as targets. A refused move SHALL show its readable message.

#### Scenario: Move to the top level
- **WHEN** "A" contains "B" and in Manage decks the user picks "Move to…" > "Top level" on "B"
- **THEN** "B" appears at the root of the tree

#### Scenario: Own subdecks not offered
- **WHEN** "A" contains "B" and the user opens "Move to…" on "A"
- **THEN** neither "A" nor "B" is offered as a target

### Requirement: Delete dialog for a deck with subdecks
In Manage decks, choosing Delete on a deck that has subdecks SHALL open the delete dialog with the "Move cards" and "Delete cards" choices, and SHALL say how many direct subdecks it has and that they move up a level with "Move cards" or are deleted, with all their cards, with "Delete cards".

#### Scenario: Dialog states the subdeck count
- **WHEN** "A" contains 2 subdecks and the user clicks Delete on "A" in Manage decks
- **THEN** the dialog says those 2 subdecks will move up a level or be deleted, depending on the choice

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
