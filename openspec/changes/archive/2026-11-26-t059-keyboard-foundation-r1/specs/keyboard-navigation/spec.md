# Spec Delta

## ADDED Requirements

### Requirement: Landing focus counts as nothing in particular
The heading or main area that receives focus after a screen change SHALL count as nothing in particular having focus, so keys that act while nothing in particular has focus act there too. Once focus leaves it, it SHALL no longer take focus from a mouse click, so clicking plain text in the screen leaves nothing focused. A section change while it has focus SHALL move focus to the new screen as usual.

#### Scenario: Enter right after navigating
- **WHEN** the user switches to a screen whose Enter acts while nothing in particular has focus, and its heading has focus
- **THEN** pressing Enter acts as if nothing in particular had focus

#### Scenario: Click on plain text after a loading screen
- **WHEN** the user opened a card's page (focus landed on the main area while it loaded), then went to Study, started a session on a multiple-choice card, and clicked the question text
- **THEN** nothing in particular has focus and pressing 2 chooses the second option

#### Scenario: Section change from a landed main area
- **WHEN** the main area has focus after a screen change and the user switches to a screen with a heading
- **THEN** the new screen's heading has focus

### Requirement: Shortcuts button in the sidebar
The sidebar SHALL end with a Shortcuts button showing the `?` key, reachable with Tab, which opens the Keyboard shortcuts dialog. It SHALL not be one of the numbered sections. Closing the dialog SHALL return focus to it.

#### Scenario: Open the help from the sidebar
- **WHEN** the user activates the sidebar Shortcuts button with Enter
- **THEN** the Keyboard shortcuts dialog opens, and Esc closes it with focus back on the button
