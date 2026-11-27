## ADDED Requirements

### Requirement: Package import by keyboard
Every control of the package import SHALL be reached by Tab with a visible focus ring. After a package opens, focus
SHALL move to the preview's heading; during and after a re-plan it SHALL stay on the changed control; after a cancel
or a failed open it SHALL be on "Choose deck package…"; after an import, on the Library's summary. Opening,
re-planning, importing, cancelling and errors SHALL be announced.

#### Scenario: Open by keyboard
- **WHEN** the user Tabs to "Choose deck package…" and presses Enter, and a package is picked
- **THEN** focus is on the preview's heading and the ready preview is announced

#### Scenario: Re-plan keeps focus
- **WHEN** the user changes a note type's question field with the arrow keys
- **THEN** the preview is re-planned and focus stays on that field

#### Scenario: Cancel returns focus
- **WHEN** the user presses Cancel while a package opens
- **THEN** focus is on "Choose deck package…" and the cancel is announced

### Requirement: Keyboard walkthrough imports a deck package
The e2e keyboard-only walkthrough SHALL include a step that, with keys alone, opens the import panel, chooses the
e2e deck package (the dialog stubbed), checks its counts, mapping and samples with maths and an image drawn, changes
the question field and sees the samples follow, and imports it with history, and SHALL stay green with no UI text
naming another app.

#### Scenario: Package step in the walkthrough
- **WHEN** the keyboard walkthrough runs in Light and in Dark
- **THEN** its package step imports two cards with three history entries, no mouse event reaches the window, no
  shown text names another app and the run passes
