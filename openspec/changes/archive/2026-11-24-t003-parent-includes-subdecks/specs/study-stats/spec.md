## ADDED Requirements

### Requirement: Statistics include subdecks
Statistics for a selected deck SHALL cover that deck and all decks below it, at any depth: the due count, counted reviews, retention, maturity, the forecast calendar and the due-tomorrow and due-this-week figures.

#### Scenario: Stats for a parent deck
- **WHEN** deck A has subdeck B, B's cards have counted reviews and future due dates, and stats are shown for A only
- **THEN** counted reviews, retention and the forecast include B's cards

#### Scenario: Due next for a parent deck
- **WHEN** a card in subdeck B is due tomorrow and only its parent A is selected
- **THEN** the due-tomorrow figure counts it
