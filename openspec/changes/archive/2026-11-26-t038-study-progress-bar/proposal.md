## Why

In a study session the only progress cue is a small muted "i / N" beside the Study heading. It is easy to miss and says nothing about how much is left. A progress bar gives an at-a-glance sense of the session, with the exact numbers one hover or keyboard focus away.

## What Changes

- Replace the "i / N" text beside the Study heading with a thin progress bar under the heading, spanning the card panel's width.
- The bar fills by cards finished (outcome recorded) out of the session total: empty on the first card, full once the last card's outcome is recorded, before the summary.
- Hovering or keyboard-focusing the bar shows a styled popup, e.g. "Card 3 of 12 · 10 left" ("left" counts the current card); it hides on leave/blur.
- The bar is a `progressbar` for assistive technology with min 0, max = session total, now = cards finished, and a value text matching the popup.
- The "Studying ahead to …" badge stays. No queue logic changes: the session total stays fixed.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `review-scheduling`: adds a requirement for the study session progress bar.

## Impact

- `src/renderer/src/screens/Study.tsx`: heading area.
- New `src/renderer/src/components/SessionProgress.tsx` with a pure text helper, plus tests.
- `src/renderer/src/styles.css`: bar and popup styles using the existing light-dark() colour tokens.

## Assumptions

- A card counts as finished when its outcome is recorded, i.e. when the Study screen marks it rated (an auto-marked verdict with a review-log entry, a multiple-choice result, or a manual/self rating, including one applied by an appeal). It does not wait for Next. So on the last card the bar fills before the summary shows.
- The popup text is position-based ("Card i+1 of N · N−i left") and does not change when the current card becomes finished; only the fill advances. The aria value text always equals the popup text.
- The bar is focusable with Tab (tabIndex 0) but is never focused programmatically; the existing focus handling (answer box, option list, action row) is untouched, and the bar does not handle any keys, so number keys and Enter behave as before even while it has focus (the window-level handlers already treat a focused non-text element like the action row does).
