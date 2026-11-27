## ADDED Requirements

### Requirement: Removing a Write cards option row
Removing an option row of a multiple-choice card being written SHALL remove only that row: every other row SHALL keep its text and order. The Answer row SHALL NOT be removable, and no row SHALL be removable while only two rows are left.

#### Scenario: Remove the second of four rows
- **GIVEN** a multiple-choice card being written with four filled rows
- **WHEN** the user removes the second row
- **THEN** three rows are left with the first, third and fourth rows' text in that order
