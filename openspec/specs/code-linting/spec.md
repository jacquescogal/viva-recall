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
