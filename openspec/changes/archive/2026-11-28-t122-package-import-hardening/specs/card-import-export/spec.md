## ADDED Requirements

### Requirement: Deck paths for deeply nested decks
Building deck paths (for an import plan's deck matching and for CSV export) SHALL take time linear in the number of
decks, however deeply they are nested. A missing parent or a parent cycle SHALL still end a deck's path.

#### Scenario: Deep chain
- **GIVEN** a chain of 20,000 nested decks
- **WHEN** an import is planned
- **THEN** deck paths are built in under a second, the deepest deck's path names all 20,000 levels

#### Scenario: Parent cycle
- **GIVEN** decks whose parents form a cycle
- **WHEN** their paths are built
- **THEN** each path stops before it repeats a deck
