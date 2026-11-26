## ADDED Requirements

### Requirement: Subdeck due counts exclude archived decks
Each row of the pane's Subdecks list (and the All decks Decks list) SHALL show a due count that never includes due cards in effectively archived decks, so it agrees with the cards the pane lists for that row while "Show archived" is off. An effectively archived row SHALL show 0 due.

#### Scenario: Due cards only in an archived child
- **GIVEN** "A" has subdeck "B", "B" has no due cards of its own, and "B" has an archived subdeck "B1" with due cards
- **WHEN** "A" is current and "Show archived" is off
- **THEN** the Subdecks row for "B" shows 0 due and the card count excludes the cards of "B1"

#### Scenario: Active child still counts
- **GIVEN** "A" has subdeck "B" with an active subdeck "B2" holding 2 due cards
- **WHEN** "A" is current
- **THEN** the Subdecks row for "B" shows 2 due

#### Scenario: Archived subdeck shown with Show archived
- **GIVEN** "A" has an archived subdeck "B" with due cards
- **WHEN** "A" is current and "Show archived" is on
- **THEN** "B" is listed with its card count and 0 due
