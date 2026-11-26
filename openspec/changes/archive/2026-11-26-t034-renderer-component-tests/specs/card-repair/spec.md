## ADDED Requirements

### Requirement: Renderer component test harness
The project SHALL run renderer component tests (`*.test.tsx` under `src/`) in a DOM environment as part of `npm test`, while the existing `*.test.ts` suites keep running in node. Component tests SHALL be able to stub the preload bridge (`window.api`) per test with handlers per IPC channel, see every call made, and start each test with a fresh stub. The project documentation SHALL explain how to write a renderer component test and stub `window.api`.

#### Scenario: Component tests run in a DOM environment
- **WHEN** `npm test` runs and a `*.test.tsx` file under `src/renderer` renders a component
- **THEN** the test has a DOM (`document`, `window`) and passes, and the existing `*.test.ts` suites still run in node and pass

#### Scenario: Preload bridge stubbed per test
- **WHEN** a component test stubs `window.api` with a handler for a channel and the component calls that channel
- **THEN** the handler's result reaches the component, the call is recorded with its channel and arguments, and the next test starts with no stub left over

#### Scenario: Documentation
- **WHEN** a developer reads the project README
- **THEN** it explains where component tests go, how they run, and how to stub `window.api` for one

### Requirement: Question rework wiring is covered by component tests
The project SHALL have renderer component tests, run under `npm test`, for the question rework chat's length limit and for the rework pane closing with its draft on Write cards and in card detail.

#### Scenario: Full transcript blocks the send
- **GIVEN** the question rework chat whose conversation already holds the most messages allowed
- **WHEN** the user types a message and sends it
- **THEN** the too-long notice is shown, the typed text stays in the box and no further `repair:reworkQuestion` request is made

#### Scenario: Write cards card-type switch closes the pane
- **GIVEN** Write cards in Multiple choice with the question rework pane open
- **WHEN** the user switches to Free text and back to Multiple choice
- **THEN** the pane is closed and no new `repair:reworkQuestion` request is made

#### Scenario: Card detail question edit closes the pane
- **GIVEN** a multiple-choice card's detail with the question rework pane open
- **WHEN** the user edits the question
- **THEN** the pane closes
