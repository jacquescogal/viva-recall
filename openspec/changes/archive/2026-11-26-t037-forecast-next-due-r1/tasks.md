# Tasks

## 1. Behaviour

- [x] 1.1 Remove the `jumpTo` second-activation mode; the jump selects the day and focuses the Study ahead button

## 2. Constant size

- [x] 2.1 Render both Next due labels in one grid cell so the button keeps one width, in the loading skeleton too
- [x] 2.2 Always render a fixed-height day detail area (blank, aria-hidden, when nothing is selected), CSS in the forecast block only

## 3. Tests and checks

- [x] 3.1 Update component tests: focus on Study ahead, the selected day again does nothing, detail structure, disabled label and tooltip
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint` pass
