# library

## Purpose

The Library: a deck navigation panel that sets the current deck (with its subdecks) beside the card list, keyword search, the attention filter, and filters that persist across navigation.

## Requirements

### Requirement: Library card list
The Library content pane SHALL show cards in sectioned card tables, each row with the card's question, status and (outside "In this deck") deck. Its toolbar SHALL hold a keyword search box, a "Needs attention only" filter and a "Show archived" toggle; decks are chosen in the deck navigation panel. The header SHALL hold Import, Export and the deck's actions, but no "Manage decks" button; these open inline, one at a time. With no cards at all, the table SHALL offer Import alongside writing cards.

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

#### Scenario: Empty library with a deck current
- **WHEN** no cards exist and the user creates a deck "Biology", which becomes current
- **THEN** In this deck says there are no cards yet and offers Write cards and Import

### Requirement: Keyword search
The search box SHALL filter cards whose question or answer contains every whitespace-separated term in the query, case-insensitively. It SHALL combine with the deck and attention filters. When a card section has cards but none match, it SHALL say "No cards match" and offer to clear the search; clearing SHALL empty the search text and turn off "Needs attention only" while keeping the current deck and "Show archived".

#### Scenario: Multi-term search
- **WHEN** the user searches "rate inflation"
- **THEN** only cards whose question or answer contains both "rate" and "inflation" are shown

#### Scenario: No matches
- **WHEN** no card matches the filters
- **THEN** the table shows "No cards match" with a control to clear the search

#### Scenario: Clearing keeps the current deck
- **WHEN** "A" is the current deck, the search "zzz" matches none of its cards and the user clears the search
- **THEN** the search box is empty and "A" is still the current deck

### Requirement: Attention filter
When any shown card needs attention, the Library SHALL show the count of such cards. Turning on "Needs attention only" SHALL limit the table to `needs_attention` and `failed` cards. A card being fixed by the repair assistant SHALL not count as needing attention, in the Library count and the navigation's Library count, and SHALL not be listed by "Needs attention only". Cards queued or generating checks (after an import, From notes or writing a card) SHALL not count as needing attention.

#### Scenario: Filter to flagged cards
- **WHEN** two cards need attention and the user turns on "Needs attention only"
- **THEN** only those two cards are listed

#### Scenario: Fixing card left out
- **WHEN** two cards need attention and one of them is being fixed
- **THEN** the Library says one card needs attention, and "Needs attention only" lists only the other

#### Scenario: Queued cards left out
- **WHEN** imported cards are queued for check generation
- **THEN** they show as queued and are not counted as needing attention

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
Each row SHALL have a checkbox that selects the card without opening it. Each card table's header SHALL have a select-all checkbox that selects every card that table shows, or clears them when all are, keeping the other section's selection; it SHALL show a mixed state when only some are selected. Cards hidden by the filters SHALL never be selected: changing the deck selection, search text or attention filter SHALL clear the selection. The toolbar SHALL show how many cards are selected.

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

#### Scenario: Select across sections
- **GIVEN** "A" is current with 2 cards in "In this deck" and 3 in "In subdecks"
- **WHEN** the user ticks the "In this deck" header checkbox and then one "In subdecks" row
- **THEN** the toolbar says "3 selected" and the "In subdecks" header checkbox shows a mixed state

### Requirement: Move selected cards
The Library toolbar SHALL show a "Move to…" control, beside the "N selected" count, only while rows are selected. It SHALL open the single-select deck picker; choosing a deck SHALL move every selected card to it, clear the selection, move focus to the flash, and show the flash message "Moved N cards to <deck>", naming the deck by its path when nested (shortened to "… / " and its last 3 levels past 3) and saying "card" when N is 1.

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
- **THEN** no "Move to…" control is shown

#### Scenario: Move fails
- **WHEN** a move of the selected rows fails
- **THEN** the Library shows the error and keeps the selection

