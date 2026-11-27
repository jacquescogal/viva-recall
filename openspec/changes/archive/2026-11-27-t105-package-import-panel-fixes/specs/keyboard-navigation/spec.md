## MODIFIED Requirements

### Requirement: Package import by keyboard
Every control of the package import SHALL be reached by Tab with a visible focus ring. After a package opens, focus
SHALL move to the preview's heading; during and after a re-plan it SHALL stay on the changed control; after a cancel
or a failed open, on "Choose deck package…"; after an import that finishes on the Library, on its summary, and one
that finishes elsewhere SHALL NOT move focus. Opening, re-planning, importing, cancelling and errors SHALL be
announced.

#### Scenario: Open by keyboard
- **WHEN** the user Tabs to "Choose deck package…" and presses Enter, and a package is picked
- **THEN** focus is on the preview's heading and the ready preview is announced

#### Scenario: Re-plan keeps focus
- **WHEN** the user changes a note type's question field with the arrow keys
- **THEN** the preview is re-planned and focus stays on that field

#### Scenario: Cancel returns focus
- **WHEN** the user presses Cancel while a package opens
- **THEN** focus is on "Choose deck package…" and the cancel is announced

#### Scenario: Import finishes after leaving the Library
- **WHEN** the user presses Ctrl+2 while an import commits and types in Write cards, and the import then finishes
- **THEN** focus stays in the field being typed in and the finished import is announced
