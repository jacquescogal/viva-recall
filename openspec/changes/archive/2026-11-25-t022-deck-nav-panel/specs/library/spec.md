## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Library card list
The Library content pane SHALL show one table of cards with each card's question, deck, and status. Its toolbar SHALL hold a keyword search box, a "Needs attention only" filter and a "Show archived" toggle; decks are chosen in the deck navigation panel. The header SHALL hold Import, Export and Manage decks; Import and Manage decks open inline panels, one at a time. With no cards at all, the table SHALL offer Import alongside writing cards.

#### Scenario: Cards from several decks
- **WHEN** "All decks" is selected and cards exist in "Biology" and "Chemistry"
- **THEN** the table lists cards from both decks and each row shows its deck name

#### Scenario: No deck picker in the toolbar
- **WHEN** the Library is open
- **THEN** the toolbar has no deck filter and the deck navigation panel lists the decks

#### Scenario: One header panel at a time
- **WHEN** the Manage decks panel is open and the user clicks Import
- **THEN** the Manage decks panel closes and the import panel opens

#### Scenario: Empty library
- **WHEN** no cards exist
- **THEN** the table says there are no cards yet and offers Write cards and Import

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

### Requirement: Import into an archived deck
When an import adds cards to an effectively archived deck, the Library SHALL turn on "Show archived" so the imported cards are listed, and the import flash SHALL name the archived decks.

#### Scenario: Import into Physics while archived
- **WHEN** "Physics" is archived and the user imports 3 cards into "Physics"
- **THEN** the Library lists the 3 cards with "Show archived" on, "Physics" is the current deck, and the flash reads "Imported 3 cards into Physics · … · Physics is archived"