#### Scenario: Move cards selected in both sections
- **GIVEN** "A" is current and 1 card in "In this deck" and 2 in "In subdecks" are selected
- **WHEN** the user moves them to "C"
- **THEN** all 3 cards move to "C", the flash reads "Moved 3 cards to C" and no rows are selected

### Requirement: Deck filter includes subdecks
The Library's current deck SHALL list the cards of that deck and of all decks below it, at any depth: its own cards under "In this deck" and the others under "In subdecks". Rows under "In subdecks" SHALL show their deck's path relative to the current deck, and rows with "All decks" current their deck's full path; either is shortened to "… / " and its last 3 levels when deeper than 3 levels, with the full path as the tooltip. Export of the shown cards SHALL therefore include those subdeck cards.

#### Scenario: Filter to a parent deck
- **WHEN** deck A has subdeck B and A is the current deck
- **THEN** cards from A and B are listed, B's rows show "B" as their deck and hovering one shows the full path "A / B"

#### Scenario: Deep deck row
- **WHEN** "All decks" is current and a listed card is in deck "D" at "A / B / C / D"
- **THEN** its row's deck reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Deep relative path
- **WHEN** "A" is current and a card is in "A / B / C / D / E"
- **THEN** its "In subdecks" row's deck reads "… / C / D / E" and hovering it shows "A / B / C / D / E"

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
When a deck is current, the import panel SHALL start with that deck chosen as the deck for imported cards that name no deck. With "All decks" current, no deck SHALL be preselected. While the import panel is open and no file has been picked, changing the current deck SHALL change that preselection to the new current deck (none for "All decks"); once a file is picked, the user's choice is kept.

#### Scenario: Import with B current
- **WHEN** "B" is the current deck and the user chooses a file to import
- **THEN** the import preview's deck for the cards defaults to "B"

#### Scenario: Import with All decks current
- **WHEN** "All decks" is current and the user chooses a file without a deck column
- **THEN** no deck is preselected and the preview asks the user to choose one

#### Scenario: Deck changed with the import panel open
- **WHEN** the import panel is opened with "B" current, the user selects "C" and then chooses a file
- **THEN** the import preview's deck for the cards defaults to "C"

### Requirement: Deck breadcrumb
With a deck current, the content pane header's title SHALL be a breadcrumb of the deck's path, shortened to "… / " and its last 3 levels when deeper than 3 levels, with the full path as its tooltip. Each visible ancestor in it SHALL be clickable and make that deck current (keeping the search, attention filter and "Show archived"); the current deck's own name is not a link. With "All decks" current the title SHALL read "All decks".

#### Scenario: Deep deck breadcrumb
- **GIVEN** "A / B / C / D" is the current deck
- **THEN** the breadcrumb reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Navigate up
- **GIVEN** "A / B / C / D" is the current deck
- **WHEN** the user clicks "B" in the breadcrumb
- **THEN** "A / B" becomes the current deck and is marked as selected in the panel

#### Scenario: Top-level deck
- **WHEN** "A" is the current deck
- **THEN** the breadcrumb reads "A" with no links

### Requirement: Deck pane sections
Below the header, the pane SHALL show, for the current deck, three sections in order: "Subdecks" (its direct subdecks, each with its name, the card count the pane would list for it, due count and state badge; clicking one makes it current), "In this deck" (a card table of the cards whose deck is the current deck) and "In subdecks" (a card table of the cards in decks below it, at any depth). Archived subdecks are listed only with "Show archived" on.

#### Scenario: Deck with a subdeck
- **GIVEN** "A" has subdeck "B", 2 cards directly in "A" and 3 in "B"
- **WHEN** "A" is selected
- **THEN** Subdecks lists "B" with 3 cards, In this deck lists the 2 cards, and In subdecks lists the 3 cards with deck "B"

#### Scenario: Open a subdeck
- **WHEN** "A" is current and the user clicks "B" under Subdecks
- **THEN** "A / B" becomes the current deck and is listed in the panel

