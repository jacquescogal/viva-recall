# Tasks

## 1. Shared tracker

- [x] 1.1 Rework `SessionProgress` into bar + visible "Question i of n" text, no popup/Escape/tab stop, role progressbar on the track with value text "Question i of n"; update `SessionProgress.test.tsx` and verify it passes
- [x] 1.2 Update the progress block in `styles.css` (flex row, text style, drop tip and focus rules) and verify typecheck/lint pass

## 2. Screens

- [x] 2.1 Study: drop the focused-bar special case in the MCQ key handler; update `Study.test.tsx` (text, value text, grown total, no tooltip, bar not a tab stop, keys still work) and verify it passes
- [x] 2.2 Exam: replace the plain "Question N of M" line with the tracker filled by answered questions; add `Exam.test.tsx` covering 2/12 + "Question 3 of 12" and advancing on submit, and verify it passes

## 3. End to end

- [x] 3.1 e2e: remove the `study-progress-popup` shot and its check, keep the track-size check, add an `exam-question` shot showing the tracker; verify `npm run e2e` passes and inspect the study-card and exam shots
- [x] 3.2 Run `npm test`, `npm run typecheck` and `npm run lint` and verify they pass
