# library

## Purpose

The Library: a deck navigation panel that sets the current deck (with its subdecks) beside the card list, keyword search, the attention filter, and filters that persist across navigation.

## Requirements

### Requirement: Library card list
The Library content pane SHALL show one table of cards with each card's question, deck, and status. Its toolbar SHALL hold a keyword search box, a "Needs attention only" filter and a "Show archived" toggle; decks are chosen in the deck navigation panel. The pane header SHALL hold Import, Export and the current deck's actions, but no "Manage decks" button; Import and each deck action open inline, one at a time. With no cards at all, the table SHALL offer Import alongside writing cards.

#### Scenario: Cards from several decks
- **WHEN** "All decks" is selected and cards exist in "Biology" and "Chemistry"
- **THEN** the table lists cards from both decks and each row shows its deck name

#### Scenario: No deck picker in the toolbar
- **WHEN** the Library is open
- **THEN** the toolbar has no deck filter and the deck navigation panel lists the decks

#### Scenario: One header panel at a time
- **WHEN** a deck's Rename form is open in the header and the user clicks Import
- **THEN** the Rename form closes and the import panel opens

#### Scenario: Empty library
- **WHEN** no cards exist
- **THEN** the table says there are no cards yet and offers Write cards and Import

### Requirement: Keyword search
The search box SHALL filter cards whose question or answer contains every whitespace-separated term in the query, case-insensitively. It SHALL combine with the deck and attention filters.

#### Scenario: Multi-term search
- **WHEN** the user searches "rate inflation"
- **THEN** only cards whose question or answer contains both "rate" and "inflation" are shown

#### Scenario: No matches
- **WHEN** no card matches the filters
- **THEN** the table shows "No cards match" with a control to clear the filters

### Requirement: Attention filter
When any shown card needs attention, the Library SHALL show the count of such cards. Turning on "Needs attention only" SHALL limit the table to `needs_attention` and `failed` cards.

#### Scenario: Filter to flagged cards
- **WHEN** two cards need attention and the user turns on "Needs attention only"
- **THEN** only those two cards are listed

### Requirement: Filters persist across navigation
The Library's current deck, the decks expanded in the panel, search text, attention filter and "Show archived" toggle SHALL be kept while the app is open, so returning to the Library from a card, a repair, or another screen restores them. They SHALL reset when the app restarts.

#### Scenario: Back from a card
- **WHEN** the user selects "Biology", searches "enzyme", opens a card and returns to the Library
- **THEN** "Biology" is still the current deck and the "enzyme" search is still applied

#### Scenario: Current deck and expansion kept
- **GIVEN** "A" is selected and expanded
- **WHEN** the user opens a card and goes back
- **THEN** "A" is still selected and expanded

#### Scenario: Show archived kept
- **WHEN** the user turns on "Show archived", opens a card and returns to the Library
- **THEN** "Show archived" is still on

### Requirement: Flash message
The Library SHALL show a dismissible one-line message when another screen sends the user there with one, such as after a repair is applied, and after an import or export completes.

#### Scenario: Arrive after repair
- **WHEN** the user is sent to the Library after applying "Correct the answer"
- **THEN** the Library shows "Applied: Correct the answer · new checks are being generated" until dismissed or the user navigates away

#### Scenario: After an import
- **WHEN** the user imports 283 cards into "Biology" choosing "Import & generate checks"
- **THEN** the import panel closes and the Library shows "Imported 283 cards into Biology · checks are being generated" until dismissed or the user navigates away

#### Scenario: After an export
- **WHEN** the user exports 12 cards and saves the file
- **THEN** the Library shows "Exported 12 cards"; if the user cancels the save dialog, no message is shown

### Requirement: Export the shown cards
The Library header's Export control SHALL export exactly the cards the table is showing under the current deck, search and attention filters, and SHALL name that count, e.g. "Export 312 cards…". It SHALL be disabled when no cards are shown.

