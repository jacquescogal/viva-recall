## ADDED Requirements

### Requirement: Write cards hints
The Write cards screen SHALL show one short hint under the editor. In Free text mode it SHALL read exactly "Checks are generated in the background." In Multiple choice mode it SHALL read exactly "Multiple-choice cards need no generated checks." Neither hint SHALL describe keyboard keys. The keyboard behaviour SHALL be unchanged: Shift+Enter in the Free text fields adds a new line, and Enter in an empty option row submits a valid multiple-choice card.

#### Scenario: Free text hint
- **WHEN** the user is on Write cards in Free text mode
- **THEN** the hint reads "Checks are generated in the background." and does not mention Shift+Enter

#### Scenario: Shift+Enter still adds a new line
- **WHEN** the user presses Shift+Enter in the Free text Question field
- **THEN** a new line is inserted and nothing is submitted

#### Scenario: Multiple choice hint
- **WHEN** the user is on Write cards in Multiple choice mode
- **THEN** the hint reads "Multiple-choice cards need no generated checks." and does not mention Enter

#### Scenario: Enter in an empty option still submits
- **WHEN** a multiple-choice card is valid and the user presses Enter in an empty option row
- **THEN** the card is submitted
