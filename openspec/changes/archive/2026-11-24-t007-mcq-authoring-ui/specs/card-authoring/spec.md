## MODIFIED Requirements

### Requirement: Manual marking toggle
The system SHALL let the user switch any free-text card to manual marking. A manual card SHALL be `ready` whatever its markability result, SHALL skip the marker during study, and SHALL be self-rated by the user. The user SHALL be able to turn manual marking off. If the card's current checks have not passed the markability test, turning manual marking off SHALL run that test again. Card detail SHALL NOT offer the toggle for multiple-choice cards.

#### Scenario: Resolve by manual marking
- **WHEN** the user turns on manual marking for a needs-attention card
- **THEN** the card becomes `ready`, loses its `!` indicator, and is shown as manually marked

#### Scenario: Switch back to auto marking
- **WHEN** the user turns manual marking off on a card whose checks never passed the markability test
- **THEN** the markability test runs, and the card becomes `ready` or `needs_attention` from the result

#### Scenario: No toggle for multiple-choice cards
- **WHEN** the user opens a multiple-choice card in Card detail
- **THEN** no Manual marking toggle is shown