#### Scenario: Search filters both sections
- **GIVEN** "A" has subdeck "B", 2 cards directly in "A" and 3 in "B", one card of each mentioning "orbit"
- **WHEN** "A" is selected and the user searches "orbit"
- **THEN** In this deck reads "1 of 2", In subdecks reads "1 of 3", each lists its matching card, and Export reads "Export 2 cards…"

### Requirement: Section counts and empty states
Search, the attention filter and "Show archived" SHALL apply to both card sections. Each section's title SHALL show its count, as "N of M" for a card section while a search or the attention filter applies. Each section SHALL show an empty state when it has nothing to list: "No subdecks" (with a control to create one), "No cards in this deck", "No cards in subdecks", or "No cards match" when its cards are all filtered out.

#### Scenario: Deck without subdecks
- **WHEN** a deck with no subdecks is selected
- **THEN** Subdecks says "No subdecks" and In subdecks says "No cards in subdecks"

#### Scenario: Counts
- **WHEN** "A" is current with 2 cards of its own and subdeck "B" with 3
- **THEN** the sections read "Subdecks · 1", "In this deck · 2" and "In subdecks · 3"

### Requirement: All decks pane
With "All decks" current, the content pane SHALL show a "Decks" section listing the top-level decks in the same form as Subdecks, and one "Cards" section listing every card the Library can show, each row with its deck's path; there is no "In this deck" section.

#### Scenario: All decks selected
- **GIVEN** decks "A" (containing "B") and "C", with cards in "B" and "C"
- **WHEN** "All decks" is current
- **THEN** Decks lists "A" and "C", and Cards lists the cards of "B" and "C" with their deck paths

### Requirement: Empty deck state
When the current deck and its subdecks hold no cards the Library can show, its card sections SHALL say the deck has no cards and SHALL NOT offer to clear the filters.

#### Scenario: Empty deck selected
- **WHEN** a deck with no cards is current
- **THEN** In this deck says "No cards in this deck", no "No cards match" or clear control is shown, and the deck stays current

### Requirement: Narrow window layout
On narrow windows (900px wide or less) the Library SHALL stack the deck navigation panel above the content pane, with the panel's height limited so the pane stays reachable.

#### Scenario: Narrow window
- **WHEN** the window is 800px wide
- **THEN** the deck navigation panel is shown above the content pane rather than beside it

### Requirement: Search decks in the panel
The deck navigation panel SHALL have a labelled search box that searches deck names, ignoring case, or full paths when the query contains "/", and also card text (see "Search card text in the panel"). While the box has text, the panel SHALL list at once, in tree order, the listed decks that match and all their ancestors, the ancestors expanded and the matches highlighted. When nothing matches, the panel SHALL say so (see "Panel no-match line").

#### Scenario: Search by name
- **GIVEN** decks "A" (containing "B", which contains "Planets") and "C"
- **WHEN** the user types "plan" in the panel's search box
- **THEN** the panel lists "A", "B" and "Planets", with "A" and "B" expanded and "Planets" highlighted, and not "C"

#### Scenario: Search by full path
- **GIVEN** decks "A" (containing "B") and "C"
- **WHEN** the user types "a / b"
- **THEN** the panel lists "B" and its ancestor "A", matching "B" by its full path, and not "C"

#### Scenario: No matches
- **WHEN** the user types "zzz" and no deck or card matches
- **THEN** the panel shows the single line "No matches"

#### Scenario: Deck matches do not wait for card matches
- **GIVEN** a deck "Planets"
- **WHEN** the user types "plan"
- **THEN** "Planets" is listed as a match before any card search has answered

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

### Requirement: Subdeck due counts exclude archived decks
Each row of the pane's Subdecks list (and the All decks Decks list) SHALL show a due count that never includes due cards in effectively archived decks, so it agrees with the cards the pane lists for that row while "Show archived" is off. An effectively archived row SHALL show 0 due.

#### Scenario: Due cards only in an archived child
- **GIVEN** "A" has subdeck "B", "B" has no due cards of its own, and "B" has an archived subdeck "B1" with due cards
- **WHEN** "A" is current and "Show archived" is off
- **THEN** the Subdecks row for "B" shows 0 due and the card count excludes the cards of "B1"

