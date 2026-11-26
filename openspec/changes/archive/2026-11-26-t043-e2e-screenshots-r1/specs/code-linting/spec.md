## MODIFIED Requirements

### Requirement: Card search highlights are not clipped
The e2e run SHALL search cards from the Library's deck panel and fail unless at least one highlighted card
result is shown and every highlight lies within its result row and the panel's visible width.

#### Scenario: Searching a word that ends a long question
- **GIVEN** the Library with the fixture loaded
- **WHEN** the run types a word into the deck panel's search box that ends a long card question
- **THEN** a grouped card result with the word highlighted is shown, and the highlight's box is inside its row and inside the panel's visible width

#### Scenario: Card search box missing
- **GIVEN** the deck panel's card search box cannot be found
- **WHEN** the run reaches the card search check
- **THEN** the run fails with a message naming the missing element

### Requirement: Below-the-fold screens are shot in view
The e2e run SHALL scroll a panel that starts below the fold into view before its screenshot, and fail if
the panel is not inside the window or the screenshot is identical to the screen it was scrolled from.

#### Scenario: Study history
- **GIVEN** the Study lobby with the Study history panel below the forecast
- **WHEN** the run takes the study history screenshot
- **THEN** the history heatmap is inside the window and the screenshot differs from the lobby screenshot

#### Scenario: Study history panel missing
- **GIVEN** the Study history panel cannot be found
- **WHEN** the run reaches the study history check
- **THEN** the run fails with a message naming the missing element

## ADDED Requirements

### Requirement: E2E user data stays in the temp directory
The e2e switch SHALL refuse to start, with an error naming the path, unless the e2e user-data directory
resolves, after following symlinks, to a directory strictly inside the OS temp directory.

#### Scenario: Throwaway directory under the temp directory
- **GIVEN** the e2e flag and a user-data directory created inside the OS temp directory
- **WHEN** the app starts
- **THEN** the switch uses that directory

#### Scenario: A real profile directory
- **GIVEN** the e2e flag and a user-data directory outside the OS temp directory
- **WHEN** the app starts
- **THEN** the switch throws and nothing is seeded

### Requirement: E2E never opens external links
While the e2e switch is active, a link the app would open in the system browser SHALL be recorded as a
blocked request instead of being opened.

#### Scenario: Renderer opens a link
- **GIVEN** an e2e run
- **WHEN** the renderer asks to open an https link in a new window
- **THEN** the link is not opened and the blocked log records it as an external request

### Requirement: E2E checks the full screenshot set
The e2e run SHALL fail, listing the differences, unless each theme wrote exactly the expected screenshot names.

#### Scenario: A screenshot is missing
- **GIVEN** a flow that stopped writing one of the expected screenshots
- **WHEN** the run finishes
- **THEN** it fails and names the missing screenshot
