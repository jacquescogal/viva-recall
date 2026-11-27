# Design

## Context

T-059 provides `landOn`, `nothingFocused` and `focusableIn` (`components/keyboard.tsx`) and per-screen blocks in
`shortcuts.ts`. `screens/Setup.tsx` renders both the wizard (one step at a time, Back/Next/Finish) and Settings (all
sections plus Save). `screens/Calibration.tsx` has three phases: idle, running, result. Buttons there use
`disabled={busy}`, which drops focus to the body in Chromium. See proposal.md for the why.

## Goals / Non-Goals

- Goals: keyboard focus never falls to the body in these screens; outcomes are announced; wizard step changes land
  on the step heading.
- Non-Goals: changing `Segmented`, `ThemeControl`, `Panel` or `App.tsx`; the keyboard-only walkthrough (T-066).

## Decisions

### Step heading landing

The wizard wraps the current step in a `.setup-step` container. An effect on `step` (skipping the first render, so
opening the app moves no focus) calls `landOn` on the container's first `h3` (the `Panel` title). `Panel` is shared
and stays unchanged. A "Settings keyboard" CSS section removes the ring from a landed step heading, matching the
screen-heading rule for `h1[tabindex='-1']`.

### Wizard Tab wrap

A keydown handler on the wizard root handles Tab: with Shift, when focus is on the first focusable control or is
before every control (the landed heading, the root, the body), it focuses the last; without Shift on the last
control, it focuses the first. Alternative considered: leaving the browser default, which in Electron sends focus
to the document (nothing) between the last and first control. Wrapping matches the Dialog behaviour users already
meet.

### Busy buttons stay focusable

Busy buttons get `aria-disabled` instead of `disabled`, and the click handler ignores presses while busy
(`runTest` / `runFinish` in Setup, inline in Calibration). The `.btn[aria-disabled='true']` look copies `button.btn:disabled` in the Settings keyboard section. The
wizard's "All tests must pass" Next stays `disabled` because nothing is in flight and it is disabled from the start
of that step.

### Announcements

A visually hidden `role="status"` (`aria-live="polite"`) element is always rendered in the Connection test panel
and next to Save settings, so text changes in it are announced. Its text is set from the test result (summary
computed by a pure helper `testSummary`) or the save outcome; it is cleared at the start of each action so a
repeated identical message is announced again. Errors keep the visible `ErrorNotice` and are mirrored into the
status text. Calibration has one status region announcing that it is running ("Calibrating…"; the live count stays visible only, to avoid a noisy per-tick announcement), the result
("Calibration finished.") and "Thresholds accepted.".

### Calibration focus

- Result appears: an effect on `result` lands on the Result panel heading when focus is on the Run button or
  nothing in particular (never steals focus from somewhere the user moved it).
- Accept / Discard: the Result panel unmounts with focus inside it, so focus is moved to the Run button
  explicitly after `setResult(null)` (in an effect keyed on a "return focus" flag, after the render).
- Mount with the body focused (only after the wizard's Finish, which App doesn't focus) lands on the `h1`.
  Navigation via the sidebar already has focus on the sidebar button, so App's `focusScreen` handles it as before.

## Risks / Trade-offs

- [Tab wrap relies on `focusableIn` matching browser order] → Only DOM-order controls are used in the wizard (no
  positive tabindex), so they match.
- [Visually hidden status text duplicates the table] → Only a one-line summary is announced; the table stays the
  visual result.