#### Scenario: Active child still counts
- **GIVEN** "A" has subdeck "B" with an active subdeck "B2" holding 2 due cards
- **WHEN** "A" is current
- **THEN** the Subdecks row for "B" shows 2 due

#### Scenario: Archived subdeck shown with Show archived
- **GIVEN** "A" has an archived subdeck "B" with due cards
- **WHEN** "A" is current and "Show archived" is on
- **THEN** "B" is listed with its card count and 0 due

### Requirement: Search card text in the panel
While the panel's search box has text, the panel SHALL also list the cards whose question, answer or any multiple-choice option contains the query (trimmed) as a literal substring, ignoring the case of ASCII letters. Characters such as "%", "_" and "\" in the query SHALL match only themselves. Card matches SHALL be fetched from the main process once the user pauses typing, and a reply for an older query SHALL NOT replace the results for the current one.

#### Scenario: Question match
- **GIVEN** a card whose question is "What is the boiling point of water?"
- **WHEN** the user types "BOILING" in the panel's search box
- **THEN** the card is listed among the card matches

#### Scenario: Answer match
- **GIVEN** a card whose answer is "Mitochondria"
- **WHEN** the user types "mitochond"
- **THEN** the card is listed among the card matches

#### Scenario: Multiple-choice option match
- **GIVEN** a multiple-choice card with a wrong option "Pluto"
- **WHEN** the user types "pluto"
- **THEN** the card is listed among the card matches

#### Scenario: Wildcards match literally
- **GIVEN** cards with questions "100% sure?" and "1000 sure?", and "a_b" and "axb"
- **WHEN** the user searches "0%", then "a_b"
- **THEN** only "100% sure?" matches the first search and only "a_b" the second

### Requirement: Card matches grouped by deck
Card matches SHALL be listed below the deck results, grouped under a heading for their deck (its path), groups in deck tree order. Each match SHALL show its question with the matched text highlighted; when the match is in the answer or a multiple-choice option, it SHALL also show that text, labelled "Answer" or "Option", with the matched text highlighted. When the query matches no card, no card section SHALL be shown.

#### Scenario: Grouped and highlighted
- **GIVEN** decks "Biology" and "Chemistry", each with a card mentioning "cell"
- **WHEN** the user types "cell"
- **THEN** the panel lists a "Biology" group and a "Chemistry" group, each with its card, and "cell" is highlighted in each snippet

#### Scenario: Answer match noted
- **GIVEN** a card "Powerhouse of the cell?" with answer "Mitochondria"
- **WHEN** the user types "mito"
- **THEN** the card's result shows its question and "Answer: Mitochondria" with "Mito" highlighted

### Requirement: Card matches respect Show archived
Card matches SHALL leave out cards in effectively archived decks while "Show archived" is off, and include them while it is on. Cards in inactive decks SHALL be included.

#### Scenario: Archived deck hidden
- **GIVEN** a card mentioning "comet" in an archived deck and "Show archived" off
- **WHEN** the user types "comet"
- **THEN** the card is not among the card matches

#### Scenario: Archived deck shown
- **GIVEN** the same card and "Show archived" on
- **WHEN** the user types "comet"
- **THEN** the card is listed among the card matches

### Requirement: Card match limit
The panel SHALL list at most 50 card matches. When more cards match, it SHALL say how many more matched beyond those listed.

#### Scenario: More matches than the limit
- **GIVEN** 60 cards mentioning "atom"
- **WHEN** the user types "atom"
- **THEN** 50 card matches are listed and the panel says 10 more cards match

### Requirement: Open a card match
Selecting a card match SHALL open that card's detail screen. Its deck SHALL become the current deck, with its ancestors expanded in the panel, so returning to the Library shows that deck with the card listed.

#### Scenario: Select a card match
- **GIVEN** the search "mito" lists the card "Powerhouse of the cell?" in "Biology"
- **WHEN** the user selects that result
- **THEN** the card's detail screen opens, and "Biology" is the current deck when the user goes back

