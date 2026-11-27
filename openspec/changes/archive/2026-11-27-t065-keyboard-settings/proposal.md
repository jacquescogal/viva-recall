# Proposal

## Why

The user wants the whole app to work with only the keyboard. In the setup wizard, pressing Next with Enter leaves
focus on the Next button of a step whose content the user hasn't seen yet. Test connections, Save settings, Finish,
Run calibration and Accept thresholds disable themselves while they work, so pressing one from the keyboard drops
focus to the page body, and their outcome is never announced. When a calibration result appears or is accepted
or discarded, focus doesn't follow.

## What Changes

- Setup wizard: after Back or Next, focus moves to the new step's heading. Tab and Shift+Tab stay inside the
  wizard, wrapping between its first and last control (the wizard is the whole window; there is no sidebar). The
  step indicator marks the current step for assistive technology.
- Settings: the existing Tab order (theme bar, marker bar, marker fields, shared-settings checkbox, agent fields,
  concurrency, multiple-choice default, Test connections, Save settings) is kept and covered by tests: each control
  once, in visual order, segmented bars as one stop, each with a visible keyboard ring (checked in e2e).
- Test connections, Save settings and Finish stay focusable while working (marked unavailable instead of disabled,
  presses ignored). The connection test outcome ("All connections passed." / "2 of 3 connections failed: …") and
  "Settings saved." are announced through a status region without moving focus.
- Calibration: Run calibration and Accept thresholds stay focusable while working; progress and the outcome are
  announced; when a result appears focus moves to the Result heading (if focus was still on Run or nothing in
  particular); after Accept or Discard focus goes to the Run / Recalibrate button; opening Calibration with nothing
  focused (straight after the wizard) lands on its heading.
- A "Settings" group in the shortcuts help: arrow keys in the theme and marker bars.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `keyboard-navigation`: ADDED "Setup wizard step change moves focus to the step heading", "Setup wizard keeps Tab
  inside", "Settings controls follow the visual Tab order", "Settings actions keep focus while working",
  "Calibration focus follows its phases" and "Settings keys in the shortcuts help". Existing requirements unchanged.
- `setup-wizard`: ADDED "Connection test outcome is announced", "Saving settings is announced" and "Wizard marks
  the current step".

## Impact

Renderer only: `screens/Setup.tsx`, `screens/Calibration.tsx`, the SETTINGS block of `shortcuts.ts` (and the group
lists in `shortcuts.test.ts` / `Dialog.test.tsx`), a "Settings keyboard" section of `styles.css`, component tests
(`Setup.test.tsx`, new `Calibration.test.tsx`) and an e2e Tab-ring walk of Settings. No IPC, database or
main-process change. `ThemeControl.tsx` and `Segmented.tsx` are unchanged (one Tab stop, arrows, ring shapes kept).

## Assumptions

- "Shift+Tab doesn't leave the wizard content": the wizard is the whole window (no sidebar), so the wizard wraps
  Tab/Shift+Tab itself, Dialog-style: Shift+Tab from the step heading (before any control) goes to the wizard's
  last control (Next / Finish), Tab from the last control goes to the first.
- The step heading is the step panel's title (Marker, LLM agents, Connection test, What leaves your machine). Like
  the screen headings focused after navigation, a landed step heading shows no ring and counts as nothing in
  particular.
- Busy buttons use `aria-disabled` and ignore presses rather than `disabled`, because a disabled button loses focus.
  They keep the disabled look.
- The announcement summary is visually hidden; the per-target pass/fail table stays as the visible result.
- The wizard's Next on the Test step stays truly disabled until all tests pass (no work is in flight there; focus is
  never on it when it becomes disabled, since it starts disabled on that step).
- Moving focus after the wizard's Finish to the Library is App-level navigation (`App.tsx`, out of this task's
  paths) and is not changed; Calibration covers its own landing.
