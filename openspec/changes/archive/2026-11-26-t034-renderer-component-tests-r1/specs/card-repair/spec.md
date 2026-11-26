## ADDED Requirements

### Requirement: Renderer component test conventions
Renderer component tests SHALL share a way to let pending work settle before asserting that something did not happen. A stub handler that throws SHALL reach the caller as the thrown error, as an IPC transport failure would, distinct from a stubbed main-process error. The project README SHALL document these conventions, how to use user-event with fake timers, and that the DOM/node test split moves to vitest projects on vitest 3.

#### Scenario: Settling before a negative assertion
- **WHEN** a component test checks that no further request was made
- **THEN** it awaits the shared settle helper first rather than an ad hoc timeout

#### Scenario: Transport failure versus main-process error
- **WHEN** a stub handler throws
- **THEN** the call rejects with the thrown error, while a handler returning a main-process error is rethrown as an API error with its code

#### Scenario: Conventions documented
- **WHEN** a developer reads the README's component test section
- **THEN** it explains settling before negative assertions, `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` under fake timers, throwing handlers versus `ipcError`, and the vitest 3 move to `projects`
