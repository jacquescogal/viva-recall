## ADDED Requirements

### Requirement: End-to-end screenshot run
The project SHALL provide an `npm run e2e` command, separate from `npm test`, that builds the app, launches
the built Electron app headless against a throwaway user-data directory seeded with a fixed fixture, walks
the main screens and writes Light and Dark screenshots of each to `e2e-artifacts/`, which is gitignored.

#### Scenario: Running e2e in the container
- **GIVEN** dependencies are installed and a display server can be started with `xvfb-run`
- **WHEN** `npm run e2e` runs
- **THEN** the built app launches headless, runs the flows and writes Light and Dark screenshots of the Library (tree, content pane, content-pane search, deck-panel card search), Write cards (free text, multiple choice, from notes), the Study lobby (forecast, progress, study history scrolled into view), a study card with its progress bar and popup, the session summary and Settings (Appearance) to `e2e-artifacts/`

#### Scenario: Not part of the unit test run
- **WHEN** `npm test` runs
- **THEN** no end-to-end run is started

#### Scenario: Screenshots are not committed
- **GIVEN** an e2e run has written screenshots
- **WHEN** `git status` runs
- **THEN** nothing under `e2e-artifacts/` is listed

### Requirement: E2E runs make no real marker or generator requests
During an e2e run the main process SHALL mark answers with a deterministic local stub marker, SHALL answer
generator and appeal requests with a local stub, and SHALL refuse every outbound HTTP(S) request, recording
it so the run fails if any was attempted.

#### Scenario: No outbound request
- **WHEN** an e2e run finishes its flows
- **THEN** no request was made to a real marker or generator API and the run checks that the recorded outbound request list is empty

### Requirement: E2E stub switch is inert in normal runs
The e2e-only switch SHALL take effect only when the e2e environment flag is set and the app is not packaged.
Without the flag the app SHALL use its normal user-data directory, marker, agents and network.

#### Scenario: Normal app run
- **GIVEN** the e2e flag is not set
- **WHEN** the app starts
- **THEN** no stub, fixture, user-data override or network guard is applied

#### Scenario: Packaged app with the flag set
- **GIVEN** a packaged app and the e2e flag set
- **WHEN** the app starts
- **THEN** the switch has no effect

### Requirement: Forecast panel height is stable in a real layout
The e2e run SHALL measure the Study forecast panel's bounding box in the real app and fail unless its height
is identical across three different months and with and without a selected day.

#### Scenario: Three months and a selected day
- **GIVEN** the Study lobby with the forecast shown
- **WHEN** the run measures the panel for this month, the next and the one after, and again with a day selected
- **THEN** every measured height is identical

### Requirement: Study progress track is visible
The e2e run SHALL fail unless the study session progress track has a non-zero width and height on the
session's first card.

#### Scenario: First card of a session
- **GIVEN** a study session on its first card
- **WHEN** the run measures the progress track
- **THEN** its width and height are both greater than zero

### Requirement: No horizontal scroll at 1280x800
The e2e run SHALL fail if any captured screen scrolls horizontally in a 1280x800 window.

#### Scenario: Every captured screen
- **GIVEN** the window content is 1280x800
- **WHEN** each screen is captured
- **THEN** the document's scroll width does not exceed its client width

### Requirement: Card search highlights are not clipped
The e2e run SHALL search cards from the Library's deck panel and fail unless at least one highlighted card
result is shown and every highlight lies within its result row and the panel's visible width.

#### Scenario: Searching a word that ends a long question
- **GIVEN** the Library with the fixture loaded
- **WHEN** the run types a word into the deck panel's search box that ends a long card question
- **THEN** a grouped card result with the word highlighted is shown, and the highlight's box is inside its row and inside the panel's visible width

### Requirement: Below-the-fold screens are shot in view
The e2e run SHALL scroll a panel that starts below the fold into view before its screenshot, and fail if
the panel is not inside the window or the screenshot is identical to the screen it was scrolled from.

#### Scenario: Study history
- **GIVEN** the Study lobby with the Study history panel below the forecast
- **WHEN** the run takes the study history screenshot
- **THEN** the history heatmap is inside the window and the screenshot differs from the lobby screenshot

### Requirement: E2E run is documented
The README SHALL explain how to run the e2e check and where its screenshots go.

#### Scenario: Reading the README
- **WHEN** a developer reads the README
- **THEN** it names `npm run e2e`, its prerequisites and the `e2e-artifacts/` output directory
