## ADDED Requirements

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
