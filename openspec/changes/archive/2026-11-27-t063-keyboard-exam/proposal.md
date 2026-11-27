# Proposal

## Why

The whole app should be usable with the keyboard alone (R-025). Exam mode is not there yet: the review mode of a
finished exam has no keys and leaves focus wherever it fell after a move, returning from a dispute drops focus on
the page, the submit confirmation does not take focus and Esc does nothing in it. Two carry-overs land here too:
the marking tally's "– N" for unanswered questions can read as "minus N" (T-058 review), and T-059 asked that
Exam setup have its own default focused control so Enter after opening Exam is a deliberate press on a visible
Start exam button rather than "Enter with nothing focused".

## What Changes

- Exam review mode: ← / → show the previous / next question unless a text field or the question list has
  focus, Esc goes back to the results, and after every move (keys, Previous/Next, the navigator) focus lands on the
  question's heading.
- Closing a dispute opened from the review (Esc, Close or Done) shows the same review question with focus on
  Dispute.
- The submit confirmation takes focus when shown (its Cancel button, so a second Enter does not submit); Esc
  cancels it and focus goes back to Submit exam, which stays enabled while the confirmation is open.
- Exam setup opens with focus on Start exam (already so in code; now specified and tested), so the Enter that
  opened Exam from the sidebar is followed by a press on a focused, visible button.
- Marking screen: each mark and tally item has a tooltip naming its meaning, and the not-answered tally item
  reads "– N not answered". Retry, Retry all failed and See results are reachable by Tab and work with Enter; after
  a retry ends with nothing left marking, focus goes to See results rather than being lost.
- The results screen keeps Review questions, Back (focused) and Try again in Tab order; Enter goes back to setup
  when nothing else has focus.
- Shortcuts help: the Exam block lists the review keys and Esc in the submit confirmation.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: modified "Keyboard use in exams" (results Enter only when nothing else has focus) and
  "Reviewing exam questions after the results" (wording for unanswered questions); added "Marks explained
  in words" (worded not-answered tally, tooltips).
- `keyboard-navigation`: added exam-specific requirements for review keys, focus after a dispute, the submit
  confirmation, the marking and results screens, and the setup default focus.

## Impact

- `src/renderer/src/screens/Exam.tsx`, `screens/ExamResults.tsx`, `components/ExamMarking.tsx`,
  `shortcuts.ts` (EXAM block only), `styles.css` (exam section only).
- Tests: `screens/Exam.test.tsx`, `components/ExamMarking.test.tsx`; e2e exam flows keep passing.
- `screens/Appeal.tsx` is unchanged: its `onClose` contract stays as is; the exam screen restores focus itself.

## Assumptions

- "Focus on the question heading": the review's question text becomes a level-2 heading (role="heading") and
  takes focus as a landing spot (`landOn`), so keys that act while nothing in particular has focus still act.
- Arrow keys act on buttons too (e.g. with Dispute focused, → shows the next question); they are left alone in
  text fields and in the question list (which owns ↑ ↓ Home End), and held arrows do nothing, like every other
  key in the app.
- The submit confirmation stays the inline confirm panel (focus-managed with `useInlinePanel`) rather than a
  modal Dialog: it already sits under the review list with the counts, and e2e targets `.confirm`.
- Focus inside the confirmation starts on Cancel (its first control), so Enter, Enter from the review step never
  submits; Tab then reaches the confirming Submit exam.
- Exam setup's default control is Start exam (matching Study's Start session). The second Enter after opening Exam
  from the sidebar therefore starts an exam, but as a press on the focused, labelled button, which is the
  "deliberate" behaviour T-059's review asked for; the deck picker was considered and rejected as it would make
  Exam differ from Study.
- Returning from a dispute whose question no longer offers Dispute focuses the question heading instead.
