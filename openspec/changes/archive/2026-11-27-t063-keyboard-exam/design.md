# Design

## Context

Exam mode runs inside one screen component (`ExamScreen`) with phases: setup, running, marking, results, review
and appeal. The appeal phase renders `AppealScreen` in place, so App's route-change focus handling
(`focusScreen`) never runs between review and appeal; the exam screen has to manage that focus itself. T-059
provides `landOn`, `nothingFocused`, `useKey`, `useInlinePanel` and `isTypingTarget`.

## Goals / Non-Goals

**Goals:** review keys, focus after review moves and after a dispute, a focus-managed submit confirmation, clearer
not-answered tally, keyboard reach on marking/results, and a specified default focus on setup.

**Non-Goals:** the keyboard-only e2e walkthrough (T-066); Appeal screen changes; changing the navigator's keys.

## Decisions

- **Review keys in `ExamReviewView`** via `useKey`: `keyAction` gives `left`/`right`/`escape` (unmodified,
  not held, not composing). Skipped when `isTypingTarget(activeElement)` or focus is inside a `[role=listbox]`.
  Esc calls `onBack`. The open navigator list already claims its own keys with `preventDefault`, which `useKey`
  skips.
- **Focus after a move**: an effect on `[position, focusDispute]` focuses the Dispute button when
  `focusDispute` is set and the button is there, else `landOn(question heading)`. Stateless, so React StrictMode's
  double effects give the same result.
- **Dispute return**: the review phase gains `focusDispute?: boolean`, set by `closeAppeal`; any later move
  clears it. `AppealScreen`'s `onClose` contract is unchanged.
- **Submit confirmation**: wrap the existing `ConfirmPanel` in a div with `useInlinePanel(confirmSubmit, cancel)`.
  It focuses the first control (Cancel), Esc closes, and focus returns to the trigger. Submit exam is no longer
  disabled while the confirmation is open (the helper needs an enabled trigger); pressing it again is a no-op.
- **Setup default focus**: keep `autoFocus` on Start exam; specify it and test it, since `focusScreen` keeps a
  screen's own default focus.
- **Marking tally**: every settled mark and tally item gets `title` = its label (failed marks keep their
  error as the title); the not-answered tally item also shows "not answered" text. `aria-label`s are unchanged
  (e2e reads "2 not answered"). An explicit `.badge.muted` rule is added in the exam section of styles.css if
  the badge lacks a muted style.
- **After a retry**: when a retry ends, nothing is marking and focus fell to nothing in particular (the
  disabled button lost it), focus See results.

## Risks / Trade-offs

- Arrow keys on a focused button in review step questions instead of doing nothing; acceptable, and matches the
  action-row arrows elsewhere.
- Making Submit exam enabled while the confirmation is open could double-open; `setConfirmSubmit(true)` is
  idempotent.
