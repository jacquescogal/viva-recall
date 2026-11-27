## ADDED Requirements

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

## MODIFIED Requirements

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