### Requirement: Match visible in card snippets
Each card match's question, answer or option snippet SHALL be shown on up to two lines. It SHALL start at the beginning of the text when the match falls within what two lines can show; otherwise it SHALL keep a word-aligned lead of about 40 characters before the match, marked "…", so the question is recognisable and the highlighted match is fully visible in the 240px panel. Text short enough SHALL be shown whole. Cuts SHALL NOT split an emoji.

#### Scenario: Match late in a long question
- **GIVEN** a card "In the standard model of particle physics, which boson gives the other particles their mass and why is it so hard to find?"
- **WHEN** the user types "particles"
- **THEN** the snippet starts with "…" followed by a lead of whole words of about 40 characters, then the highlighted "particles"

#### Scenario: Match within two lines
- **GIVEN** a card "Which molecule carries amino acids to the ribosome?"
- **WHEN** the user types "ribosome"
- **THEN** the snippet starts at "Which" with "ribosome" highlighted

#### Scenario: Short question shown whole
- **GIVEN** a card "Powerhouse of the cell?"
- **WHEN** the user types "cell"
- **THEN** the snippet is "Powerhouse of the cell?" with "cell" highlighted

#### Scenario: Highlight fully visible at 240px
- **GIVEN** the end-to-end run with the deck panel at its 240px width
- **WHEN** the user searches card text for "ribosome"
- **THEN** every highlighted match lies inside its two-line result box and the panel's visible width

### Requirement: Panel no-match line
When the panel's search matches neither a deck nor a card, the panel SHALL show one short line, "No matches", once the card search has answered. When cards match but no deck does, it SHALL show only the card matches, with no no-match line.

#### Scenario: Only cards match
- **GIVEN** no deck name contains "ribosome" and a card question does
- **WHEN** the user types "ribosome"
- **THEN** the panel lists the card match and shows no "No matches" or "No decks match" line

#### Scenario: Nothing matches
- **WHEN** the user types "zzz" and no deck or card matches
- **THEN** the panel shows the single line "No matches" and no card section

### Requirement: Long matches visible in card snippets
When a card match's text is so long that it nearly fills a snippet's two lines on its own, leaving no room for the usual lead of whole words, the snippet SHALL start at the match, marked only by "…", so the whole highlight stays within the two lines. Shorter matches SHALL keep the lead described in "Match visible in card snippets".

#### Scenario: Long query late in a long question
- **GIVEN** a long card question that contains, late in it, a phrase of 45 or more characters
- **WHEN** the user types that phrase
- **THEN** the snippet starts with "…" directly followed by the highlighted phrase, and the whole highlight lies within the two-line budget

#### Scenario: Shorter query keeps its lead
- **GIVEN** a card "In the standard model of particle physics, which boson gives the other particles their mass and why is it so hard to find?"
- **WHEN** the user types "particles"
- **THEN** the snippet still starts with "…" followed by a lead of whole words of about 40 characters, then the highlighted "particles"

### Requirement: Card search failure line
When the card search for the current query fails, the panel SHALL show the single short line "Search failed" where card matches go, with no other text, and no "No matches" line. Deck matches SHALL still be listed. A later card search that succeeds SHALL replace the line with its card matches, or with "No matches" when neither a deck nor a card matches.

#### Scenario: Search fails with no deck match
- **GIVEN** no deck name contains "zzz" and the card search fails
- **WHEN** the user types "zzz"
- **THEN** the panel shows the single line "Search failed", no "No matches" line and no card section

#### Scenario: Deck matches still show
- **GIVEN** a deck "Biology" and the card search fails
- **WHEN** the user types "bio"
- **THEN** the panel lists "Biology" and shows "Search failed"

#### Scenario: Later search succeeds
- **GIVEN** the panel shows "Search failed" for a query
- **WHEN** a later card search succeeds
- **THEN** "Search failed" is replaced by the card matches, or by "No matches" when nothing matches

