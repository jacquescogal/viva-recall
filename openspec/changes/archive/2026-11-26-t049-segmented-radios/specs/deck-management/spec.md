## ADDED Requirements

### Requirement: Delete choices shown in full
When the delete dialog asks what to do with a deck's cards or subdecks, its choices
SHALL be one radio group whose options are stacked vertically and show their full
wording, wrapped as needed, with no clipped text. When the deck has its own cards
and moving is possible, the "Move" choice SHALL be selected by default and the
target-deck picker SHALL be shown below the choices while "Move" is selected.

#### Scenario: Full wording visible
- **WHEN** the user opens the delete dialog for a deck with cards and subdecks
- **THEN** both choices are visible in full, one above the other, and neither label is clipped

#### Scenario: Picker follows the Move choice
- **GIVEN** the delete dialog for a deck with cards, with "Move" selected
- **WHEN** the user selects the delete-cards choice
- **THEN** the target-deck picker is hidden, and it is shown again when "Move" is selected

#### Scenario: Keyboard choice
- **GIVEN** the delete dialog with "Move" selected and keyboard focus on it
- **WHEN** the user presses the Down arrow
- **THEN** the delete-cards choice becomes selected and the typed-name confirmation appears
