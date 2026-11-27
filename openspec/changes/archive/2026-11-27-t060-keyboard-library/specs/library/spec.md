## ADDED Requirements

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
unless focus has moved to something in particular by then. When the card is no longer listed, focus SHALL land on the
Library as after any screen change.

#### Scenario: Back to the same row
- **WHEN** the user opened "What is an allele?" from its row with Enter and activates Back on the card page
- **THEN** the Library is shown with the current deck it had and focus is on the question "What is an allele?"