### Requirement: Fixing tag on card rows
A Library card row SHALL show "Fixing…" (or "Regenerating…") in its status cell, without the flagged reason, while the card is being fixed, and SHALL switch to the card's status when the fix finishes or expires, without a manual refresh. A ready card's status cell SHALL show no status badge (only a "Manual" badge when the learner marks it), so only states that need a look are tagged.

#### Scenario: Row while fixing
- **WHEN** a card that needed attention is being fixed
- **THEN** its row shows "Fixing…" and not "Needs attention"

#### Scenario: Row after the fix
- **WHEN** the fix finishes and the card becomes ready
- **THEN** its row's "Fixing…" goes and no status badge is shown, without the user reloading the Library

### Requirement: Open a card row from the keyboard
Each card row in the Library's card sections SHALL show its question as a focusable control, reachable with Tab, that
opens the card's page when activated with Enter (or clicked). A row's select checkbox SHALL stay a separate Tab stop
before the question and SHALL only select. Clicking elsewhere in the row SHALL still open the card.

#### Scenario: Tab to a question and press Enter
- **WHEN** the Library lists the card "What is an allele?" and the user Tabs to its question and presses Enter
- **THEN** the card page for "What is an allele?" opens

#### Scenario: The checkbox is its own stop
- **WHEN** the user Tabs onto a row's select checkbox and presses Space
- **THEN** the row is selected, the card does not open, and the next Tab moves to the same row's question

### Requirement: Back from a card returns focus to its row
When the user opens a card from the Library (from its row or from a card match in the panel search) and goes Back
from the card page, the Library SHALL put keyboard focus on that card's question in its row once the cards are listed,
unless focus has moved to something in particular by then. This SHALL also hold when the user opened and closed an
appeal from the card page in between. When the card is no longer listed, focus SHALL land on the Library as after any
screen change.

#### Scenario: Back to the same row
- **WHEN** the user opened "What is an allele?" from its row with Enter and activates Back on the card page
- **THEN** the Library is shown with the current deck it had and focus is on the question "What is an allele?"

#### Scenario: Back to the row after an appeal
- **GIVEN** the user opened "What is an allele?" from its row, opened one of its appeals from the Appeals tab and closed it
- **WHEN** the user activates "← Library" on the card page
- **THEN** the Library is shown with focus on the question "What is an allele?"

### Requirement: Suspension badges on card rows
Each Library card row SHALL show, beside its status, a "Suspended" badge for a card suspended by the learner, "Suspended (leech)" for one suspended as a leech, and "Buried" for a card whose burial has not yet ended. A burial that has ended SHALL show no badge.

#### Scenario: Suspended row
- **WHEN** the Library lists a ready card suspended by the learner
- **THEN** its row shows a "Suspended" badge

#### Scenario: Expired burial
- **WHEN** the Library lists a card whose burial ended yesterday
- **THEN** its row shows no "Buried" badge

### Requirement: Suspended filter
The Library toolbar SHALL have a "Suspended only" filter beside "Needs attention only". Turned on, it SHALL limit the card sections to suspended cards (for any reason), their counts reading "N of M" like a search. Like the other filters it SHALL clear the selection when changed, be kept while the app is open (so it survives opening a card and going back) and reset on restart. Clearing the search SHALL also turn it off.

#### Scenario: Only suspended cards
- **GIVEN** a deck with 3 cards, one of them suspended
- **WHEN** the learner turns on "Suspended only"
- **THEN** only the suspended card is listed and the section reads "In this deck · 1 of 3"

#### Scenario: Kept across a card page
- **WHEN** "Suspended only" is on and the learner opens a listed card and goes back
- **THEN** "Suspended only" is still on and only suspended cards are listed

#### Scenario: Clear search turns it off
- **WHEN** "Suspended only" is on, no card matches, and the learner activates "Clear search"
- **THEN** "Suspended only" is off and the deck's cards are listed

### Requirement: Tag chips on card rows
A Library card row SHALL show the card's tags, in their sorted order, as small text chips under its question. The chips SHALL be plain text, not separate Tab stops, so keyboard navigation through the rows is unchanged. A card without tags SHALL show no chips.

