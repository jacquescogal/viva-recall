## 1. Carry-overs from the exam review

- [x] 1.1 `useInlinePanel`: Esc also closes while focus is on the trigger; doc comment and the T-059 helper doc updated; unit test in `keyboard.test.tsx` (Esc on trigger closes, Esc on another control doesn't)
- [x] 1.2 Exam Submit exam trigger gets `aria-expanded` / `aria-controls` while the confirmation can be / is shown; Exam.test covers it and Esc from the trigger
- [x] 1.3 App.test: opening Exam from the sidebar (Enter) and with Ctrl+4 puts focus on Start exam
- [x] 1.4 Exam.test (real timers with a short deadline, like the other timed-exam tests): time runs out with the confirmation open → exactly one `exam:submit`

## 2. Keyboard walkthrough

- [x] 2.1 `e2e/run.mjs`: mouse-event guard, `step`/ring/body checks and `tabTo` with a 60-Tab budget
- [x] 2.2 Flows: Library + card page (tabs, Move panel), Write cards, Study, Exam, Settings segmented bar, `?` help; shots `keyboard-help` and `keyboard-focus-ring` in EXPECTED_SHOTS, both themes
- [x] 2.3 Minimal fixes for keyboard bugs the walkthrough finds (listed below)
  - Found: the multiple-choice option list (Study and Exam) takes focus so the number keys choose, but drew no
    ring (`outline: none`), so focus was invisible on every multiple-choice card. Fixed with a `:focus-visible`
    ring on `.mcq-choices` (Highlight under forced colours); mouse users still see none.
  - README's e2e paragraph names the walkthrough and its two screenshots.

## 3. Verify

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass; the new screenshots read in Light and Dark