#### Scenario: Export a filtered view
- **WHEN** the user filters to "Biology", searches "enzyme", and 12 cards are shown
- **THEN** the control reads "Export 12 cards…" and the saved file contains those 12 cards

#### Scenario: Nothing shown
- **WHEN** the filters match no cards
- **THEN** the Export control is disabled

### Requirement: Show imported decks after an import
After an import, the Library SHALL make the deepest deck that is, or contains, every deck that received cards the current deck, or "All decks" when they share none, expand the panel down to it, and clear the search text and the attention filter, so the table lists the imported cards with their statuses updating live. The import flash SHALL name the decks that received cards by path (each shortened to its last 3 levels), e.g. "Imported 5 cards into A / B, C · …".

#### Scenario: Import into two decks
- **GIVEN** decks "A" (containing "B") and "C"
- **WHEN** an import adds cards to "B" and "C" while the Library was on "C" with search "force"
- **THEN** "All decks" becomes the current deck, the search box is empty, and the flash reads "Imported N cards into A / B, C · …"

#### Scenario: Import into sibling subdecks
- **WHEN** an import adds cards to "Biology / Cells" and "Biology / Genes"
- **THEN** "Biology" becomes the current deck and is expanded

#### Scenario: Import into one deck
- **WHEN** an import adds cards only to "Biology / Cells"
- **THEN** "Biology / Cells" becomes the current deck and "Biology" is expanded so it is visible

### Requirement: Select cards in the Library
Each Library row SHALL have a checkbox that selects the card without opening it. The table header SHALL have a select-all checkbox that selects every card currently shown, or clears them when all shown cards are already selected; it SHALL show a mixed state when only some are selected. Cards hidden by the filters SHALL never be selected: changing the deck selection, search text or attention filter SHALL clear the selection. The toolbar SHALL show how many cards are selected.

#### Scenario: Select all shown cards
- **WHEN** the filters show 12 cards and the user ticks the header checkbox
- **THEN** all 12 rows are ticked and the toolbar says "12 selected"

#### Scenario: Clear all
- **WHEN** every shown card is selected and the user ticks the header checkbox again
- **THEN** no rows are selected

#### Scenario: Filter change clears the selection
- **WHEN** 3 rows are selected and the user changes the search text
- **THEN** no rows are selected

#### Scenario: Ticking a row does not open the card
- **WHEN** the user ticks a row's checkbox
- **THEN** the row is selected and the Library stays open

### Requirement: Move selected cards
The Library toolbar SHALL have a "Move to…" control that is disabled when no rows are selected. It SHALL open the single-select deck picker; choosing a deck SHALL move every selected card to it, clear the selection, and show the flash message "Moved N cards to <deck>", naming the deck by its path when it is nested (shortened to "… / " and its last 3 levels when deeper than 3 levels) and saying "card" when N is 1. If the move fails, the Library SHALL show the error and keep the selection.

#### Scenario: Move four cards
- **WHEN** 4 rows are selected and the user chooses "Move to…" and then "Biology"
- **THEN** the 4 rows show Biology as their deck and the flash reads "Moved 4 cards to Biology"

#### Scenario: Move to a nested deck
- **WHEN** 1 row is selected and the user moves it to the subdeck "Cells" of "Biology"
- **THEN** the flash reads "Moved 1 card to Biology / Cells"

#### Scenario: Move to a deep deck
- **WHEN** 2 rows are selected and the user moves them to deck "D" at "A / B / C / D"
- **THEN** the flash reads "Moved 2 cards to … / B / C / D"

#### Scenario: Nothing selected
- **WHEN** no rows are selected
- **THEN** the "Move to…" control is disabled

### Requirement: Deck filter includes subdecks
The Library's current deck SHALL list the cards of that deck and of all decks below it, at any depth, and each row SHALL show its deck's path, shortened to "… / " and its last 3 levels when deeper than 3 levels, with the full path as the tooltip. Export of the shown cards SHALL therefore include those subdeck cards.

