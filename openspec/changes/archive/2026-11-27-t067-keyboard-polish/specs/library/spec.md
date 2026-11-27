## MODIFIED Requirements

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
