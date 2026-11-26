## ADDED Requirements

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