#### Scenario: Filter to a parent deck
- **WHEN** deck A has subdeck B and A is the current deck
- **THEN** cards from A and B are listed and each row shows its deck's full path, e.g. "A / B"

#### Scenario: Deep deck row
- **WHEN** a listed card is in deck "D" at "A / B / C / D"
- **THEN** its row's deck reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Export a parent deck
- **WHEN** A is the current deck, with 2 cards of its own and 3 in subdeck B
- **THEN** the Export control reads "Export 5 cards…"

### Requirement: Show archived toggle
The Library toolbar SHALL have a "Show archived" toggle, off by default. While off, effectively archived decks are not listed in the deck navigation panel and their cards are not listed; inactive decks' cards always are. While on, archived decks are listed in the panel with an "Archived" badge, their cards are listed, and the rows' deck column marks them archived. Turning it off on an archived current deck SHALL select its nearest non-archived ancestor, or "All decks".

#### Scenario: Archived deck's cards shown
- **WHEN** "Physics" is archived, "Show archived" is on and the user selects "Physics" in the panel
- **THEN** Physics's cards are listed and "Physics" is marked archived

#### Scenario: Toggle off
- **WHEN** "Physics" is archived and "Show archived" is off
- **THEN** "Physics" is not listed in the panel and none of its cards are listed

#### Scenario: Turning it off drops archived decks from the selection
- **WHEN** "Show archived" is on, "Biology / Old" (archived) is the current deck, and the user turns "Show archived" off
- **THEN** "Biology" becomes the current deck

### Requirement: Import into an archived deck
When an import adds cards to an effectively archived deck, the Library SHALL turn on "Show archived" so the imported cards are listed, and the import flash SHALL name the archived decks.

#### Scenario: Import into Physics while archived
- **WHEN** "Physics" is archived and the user imports 3 cards into "Physics"
- **THEN** the Library lists the 3 cards with "Show archived" on, "Physics" is the current deck, and the flash reads "Imported 3 cards into Physics · … · Physics is archived"

### Requirement: Deck navigation panel
The Library SHALL be laid out as a deck navigation panel beside a content pane, to the right of the main app sidebar. The panel SHALL list an "All decks" root followed by the deck tree in tree order (each deck after its parent, siblings by name ignoring case). Each entry SHALL show its name and the number of cards the pane would list for it, with the full path as the tooltip.

#### Scenario: Library opens with nested decks
- **GIVEN** decks "A" (containing "B") and "C"
- **WHEN** the Library opens
- **THEN** the panel lists "All decks", "A" and "C", "A" is expandable, and the pane shows every active card

#### Scenario: Counts include subdecks
- **WHEN** "A" has 2 cards of its own and "B" has 3
- **THEN** the panel shows 5 for "A", 3 for "B" and the total for "All decks"

### Requirement: Expand and collapse decks in the panel
A deck with listed subdecks SHALL have an expand/collapse control; its subdecks SHALL be listed beneath it, indented one level, only while it is expanded. Decks SHALL start collapsed. Expanding or collapsing SHALL NOT change the current deck or the row selection.

#### Scenario: Expand A
- **WHEN** decks "A" (containing "B") and "C" exist and the user expands "A"
- **THEN** the panel lists "All decks", "A", "B" (indented), "C"

#### Scenario: Collapse A
- **WHEN** "A" is expanded and the user collapses it
- **THEN** "B" is no longer listed

#### Scenario: Deck without subdecks
- **WHEN** "C" has no subdecks
- **THEN** "C" has no expand control

### Requirement: Current deck
Selecting an entry in the panel SHALL make it the Library's current deck and mark it as selected. The pane SHALL list the cards of the current deck and of every deck below it, at any depth; with "All decks" selected it SHALL list every card the Library can show. "All decks" SHALL be the current deck when the app starts and whenever the current deck no longer exists.

#### Scenario: Select A
- **GIVEN** decks "A" (containing "B") and "C"
- **WHEN** the user selects "A"
- **THEN** the pane lists the cards of "A" and "B" only

