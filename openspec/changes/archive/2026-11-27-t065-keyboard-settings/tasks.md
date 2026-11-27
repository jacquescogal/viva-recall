# Tasks

## 1. Setup wizard and Settings

- [x] 1.1 Wizard: land on the step heading after Back/Next, wrap Tab/Shift+Tab, `aria-current="step"`; verify with `Setup.test.tsx`.
- [x] 1.2 Test connections, Save settings and Finish stay focusable while busy, with status announcements; verify with `Setup.test.tsx`.
- [x] 1.3 Settings Tab order test (jsdom) and an e2e Tab walk checking a visible ring on each control; verify with `Setup.test.tsx` and `npm run e2e`.

## 2. Calibration

- [x] 2.1 Focusable busy buttons, status announcements, focus to the Result heading, back to Run after Accept/Discard, land on the heading when opened with nothing focused; verify with new `Calibration.test.tsx`.

## 3. Shortcuts help and styles

- [x] 3.1 SETTINGS block in `shortcuts.ts`, group lists in `shortcuts.test.ts` and `Dialog.test.tsx`; "Settings keyboard" CSS section; verify with `npm test`.

## 4. Verification

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` and `openspec validate t065-keyboard-settings --strict` pass.