#### Scenario: Tagged card row
- **GIVEN** a card tagged `formula` and `Ch-4`
- **WHEN** the Library lists it
- **THEN** its row shows the chips `Ch-4` and `formula` under the question

#### Scenario: Chips are not Tab stops
- **WHEN** the learner Tabs from a tagged row's checkbox
- **THEN** focus moves to the row's question, then on to the next row, never onto a chip

### Requirement: Tag filter
The Library toolbar SHALL have a "Tag" filter: a select offering "Any tag" and every tag in use with its card count. Choosing a tag SHALL list only cards carrying it, matched case-insensitively, combined with the current deck (and its subdecks) and the other filters, counts reading "N of M" like a search. Like the other filters it SHALL clear the selection when changed, be kept while the app is open, reset on restart, and be turned off by "Clear search".

#### Scenario: Tag across decks
- **GIVEN** cards tagged `formula` in two decks and other cards untagged
- **WHEN** the learner chooses `formula` in the Tag filter with All decks current
- **THEN** exactly the cards tagged `formula` are listed

#### Scenario: Tag and deck combined
- **GIVEN** cards tagged `formula` in "Physics" and in "Chemistry"
- **WHEN** the Tag filter is `formula` and "Physics" is the current deck
- **THEN** only the `formula` cards in "Physics" and its subdecks are listed

#### Scenario: Matched case-insensitively
- **GIVEN** a card tagged `Formula`
- **WHEN** the Tag filter is `formula`
- **THEN** the card is listed

#### Scenario: Kept across opening a card
- **WHEN** the Tag filter is set, the learner opens a listed card and goes back
- **THEN** the Tag filter is still set and only cards with that tag are listed

#### Scenario: Cleared with the filters
- **WHEN** the Tag filter is set, no card matches the search, and the learner activates "Clear search"
- **THEN** the Tag filter is back to "Any tag"

### Requirement: Bulk add and remove tags
With cards selected, the Library SHALL offer "Add tag" and "Remove tag". Each SHALL open an inline panel with a tag field that takes focus; Enter SHALL apply the typed tags to every selected card, and Esc SHALL close the panel with focus back on its trigger. On success the panel SHALL close, focus SHALL return to the trigger, the flash SHALL count the cards whose tags changed (or say none did), and the tag filter's list SHALL update. Invalid tag text SHALL be reported in the panel.

#### Scenario: Add a tag from the keyboard
- **GIVEN** three selected cards
- **WHEN** the learner opens "Add tag" with the keyboard, types `exam-2` and presses Enter
- **THEN** all three cards are tagged `exam-2`, the flash says "Added “exam-2” to 3 cards" and focus is back on "Add tag"

#### Scenario: Remove a tag
- **GIVEN** selected cards tagged `old`
- **WHEN** the learner removes `old` with "Remove tag"
- **THEN** the cards no longer carry `old`, the flash says so and the Tag filter's list no longer counts them for `old`

#### Scenario: Only some selected cards change
- **GIVEN** five selected cards, two of them tagged `old`
- **WHEN** the learner removes `old` with "Remove tag"
- **THEN** the flash says "Removed “old” from 2 cards"

#### Scenario: No selected card changes
- **GIVEN** three selected cards that are all tagged `x`
- **WHEN** the learner adds `x` with "Add tag"
- **THEN** no card changes and the flash says "All 3 cards already have “x”"; removing a tag none of them has says "None of the 3 cards had “…”"

#### Scenario: Esc closes the panel
- **WHEN** the "Add tag" panel is open and the learner presses Esc
- **THEN** the panel closes and focus is on "Add tag"

#### Scenario: Invalid tag text
- **WHEN** the learner types a tag longer than 40 characters and presses Enter
- **THEN** the panel stays open with an error saying tags can be at most 40 characters, and no card changes

#### Scenario: Nothing selected
- **WHEN** no card is selected
- **THEN** "Add tag" and "Remove tag" are not shown
