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

### Requirement: Manage the current deck
With a deck current (selected in the deck navigation panel, which shows the tree), the Library content pane header SHALL show its path, card and due counts (both including its subdecks, archived ones included), and Rename, New subdeck, Move to…, Study options, a state control and Delete. There SHALL be no separate "Manage decks" panel. The delete dialog's subdeck count SHALL cover archived subdecks, and when any are effectively archived the dialog SHALL say how many.

#### Scenario: Open panel
- **WHEN** the user selects a deck in the deck navigation panel
- **THEN** the content pane header shows its card and due counts and Rename, Study options and Delete actions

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

#### Scenario: Active parent counts an archived subdeck's cards
- **WHEN** active "A" has no cards of its own and its archived subdeck "B" holds 3 cards
- **THEN** "A"'s card count includes those 3 cards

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
When the search box has text, the picker SHALL list matching decks each labelled with its path, matching against the full path. A chosen deck SHALL be labelled with its path in the single-select button and in multi-select chips. Each of these labels SHALL be shortened as in "Long deck paths shortened" and SHALL show the full path as its tooltip.

#### Scenario: Search by path or name
- **WHEN** "A" contains "B" and the user types "a / b" or "b" in the picker's search box
- **THEN** "B" is listed, shown as "A / B"

#### Scenario: Chosen subdeck label
- **WHEN** the user chooses "B" under "A" in a multi-select picker
- **THEN** its chip reads "A / B"

#### Scenario: Deep chosen deck label
- **WHEN** the user chooses deck "D" at "A / B / C / D" in a multi-select picker
- **THEN** its chip reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Deep deck found by full path
- **WHEN** deck "D" is at "A / B / C / D" and the user types "a / b / c" in the picker's search box
- **THEN** "D" is listed, labelled "… / B / C / D"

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

### Requirement: Forecast breakdown shows deck paths
The forecast calendar's per-day breakdown SHALL label each deck with its path, shortened as in "Long deck paths shortened", with the full path as the tooltip.

#### Scenario: Subdeck in the breakdown
- **WHEN** a day's due cards include cards in subdeck B of deck A
- **THEN** the breakdown row reads "A / B"

#### Scenario: Deep deck in the breakdown
- **WHEN** a day's due cards include cards in deck "D" at "A / B / C / D"
- **THEN** the breakdown names it "… / B / C / D", with "A / B / C / D" as the tooltip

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

### Requirement: Deck states in pickers
Deck pickers SHALL leave out effectively archived decks unless the caller asks for them. They SHALL dim effectively inactive decks and mark them "Inactive", while keeping them selectable. When a caller asks for archived decks, each SHALL be marked "Archived" in the list and in the chosen deck's label or chip.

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

### Requirement: Long deck paths shortened
Deck nesting depth SHALL stay unlimited. Wherever a deck path is displayed, a path of more than 3 levels SHALL be shown as "… / " followed by its last 3 levels joined by " / "; a path of 3 levels or fewer SHALL be shown unchanged. Where the shortened path is shown in an on-screen element (not a flash message), the full path SHALL be available as that element's tooltip. Searching and matching SHALL keep using the full path.

#### Scenario: Deep path shortened
- **WHEN** deck "D" is at "A / B / C / D"
- **THEN** it is displayed as "… / B / C / D"

#### Scenario: Three levels unchanged
- **WHEN** deck "C" is at "A / B / C"
- **THEN** it is displayed as "A / B / C"

#### Scenario: Deep deck in the Library and on the card page
- **WHEN** a card is in deck "D" at "A / B / C / D" and its Library row and card page are shown
- **THEN** each shows "… / B / C / D", with "A / B / C / D" as the tooltip

#### Scenario: Deep deck in exam results
- **WHEN** an exam was taken on deck "D" at "A / B / C / D"
- **THEN** the exam's results list its decks as "… / B / C / D", with the full path as the tooltip

### Requirement: New top-level deck
With "All decks" current, the Library content pane header SHALL offer "New deck", which asks for a name and creates a top-level deck following the unique-name rule. The new deck SHALL become the current deck.

#### Scenario: New top-level deck
- **WHEN** "All decks" is current and the user clicks "New deck" and enters "Physics"
- **THEN** a top-level deck "Physics" is created, listed in the deck navigation panel, and becomes the current deck

#### Scenario: New deck name taken
- **WHEN** a top-level deck "Biology" exists and, with "All decks" current, the user creates a new deck named "biology"
- **THEN** a readable "already exists" message is shown and no deck is added

### Requirement: Delete choices shown in full
When the delete dialog asks what to do with a deck's cards or subdecks, its choices
SHALL be one radio group whose options are stacked vertically and show their full
wording, wrapped as needed, with no clipped text. When the deck has its own cards
and moving is possible, the "Move" choice SHALL be selected by default and the
target-deck picker SHALL be shown below the choices while "Move" is selected.

