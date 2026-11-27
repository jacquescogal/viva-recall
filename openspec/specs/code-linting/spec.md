# code-linting Specification

## Purpose

Defines the project's static lint check: the command developers run, which files it covers, and the
TypeScript and React hooks rules it enforces so hook-ordering mistakes are caught before runtime.

## Requirements

### Requirement: Lint command passes on a clean checkout
The project SHALL provide an `npm run lint` command that lints the source tree and SHALL exit with status 0 on
a fresh checkout after dependencies are installed. Warnings MAY be reported but SHALL NOT fail the command.

#### Scenario: Lint on a fresh checkout
- **GIVEN** a fresh checkout after `npm ci`
- **WHEN** `npm run lint` runs
- **THEN** it exits with status 0

#### Scenario: Build output and tool state are not linted
- **GIVEN** files under `out/`, `dist/`, `node_modules/`, `.foreman/` or `coverage/`
- **WHEN** `npm run lint` runs
- **THEN** those files are not linted

### Requirement: Conditional hook calls are lint errors
The lint check SHALL report a `react-hooks/rules-of-hooks` error for a React component that calls a hook
conditionally, and SHALL report missing or unnecessary hook dependencies as warnings.

#### Scenario: Hook called inside a condition
- **GIVEN** a component that calls `useState` inside an `if` block
- **WHEN** the lint check runs on it
- **THEN** it reports a `react-hooks/rules-of-hooks` error

### Requirement: Tests are linted with test-appropriate globals
The lint check SHALL cover test files, including renderer component tests (`*.test.tsx`), with the globals of
the environment they run in.

#### Scenario: Component tests are linted
- **GIVEN** a renderer component test file `*.test.tsx`
- **WHEN** `npm run lint` runs
- **THEN** the file is linted without undefined-global errors for DOM or Node globals

### Requirement: Relaxed preset rules are explained
Every rule the lint config turns down from the presets it extends (to warn, off, or with relaxed options)
SHALL carry a short comment in the config explaining why.

#### Scenario: Reading the config
- **GIVEN** the lint config
- **WHEN** a rule from an extended preset is set to `warn`, `off`, or relaxed options
- **THEN** a comment next to it explains the reason

### Requirement: Lint fixes preserve behaviour
Code changes made to satisfy lint SHALL NOT change runtime behaviour; the test suite and type check SHALL
still pass.

#### Scenario: Tests and type check after the change
- **GIVEN** the lint change is applied
- **WHEN** `npm test` and `npm run typecheck` run
- **THEN** both pass

### Requirement: End-to-end screenshot run
The project SHALL provide an `npm run e2e` command, separate from `npm test`, that builds the app, launches
the built Electron app headless against a throwaway user-data directory seeded with a fixed fixture, walks
the main screens and writes Light and Dark screenshots of each to `e2e-artifacts/`, which is gitignored.

#### Scenario: Running e2e in the container
- **GIVEN** dependencies are installed and a display server can be started with `xvfb-run`
- **WHEN** `npm run e2e` runs
- **THEN** the built app launches headless, runs the flows and writes Light and Dark screenshots of the Library (tree, content pane, content-pane search, deck-panel card search), Write cards (free text, multiple choice, from notes), the Study lobby (forecast, progress, study history scrolled into view), a study card with its progress bar and popup, the session summary, Settings (Appearance), and from the keyboard-only walkthrough the shortcuts help opened with `?` (`keyboard-help`) and a keyboard-focused control with its ring (`keyboard-focus-ring`) to `e2e-artifacts/`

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

### Requirement: E2E run is documented
The README SHALL explain how to run the e2e check and where its screenshots go.

#### Scenario: Reading the README
- **WHEN** a developer reads the README
- **THEN** it names `npm run e2e`, its prerequisites and the `e2e-artifacts/` output directory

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

### Requirement: E2E keyboard-only walkthrough
The e2e run SHALL, in Light and Dark, walk the main flows (Library and a card page, Write cards, Study, an exam,
Settings and the shortcuts help) with keyboard events only, and SHALL fail if any mouse or pointer event reaches the
app window during the walkthrough.

#### Scenario: Walkthrough completes without the mouse
- **GIVEN** the built app on the e2e fixture
- **WHEN** the keyboard walkthrough runs in Light and in Dark
- **THEN** each flow completes: a section shortcut opens the Library; Tab reaches a card, Enter opens it and Back returns with focus on its row; the arrow keys move through the card page tabs; the Move panel opens with Enter and Esc closes it with focus on Move; a section shortcut opens Write cards, a free-text card is written with Enter and Enter, Esc shows the session review and Enter returns to writing; Study starts with Enter, an answer is submitted with Enter, the session is finished and Back is pressed; an exam on the "Exam practice" deck is answered with keys, the question navigator is used, the exam is submitted and confirmed with keys, marked, its results shown, Review questions opened, → and Esc pressed; on Settings a segmented bar is reached with Tab and changed with the arrow keys; and `?` opens the shortcuts help and Esc closes it

#### Scenario: A mouse event reaches the window
- **GIVEN** the walkthrough is running
- **WHEN** a mouse or pointer event is dispatched to the window
- **THEN** the run fails naming the flow

#### Scenario: Help screenshot
- **WHEN** the walkthrough opens the shortcuts help with `?`
- **THEN** the `keyboard-help` screenshot is written for the theme, and Esc closes the help

### Requirement: E2E keyboard walkthrough focus checks
After every step of the keyboard walkthrough the e2e run SHALL fail if focus is on the page body, if the focused
control shows no visible focus ring, or if reaching the next control took more than a fixed number of Tab presses.
The heading or main area focus lands on after a screen change, and a question heading the exam review moves focus
to, are exempt from the ring check.

#### Scenario: Focus lost to the page
- **GIVEN** a step of the walkthrough after which focus is on the page body
- **WHEN** the run checks focus
- **THEN** the run fails naming the step

#### Scenario: Focused control without a ring
- **GIVEN** a step after which the focused control has neither an outline nor a box-shadow
- **WHEN** the run checks the focus ring
- **THEN** the run fails naming the step and the element

#### Scenario: Tab trap
- **GIVEN** a step that Tabs towards a control
- **WHEN** the control is not reached within the Tab budget
- **THEN** the run fails naming the step
