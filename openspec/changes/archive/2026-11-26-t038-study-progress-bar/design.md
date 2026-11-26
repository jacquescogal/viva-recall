## Context

`Study.tsx` renders `i + 1 / queue.length` beside the heading. Per-card state: `result` (submit outcome) and `rated` (true once a rating is recorded: at submit for auto-marked verdicts with a log and for multiple choice, or after a manual/self rating or an appeal). `next()` resets and increments `i`; after the last card the summary replaces the screen.

## Goals / Non-Goals

Goals: progress bar with hover/focus popup and progressbar semantics; no change to keyboard flow or queue logic.
Non-goals: per-card outcome colouring, animations beyond a short width transition.

## Decisions

- **Finished count** = `i + (rated ? 1 : 0)`. `rated` is the existing signal that the card's outcome is recorded and the Next button is shown, so the bar advances exactly when the outcome lands, and fills on the last card before the summary.
- **Component** `SessionProgress({ done, current, total })` in `components/SessionProgress.tsx`, with a pure `progressText(current, total)` helper returning `Card ${current} of ${total} · ${total - current + 1} left`. Used for both popup and `aria-valuetext`.
- **Popup** is React state toggled by `onMouseEnter/Leave` and `onFocus/Blur`, rendered as an absolutely positioned element with `role="tooltip"` linked by `aria-describedby`. Styled with `--panel`, `--ink`, `--line` and the shadow used by existing popovers; the track is outlined in `--muted` with a transparent (page `--bg`) interior, and the fill uses `--accent`. A solid track cannot reach 3:1 against both `--bg` and the accent fill (accent vs bg is only 5.1:1 light / 5.9:1 dark, and 3:1 on both sides needs 9:1), so the outline carries the track's visibility: outline vs bg 4.71:1 light / 6.75:1 dark; fill vs empty track interior (bg) 5.14:1 light / 5.90:1 dark.
- **Focus**: `tabIndex={0}`, no key handlers and no programmatic focus. The window-level study key handlers check `nothingFocused()`/card-panel containment or `isTextField`; a focused bar behaves like a focused non-text element. Existing effects still move focus to the answer box/action row on each card change.

## Risks / Trade-offs

- With the bar focused before submitting an MCQ, the MCQ number-key handler requires focus in the card panel or nothing focused, so number keys would not pick options while the bar has focus. This matches any other focused control outside the card (e.g. the nav), and the user must Tab to the bar deliberately; accepted.