#### Scenario: Full wording visible
- **WHEN** the user opens the delete dialog for a deck with cards and subdecks
- **THEN** both choices are visible in full, one above the other, and neither label is clipped

#### Scenario: Picker follows the Move choice
- **GIVEN** the delete dialog for a deck with cards, with "Move" selected
- **WHEN** the user selects the delete-cards choice
- **THEN** the target-deck picker is hidden, and it is shown again when "Move" is selected

#### Scenario: Keyboard choice
- **GIVEN** the delete dialog with "Move" selected and keyboard focus on it
- **WHEN** the user presses the Down arrow
- **THEN** the delete-cards choice becomes selected and the typed-name confirmation appears

### Requirement: Study options for the current deck
The deck header SHALL offer Study options for the current deck (not All decks), opening an inline form. For new cards and for reviews the form SHALL offer "Use default (N)", N being the Settings default, or a custom whole number from 0 to 9999, starting from the deck's current choice. Saving SHALL store the custom values as the deck's overrides and clear the ones set to Use default; Cancel SHALL change nothing.

#### Scenario: Custom new-card limit
- **WHEN** a deck without overrides has Study options open, Custom 10 is chosen for new cards and the form is saved
- **THEN** the deck's limits are saved as 10 new cards per day and no review override

#### Scenario: Back to the default
- **WHEN** a deck with a new-card override of 10 has Study options open, Use default is chosen for new cards and the form is saved
- **THEN** the deck's new-card override is cleared and it follows the Settings default again

#### Scenario: Form starts from the deck's limits
- **WHEN** Study options is opened for a deck with a review override of 50 and no new-card override, and the default is 30 new cards
- **THEN** new cards shows "Use default (30)" chosen and reviews shows Custom with 50

#### Scenario: Invalid custom value
- **WHEN** a custom value outside 0–9999 or not a whole number is entered
- **THEN** the form cannot be saved and says the allowed range

### Requirement: Study options from the keyboard
The Study options form SHALL take keyboard focus when it opens, on the current choice of its first option (new cards per day), so the arrow keys start from the deck's current setting. Esc SHALL cancel it and put focus back on the Study options button; saving SHALL also return focus there.

#### Scenario: Esc closes the form
- **WHEN** the Study options form is open and Esc is pressed
- **THEN** the form closes without saving and focus is on the Study options button

#### Scenario: Focus on open
- **WHEN** Study options is activated from the keyboard for a deck without a new-card override
- **THEN** focus is on the new-card "Use default (N)" choice

#### Scenario: Focus on a custom choice
- **WHEN** Study options is activated from the keyboard for a deck with a new-card override
- **THEN** focus is on the new-card Custom choice

### Requirement: Deck limits line in the header
When the current deck has a daily limit override, the deck header SHALL show the deck's new-card and review limits and whether each is the deck's own (custom) or the default, e.g. "Limits: 10 new (custom) · 300 reviews (default)". A deck without overrides SHALL show no limits line.

#### Scenario: Deck with an override
- **WHEN** the current deck has a new-card override of 10 and the default review limit is 300
- **THEN** the header shows "Limits: 10 new (custom) · 300 reviews (default)"

#### Scenario: Deck without overrides
- **WHEN** the current deck has no overrides
- **THEN** the header shows no limits line

### Requirement: Desired retention in Study options
The Study options form SHALL have a Desired retention row: the inherited value, labelled "Use default (N%)" or, when an ancestor deck overrides it, "Inherit from “<deck>” (N%)", or Custom, a whole percent from 70 to 97, starting from the deck's own choice. Saving SHALL store Custom as the deck's override and clear it for the inherited choice. The row SHALL say a change applies from each card's next review.

#### Scenario: Custom retention saved
- **WHEN** a deck without an override has Study options open, Custom 80 is chosen for desired retention and the form is saved
- **THEN** the deck's desired retention override is saved as 0.8

#### Scenario: Back to the inherited value
- **WHEN** a deck with an override of 0.8 has Study options open, the inherited choice is picked and the form is saved
- **THEN** the deck's override is cleared

#### Scenario: Inherited from a parent
- **WHEN** Study options is opened for "Cell", which has no override, under "Bio" with an override of 0.8
- **THEN** the retention row offers "Inherit from “Bio” (80%)", chosen

#### Scenario: Default reflects Settings
- **WHEN** the default desired retention is changed to 85% in Settings and saved, then Study options is opened for a deck that inherits it
- **THEN** the retention row offers "Use default (85%)"

#### Scenario: Invalid custom retention
- **WHEN** a custom desired retention outside 70–97 or not a whole number is entered
- **THEN** the form cannot be saved and says the allowed range

### Requirement: Study options defaults follow Settings
The "Use default (N)" choices in Study options SHALL show the defaults currently saved in Settings, including after they change while the app is open.

#### Scenario: New default after saving Settings
- **WHEN** New cards per day is changed from 30 to 20 in Settings and saved, then Study options is opened for a deck without overrides
- **THEN** the new-card row offers "Use default (20)"
