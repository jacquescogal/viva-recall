# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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

### Requirement: Readable refusal to delete a parent deck
In Manage decks, choosing Delete on a deck that has subdecks SHALL explain that its subdecks must be moved or deleted first, and SHALL NOT offer to delete it or its cards.

#### Scenario: Delete a deck with subdecks
- **WHEN** "A" contains "B" and the user clicks Delete on "A" in Manage decks
- **THEN** a message says "A" has subdecks to move or delete first, and both decks still exist