#### Scenario: Back to All decks
- **WHEN** "A" is selected and the user selects "All decks"
- **THEN** the pane lists every active card

#### Scenario: Current deck deleted
- **WHEN** "C" is the current deck and "C" is deleted
- **THEN** "All decks" becomes the current deck

### Requirement: State badges in the panel
Each effectively inactive or archived deck in the panel SHALL show its state badge ("Inactive" or "Archived", with "· from <ancestor>" when the state is inherited, the ancestor's path shortened). Effectively archived decks SHALL be listed only while "Show archived" is on.

#### Scenario: Archived subdeck hidden
- **GIVEN** "B" is archived and "Show archived" is off
- **WHEN** "A" is expanded
- **THEN** "B" is not listed and "A" has no expand control

#### Scenario: Archived subdeck shown
- **GIVEN** "B" is archived and "Show archived" is on
- **WHEN** "A" is expanded
- **THEN** "B" is listed with an "Archived" badge

#### Scenario: Inherited inactive state
- **WHEN** "A" is inactive
- **THEN** "A" shows "Inactive" and "B" shows "Inactive · from A"

### Requirement: Import into the current deck
When a deck is current, the import panel SHALL start with that deck chosen as the deck for imported cards that name no deck. With "All decks" current, no deck SHALL be preselected.

#### Scenario: Import with B current
- **WHEN** "B" is the current deck and the user chooses a file to import
- **THEN** the import preview's deck for the cards defaults to "B"

#### Scenario: Import with All decks current
- **WHEN** "All decks" is current and the user chooses a file without a deck column
- **THEN** no deck is preselected and the preview asks the user to choose one

### Requirement: Search decks in the panel
The deck navigation panel SHALL have a labelled search box that searches deck names, ignoring case, or full paths when the query contains "/"; card search SHALL stay in the content pane. While the box has text, the panel SHALL list, in tree order, the listed decks that match and all their ancestors, the ancestors expanded and the matches highlighted. When no deck matches, the panel SHALL say that no decks match.

#### Scenario: Search by name
- **GIVEN** decks "A" (containing "B", which contains "Planets") and "C"
- **WHEN** the user types "plan" in the panel's search box
- **THEN** the panel lists "A", "B" and "Planets", with "A" and "B" expanded and "Planets" highlighted, and not "C"

#### Scenario: Search by full path
- **GIVEN** decks "A" (containing "B") and "C"
- **WHEN** the user types "a / b"
- **THEN** the panel lists "B" and its ancestor "A", matching "B" by its full path, and not "C"

#### Scenario: No matches
- **WHEN** the user types "zzz" and no deck matches
- **THEN** the panel says that no decks match

### Requirement: Keyboard selection of search results
In the panel's search box, Arrow Down and Arrow Up SHALL move a highlight through the matching decks, and Enter SHALL select the highlighted deck (or the first match when none is highlighted), making it the current deck.

#### Scenario: Select a match from the keyboard
- **GIVEN** the search "plan" is showing "A", "B" and "Planets"
- **WHEN** the user presses Down then Enter in the search box
- **THEN** "Planets", the first match, becomes the current deck and the content pane lists its cards

### Requirement: Clearing the deck search
Escape in the panel's search box SHALL clear the search. Searching alone SHALL NOT change which decks are expanded: once the search is cleared, the panel SHALL list the tree with the expand/collapse state it had before, except that selecting a deck from the results SHALL expand that deck's ancestors so it stays listed.

#### Scenario: Escape restores the earlier expansion
- **GIVEN** "A" was collapsed before the user searched for "plan"
- **WHEN** the user presses Escape in the search box
- **THEN** the search box is empty and the panel lists the tree with "A" collapsed again

#### Scenario: A deck selected from the results stays listed
- **GIVEN** "A" (containing "B", which contains "Planets") was collapsed before the user searched for "plan"
- **WHEN** the user selects "Planets" from the results and clears the search
- **THEN** "A" and "B" are expanded so "Planets" is listed, and other decks keep their earlier state
