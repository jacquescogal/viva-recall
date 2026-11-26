## Context

Follow-up to `t038-study-progress-bar`, from review.

## Decisions

- `progressText(current, done, total)` returns `Card ${current} of ${total} · ${total − done} left`. "Left" is no longer position-based: it is the count of unfinished cards, which includes the current card until its outcome is recorded. The earlier design note that the text "does not change when the current card becomes finished" no longer applies; text and fill now always agree.
- The multiple-choice key handler in `Study.tsx` treats focus on the progress bar (`activeElement.closest('.session-progress')`) as in-card, so number keys and Enter work there. The earlier Risk note ("with the bar focused before submitting an MCQ, number keys would not pick options") no longer applies. The action row's handler already ignored focus position (it only skips text fields), so ratings and ← → work with the bar focused.
- Escape: while the popup is open, a window keydown listener hides it on Escape without preventing default, so nothing else is affected.
- The `.spread` wrapper around the heading is removed; the `h1` keeps `margin: 0`.
