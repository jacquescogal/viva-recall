## ADDED Requirements

### Requirement: Panel no-match line
When the panel's search matches neither a deck nor a card, the panel SHALL show one short line, "No matches", once the card search has answered. When cards match but no deck does, it SHALL show only the card matches, with no no-match line.

#### Scenario: Only cards match
- **GIVEN** no deck name contains "ribosome" and a card question does
- **WHEN** the user types "ribosome"
- **THEN** the panel lists the card match and shows no "No matches" or "No decks match" line

#### Scenario: Nothing matches
- **WHEN** the user types "zzz" and no deck or card matches
- **THEN** the panel shows the single line "No matches" and no card section

## MODIFIED Requirements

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
