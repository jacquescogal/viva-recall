## Context

`e2e/run.mjs` already walks every screen with Playwright, mostly with `.click()`/`.fill()`. The keyboard
foundation (T-059) and the area tasks made each screen keyboard-usable; `components/keyboard.tsx` holds the
shared helpers (`useInlinePanel`, `landOn`, `nothingFocused`). See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** one keyboard-only pass over the main flows per theme, with mechanical checks after every step; the
T-063 carry-overs.

**Non-Goals:** replacing the existing mouse-driven e2e checks (they keep checking layout); covering every
secondary screen (Repair, appeals chat, wizard, Calibration) in the walkthrough.

## Decisions

- **Fresh app per walkthrough.** `keyboardWalkthrough(theme)` launches its own app on a fresh user-data directory
  after the existing `run(theme)`, sets the theme from the keyboard (Settings, arrows on the theme bar), and closes
  it. This keeps the existing flow's marker-call counts and Study queue untouched. Alternative (append to `run`)
  rejected: the Study session there already consumed the due cards and the counts would shift.
- **Mouse guard in the page.** An init script is not available per page in Electron, so the guard is installed
  with `page.evaluate` right after launch: capturing `window` listeners for mousedown, mouseup, click, dblclick,
  auxclick, contextmenu, pointerdown, pointerup and wheel push into `window.__e2eMouseEvents`. A `click` with
  `detail === 0` and an empty `pointerType` is the browser's synthetic activation of Enter/Space and is ignored.
  Playwright's `page.mouse` is never used; the run asserts the list is empty at the end (and after each flow, so a
  failure names the flow). The walkthrough code uses only `page.keyboard.*`, `waitFor*` and `evaluate` reads.
- **Step checks.** `step(name)` reads `document.activeElement`: fails on `<body>`/null; reads the ring from the
  element (or the `.segment` around a segment radio): a visible outline or a non-none box-shadow that differs from
  the same element unfocused, read from a copy placed beside it for the moment of the read (ids, names and
  autofocus stripped so a copied radio can't join its group; focus never moves). A permanent decorative shadow
  (a chosen option, a popup list) therefore doesn't count. Exempts elements with `data-focus-landing`, `<main>`,
  and `h1`–`h6` with `tabindex="-1"` (landing headings). `tabTo(predicate,
  name)` presses Tab up to 60 times and fails on budget exhaustion.
- **Focus-ring screenshot.** `keyboard-focus-ring` is shot on the card page with focus on a tab (keyboard
  focus-visible), `keyboard-help` with the help open.
- **Esc on the trigger.** `useInlinePanel` already remembers the trigger; the Esc handler additionally accepts
  `document.activeElement === trigger`. Kept in a ref so the key handler sees it. Focus stays on the trigger
  because the close effect only moves focus when it was inside the panel or lost.
- **Exam trigger state.** `aria-expanded` is set on Submit exam only when a confirmation would be shown (there is
  something unanswered or flagged), `aria-controls` points at the confirmation's id (React `useId`) while shown.

## Risks / Trade-offs

- [The walkthrough is order-dependent and long] → each flow starts from a section shortcut so a failure in one
  doesn't cascade silently; failures are recorded with `check`, and waits time out with a named step.
- [Exam question order is random] → the walkthrough reads whether the question shown is multiple choice and
  answers accordingly (number key or typing).
- [Widening Esc could close a panel the user didn't mean to] → only when focus is on that panel's own trigger,
  which is the control that toggles it anyway.
