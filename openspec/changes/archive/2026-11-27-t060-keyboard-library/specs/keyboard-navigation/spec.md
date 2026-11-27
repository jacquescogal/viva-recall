## ADDED Requirements

### Requirement: Library deck tree is one Tab stop
The Library's deck navigation panel SHALL present "All decks" and the listed decks as a tree with a single Tab stop:
the current deck's entry, or the entry the arrow keys last moved to since the current deck changed, while it is still
listed. Each entry SHALL be announced with its
level, whether it is expanded, and whether it is the current deck. Mouse use of the toggle and name SHALL work as
before.

#### Scenario: One Tab stop
- **WHEN** focus is on a tree entry and the user presses Tab
- **THEN** focus leaves the tree for the next control after it, not another entry

#### Scenario: Tab lands on the current deck
- **WHEN** "C" is the current deck and the user Tabs into the tree from the search box
- **THEN** focus is on "C"

### Requirement: Library deck tree arrow keys
With focus on a deck tree entry, Arrow Down and Arrow Up SHALL move focus to the next and previous listed entry, and
Home and End to the first and last. Arrow Right SHALL expand a collapsed deck that has subdecks, or move to its first
subdeck when it is expanded; Arrow Left SHALL collapse an expanded deck, or move to its parent deck. Enter or Space
SHALL make the focused entry the current deck, shown in the content pane, with focus staying on the entry.

#### Scenario: Move, expand and open
- **GIVEN** decks "A" (containing "B") and "C", all collapsed, with "All decks" current
- **WHEN** the user Tabs into the tree (focus on "All decks") and presses Arrow Down, Arrow Right and Enter
- **THEN** focus is on "A", "A" is expanded with "B" listed beneath it, and "A" is the current deck shown in the content pane

#### Scenario: Left goes to the parent, then collapses it
- **GIVEN** "A" is expanded and focus is on "B"
- **WHEN** the user presses Arrow Left twice
- **THEN** focus is on "A" after the first press and "A" is collapsed after the second

### Requirement: Library inline panels keep keyboard focus
The Library's inline panels (New deck, Rename, New subdeck, Move to… and Delete in the deck header, the Import panel,
and the bulk "Move to…" picker) SHALL move focus to their first field, else first control, when opened; close on Esc
pressed inside them, or with nothing in particular focused, as Cancel would; and return focus to the button that
opened them when they close. When that button is gone (the current deck changed), focus SHALL go to the content
pane's heading.

#### Scenario: Rename from the keyboard
- **WHEN** a deck is current and the user focuses Rename and presses Enter
- **THEN** focus is in the name field; pressing Esc closes the form and focus is back on Rename

#### Scenario: Import panel
- **WHEN** the user activates Import with Enter
- **THEN** focus is on the file field; Esc closes the panel and focus is back on the Import button

#### Scenario: New deck created
- **WHEN** the user creates a deck from New deck with Enter
- **THEN** the new deck is current and focus is on the content pane's heading

### Requirement: Library delete confirmation from the keyboard
Every control of the deck Delete confirmation, including Cancel and the Delete button, SHALL be reachable with Tab,
and Esc SHALL cancel it.

#### Scenario: Delete confirmation
- **WHEN** the Delete confirmation is open for an empty deck
- **THEN** Tab reaches Cancel and Delete, and Esc closes the confirmation with focus back on Delete

### Requirement: Library flash is announced and dismissable from the keyboard
The Library's flash message SHALL be announced as a status, and its Dismiss button SHALL be reachable with Tab;
dismissing it SHALL move focus to the content pane's heading.

#### Scenario: Dismiss the flash
- **WHEN** a flash is shown after a move and the user Tabs to Dismiss and presses Enter
- **THEN** the flash is gone and focus is on the pane heading

### Requirement: Library keys in the shortcuts help
The shortcuts help SHALL list the Library's keys under "Library": the deck tree's arrow keys, Home/End and Enter, Enter
on a card's question, and Esc to cancel an open deck form or panel.

#### Scenario: Help lists the Library keys
- **WHEN** the user opens the shortcuts help
- **THEN** a "Library" group lists the deck tree keys, opening a card with Enter and Esc to cancel a form

### Requirement: Library breadcrumb and subdeck links from the keyboard
The content pane's breadcrumb ancestors and the Subdecks list's deck names SHALL be reachable with Tab and open their
deck with Enter. When opening a deck removes the focused control from the page, focus SHALL move to the content pane's
heading.

#### Scenario: Breadcrumb from the keyboard
- **WHEN** "A / B" is the current deck and the user Tabs to the "A" breadcrumb link and presses Enter
- **THEN** "A" is the current deck and focus is on the pane heading
