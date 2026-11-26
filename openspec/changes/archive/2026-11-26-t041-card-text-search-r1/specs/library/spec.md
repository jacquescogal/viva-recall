## ADDED Requirements

### Requirement: Match visible in card snippets
Each card match's question, answer or option snippet SHALL keep only a short lead before the matched text, marked "…" when cut, so the highlighted match is visible in the panel however far into the text it falls.

#### Scenario: Match late in a long question
- **GIVEN** a card "In the standard model of particle physics, which boson gives mass?"
- **WHEN** the user types "boson"
- **THEN** the snippet starts with "…" and a few characters of lead, and the highlighted "boson" falls within the first characters of the line
