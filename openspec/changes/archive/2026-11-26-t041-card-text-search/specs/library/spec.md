## MODIFIED Requirements

### Requirement: Search decks in the panel
The deck navigation panel SHALL have a labelled search box that searches deck names, ignoring case, or full paths when the query contains "/", and also card text (see "Search card text in the panel"). While the box has text, the panel SHALL list at once, in tree order, the listed decks that match and all their ancestors, the ancestors expanded and the matches highlighted. When no deck matches, the panel SHALL say that no decks match.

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

#### Scenario: Deck matches do not wait for card matches
- **GIVEN** a deck "Planets"
- **WHEN** the user types "plan"
- **THEN** "Planets" is listed as a match before any card search has answered

## ADDED Requirements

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
