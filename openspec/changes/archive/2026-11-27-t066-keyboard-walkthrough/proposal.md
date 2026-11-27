## Why

The user wants the whole app to be usable with the keyboard alone. The area tasks (Library, card page, Study,
Exam, Write cards, Settings) each made their screen keyboard-usable and unit-tested it in jsdom, but nothing yet
proves, in the real built app, that the main flows can be walked end to end without a mouse, that focus never
falls to the page body, and that the focused control always shows a ring. The T-063 review also left three small
gaps in the exam submit confirmation.

## What Changes

- `npm run e2e` gains a keyboard-only walkthrough, run in Light and Dark, that drives the app with keyboard events
  only and fails if any mouse or pointer event reaches the renderer while it runs. It covers: section shortcut to
  the Library, Tab to a card and open it, Back returns to the row, arrows through the card page tabs, open and Esc
  the Move panel; section shortcut to Write cards, write a free-text card with Enter/Enter, Esc to the session
  review and back; Study start with Enter, answer, Next, finish, Back; an exam on the seeded "Exam practice" deck
  answered with keys, the question navigator, submit and confirm with keys, marking, results, Review questions,
  → and Esc; Settings: Tab to a segmented bar and change it with arrows; `?` opens the help and Esc closes it.
- After every step the walkthrough checks focus is not on the page body, the focused element shows a visible
  ring (outline or box-shadow; a heading or main area a screen change landed on is exempt), and that no Tab walk
  needs more than a fixed number of presses (trap detection).
- New screenshots `keyboard-help` and `keyboard-focus-ring` for both themes, added to the expected set.
- Inline panels (rename, move, confirm…) app-wide: Esc also closes the panel while focus is on the button that
  opened it (previously only inside the panel or with nothing focused).
- Exam: while the submit confirmation is open, the review step's Submit exam button reports it is expanded and
  which panel it controls.
- Unit tests: the widened Esc rule, the trigger state, opening Exam from the sidebar / Ctrl+N with focus on Start
  exam, and time running out with the confirmation open submitting exactly once.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `keyboard-navigation`: Esc closes an inline panel from its trigger; the exam submit confirmation's trigger
  reports its state.
- `code-linting`: the e2e run's scenario lists the keyboard walkthrough and its screenshots; a new requirement
  for the keyboard-only walkthrough.

## Impact

- `e2e/run.mjs` (new walkthrough, expected shots).
- `src/renderer/src/components/keyboard.tsx` (`useInlinePanel` Esc rule) and its test.
- `src/renderer/src/screens/Exam.tsx` (aria-expanded/aria-controls) and its test; `src/renderer/src/App.test.tsx`.
- Any screen where the walkthrough finds a real keyboard bug gets a minimal fix (listed in tasks.md).

## Assumptions

- "Visible focus ring" is checked as a computed outline (style not `none`, width > 0) or a non-`none`
  box-shadow on the focused element, or on the segment that draws a radio's ring, that differs from the same
  element's unfocused style (so a permanent decorative shadow doesn't count). The heading or main area a
  screen change lands focus on (the documented landing spot, `data-focus-landing`) and a question heading the
  exam review moves focus to are exempt: they are not controls, and the spec makes them count as "nothing in
  particular".
- The Tab budget per step is 60 presses; any walk that needs more is reported as a trap.
- The mouse guard counts mousedown, mouseup, click, dblclick, auxclick, contextmenu, pointerdown, pointerup and
  wheel events with a capturing window listener. A keyboard Enter/Space on a button makes the browser dispatch a
  synthetic `click` event (with `detail === 0` and no pointer); those are not mouse events and are not counted.
  Only events with a non-zero `detail` or a pointer type, or any mousedown/pointerdown/wheel, count.
- Carry-over (1) is done by widening the Esc rule (preferred over rewording the requirement).
